const fs = require('fs');
const path = require('path');
const { app, request, registerUser, closeDb } = require('./helpers');
const { getDb } = require('../src/db');
const { uploadDirectory } = require('../src/resumeFiles');
const { PDF_TYPE } = require('../src/resumeText');
const { gatherRecommendationInputs } = require('../src/recommendationInputs');

const auth = user => ({ Authorization: `Bearer ${user.token}` });
const posting = (title, extra = {}) => ({
  title, company: 'Acme', description: `${title} role.`, requirements: 'SQL', ...extra,
});

let seeker, other, recruiter, stored = [];
const uid = user => user.res.body.user.id;

function addResume(userId, label) {
  const name = `test-reco-${process.pid}-${label}.pdf`;
  const file = path.join(uploadDirectory, name);
  fs.mkdirSync(uploadDirectory, { recursive: true });
  fs.copyFileSync(path.join(__dirname, 'fixtures/resume.pdf'), file);
  stored.push(file);
  return Number(getDb().prepare('INSERT INTO resumes (user_id, original_name, stored_name, file_type, file_size) VALUES (?, ?, ?, ?, ?)')
    .run(userId, `${label}.pdf`, name, PDF_TYPE, fs.statSync(file).size).lastInsertRowid);
}

beforeAll(async () => {
  seeker = await registerUser({ fullName: 'Jordan Tester' });
  other = await registerUser();
  recruiter = await registerUser({ role: 'recruiter' });
  getDb().prepare('UPDATE profiles SET headline = ?, skills = ?, phone = ? WHERE user_id = ?')
    .run('Developer', JSON.stringify(['React', 'SQL']), '514-555-0199', uid(seeker));
});
afterAll(() => { stored.forEach(f => fs.rmSync(f, { force: true })); closeDb(); });

test('returns profile, resume text and open jobs without contact details', async () => {
  const resumeId = addResume(uid(seeker), 'first');
  await request(app).post('/api/recruiter/jobs').set(auth(recruiter)).send(posting('Open job'));
  const result = await gatherRecommendationInputs(uid(seeker));
  expect(result.profile).toEqual({
    fullName: 'Jordan Tester', headline: 'Developer', location: '', bio: '', skills: ['React', 'SQL'],
  });
  expect(result.resume).toMatchObject({ id: resumeId, originalName: 'first.pdf' });
  expect(result.resume.text).toContain('Jordan Tester');
  expect(result.jobs.map(job => job.title)).toEqual(['Open job']);
});

test('leaves out closed jobs, passed deadlines and jobs already applied to', async () => {
  const db = getDb();
  const ids = {};
  for (const [key, extra] of Object.entries({
    closed: {}, expired: { application_deadline: '2000-01-01' },
    future: { application_deadline: '2999-01-01' }, applied: {},
  })) {
    const res = await request(app).post('/api/recruiter/jobs').set(auth(recruiter)).send(posting(key, extra));
    ids[key] = res.body.job.id;
  }
  db.prepare("UPDATE jobs SET status = 'closed' WHERE id = ?").run(ids.closed);
  db.prepare('UPDATE jobs SET application_deadline = ? WHERE id = ?').run('2000-01-01', ids.expired);
  db.prepare('INSERT INTO applications (job_id, user_id) VALUES (?, ?)').run(ids.applied, uid(seeker));
  const titles = (await gatherRecommendationInputs(uid(seeker))).jobs.map(job => job.title);
  expect(titles).toContain('future');
  expect(titles).not.toEqual(expect.arrayContaining(['closed']));
  expect(titles).not.toContain('expired');
  expect(titles).not.toContain('applied');
  // The same postings are still available to a different job seeker.
  expect((await gatherRecommendationInputs(uid(other))).jobs.map(job => job.title)).toContain('applied');
});

test('uses the chosen resume, and only one the user owns', async () => {
  const second = addResume(uid(seeker), 'second');
  expect((await gatherRecommendationInputs(uid(seeker))).resume.id).toBe(second);
  const mine = getDb().prepare('SELECT MIN(id) AS id FROM resumes WHERE user_id = ?').get(uid(seeker)).id;
  expect((await gatherRecommendationInputs(uid(seeker), { resumeId: mine })).resume.id).toBe(mine);
  await expect(gatherRecommendationInputs(uid(other), { resumeId: mine })).rejects.toMatchObject({ status: 404 });
});

test('returns a null resume when none is uploaded, and does not change data', async () => {
  const before = getDb().prepare('SELECT COUNT(*) AS n FROM resumes').get().n;
  const result = await gatherRecommendationInputs(uid(other));
  expect(result.resume).toBeNull();
  expect(result.profile.fullName).toBe('Test User');
  expect(getDb().prepare('SELECT COUNT(*) AS n FROM resumes').get().n).toBe(before);
});

test('reports a missing profile, missing file and unreadable resume', async () => {
  await expect(gatherRecommendationInputs(999999)).rejects.toMatchObject({ status: 404 });
  const id = addResume(uid(other), 'gone');
  const row = getDb().prepare('SELECT stored_name FROM resumes WHERE id = ?').get(id);
  fs.writeFileSync(path.join(uploadDirectory, row.stored_name), 'not a pdf');
  await expect(gatherRecommendationInputs(uid(other))).rejects.toMatchObject({ status: 422 });
  fs.rmSync(path.join(uploadDirectory, row.stored_name));
  await expect(gatherRecommendationInputs(uid(other))).rejects.toMatchObject({ status: 404 });
});
