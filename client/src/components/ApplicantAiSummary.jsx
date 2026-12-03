import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getApplicantSummary } from '../recruiterJobsApi';

function ratingLabel(rating) {
  if (rating >= 9) return 'Excellent fit';
  if (rating >= 7) return 'Strong fit';
  if (rating >= 5) return 'Partial fit';
  if (rating >= 3) return 'Weak fit';
  return 'Poor fit';
}

function ratingTone(rating) {
  if (rating >= 7) return 'high';
  if (rating >= 5) return 'mid';
  return 'low';
}

export default function ApplicantAiSummary({ jobId, applicationId }) {
  const navigate = useNavigate();
  const controller = useRef(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [report, setReport] = useState(null);

  useEffect(() => () => controller.current?.abort(), []);

  async function generate() {
    if (loading) return;
    controller.current?.abort();
    const pending = new AbortController();
    controller.current = pending;
    const timeout = setTimeout(() => pending.abort(), 100000);
    setLoading(true);
    setError('');
    try {
      const data = await getApplicantSummary(jobId, applicationId, { signal: pending.signal });
      if (pending.signal.aborted) return;
      if (!data?.summary) throw new Error('Unable to summarize this applicant.');
      setReport(data.summary);
    } catch (err) {
      if (controller.current !== pending) return;
      if (err.status === 401) { navigate('/login', { replace: true }); return; }
      setError(err.name === 'AbortError'
        ? 'The summary took too long. Please try again.'
        : err.message || 'Unable to summarize this applicant. Please try again.');
    } finally {
      clearTimeout(timeout);
      if (controller.current === pending) setLoading(false);
    }
  }

  return (
    <section className="resume-match applicant-ai" aria-label="AI applicant summary">
      <span className="resume-match-eyebrow">AI RECRUITER TOOLS</span>
      <h3>Applicant summary</h3>
      <p className="field-help">
        Summarizes the submitted resume against this posting and rates the fit out of 10. Resume text and job details
        are sent to Google Gemini with contact details and the applicant's name removed. The summary is advisory,
        is not saved, and is not shown to the applicant.
      </p>
      <button type="button" className="button secondary resume-match-button" onClick={generate} disabled={loading}>
        {loading ? 'Summarizing…' : report ? 'Generate again' : 'Generate AI summary'}
      </button>
      {loading && <p role="status" className="field-help">Reading the resume and comparing it with the posting. This may take a minute.</p>}
      {error && <p className="banner error" role="alert">{error}</p>}

      {report && (
        <div className="resume-match-report" role="region" aria-label="Applicant summary report">
          <p className="applicant-ai-summary">{report.summary}</p>

          <div className="applicant-ai-columns">
            <div className="resume-match-group match-matched">
              <h4>Strengths</h4>
              {report.strengths.length ? (
                <ul>
                  {report.strengths.map((item, index) => (
                    <li key={index}>
                      <p><strong>{item.point}</strong></p>
                      <blockquote><span>From the resume</span>{item.evidence}</blockquote>
                    </li>
                  ))}
                </ul>
              ) : <p className="field-help">No clear job-relevant strengths were found.</p>}
            </div>
            <div className="resume-match-group match-missing">
              <h4>Gaps to explore</h4>
              {report.gaps.length ? (
                <ul>
                  {report.gaps.map((item, index) => (
                    <li key={index}>
                      <p><strong>{item.requirement}</strong></p>
                      <p>{item.note}</p>
                    </li>
                  ))}
                </ul>
              ) : <p className="field-help">No notable gaps against the posting.</p>}
            </div>
          </div>

          {report.insights.length > 0 && (
            <div className="resume-match-group">
              <h4>Insights</h4>
              <ul className="applicant-ai-list">
                {report.insights.map((item, index) => <li key={index}>{item}</li>)}
              </ul>
            </div>
          )}

          {report.interviewQuestions.length > 0 && (
            <div className="resume-match-group">
              <h4>Suggested interview questions</h4>
              <ol className="applicant-ai-list">
                {report.interviewQuestions.map((item, index) => <li key={index}>{item}</li>)}
              </ol>
            </div>
          )}

          <div className={`applicant-ai-rating rating-${ratingTone(report.rating)}`}>
            <div className="applicant-ai-score" role="img" aria-label={`Rated ${report.rating} out of 10`}>
              <strong>{report.rating}</strong><span>/10</span>
            </div>
            <div>
              <span className="resume-match-eyebrow">CANDIDATE RATING</span>
              <h4>{ratingLabel(report.rating)}</h4>
              <p>{report.ratingReason}</p>
              <p className="field-help">
                AI guidance based only on the resume's evidence for this posting. Review the full application before
                making any decision.
              </p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
