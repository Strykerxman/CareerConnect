import React from 'react';
import { Link } from 'react-router-dom';
import SaveJobButton from './SaveJobButton';
import { getDeadlineStatus } from '../utils/deadlines';

const FIT_LABELS = {
  strong: 'Strong match',
  good: 'Good match',
  stretch: 'Stretch',
};

// Task 17.4 - One recommended job with the server's matching explanation.
// Pass `onToggleSave` to show the Save button.
export default function RecommendationCard({ recommendation, saved = false, savePending = false, onToggleSave }) {
  const { job, fit, explanation, matchedSkills = [], gaps = [] } = recommendation;
  const metadata = [job.location, job.type].filter(Boolean).join(' · ');
  const deadline = getDeadlineStatus(job.application_deadline);

  return (
    <article className="card recommendation-card">
      <div className="recommendation-heading">
        <div>
          <h2>{job.title}</h2>
          <p className="recommendation-company">{job.company}</p>
        </div>
        <span className={`fit-badge fit-${fit}`}>{FIT_LABELS[fit] || fit}</span>
      </div>

      {(metadata || deadline) && (
        <p className="job-meta">
          {metadata}
          {metadata && deadline ? ' · ' : ''}
          {deadline && <span className={`deadline-badge deadline-${deadline.type}`}>{deadline.label}</span>}
        </p>
      )}

      <p className="recommendation-explanation">{explanation}</p>

      {matchedSkills.length > 0 && (
        <div className="recommendation-skills">
          <h3>Skills that match</h3>
          <ul aria-label="Matching skills">
            {matchedSkills.map(skill => <li key={skill}>{skill}</li>)}
          </ul>
        </div>
      )}

      {gaps.length > 0 && (
        <details className="recommendation-gaps">
          <summary>Where to build up <span>({gaps.length})</span></summary>
          <ul>
            {gaps.map(gap => <li key={gap}>{gap}</li>)}
          </ul>
        </details>
      )}

      <div className="job-actions">
        <Link to={`/jobs/${job.id}`} className="button secondary">View Details</Link>
        {onToggleSave && (
          <SaveJobButton saved={saved} pending={savePending} onToggle={() => onToggleSave(job)} />
        )}
      </div>
    </article>
  );
}
