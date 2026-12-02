const fs = require('fs');
const path = require('path');
const { app, request, registerUser, closeDb } = require('./helpers');
const { getDb } = require('../src/db');
const { uploadDirectory } = require('../src/resumeFiles');
const { PDF_TYPE } = require('../src/resumeText');
const service = require('../src/jobRecommendations');
const { FeedbackError } = require('../src/resumeFeedback');
const { recommendationGuard } = require('../src/aiRequestGuard');

const fake = data => ({ models: { generateContent: jest.fn().mockResolvedValue({ text: JSON.stringify(data) }) } });
const profile = { fullName: 'Jordan', headline: 'Developer', location: 'Montreal', bio: '', skills: ['React', 'SQL'] };
const resume = { id: 1, originalName: 'r.pdf', text: 'Built React dashboards. a@example.com 514-555-0199' };
const jobs = [1, 2, 3].map(id => ({
  id, title: `Job ${id}`, company: 'Acme', location: 'Montreal', type: 'Full-time', category: 'IT',
  description: `Build things ${id}. hr@example.com`, requirements: 'React', application_deadline: null,
}));
const rec = (jobId, fit, extra = {}) => ({ jobId, fit, reasons: ['Uses React.'], matchedSkills: ['React'], gaps: [], ...extra });

describe('job recommendation analysis', () => {
  test('returns grounded, fit-ordered recommendations with job details from our data', async () => {
    const ai = fake({ summary: 'Good React fit.', recommendations: [
      rec(2, 'stretch'), rec(1, 'strong', { matchedSkills: ['react', 'Kubernetes'] }), rec(3, 'good'),
    ] });
    const out = await service.recommendJobs({ profile, resume, jobs }, { ai });
    expect(out.recommendations.map(r => r.job.id)).toEqual([1, 3, 2]);
    expect(out.recommendations[0].matchedSkills).toEqual(['react']);
    expect(out.recommendations[0].job).toMatchObject({ title: 'Job 1', company: 'Acme' });
  });
  test('sends redacted data, no name, and a JSON schema request', async () => {
    const ai = fake({ summary: 'ok', recommendations: [] });
    await service.recommendJobs({ profile, resume, jobs }, { ai });
    const sent = ai.models.generateContent.mock.calls[0][0];
    expect(sent.contents).not.toMatch(/a@example|hr@example|555-0199|Jordan/);
    expect(sent.contents).toContain('[email]');
    expect(sent.config.systemInstruction).toBe(service.SYSTEM_PROMPT);
    expect(sent.config.responseMimeType).toBe('application/json');
    expect(JSON.parse(sent.contents).openJobs).toHaveLength(3);
  });
  test('drops unknown and duplicate job IDs, and fails if nothing valid remains', async () => {
    const some = await service.recommendJobs({ profile, resume, jobs }, {
      ai: fake({ summary: 'ok', recommendations: [rec(99, 'strong'), rec(1, 'good'), rec(1, 'strong')] }) });
    expect(some.recommendations.map(r => r.job.id)).toEqual([1]);
    await expect(service.recommendJobs({ profile, resume, jobs }, {
      ai: fake({ summary: 'ok', recommendations: [rec(99, 'strong')] }) })).rejects.toMatchObject({ status: 502 });
  });
  test.each([
    [{ summary: 'ok' }], [{ summary: '', recommendations: [] }],
    [{ summary: 'ok', recommendations: [rec(1, 'perfect')] }],
    [{ summary: 'ok', recommendations: [rec(1, 'good', { reasons: [] })] }],
  ])('rejects malformed AI output %#', async data => {
    await expect(service.recommendJobs({ profile, resume, jobs }, { ai: fake(data) })).rejects.toMatchObject({ status: 502 });
  });
  test('needs something to go on, and skips the AI when there are no jobs', async () => {
    const ai = fake({ summary: 'ok', recommendations: [] });
    const empty = { ...profile, headline: '', skills: [] };
    await expect(service.recommendJobs({ profile: empty, resume: null, jobs }, { ai })).rejects.toMatchObject({ status: 422 });
    const none = await service.recommendJobs({ profile, resume, jobs: [] }, { ai });
    expect(none.recommendations).toEqual([]);
    expect(ai.models.generateContent).not.toHaveBeenCalled();
  });
  test('works from the profile alone and sends at most 20 postings', async () => {
    const ai = fake({ summary: 'ok', recommendations: [] });
    const many = Array.from({ length: 30 }, (_, i) => ({ ...jobs[0], id: i + 1 }));
    await service.recommendJobs({ profile, resume: null, jobs: many }, { ai });
    expect(JSON.parse(ai.models.generateContent.mock.calls[0][0].contents).openJobs).toHaveLength(20);
  });
});

describe('privacy of what is sent to Gemini', () => {
  test('removes the job seeker\'s name from every field', async () => {
    const ai = fake({ summary: 'ok', recommendations: [] });
    const text = 'JORDAN  TESTER\nBuilt React. Reference: jordan tester, a@example.com';
    await service.recommendJobs({
      profile: { ...profile, fullName: 'Jordan Tester', bio: 'I am Jordan Tester.', headline: 'Jordan Tester, developer' },
      resume: { ...resume, text }, jobs,
    }, { ai });
    const sent = ai.models.generateContent.mock.calls[0][0].contents;
    expect(sent).not.toMatch(/jordan|tester|a@example/i);
    expect(sent).toContain('[name]');
    expect(sent).toContain('Built React');
  });
  test('only removes the whole name, not words that contain it', () => {
    expect(service.redactName('Testers and Jordan Tester', 'Jordan Tester')).toBe('Testers and [name]');
    expect(service.redactName('Hi Al', 'Al')).toBe('Hi Al');
    expect(service.redactName('Dev (Pro) C++ Dev (Pro)', 'Dev (Pro)')).toBe('[name] C++ [name]');
  });
});

describe('POST /api/recommendations', () => {
  let seeker, recruiter, stored;
  const auth = user => ({ Authorization: `Bearer ${user.token}` });
  const call = (user = seeker, body = { consent: true }) => request(app).post('/api/recommendations').set(user ? auth(user) : {}).send(body);
  beforeAll(async () => {
    seeker = await registerUser({ fullName: 'Jordan Tester' });
    recruiter = await registerUser({ role: 'recruiter' });
    const name = `test-reco-api-${process.pid}.pdf`;
    stored = path.join(uploadDirectory, name);
    fs.mkdirSync(uploadDirectory, { recursive: true });
    fs.copyFileSync(path.join(__dirname, 'fixtures/resume.pdf'), stored);
    getDb().prepare('INSERT INTO resumes (user_id, original_name, stored_name, file_type, file_size) VALUES (?, ?, ?, ?, ?)')
      .run(seeker.res.body.user.id, 'resume.pdf', name, PDF_TYPE, fs.statSync(stored).size);
    await request(app).post('/api/recruiter/jobs').set(auth(recruiter))
      .send({ title: 'React Dev', company: 'Acme', description: 'Build React apps.', requirements: 'React' });
  });
  beforeEach(() => recommendationGuard.reset());
  afterEach(() => jest.restoreAllMocks());
  afterAll(() => { fs.rmSync(stored, { force: true }); closeDb(); });

  test('returns private recommendations and passes the inputs through', async () => {
    const result = { summary: 'ok', recommendations: [] };
    const spy = jest.spyOn(service, 'recommendJobs').mockResolvedValue(result);
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ...result, resume: { originalName: 'resume.pdf' } });
    expect(res.headers['cache-control']).toContain('no-store');
    const inputs = spy.mock.calls[0][0];
    expect(inputs.resume.text).toContain('Jordan Tester');
    expect(inputs.jobs.map(j => j.title)).toEqual(['React Dev']);
  });
  test('checks authentication and role before anything else', async () => {
    const spy = jest.spyOn(service, 'recommendJobs');
    expect((await call(null)).status).toBe(401);
    expect((await call(recruiter)).status).toBe(403);
    expect(spy).not.toHaveBeenCalled();
  });
  test.each([{ resumeId: '1' }, { resumeId: 0 }, { resumeId: 1.5 }].map(body => ({ ...body, consent: true })))('rejects invalid resume ID %j', async body => {
    expect((await call(seeker, body)).status).toBe(400);
  });
  test('404 for a resume that is not the user\'s, without calling the AI', async () => {
    const spy = jest.spyOn(service, 'recommendJobs');
    expect((await call(seeker, { consent: true, resumeId: 999999 })).status).toBe(404);
    expect(spy).not.toHaveBeenCalled();
  });
  test.each([
    [503, 'Job recommendations are temporarily unavailable. Please try again in a minute.'],
    [504, 'Finding recommendations took too long. Please try again.'],
    [502, 'Job recommendations could not be generated. Please try again.'],
  ])('words AI failure %i for recommendations, not resume feedback', async (status, message) => {
    jest.spyOn(service, 'recommendJobs').mockRejectedValue(new FeedbackError(status, 'AI feedback is not available right now.'));
    const res = await call();
    expect(res.status).toBe(status);
    expect(res.body.error).toBe(message);
  });
  test('keeps the specific message for a resume that is too long', async () => {
    jest.spyOn(service, 'recommendJobs').mockRejectedValue(new FeedbackError(422, 'This resume is too long to analyze. Try a shorter version.'));
    const res = await call();
    expect(res.status).toBe(422);
    expect(res.body.error).toMatch(/too long/);
  });
  test('does not leak internal errors', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(service, 'recommendJobs').mockRejectedValue(new Error('secret key abc123 leaked'));
    const res = await call();
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toMatch(/abc123/);
  });
  test('requires consent before reading any personal data', async () => {
    const spy = jest.spyOn(service, 'recommendJobs');
    for (const body of [{}, { consent: false }, { consent: 'true' }, { consent: 1 }]) {
      const res = await call(seeker, body);
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/agree to share/);
    }
    expect(spy).not.toHaveBeenCalled();
  });
  test('marks every response private, including failures', async () => {
    jest.spyOn(service, 'recommendJobs').mockResolvedValue({ summary: 'ok', recommendations: [] });
    expect((await call()).headers['cache-control']).toContain('no-store');
    expect((await call(seeker, {})).headers['cache-control']).toContain('no-store');
  });
  test('allows one request at a time per user', async () => {
    let finish;
    jest.spyOn(service, 'recommendJobs').mockImplementation(() => new Promise(resolve => { finish = () => resolve({ summary: 'ok', recommendations: [] }); }));
    const first = call().then(res => res); // supertest only sends when awaited or chained
    await new Promise(resolve => setTimeout(resolve, 150));
    const second = await call();
    expect(second.status).toBe(429);
    expect(second.headers['retry-after']).toBe('5');
    expect(second.body).toMatchObject({ retryAfterSeconds: 5 });
    expect(second.body.error).toMatch(/still running/);
    finish();
    expect((await first).status).toBe(200);
    jest.spyOn(service, 'recommendJobs').mockResolvedValue({ summary: 'ok', recommendations: [] });
    expect((await call()).status).toBe(200);
  });
  test('releases the lock after a failure', async () => {
    const spy = jest.spyOn(service, 'recommendJobs').mockRejectedValue(new FeedbackError(503, 'x'));
    expect((await call()).status).toBe(503);
    spy.mockResolvedValue({ summary: 'ok', recommendations: [] });
    expect((await call()).status).toBe(200);
  });
  test('limits how often a user can ask, with Retry-After', async () => {
    jest.spyOn(service, 'recommendJobs').mockResolvedValue({ summary: 'ok', recommendations: [] });
    for (let i = 0; i < 10; i += 1) expect((await call()).status).toBe(200);
    const limited = await call();
    expect(limited.status).toBe(429);
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
    expect(limited.body.retryAfterSeconds).toBe(Number(limited.headers['retry-after']));
    expect(limited.body.error).toMatch(/several times recently/);
    // Another user is not affected.
    expect((await call(recruiter)).status).toBe(403);
  });
});
