const { app, request, registerUser, closeDb } = require('./helpers');
const { getDb } = require('../src/db');
const { seedJobs } = require('../scripts/seedJobs');
const postings = require('../scripts/demoJobPostings');

afterEach(closeDb);

test('development startup makes real job details available without a registered account', async () => {
  const db = getDb();
  expect(seedJobs(db)).toBe(postings.length);
  expect(seedJobs(db)).toBe(0);
  expect(db.prepare('SELECT count(*) AS n FROM users').get().n).toBe(1);
  const { body } = await request(app).get('/api/jobs').expect(200);
  const fixture = postings.find(job => job.status === 'open');
  const job = body.jobs.find(row => row.title === fixture.title);
  const details = await request(app).get(`/api/jobs/${job.id}`).expect(200);
  expect(details.body.job.description).toBe(fixture.description);
});

test('seeding twice preserves manual postings and edits to the seeded jobs', async () => {
  const { res, body } = await registerUser({ role: 'recruiter' });
  const db = getDb();
  // A manually created posting can share the same title and company as a fixture.
  const fixture = postings[0];
  const manual = db.prepare(`
    INSERT INTO jobs (recruiter_id, title, company, description) VALUES (?, ?, ?, ?)
  `).run(res.body.user.id, fixture.title, fixture.company, 'Written by the recruiter');

  expect(seedJobs(db, body.email)).toBe(postings.length);
  const seeded = db.prepare('SELECT id FROM jobs WHERE id != ? LIMIT 1').get(manual.lastInsertRowid);
  db.prepare("UPDATE jobs SET title = 'Edited after seeding', status = 'closed' WHERE id = ?").run(seeded.id);

  const rows = db.prepare('SELECT * FROM jobs ORDER BY id');
  const beforeRetry = rows.all();
  expect(beforeRetry).toHaveLength(postings.length + 1);
  expect(beforeRetry[0].description).toBe('Written by the recruiter');
  expect(seedJobs(db, body.email)).toBe(0);
  expect(seedJobs(db)).toBe(0); // Upgrading a manually seeded database doesn't add another catalog.
  expect(rows.all()).toEqual(beforeRetry);
});

test('requires an existing recruiter and does not add users or jobs on failure', async () => {
  const seeker = await registerUser();
  const db = getDb();
  for (const email of [seeker.body.email, 'unknown@example.test']) {
    expect(() => seedJobs(db, email)).toThrow();
  }
  expect(db.prepare('SELECT COUNT(*) AS n FROM jobs').get().n).toBe(0);
  expect(db.prepare('SELECT COUNT(*) AS n FROM users').get().n).toBe(1);
});

test('the recruiter can manage the full set; seekers can browse open jobs and receive a deadline reminder', async () => {
  const recruiter = await registerUser({ role: 'recruiter' });
  const seeker = await registerUser();
  seedJobs(getDb(), recruiter.body.email);

  const dashboard = await request(app).get('/api/recruiter/jobs')
    .set('Authorization', `Bearer ${recruiter.token}`).expect(200);
  expect(dashboard.body.jobs).toHaveLength(postings.length);
  const closed = dashboard.body.jobs.filter(job => job.status === 'closed');
  expect(closed.length).toBeGreaterThan(0);

  const browse = await request(app).get('/api/jobs').expect(200);
  const visibleIds = browse.body.jobs.map(job => job.id);
  const openIds = dashboard.body.jobs.filter(job => job.status === 'open').map(job => job.id);
  expect(new Set(visibleIds)).toEqual(new Set(openIds));

  const tomorrow = postings.find(job => job.status === 'open' && job.deadlineDays === 1);
  const nearDeadline = browse.body.jobs.find(job => job.title === tomorrow.title);
  const auth = { Authorization: `Bearer ${seeker.token}` };
  await request(app).post(`/api/saved-jobs/${nearDeadline.id}`).set(auth).expect(201);
  const reminders = await request(app).get('/api/reminders').set(auth).expect(200);
  expect(reminders.body.reminders).toEqual([
    expect.objectContaining({ jobId: nearDeadline.id, application_deadline: nearDeadline.application_deadline }),
  ]);
});
