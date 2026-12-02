const Database = require('better-sqlite3');
const path = require('path');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  email         TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT    NOT NULL,
  role          TEXT    NOT NULL CHECK (role IN ('job_seeker', 'recruiter')),
  created_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS profiles (
  user_id      INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  full_name    TEXT NOT NULL,
  headline     TEXT DEFAULT '',
  location     TEXT DEFAULT '',
  phone        TEXT DEFAULT '',
  bio          TEXT DEFAULT '',
  skills       TEXT DEFAULT '[]',
  linkedin_url TEXT DEFAULT '',
  company_name TEXT DEFAULT '',
  updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS resumes (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  original_name TEXT NOT NULL,
  stored_name   TEXT NOT NULL,
  file_type     TEXT NOT NULL,
  file_size     INTEGER NOT NULL,
  uploaded_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS jobs (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  recruiter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title        TEXT NOT NULL,
  company      TEXT NOT NULL,
  location     TEXT NOT NULL DEFAULT '',
  type         TEXT NOT NULL DEFAULT '',
  category     TEXT NOT NULL DEFAULT '',
  description  TEXT NOT NULL,
  requirements TEXT NOT NULL DEFAULT '',
  status       TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  application_deadline TEXT,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS applications (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id       INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  resume_id    INTEGER REFERENCES resumes(id) ON DELETE SET NULL,
  status       TEXT NOT NULL DEFAULT 'Applied'
               CHECK (status IN (
                 'Applied',
                 'Under Review',
                 'Interview',
                 'Offered',
                 'Rejected'
               )),
  applied_at   TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(job_id, user_id)
);
CREATE TABLE IF NOT EXISTS application_status_history (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  application_id INTEGER NOT NULL
                 REFERENCES applications(id) ON DELETE CASCADE,
  status         TEXT NOT NULL CHECK (status IN (
                   'Applied',
                   'Under Review',
                   'Interview',
                   'Offered',
                   'Rejected'
                 )),
  changed_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_application_status_history
  ON application_status_history (application_id, changed_at, id);

-- Interviews belong to an application, which identifies both participants.
CREATE TABLE IF NOT EXISTS interviews (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  application_id   INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  scheduled_at     TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL CHECK (duration_minutes BETWEEN 1 AND 1440),
  location         TEXT NOT NULL,
  notes            TEXT NOT NULL DEFAULT '',
  status           TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'cancelled')),
  created_at       TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at       TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_interviews_application ON interviews (application_id);
CREATE INDEX IF NOT EXISTS idx_interviews_schedule ON interviews (scheduled_at);

CREATE TABLE IF NOT EXISTS saved_jobs (
  user_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job_id   INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  saved_at TEXT    NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, job_id)
);

-- Task 16.1 - In-app notifications. user_id is the recipient.
CREATE TABLE IF NOT EXISTS notifications (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type       TEXT    NOT NULL
             CHECK (type IN (
               'application_status',
               'interview_invitation',
               'new_application',
               'deadline_reminder'
             )),
  title      TEXT    NOT NULL,
  message    TEXT    NOT NULL,
  link       TEXT    NOT NULL DEFAULT '',
  is_read    INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0, 1)),
  created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_notifications_user
  ON notifications (user_id, is_read, created_at);

-- A deadline reminder is sent only once per user and job (the link names the job).
CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_deadline_once
  ON notifications (user_id, link)
  WHERE type = 'deadline_reminder';
`;


let db;


function getDb() {
  if (!db) {
    const file = process.env.DB_PATH ||
      path.join(__dirname, '..', 'careerconnect.db');

    db = new Database(file);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    db.exec(SCHEMA);

    // Task 13.1 - Add application deadline
    const columns = db.prepare('PRAGMA table_info(jobs)').all();

    const hasDeadline = columns.some(
      column => column.name === 'application_deadline'
    );

    if (!hasDeadline) {
      db.exec('ALTER TABLE jobs ADD COLUMN application_deadline TEXT');
    }

    // Add primary resume support to existing databases
    const resumeColumns = db.prepare(
      'PRAGMA table_info(resumes)'
    ).all();

    const hasPrimary = resumeColumns.some(
      column => column.name === 'is_primary'
    );

    if (!hasPrimary) {
      db.exec(`
        ALTER TABLE resumes
        ADD COLUMN is_primary INTEGER NOT NULL DEFAULT 0
        CHECK (is_primary IN (0, 1))
      `);
    }
  }

  return db;
}

function closeDb() {
  if (db) { db.close(); db = undefined; }
}

module.exports = { getDb, closeDb };
