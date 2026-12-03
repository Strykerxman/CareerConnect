
import React from 'react';
import { Link } from 'react-router-dom';
import SaveJobButton from './SaveJobButton';

function JobCard({
  job,
  saved = false,
  savePending = false,
  onToggleSave
}) {
  const metadata = [job.location, job.type]
    .filter(Boolean)
    .join(' · ');

  const companyInitial =
    job.company?.trim().charAt(0).toUpperCase() || '?';

  return (
    <article className="card job-summary modern-job-card">

      {/* Company identity */}
      <div className="job-card-header">
        <div
          className="job-company-avatar"
          aria-hidden="true"
        >
          {companyInitial}
        </div>

        <div className="job-card-heading">
          <h2>{job.title}</h2>
          <p className="job-company-name">
            {job.company}
          </p>
        </div>
      </div>

      {/* Job information */}
      {metadata && (
        <div className="job-card-information">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect
              x="3"
              y="7"
              width="18"
              height="14"
              rx="2"
            />
            <path d="M8 7V4h8v3" />
            <path d="M3 13h18" />
          </svg>

          <p className="job-meta">{metadata}</p>
        </div>
      )}

      {/* Job category */}
      {job.category && (
        <div className="job-card-tags">
          <span className="job-category-tag">
            {job.category}
          </span>
        </div>
      )}

      {/* Actions */}
      <div className="job-actions job-card-footer">

        {onToggleSave && (
          <SaveJobButton
            saved={saved}
            pending={savePending}
            onToggle={() => onToggleSave(job)}
          />
        )}

        <Link
          to={`/jobs/${job.id}`}
          state={{ job }}
          className="button primary job-card-details"
        >
          View Details

          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M5 12h14" />
            <path d="m12 5 7 7-7 7" />
          </svg>
        </Link>

      </div>
    </article>
  );
}

export default JobCard;
