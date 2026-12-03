
import { request } from './apiClient';

// Preserve compatibility with existing imports and tests.
export { ApiError, request } from './apiClient';

const base = '/api/recruiter/jobs';

export const listMyJobs = ({
  filters = {},
  ...options
} = {}) => {
  const query = new URLSearchParams(filters).toString();

  return request(
    `${base}${query ? `?${query}` : ''}`,
    options
  );
};

export const getMyJob = (id, options) =>
  request(`${base}/${id}`, options);

export const createJob = payload =>
  request(base, {
    method: 'POST',
    body: payload
  });

export const updateJob = (id, payload) =>
  request(`${base}/${id}`, {
    method: 'PATCH',
    body: payload
  });

export const closeJob = id =>
  request(`${base}/${id}/close`, {
    method: 'POST'
  });

export const reopenJob = id =>
  request(`${base}/${id}/reopen`, {
    method: 'POST'
  });

export const deleteJob = id =>
  request(`${base}/${id}`, {
    method: 'DELETE'
  });

// Retrieve the recruiter's saved company name.
export async function getCompanyName(options) {
  const data = await request('/api/profile', options);

  return (data?.profile?.company_name || '').trim();
}

// Retrieve applicants for a specific job.
export const listApplicants = (
  id,
  { filters = {}, ...options } = {}
) => {
  const query = new URLSearchParams(filters).toString();

  return request(
    `${base}/${id}/applications${query ? `?${query}` : ''}`,
    options
  );
};

// Update an application's status.
export const updateApplicationStatus = (
  jobId,
  applicationId,
  status,
  options = {}
) =>
  request(
    `${base}/${jobId}/applications/${applicationId}`,
    {
      ...options,
      method: 'PATCH',
      body: { status }
    }
  );

// Retrieve candidate review information.
export const getCandidateReview = (
  jobId,
  applicationId,
  options
) =>
  request(
    `${base}/${jobId}/applications/${applicationId}/candidate`,
    options
  );

// Retrieve a submitted resume.
export const getSubmittedResume = (
  jobId,
  applicationId,
  action,
  options = {}
) =>
  request(
    `${base}/${jobId}/applications/${applicationId}/resume/${action}`,
    {
      ...options,
      responseType: 'response'
    }
  );

// Generate an AI summary and advisory rating of an applicant's submitted resume.
export const getApplicantSummary = (
  jobId,
  applicationId,
  options = {}
) =>
  request(
    `${base}/${jobId}/applications/${applicationId}/ai-summary`,
    {
      ...options,
      method: 'POST'
    }
  );
