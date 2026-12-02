import PageHeader from '../components/PageHeader';

import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getDeadlineStatus } from '../utils/deadlines';
import { request } from '../apiClient';
import { getSeekerToken } from '../auth';



function Reminders() {
  const [token] = useState(getSeekerToken);
  const [reminders, setReminders] = useState([]);
  const [loading, setLoading] = useState(Boolean(token));
  const [error, setError] = useState('');


  useEffect(() => {
    if (!token) return;

    const controller = new AbortController();

    async function loadReminders() {
      try {
        const data = await request('/api/reminders', {
          signal: controller.signal,
          errorMessage: 'Unable to load reminders.'
        });

        if (!Array.isArray(data?.reminders)) {
          throw new Error('Invalid reminders response.');
        }

        if (!controller.signal.aborted) {
          setReminders(data.reminders);
        }

      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err.message);
        }

      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadReminders();

    return () => controller.abort();
  }, [token]);

  return (
    <div className="page reminders-page">
      <PageHeader
  title={"Deadline Reminders"}
  description={"Keep track of applications closing soon."}
/>
      {token && !loading && !error && reminders.length > 0 && (
        <div className="reminder-information-banner">
          <strong>Upcoming deadlines</strong>
          <p>
            Saved jobs closing within the next three days.
          </p>
        </div>
      )}

      {!token ? (
        <div className="card empty-state">
          <h2>Sign in as a job seeker</h2>
          <p>Sign in to view your application deadlines.</p>
          <Link to="/login" className="button primary">
            Sign in
          </Link>
        </div>
      ) : loading ? (
        <p role="status">Loading reminders...</p>
      ) : error ? (
        <div className="banner error" role="alert">
          {error}
        </div>
      ) : reminders.length === 0 ? (
        <div className="card empty-state">
          <h2>No upcoming deadlines.</h2>
          <p>
            You have no saved jobs with deadlines in the next three days.
          </p>
        </div>
      ) : (
        <ul className="job-list">
          {reminders.map(job => {
            // Task 13.4: Calculate deadline status once
            const deadlineStatus = getDeadlineStatus(
              job.application_deadline
            );

            // Format the deadline for display
            const formattedDeadline = deadlineStatus
              ? new Date(
                `${job.application_deadline}T00:00:00Z`
              ).toLocaleDateString('en-US', {
                timeZone: 'UTC',
                year: 'numeric',
                month: 'long',
                day: 'numeric',
              })
              : null;

            return (
              <li key={job.jobId}>

                <div className="card modern-reminder-card">

                  <div className="reminder-card-header">

                    <div className="job-company-avatar" aria-hidden="true">
                      {job.company?.trim().charAt(0).toUpperCase() || '?'}
                    </div>

                    <div className="reminder-card-identity">
                      <h2>{job.title}</h2>
                      <p>{job.company}</p>
                    </div>

                  </div>


                  {/* Display the application deadline */}
                  {formattedDeadline && (
                    <p>
                      <strong>Application deadline: </strong>
                      <time dateTime={job.application_deadline}>
                        {formattedDeadline}
                      </time>
                    </p>
                  )}

                  {/* Task 13.4: Deadline indicator */}
                  {deadlineStatus && (
                    <div className="reminder-deadline-status">
                      <span
                        className={`deadline-badge deadline-${deadlineStatus.type}`}
                      >
                        {deadlineStatus.label}
                      </span>
                    </div>
                  )}

                  {/* Link to the job details page */}
                  <Link
                    to={`/jobs/${job.jobId}`}
                    className="button secondary"
                  >
                    View job
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default Reminders;
