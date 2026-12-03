const { getDb, closeDb } = require('../src/db');
const postings = require('./demoJobPostings');

function seedJobs(db, recruiterEmail) {
  const seed = db.transaction(() => {
    const owner = db.prepare("SELECT id FROM users WHERE email = ? AND role = 'recruiter'")
      .get(recruiterEmail.trim());
    if (!owner) throw new Error('Register a recruiter in this database first, then use their email.');

    // Track fixture identity independently of editable fields such as company and title.
    db.exec(`
      CREATE TABLE IF NOT EXISTS demo_job_seeds (
        recruiter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        seed_key TEXT NOT NULL,
        job_id INTEGER NOT NULL UNIQUE REFERENCES jobs(id) ON DELETE CASCADE,
        PRIMARY KEY (recruiter_id, seed_key)
      )
    `);
    const known = db.prepare('SELECT 1 FROM demo_job_seeds WHERE recruiter_id = ? AND seed_key = ?');
    const mark = db.prepare('INSERT INTO demo_job_seeds (recruiter_id, seed_key, job_id) VALUES (?, ?, ?)');
    const insert = db.prepare(`
      INSERT INTO jobs (recruiter_id, title, company, location, type, category, description,
                        requirements, status, application_deadline)
      VALUES (@ownerId, @title, @company, @location, @type, @category, @description,
              @requirements, @status, date(@today, @deadlineDays || ' days'))
    `);
    const today = new Date().toISOString().slice(0, 10);
    let added = 0;
    for (const { key, ...posting } of postings) {
      if (known.get(owner.id, key)) continue;
      const result = insert.run({ ...posting, ownerId: owner.id, today });
      mark.run(owner.id, key, result.lastInsertRowid);
      added++;
    }
    return added;
  });
  return seed.immediate();
}

if (require.main === module) {
  require('dotenv').config({ quiet: true });
  try {
    const [email, ...extra] = process.argv.slice(2);
    if (!email?.trim() || extra.length) throw new Error('Usage: npm run seed:jobs -- <recruiter-email>');
    const added = seedJobs(getDb(), email);
    console.log(`Added ${added} demo postings; ${postings.length - added} already seeded for this recruiter.`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    closeDb();
  }
}

module.exports = { seedJobs };
