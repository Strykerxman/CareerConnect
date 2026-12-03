const express = require('express');
const { getDb } = require('../db');
const { requireAuth } = require('../middleware/auth');
const { requireRole } = require('../middleware/requireRole');
const { validateJobInput } = require('../validation');
const { notifyStatusChange } = require('../notifications');
const { sendResume, uploadDirectory } = require('../resumeFiles');
const fs = require('fs');
const path = require('path');
const { extractResumeText, ResumeTextError } = require('../resumeText');
const applicantSummary = require('../applicantSummary');
const { FeedbackError } = require('../resumeFeedback');
const { applicantSummaryGuard, RateLimitError } = require('../aiRequestGuard');

const router = express.Router();

router.use(requireAuth);
router.use(requireRole('recruiter', 'Only recruiters can manage job postings.'));

const JOB_COLUMNS = `
  j.id, j.title, j.company, j.location, j.type, j.category,
  j.description, j.requirements, j.status, j.application_deadline, j.created_at AS createdAt,
  (SELECT COUNT(*) FROM applications a WHERE a.job_id = j.id) AS applicationCount
`;

function parseId(req, res) {
  const raw = req.params.id;
  const id = Number(raw);
  if (!/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(id)) {
    res.status(400).json({ error: 'Invalid job ID.' });
    return null;
  }
  return id;
}

// Returns the job only if it belongs to the signed-in recruiter. Other
// recruiters' postings get the same 404 as missing ones so IDs can't be probed.
function findOwnedJob(id, recruiterId) {
  return getDb()
    .prepare(`SELECT ${JOB_COLUMNS} FROM jobs j WHERE j.id = ? AND j.recruiter_id = ?`)
    .get(id, recruiterId);
}

function notFound(res) {
  return res.status(404).json({ error: 'Job not found.' });
}

// GET /api/recruiter/jobs — all owned postings, optionally scoped by posting status.
// applicationStatus/from/to add a matchingApplicationCount for dashboard filtering;
// keep applicationCount and the full portfolio intact for the summary cards.
router.get('/', (req, res) => {
  const { status } = req.query;
  if (status !== undefined && !['open', 'closed'].includes(status)) {
    return res.status(400).json({ error: 'Status must be "open" or "closed".' });
  }
  const applicationFilters = { status: req.query.applicationStatus, from: req.query.from, to: req.query.to };
  const error = applicationFilterError(applicationFilters);
  if (error) return res.status(400).json({ error });
  const matching = ['a.job_id = j.id'];
  const matchingParams = [];
  if (applicationFilters.status) { matching.push('a.status = ?'); matchingParams.push(applicationFilters.status); }
  if (applicationFilters.from) { matching.push('julianday(a.applied_at) >= julianday(?)'); matchingParams.push(applicationFilters.from); }
  if (applicationFilters.to) { matching.push('julianday(a.applied_at) < julianday(?) + 1'); matchingParams.push(applicationFilters.to); }
  const params = [req.user.id];
  let where = 'j.recruiter_id = ?';
  if (status) { where += ' AND j.status = ?'; params.push(status); }

  const jobs = getDb().prepare(`
    SELECT ${JOB_COLUMNS},
      (SELECT COUNT(*) FROM applications a WHERE ${matching.join(' AND ')}) AS matchingApplicationCount
    FROM jobs j
    WHERE ${where}
    ORDER BY j.created_at DESC, j.id DESC
  `).all(...matchingParams, ...params);
  return res.json({ jobs });
});

// POST /api/recruiter/jobs — create a posting. It is open (visible to job seekers) unless
// the body sets status to "closed", which saves it hidden until the recruiter opens it.
router.post('/', (req, res) => {
  const { errors, values } = validateJobInput(req.body, { partial: false });
  if (Object.keys(errors).length) return res.status(400).json({ errors });

  const db = getDb();
  // Fall back to the recruiter's profile company when none is supplied.
  if (!values.company) {
    const profile = db.prepare('SELECT company_name FROM profiles WHERE user_id = ?').get(req.user.id);
    values.company = (profile && profile.company_name || '').trim();
    if (!values.company) {
      return res.status(400).json({ errors: { company: 'Enter the company name.' } });
    }
  }

  const result = db.prepare(`
    INSERT INTO jobs (recruiter_id, title, company, location, type, category, description, requirements, status, application_deadline)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    req.user.id, values.title, values.company, values.location ?? '', values.type ?? '',
    values.category ?? '', values.description, values.requirements ?? '', values.status ?? 'open',
    values.application_deadline ?? null
  );

  const job = findOwnedJob(Number(result.lastInsertRowid), req.user.id);
  return res.status(201).json({
    message: job.status === 'open' ? 'Job posting created.' : 'Job posting saved as closed.',
    job,
  });
});

// GET /api/recruiter/jobs/:id — one of the recruiter's postings (open or closed).
router.get('/:id', (req, res) => {
  const id = parseId(req, res);
  if (id === null) return undefined;
  const job = findOwnedJob(id, req.user.id);
  if (!job) return notFound(res);
  return res.json({ job });
});

// Applicant data is always scoped to an owned posting, including closed postings.
const APPLICATION_COLUMNS = `
  a.id, p.full_name AS candidateName, a.applied_at AS appliedAt, a.status
`;

function findApplication(jobId, applicationId) {
  return getDb().prepare(`
    SELECT ${APPLICATION_COLUMNS} FROM applications a
    JOIN profiles p ON p.user_id = a.user_id
    WHERE a.job_id = ? AND a.id = ?
  `).get(jobId, applicationId);
}

const APPLICATION_STATUSES = ['Applied', 'Under Review', 'Interview', 'Offered', 'Rejected'];

function validDate(value) {
  if (typeof value !== 'string' || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value) || value.startsWith('0000')) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function applicationFilterError({ status, from, to }) {
  if (status !== undefined && !APPLICATION_STATUSES.includes(status)) return 'Choose a valid application status.';
  if ((from !== undefined && !validDate(from)) || (to !== undefined && !validDate(to))) {
    return 'Application dates must be valid calendar dates in YYYY-MM-DD format.';
  }
  if (from && to && from > to) return 'Applied from must be on or before Applied to.';
  return '';
}

router.get('/:id/applications', (req, res) => {
  const id = parseId(req, res);
  if (id === null) return undefined;
  const job = findOwnedJob(id, req.user.id);
  if (!job) return notFound(res);

  const { status, from, to } = req.query;
  const error = applicationFilterError({ status, from, to });
  if (error) return res.status(400).json({ error });

  const conditions = ['a.job_id = ?'];
  const params = [id];
  if (status) { conditions.push('a.status = ?'); params.push(status); }
  // SQLite treats timestamps without an offset as UTC. The exclusive next-day
  // boundary includes every instant of the requested end date, including fractions.
  if (from) { conditions.push('julianday(a.applied_at) >= julianday(?)'); params.push(from); }
  if (to) { conditions.push('julianday(a.applied_at) < julianday(?) + 1'); params.push(to); }
  const applications = getDb().prepare(`
    SELECT ${APPLICATION_COLUMNS} FROM applications a
    JOIN profiles p ON p.user_id = a.user_id
    WHERE ${conditions.join(' AND ')}
    ORDER BY a.applied_at DESC, a.id DESC
  `).all(...params);
  return res.json({ job, applications });
});

// Candidate review stays scoped to the posting and application, never a user/resume ID.
function requireOwnedApplication(req, res, next) {
  const jobId = parseId(req, res);
  if (jobId === null) return undefined;
  const raw = req.params.applicationId;
  const applicationId = Number(raw);
  if (!/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(applicationId)) {
    return res.status(400).json({ error: 'Invalid application ID.' });
  }
  if (!findOwnedJob(jobId, req.user.id)) return notFound(res);
  const application = getDb().prepare(
    'SELECT id, user_id, resume_id FROM applications WHERE id = ? AND job_id = ?'
  ).get(applicationId, jobId);
  if (!application) return res.status(404).json({ error: 'Application not found.' });
  req.application = application;
  res.set('Cache-Control', 'private, no-store');
  return next();
}

function submittedResume(application) {
  // Do not fall back to the candidate's newest resume or any other uploaded file.
  return getDb().prepare('SELECT * FROM resumes WHERE id = ? AND user_id = ?')
    .get(application.resume_id, application.user_id);
}

router.get('/:id/applications/:applicationId/candidate', requireOwnedApplication, (req, res) => {
  const profile = getDb().prepare(`
    SELECT full_name AS fullName, headline, location, bio, skills, linkedin_url AS linkedinUrl
    FROM profiles WHERE user_id = ?
  `).get(req.application.user_id);
  if (!profile) return res.status(404).json({ error: 'Candidate profile not found.' });
  try {
    const skills = JSON.parse(profile.skills || '[]');
    profile.skills = Array.isArray(skills) ? skills.filter(skill => typeof skill === 'string') : [];
  } catch { profile.skills = []; }
  const resume = submittedResume(req.application);
  return res.json({
    candidate: profile,
    resume: resume ? {
      id: resume.id, originalName: resume.original_name,
      fileType: resume.file_type, uploadedAt: resume.uploaded_at
    } : null,
  });
});

for (const action of ['view', 'download']) {
  router.get(`/:id/applications/:applicationId/resume/${action}`, requireOwnedApplication, (req, res) => {
    const resume = submittedResume(req.application);
    if (!resume) return res.status(404).json({ error: 'No submitted resume is available for this application.' });
    return sendResume(res, resume, { download: action === 'download' });
  });
}

// The shared AI helper words its errors for resume feedback; say the right thing here.
const SUMMARY_FAILURE_MESSAGES = {
  502: 'The applicant summary could not be generated. Please try again.',
  503: 'AI applicant summaries are temporarily unavailable. Please try again in a minute.',
  504: 'The applicant summary took too long. Please try again.',
};

// POST /api/recruiter/jobs/:id/applications/:applicationId/ai-summary
// On-demand AI summary and advisory 1-10 rating of the submitted resume against this
// posting. Only the posting owner can request it. Nothing is stored or changed.
router.post('/:id/applications/:applicationId/ai-summary', requireOwnedApplication, async (req, res, next) => {
  const job = findOwnedJob(Number(req.params.id), req.user.id);
  const resume = submittedResume(req.application);
  if (!resume) return res.status(404).json({ error: 'No submitted resume is available for this application.' });
  const filePath = path.join(uploadDirectory, resume.stored_name);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Resume file not found.' });
  const profile = getDb().prepare('SELECT full_name FROM profiles WHERE user_id = ?').get(req.application.user_id);

  let release;
  try {
    release = applicantSummaryGuard.acquire(req.user.id);
    const text = await extractResumeText(filePath, resume.file_type);
    const report = await applicantSummary.summarizeApplicant(text, job, { candidateName: profile?.full_name });
    return res.json({ summary: report });
  } catch (error) {
    if (error instanceof RateLimitError) {
      res.set('Retry-After', String(error.retryAfterSeconds));
      return res.status(429).json({ error: error.message, retryAfterSeconds: error.retryAfterSeconds });
    }
    if (error instanceof ResumeTextError) return res.status(422).json({ error: error.message });
    if (error instanceof FeedbackError) {
      return res.status(error.status).json({ error: SUMMARY_FAILURE_MESSAGES[error.status] || error.message });
    }
    return next(error);
  } finally {
    if (release) release();
  }
});

router.patch('/:id/applications/:applicationId', (req, res) => {
  const id = parseId(req, res);
  if (id === null) return undefined;
  const raw = req.params.applicationId;
  const applicationId = Number(raw);
  if (!/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(applicationId)) {
    return res.status(400).json({ error: 'Invalid application ID.' });
  }
  if (!findOwnedJob(id, req.user.id)) return notFound(res);
  const current = findApplication(id, applicationId);
  if (!current) {
    return res.status(404).json({ error: 'Application not found.' });
  }
  const status = req.body?.status;
  if (!APPLICATION_STATUSES.includes(status)) {
    return res.status(400).json({ error: 'Choose a valid application status.' });
  }

  const db = getDb();

  db.transaction(() => {
    // Task 19.3 - Record only actual status changes.
    if (current.status !== status) {

      db.prepare(`
      UPDATE applications
      SET status = ?
      WHERE id = ? AND job_id = ?
    `).run(status, applicationId, id);

      // Record the new status in the application history.
      db.prepare(`
      INSERT INTO application_status_history (
        application_id,
        status
      )
      VALUES (?, ?)
    `).run(applicationId, status);

      // Task 16.3 - Notify the applicant.
      notifyStatusChange(applicationId, current.status, status);
    }
  })();
  return res.json({
    message: 'Application status updated.',
    application: findApplication(id, applicationId),
  });
});

// PATCH /api/recruiter/jobs/:id — update any subset of the editable fields,
// including `status` to show or hide the posting.
router.patch('/:id', (req, res) => {
  const id = parseId(req, res);
  if (id === null) return undefined;

  const { errors, values } = validateJobInput(req.body, { partial: true });
  if (Object.keys(errors).length) return res.status(400).json({ errors });
  if (!Object.keys(values).length) {
    return res.status(400).json({ error: 'Provide at least one field to update.' });
  }

  const db = getDb();
  if (!findOwnedJob(id, req.user.id)) return notFound(res);

  // Column names come from validateJobInput's fixed whitelist, never from user input.
  const columns = Object.keys(values);
  db.prepare(`UPDATE jobs SET ${columns.map(c => `${c} = ?`).join(', ')} WHERE id = ? AND recruiter_id = ?`)
    .run(...columns.map(c => values[c]), id, req.user.id);

  return res.json({ message: 'Job posting updated.', job: findOwnedJob(id, req.user.id) });
});

// POST /api/recruiter/jobs/:id/close and /reopen — toggle public visibility.
function setStatus(status, message) {
  return (req, res) => {
    const id = parseId(req, res);
    if (id === null) return undefined;
    const result = getDb()
      .prepare('UPDATE jobs SET status = ? WHERE id = ? AND recruiter_id = ?')
      .run(status, id, req.user.id);
    if (result.changes === 0) return notFound(res);
    return res.json({ message, job: findOwnedJob(id, req.user.id) });
  };
}
router.post('/:id/close', setStatus('closed', 'Job posting closed.'));
router.post('/:id/reopen', setStatus('open', 'Job posting reopened.'));

// DELETE /api/recruiter/jobs/:id — only for postings nobody has applied to,
// because deleting a job would cascade-delete candidates' applications.
router.delete('/:id', (req, res) => {
  const id = parseId(req, res);
  if (id === null) return undefined;
  const job = findOwnedJob(id, req.user.id);
  if (!job) return notFound(res);
  if (job.applicationCount > 0) {
    return res.status(409).json({
      error: 'This posting has applications and cannot be deleted. Close it instead.',
    });
  }
  getDb().prepare('DELETE FROM jobs WHERE id = ? AND recruiter_id = ?').run(id, req.user.id);
  return res.status(204).end();
});

module.exports = router;
