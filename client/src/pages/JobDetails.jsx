
import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import ApplyForm from '../components/ApplyForm.jsx';
import SaveJobButton from '../components/SaveJobButton.jsx';
import useSavedJobs from '../useSavedJobs';
import { getDeadlineStatus } from '../utils/deadlines';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';

function JobDetails() {
  const { id } = useParams();

  const [job, setJob] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const saved = useSavedJobs();

  // Always fetch the latest job information from the API
  useEffect(() => {
    const controller = new AbortController();

    async function loadJob() {
      setLoading(true);
      setError('');
      setJob(null);

      try {
        const response = await fetch(`${API_URL}/api/jobs/${id}`, {
          signal: controller.signal,
        });

        if (response.status === 404) {
          return;
        }

        if (!response.ok) {
          throw new Error('Request failed');
        }

        const data = await response.json();

        if (!data.job || String(data.job.id) !== id) {
          throw new Error('Invalid job response');
        }

        if (!controller.signal.aborted) {
          setJob(data.job);
        }
      } catch {
        if (!controller.signal.aborted) {
          setError('Unable to load job details.');
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadJob();

    return () => controller.abort();
  }, [id]);

  if (loading) {
    return (
      <main className="page">
        <p role="status">Loading job details...</p>
      </main>
    );
  }

  if (error) {
    return (
      <main className="page">
        <div className="banner error" role="alert">
          {error}
        </div>

        <Link to="/jobs" className="button secondary">
          Back to Jobs
        </Link>
      </main>
    );
  }

  if (!job) {
    return (
      <main className="page">
        <div className="card empty-state">
          <h2>Job not found</h2>

          <Link to="/jobs" className="button secondary">
            Back to Jobs
          </Link>
        </div>
      </main>
    );
  }

  // Job information displayed below the company name
  const metadata = [job.location, job.type, job.category]
    .filter(Boolean)
    .join(' · ');

  // Task 13.4 - Calculate the deadline status
  const deadlineStatus = getDeadlineStatus(job.application_deadline);

  // Format the application deadline, if valid
  const formattedDeadline = deadlineStatus
    ? new Date(`${job.application_deadline}T00:00:00Z`)
      .toLocaleDateString('en-US', {
        timeZone: 'UTC',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : null;


  return (
    <div className="page job-details-page">

      <Link to="/jobs" className="job-details-back">
        ← Back to Jobs
      </Link>

      {/* Job overview */}
      <div className="card job-details job-details-hero">

        <div className="job-details-identity">
          <div
            className="job-details-avatar"
            aria-hidden="true"
          >
            {job.company?.trim().charAt(0).toUpperCase() || '?'}
          </div>

          <div className="job-details-title">
            <h1>{job.title}</h1>

            <p className="job-details-company">
              {job.company}
            </p>

            {metadata && (
              <p className="job-meta">{metadata}</p>
            )}
          </div>
        </div>

        <div className="job-details-toolbar">

          <div className="job-details-deadline">

            {formattedDeadline && (
              <p className="job-meta">
                <strong>Application deadline: </strong>
                <time dateTime={job.application_deadline}>
                  {formattedDeadline}
                </time>
              </p>
            )}

            {deadlineStatus && (
              <span
                className={
                  `deadline-badge deadline-${deadlineStatus.type}`
                }
              >
                {deadlineStatus.label}
              </span>
            )}
          </div>

          {saved.canSave && (
            <div className="job-actions">
              <SaveJobButton
                saved={saved.isSaved(job.id)}
                pending={
                  saved.loading || saved.isPending(job.id)
                }
                onToggle={() => saved.toggleSave(job)}
              />
            </div>
          )}

        </div>

        {saved.error && (
          <div className="banner error" role="alert">
            {saved.error}
          </div>
        )}

      </div>

      {/* Main content */}
      <div className="job-details-layout">

        <div className="job-details-content">

          <section className="card job-details-section">
            <h2>Job Description</h2>

            <p>
              {job.description || 'No description provided.'}
            </p>
          </section>

          <section className="card job-details-section">
            <h2>Requirements</h2>

            <p>
              {job.requirements || 'No requirements provided.'}
            </p>
          </section>

        </div>

        {/* Application and AI comparison */}
        <ApplyForm key={job.id} jobId={job.id} />

      </div>

    </div>
  );
}

export default JobDetails;

