import { ApiError, request } from './recruiterJobsApi';

// Tasks 17.4 / 17.5 - Calls for the Recommended Jobs page.

const FITS = ['strong', 'good', 'stretch'];
const UNEXPECTED = 'We received an unexpected response. Please try again.';

// The job seeker's uploaded resumes, newest first.
export async function listResumes(options) {
  const data = await request('/api/resume', options);
  return Array.isArray(data?.resumes) ? data.resumes : [];
}

const isText = value => typeof value === 'string';
const textList = value => (Array.isArray(value) ? value.filter(item => isText(item) && item.trim()) : []);

// Check what the server sent before showing it. Entries that are not usable are skipped,
// and a response with nothing usable is an error rather than a blank page.
export function normalizeRecommendations(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.recommendations)) {
    throw new ApiError(UNEXPECTED, { status: 502 });
  }

  const seen = new Set();
  const recommendations = [];
  for (const item of data.recommendations) {
    const job = item?.job;
    if (
      !job || !Number.isInteger(job.id) || !isText(job.title) || !isText(job.company) ||
      !FITS.includes(item.fit) || !isText(item.explanation) || seen.has(job.id)
    ) continue;
    seen.add(job.id);
    recommendations.push({
      job: {
        id: job.id,
        title: job.title,
        company: job.company,
        location: isText(job.location) ? job.location : '',
        type: isText(job.type) ? job.type : '',
        application_deadline: isText(job.application_deadline) ? job.application_deadline : null,
      },
      fit: item.fit,
      explanation: item.explanation,
      matchedSkills: textList(item.matchedSkills),
      gaps: textList(item.gaps),
    });
  }

  if (data.recommendations.length > 0 && recommendations.length === 0) {
    throw new ApiError(UNEXPECTED, { status: 502 });
  }
  return {
    summary: isText(data.summary) ? data.summary : '',
    recommendations,
    resumeName: isText(data.resume?.originalName) ? data.resume.originalName : '',
  };
}

// Private, on-demand recommendations. `consent: true` confirms the job seeker agreed to
// share their data with Google Gemini. Without a resumeId the server uses the latest resume.
export async function getRecommendations({ resumeId, signal } = {}) {
  const data = await request('/api/recommendations', {
    method: 'POST',
    body: { consent: true, ...(resumeId ? { resumeId: Number(resumeId) } : {}) },
    signal,
  });
  return normalizeRecommendations(data);
}
