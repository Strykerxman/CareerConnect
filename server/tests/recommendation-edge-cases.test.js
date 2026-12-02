// Task 17.6 - Edge cases for the recommendation modules.
const fs = require('fs');
const path = require('path');
const { registerUser, closeDb } = require('./helpers');
const realDb = require('../src/db');
const { getDb } = realDb;
const { uploadDirectory } = require('../src/resumeFiles');
const { PDF_TYPE } = require('../src/resumeText');
const { gatherRecommendationInputs } = require('../src/recommendationInputs');
const { createGuard } = require('../src/aiRequestGuard');
const service = require('../src/jobRecommendations');

const fake = data => ({ models: { generateContent: jest.fn().mockResolvedValue({ text: JSON.stringify(data) }) } });
const empty = { summary: 'ok', recommendations: [] };
const payload = ai => JSON.parse(ai.models.generateContent.mock.calls[0][0].contents);
const baseProfile = { fullName: 'Jordan Tester', headline: 'Dev', location: 'Montreal', bio: '', skills: ['React'] };
const job = (id, extra = {}) => ({ id, title: `Job ${id}`, company: 'Acme', location: '', type: '', category: '', description: 'x', requirements: '', application_deadline: null, ...extra });

describe('gathering inputs', () => {
  let user, recruiter, stored = [];
  const id = () => user.res.body.user.id;
  const addJob = (title, extra = {}) => {
    const fields = { status: 'open', application_deadline: null, created_at: '2030-01-01 00:00:00', ...extra };
    return Number(getDb().prepare(`INSERT INTO jobs (recruiter_id, title, company, description, status, application_deadline, created_at)
      VALUES (?, ?, 'Acme', 'd', ?, ?, ?)`).run(recruiter.res.body.user.id, title, fields.status, fields.application_deadline, fields.created_at).lastInsertRowid);
  };
  const addResume = (label, uploadedAt) => {
    const name = `test-edge-${process.pid}-${label}.pdf`;
    const file = path.join(uploadDirectory, name);
    fs.mkdirSync(uploadDirectory, { recursive: true });
    fs.copyFileSync(path.join(__dirname, 'fixtures/resume.pdf'), file);
    stored.push(file);
    return Number(getDb().prepare('INSERT INTO resumes (user_id, original_name, stored_name, file_type, file_size, uploaded_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id(), `${label}.pdf`, name, PDF_TYPE, 1, uploadedAt).lastInsertRowid);
  };

  beforeAll(async () => {
    user = await registerUser({ fullName: 'Edge Case' });
    recruiter = await registerUser({ role: 'recruiter' });
  });
  afterAll(() => { stored.forEach(file => fs.rmSync(file, { force: true })); closeDb(); });

  test.each([
    ['damaged JSON', '{not json'],
    ['a JSON object', '{"a":1}'],
    ['a JSON string', '"React"'],
    ['null', 'null'],
    ['an empty value', ''],
  ])('treats skills stored as %s as an empty list', async (label, raw) => {
    getDb().prepare('UPDATE profiles SET skills = ? WHERE user_id = ?').run(raw, id());
    expect((await gatherRecommendationInputs(id())).profile.skills).toEqual([]);
  });

  test('keeps only text entries of a skills list', async () => {
    getDb().prepare('UPDATE profiles SET skills = ? WHERE user_id = ?').run(JSON.stringify(['React', 5, null, { a: 1 }, 'SQL']), id());
    expect((await gatherRecommendationInputs(id())).profile.skills).toEqual(['React', 'SQL']);
  });

  test('does not return phone or LinkedIn details', async () => {
    getDb().prepare('UPDATE profiles SET phone = ?, linkedin_url = ? WHERE user_id = ?').run('514-555-0100', 'https://linkedin.com/in/x', id());
    const { profile } = await gatherRecommendationInputs(id());
    expect(Object.keys(profile).sort()).toEqual(['bio', 'fullName', 'headline', 'location', 'skills']);
  });

  test('lists jobs newest first, and includes ones due today or with no deadline', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const old = addJob('Old', { created_at: '2029-01-01 00:00:00' });
    const dueToday = addJob('Due today', { application_deadline: today, created_at: '2030-02-01 00:00:00' });
    const newest = addJob('Newest', { created_at: '2031-01-01 00:00:00' });
    const jobs = (await gatherRecommendationInputs(id())).jobs.filter(item => [old, dueToday, newest].includes(item.id));
    expect(jobs.map(item => item.id)).toEqual([newest, dueToday, old]);
    expect(jobs[0]).toEqual(expect.objectContaining({ title: 'Newest', description: 'd', application_deadline: null }));
  });

  test('picks the most recently uploaded resume by default', async () => {
    addResume('older', '2020-01-01 00:00:00');
    const newer = addResume('newer', '2021-01-01 00:00:00');
    expect((await gatherRecommendationInputs(id())).resume.id).toBe(newer);
  });

  test('passes unexpected resume-reading errors on instead of hiding them', async () => {
    let isolated;
    jest.isolateModules(() => {
      jest.doMock('../src/db', () => realDb); // keep using this test's database
      jest.doMock('../src/resumeText', () => ({
        ...jest.requireActual('../src/resumeText'),
        extractResumeText: jest.fn().mockRejectedValue(new Error('disk exploded')),
      }));
      isolated = require('../src/recommendationInputs');
    });
    await expect(isolated.gatherRecommendationInputs(id())).rejects.toThrow('disk exploded');
    jest.dontMock('../src/resumeText');
    jest.dontMock('../src/db');
  });
});

describe('request guard clean-up', () => {
  test('forgets users whose requests have left the window', () => {
    const clock = { time: 0 };
    const guard = createGuard({ limit: 1, windowMs: 1000, now: () => clock.time });
    for (let user = 0; user < 600; user += 1) guard.acquire(user)();
    clock.time = 500;
    guard.acquire('recent')();
    clock.time = 1200;                              // the 600 early users are now old, 'recent' is not
    expect(() => guard.acquire(1)()).not.toThrow(); // old entries were removed and user 1 may ask again
    expect(() => guard.acquire(2)()).not.toThrow();
    expect(() => guard.acquire('recent')).toThrow(/several times/); // a recent request is still counted
  });
});

describe('what is sent, in detail', () => {
  test('shortens long text and caps the skills list', async () => {
    const ai = fake(empty);
    await service.recommendJobs({
      profile: { ...baseProfile, headline: 'h'.repeat(500), location: 'l'.repeat(500), bio: 'b'.repeat(5000), skills: Array.from({ length: 80 }, (_, i) => `${'s'.repeat(100)}${i}`) },
      resume: null,
      jobs: [job(1, { title: 't'.repeat(500), company: 'c'.repeat(500), description: 'd'.repeat(5000), requirements: 'r'.repeat(5000) })],
    }, { ai });
    const { jobSeeker, openJobs } = payload(ai);
    expect([jobSeeker.headline.length, jobSeeker.location.length, jobSeeker.about.length]).toEqual([200, 100, 1500]);
    expect(jobSeeker.skills).toHaveLength(50);
    expect(jobSeeker.skills.every(skill => skill.length <= 60)).toBe(true);
    expect([openJobs[0].title.length, openJobs[0].company.length, openJobs[0].description.length, openJobs[0].requirements.length]).toEqual([150, 100, 600, 400]);
  });

  test('redacts contact details in every posting and profile field', async () => {
    const ai = fake(empty);
    await service.recommendJobs({
      profile: { ...baseProfile, bio: 'Mail me@x.com', headline: 'Call 514-555-0100' },
      resume: { id: 1, originalName: 'r.pdf', text: 'See www.example.com and linkedin.com/in/jordan' },
      jobs: [job(1, { company: 'Acme hr@acme.com', location: 'Call 438-555-0199', requirements: 'Apply at https://acme.com/jobs' })],
    }, { ai });
    expect(ai.models.generateContent.mock.calls[0][0].contents).not.toMatch(/@|555-|example\.com|linkedin|acme\.com/);
  });

  test('removes names with accents, any capitalisation and line breaks', () => {
    expect(service.redactName('JOSÉ\nÁLVAREZ built it. josé álvarez again', 'José Álvarez')).toBe('[name] built it. [name] again');
    expect(service.redactName('Nothing here', '')).toBe('Nothing here');
    expect(service.redactName('Nothing here', undefined)).toBe('Nothing here');
  });

  test('rejects a resume that is too long without calling the AI', async () => {
    const ai = fake(empty);
    await expect(service.recommendJobs({
      profile: baseProfile, resume: { id: 1, originalName: 'r.pdf', text: 'a'.repeat(30001) }, jobs: [job(1)],
    }, { ai })).rejects.toMatchObject({ status: 422, message: expect.stringMatching(/too long/) });
    expect(ai.models.generateContent).not.toHaveBeenCalled();
  });

  test.each([
    ['blank fields', { headline: '  ', bio: '\n', skills: [] }],
    ['empty profile', { headline: '', bio: '', skills: [] }],
  ])('asks for more information when there is nothing to go on (%s)', async (label, fields) => {
    const ai = fake(empty);
    await expect(service.recommendJobs({ profile: { ...baseProfile, ...fields }, resume: null, jobs: [job(1)] }, { ai }))
      .rejects.toMatchObject({ status: 422 });
    expect(ai.models.generateContent).not.toHaveBeenCalled();
  });

  test.each([{ bio: 'I build web apps.' }, { headline: 'Developer', skills: [] }, { headline: '', skills: ['SQL'] }])(
    'one profile field is enough to go on %j', async fields => {
      const ai = fake(empty);
      const out = await service.recommendJobs({ profile: { ...baseProfile, headline: '', bio: '', skills: [], ...fields }, resume: null, jobs: [job(1)] }, { ai });
      expect(out.recommendations).toEqual([]);
      expect(ai.models.generateContent).toHaveBeenCalledTimes(1);
    });
});
