const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { requireRole } = require('../middleware/requireRole');
const { gatherRecommendationInputs, RecommendationInputError } = require('../recommendationInputs');
const jobRecommendations = require('../jobRecommendations');
const { FeedbackError } = require('../resumeFeedback');
const { recommendationGuard, RateLimitError } = require('../aiRequestGuard');

const router = express.Router();

const CONSENT_MESSAGE =
  'Confirm that you agree to share your resume and profile with Google Gemini to get recommendations.';

// The shared AI helper words its errors for resume feedback. Say the right thing here,
// and never pass on technical details from the AI service.
const AI_FAILURE_MESSAGES = {
  502: 'Job recommendations could not be generated. Please try again.',
  503: 'Job recommendations are temporarily unavailable. Please try again in a minute.',
  504: 'Finding recommendations took too long. Please try again.',
};

function clientMessage(error) {
  return (error instanceof FeedbackError && AI_FAILURE_MESSAGES[error.status]) || error.message;
}

// Task 17.3 / 17.5 - POST /api/recommendations
// Private, on-demand job recommendations for the signed-in job seeker.
// Body: { consent: true, resumeId? }. `consent` must be true: it confirms the job seeker
// agreed to send their resume and profile to Google Gemini. `resumeId` picks a specific
// resume (default: the latest). Nothing is stored and nothing is changed.
router.post('/', requireAuth, requireRole('job_seeker', 'Only job seekers can get job recommendations.'), async (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');

  const { resumeId, consent } = req.body || {};
  if (resumeId !== undefined && (!Number.isSafeInteger(resumeId) || resumeId < 1)) {
    return res.status(400).json({ error: 'Choose a valid resume.' });
  }
  // Checked before any personal data is read.
  if (consent !== true) {
    return res.status(400).json({ error: CONSENT_MESSAGE });
  }

  let release;
  try {
    const inputs = await gatherRecommendationInputs(req.user.id, { resumeId });
    release = recommendationGuard.acquire(req.user.id);
    const result = await jobRecommendations.recommendJobs(inputs);
    return res.json({
      ...result,
      resume: inputs.resume ? { id: inputs.resume.id, originalName: inputs.resume.originalName } : null,
    });
  } catch (error) {
    if (error instanceof RateLimitError) {
      res.set('Retry-After', String(error.retryAfterSeconds));
      return res.status(429).json({ error: error.message, retryAfterSeconds: error.retryAfterSeconds });
    }
    if (error instanceof RecommendationInputError || error instanceof FeedbackError) {
      return res.status(error.status).json({ error: clientMessage(error) });
    }
    return next(error);
  } finally {
    if (release) release();
  }
});

module.exports = router;
