const fs = require('fs');
const path = require('path');
const { app, request, registerUser, closeDb } = require('./helpers');
const { getDb } = require('../src/db');
const { uploadDirectory } = require('../src/resumeFiles');
const { PDF_TYPE } = require('../src/resumeText');
const service = require('../src/applicantSummary');
const { FeedbackError, toGeminiSchema } = require('../src/resumeFeedback');
const { applicantSummaryGuard } = require('../src/aiRequestGuard');

const text = 'Jordan Tester. Built React dashboards for 3 clients. Studied SQL in a class. jordan@example.com';
const job = { title: 'Developer', description: 'Build React dashboards.', requirements: 'SQL expertise. Docker experience.' };
const result = {
  summary: 'A front-end developer with client React work.',
  strengths: [
    { point: 'Client-facing React work', evidence: 'Built React dashboards for 3 clients.' },
    { point: 'Invented claim', evidence: 'Led a team of 40 engineers.' },
  ],
  gaps: [
    { requirement: 'Docker experience', note: 'Docker is not shown.' },
    { requirement: 'Kubernetes', note: 'Not in the posting at all.' },
  ],
  insights: ['React experience is recent and client-facing.'],
  interviewQuestions: ['Describe a SQL query you optimized.'],
  rating: 6,
  ratingReason: 'Strong React evidence, but SQL and Docker are not shown.',
};
const fake = data => ({ models: { generateContent: jest.fn().mockResolvedValue({ text: JSON.stringify(data) }) } });

describe('applicant summary analysis', () => {
  test('keeps only strengths and gaps grounded in the documents', async () => {
    const report = await service.summarizeApplicant(text, job, { ai: fake(result) });
    expect(report.strengths).toEqual([result.strengths[0]]);
    expect(report.gaps).toEqual([result.gaps[0]]);
    expect(report.rating).toBe(6);
    expect(report.interviewQuestions).toHaveLength(1);
  });

  test('removes contact details and the applicant name before sending', async () => {
    const ai = fake(result);
    await service.summarizeApplicant(text, job, { ai, candidateName: 'Jordan Tester' });
    const sent = JSON.parse(ai.models.generateContent.mock.calls[0][0].contents);
    expect(sent.resume).not.toMatch(/Jordan|Tester|jordan@example/);
    expect(sent.resume).toContain('[candidate]');
    expect(sent.resume).toContain('[email]');
  });

  test('redactName handles special characters and leaves other text alone', () => {
    expect(service.redactName('Hi (A.) Smith and Smithson', '(A.) Smith')).toBe('Hi [candidate] and Smithson');
    expect(service.redactName('No name here', '')).toBe('No name here');
  });

  test.each([0, 11, 6.5, '7'])('rejects a rating of %p', async rating => {
    await expect(service.summarizeApplicant(text, job, { ai: fake({ ...result, rating }) }))
      .rejects.toMatchObject({ status: 502 });
  });

  test('sends Gemini a schema without the limits it cannot serve', async () => {
    const ai = fake(result);
    await service.summarizeApplicant(text, job, { ai });
    const sent = JSON.stringify(ai.models.generateContent.mock.calls[0][0].config.responseJsonSchema);
    expect(sent).not.toMatch(/maxLength|minLength|maxItems|minimum|maximum|\$schema/);
    expect(sent).toContain('ratingReason');
    expect(toGeminiSchema({ type: 'array', maxItems: 3, items: { type: 'string', maxLength: 5 } }))
      .toEqual({ type: 'array', items: { type: 'string' } });
  });

  test('rejects postings without details before calling AI', async () => {
    const ai = fake(result);
    await expect(service.summarizeApplicant(text, { title: 'Developer' }, { ai })).rejects.toMatchObject({ status: 422 });
    expect(ai.models.generateContent).not.toHaveBeenCalled();
  });
});

let seeker, recruiter, otherRecruiter, jobId, applicationId, storedPath;
const auth = user => ({ Authorization: `Bearer ${user.token}` });
const summarize = (user = recruiter, job = jobId, application = applicationId) =>
  request(app).post(`/api/recruiter/jobs/${job}/applications/${application}/ai-summary`).set(user ? auth(user) : {});

beforeAll(async () => {
  seeker = await registerUser({ fullName: 'Jordan Tester' });
  recruiter = await registerUser({ role: 'recruiter' });
  otherRecruiter = await registerUser({ role: 'recruiter' });
  const posting = await request(app).post('/api/recruiter/jobs').set(auth(recruiter)).send({ ...job, company: 'Acme' });
  jobId = posting.body.job.id;
  const name = `test-summary-${process.pid}.pdf`;
  storedPath = path.join(uploadDirectory, name);
  fs.mkdirSync(uploadDirectory, { recursive: true });
  fs.copyFileSync(path.join(__dirname, 'fixtures/resume.pdf'), storedPath);
  const resumeId = Number(getDb().prepare('INSERT INTO resumes (user_id, original_name, stored_name, file_type, file_size) VALUES (?, ?, ?, ?, ?)')
    .run(seeker.res.body.user.id, 'resume.pdf', name, PDF_TYPE, fs.statSync(storedPath).size).lastInsertRowid);
  const applied = await request(app).post('/api/applications').set(auth(seeker)).send({ jobId, resumeId });
  applicationId = applied.body.application?.id ?? getDb().prepare('SELECT id FROM applications WHERE job_id = ?').get(jobId).id;
});
afterEach(() => { jest.restoreAllMocks(); applicantSummaryGuard.reset(); });
afterAll(() => { fs.rmSync(storedPath, { force: true }); closeDb(); });

test('returns a private summary for the posting owner without changing anything', async () => {
  const analyze = jest.spyOn(service, 'summarizeApplicant').mockResolvedValue(result);
  const before = getDb().prepare('SELECT status FROM applications WHERE id = ?').get(applicationId);
  const res = await summarize();
  expect(res.status).toBe(200);
  expect(res.body.summary).toEqual(result);
  expect(res.headers['cache-control']).toContain('no-store');
  expect(analyze.mock.calls[0][1]).toMatchObject({ id: jobId, requirements: job.requirements });
  expect(analyze.mock.calls[0][2]).toEqual({ candidateName: 'Jordan Tester' });
  expect(getDb().prepare('SELECT status FROM applications WHERE id = ?').get(applicationId)).toEqual(before);
});

test('only the recruiter who owns the posting can request a summary', async () => {
  const analyze = jest.spyOn(service, 'summarizeApplicant');
  expect((await summarize(null)).status).toBe(401);
  expect((await summarize(seeker)).status).toBe(403);
  expect((await summarize(otherRecruiter)).status).toBe(404);
  expect((await summarize(recruiter, jobId, 999999)).status).toBe(404);
  expect((await summarize(recruiter, jobId, '01')).status).toBe(400);
  expect(analyze).not.toHaveBeenCalled();
});

test('returns safe AI failures', async () => {
  jest.spyOn(service, 'summarizeApplicant').mockRejectedValue(new FeedbackError(504, 'internal wording'));
  const res = await summarize();
  expect(res.status).toBe(504);
  expect(res.body.error).toBe('The applicant summary took too long. Please try again.');
});

test('rate limits repeated requests', async () => {
  jest.spyOn(service, 'summarizeApplicant').mockResolvedValue(result);
  for (let i = 0; i < 30; i += 1) expect((await summarize()).status).toBe(200);
  const res = await summarize();
  expect(res.status).toBe(429);
  expect(res.headers['retry-after']).toBeDefined();
  expect(res.body.error).toMatch(/requested applicant summaries/);
});

test('handles unreadable and missing resume files', async () => {
  const analyze = jest.spyOn(service, 'summarizeApplicant');
  fs.copyFileSync(path.join(__dirname, 'fixtures/blank.pdf'), storedPath);
  expect((await summarize()).status).toBe(422);
  fs.rmSync(storedPath);
  expect((await summarize()).status).toBe(404);
  expect(analyze).not.toHaveBeenCalled();
});
