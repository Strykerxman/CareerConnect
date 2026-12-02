const path = require('path');
const fs = require('fs');
const { getDb } = require('./db');
const { uploadDirectory } = require('./resumeFiles');
const { extractResumeText, ResumeTextError } = require('./resumeText');

// Raised when the inputs cannot be gathered. `status` is the HTTP status for the client.
class RecommendationInputError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Skills are stored as JSON text; a damaged value becomes an empty list.
function parseSkills(raw) {
  try {
    const skills = JSON.parse(raw || '[]');
    return Array.isArray(skills) ? skills.filter(skill => typeof skill === 'string') : [];
  } catch {
    return [];
  }
}

// The job seeker's own profile. Contact details (phone, LinkedIn) are left out
// because the recommendation step does not need them.
function getProfile(db, userId) {
  const row = db.prepare(`
    SELECT full_name, headline, location, bio, skills
    FROM profiles
    WHERE user_id = ?
  `).get(userId);

  if (!row) throw new RecommendationInputError(404, 'Profile not found.');

  return {
    fullName: row.full_name,
    headline: row.headline || '',
    location: row.location || '',
    bio: row.bio || '',
    skills: parseSkills(row.skills),
  };
}

// The chosen resume, or the most recent upload when none is chosen.
// Returns null when the job seeker has not uploaded a resume yet.
async function getResume(db, userId, resumeId) {
  const row = resumeId === undefined
    ? db.prepare('SELECT * FROM resumes WHERE user_id = ? ORDER BY uploaded_at DESC, id DESC LIMIT 1').get(userId)
    : db.prepare('SELECT * FROM resumes WHERE id = ? AND user_id = ?').get(resumeId, userId);

  if (!row) {
    if (resumeId !== undefined) throw new RecommendationInputError(404, 'Resume not found.');
    return null;
  }

  const filePath = path.join(uploadDirectory, row.stored_name);
  if (!fs.existsSync(filePath)) {
    throw new RecommendationInputError(404, 'Resume file not found.');
  }

  try {
    const text = await extractResumeText(filePath, row.file_type);
    return { id: row.id, originalName: row.original_name, text };
  } catch (error) {
    if (error instanceof ResumeTextError) throw new RecommendationInputError(422, error.message);
    throw error;
  }
}

// Postings the job seeker could still apply to: open, deadline not passed,
// and not already applied for. Newest first.
function getAvailableJobs(db, userId) {
  return db.prepare(`
    SELECT
      j.id,
      j.title,
      j.company,
      j.location,
      j.type,
      j.category,
      j.description,
      j.requirements,
      j.application_deadline,
      j.created_at
    FROM jobs j
    WHERE j.status = 'open'
      AND (j.application_deadline IS NULL OR j.application_deadline >= date('now'))
      AND NOT EXISTS (
        SELECT 1 FROM applications a WHERE a.job_id = j.id AND a.user_id = ?
      )
    ORDER BY j.created_at DESC, j.id DESC
  `).all(userId);
}

// Task 17.1 — Gather everything the recommendation step needs for one job seeker.
// Everything is only read, never changed.
async function gatherRecommendationInputs(userId, { resumeId } = {}) {
  const db = getDb();
  const profile = getProfile(db, userId);
  const resume = await getResume(db, userId, resumeId);
  const jobs = getAvailableJobs(db, userId);
  return { profile, resume, jobs };
}

module.exports = { gatherRecommendationInputs, RecommendationInputError };
