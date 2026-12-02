import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import RecommendationCard from '../components/RecommendationCard';
import { getUser } from '../auth';
import { getRecommendations, listResumes } from '../recommendationsApi';
import { readConsent, saveConsent } from '../recommendationConsent';
import useSavedJobs from '../useSavedJobs';

const REQUEST_TIMEOUT_MS = 100000;
const DEFAULT_COOLDOWN_SECONDS = 30;
// Errors that a second attempt may fix.
const RETRYABLE_STATUSES = [0, 500, 502, 503, 504];

// Progress text so a long wait does not look like a frozen page.
function loadingMessage(seconds) {
  if (seconds < 8) return 'Reading your profile and resume…';
  if (seconds < 25) return 'Comparing your background with open jobs…';
  return 'Still working. Recommendations can take up to a minute.';
}

// Placeholder cards shown while waiting; hidden from screen readers.
function LoadingSkeleton() {
  return (
    <ul className="job-list recommendation-list" aria-hidden="true">
      {[0, 1, 2].map(index => (
        <li key={index}>
          <div className="card recommendation-skeleton">
            <span className="skeleton-line skeleton-title" />
            <span className="skeleton-line skeleton-short" />
            <span className="skeleton-line" />
            <span className="skeleton-line" />
          </div>
        </li>
      ))}
    </ul>
  );
}

// US-17 / Tasks 17.4 and 17.5 - Jobs the AI suggests for the signed-in job seeker.
// Recommendations are requested on demand, only after the job seeker agrees to share their
// data with Google Gemini, and are kept in memory only: never saved, gone when the page closes.
export default function RecommendedJobs() {
  const navigate = useNavigate();
  const saved = useSavedJobs();
  const userId = getUser()?.id;
  const controller = useRef(null);
  const cancelled = useRef(false);

  const [consent, setConsent] = useState(() => readConsent(userId));
  const [resumes, setResumes] = useState([]);
  const [resumesLoading, setResumesLoading] = useState(saved.canSave);
  const [resumesFailed, setResumesFailed] = useState(false);
  const [resumeId, setResumeId] = useState(''); // '' = latest resume
  const [loading, setLoading] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState(null); // { message, status, retryable }
  const [notice, setNotice] = useState('');
  const [result, setResult] = useState(null);

  // Load the resumes so the job seeker can choose one. Failing here is not fatal:
  // the page says so and the server falls back to the latest resume.
  const loadResumes = useCallback(signal => (
    listResumes({ signal })
      .then(items => { if (!signal.aborted) { setResumes(items); setResumesFailed(false); } })
      .catch(() => { if (!signal.aborted) setResumesFailed(true); })
      .finally(() => { if (!signal.aborted) setResumesLoading(false); })
  ), []);

  useEffect(() => {
    if (!saved.canSave) return undefined;
    const pending = new AbortController();
    loadResumes(pending.signal);
    return () => pending.abort();
  }, [saved.canSave, loadResumes]);

  // Cancel an unfinished request when leaving the page.
  useEffect(() => () => {
    const pending = controller.current;
    controller.current = null;
    pending?.abort();
  }, []);

  // Seconds spent waiting, for the progress message.
  useEffect(() => {
    if (!loading) { setElapsed(0); return undefined; }
    const timer = setInterval(() => setElapsed(seconds => seconds + 1), 1000);
    return () => clearInterval(timer);
  }, [loading]);

  // Countdown after the server asks the job seeker to slow down.
  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setTimeout(() => setCooldown(seconds => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const chosenResume = resumes.find(resume => String(resume.id) === resumeId) || resumes[0] || null;

  function chooseResume(event) {
    setResumeId(event.target.value);
    setResult(null);
    setError(null);
    setNotice('');
  }

  function changeConsent(event) {
    const agreed = event.target.checked;
    setConsent(agreed);
    saveConsent(userId, agreed);
    if (!agreed) { setResult(null); setError(null); setNotice(''); }
  }

  function cancel() {
    cancelled.current = true;
    controller.current?.abort();
  }

  function handleFailure(err) {
    if (err.status === 401) { navigate('/login'); return; }

    setResult(null);
    if (err.name === 'AbortError') {
      setError({ message: 'Finding recommendations took too long. Please try again.', status: 504, retryable: true });
      return;
    }
    if (err.status === 429) {
      setCooldown(err.retryAfterSeconds > 0 ? Math.ceil(err.retryAfterSeconds) : DEFAULT_COOLDOWN_SECONDS);
      setError({ message: err.message, status: 429, retryable: false });
      return;
    }
    if (err.status === 404 && resumeId) {
      // The chosen resume was deleted: fall back to the latest and refresh the list.
      setResumeId('');
      loadResumes(new AbortController().signal);
      setError({
        message: 'That resume is no longer available, so your latest resume will be used. Please try again.',
        status: 404, retryable: true,
      });
      return;
    }
    const message = err.status
      ? err.message || 'Unable to find recommendations. Please try again.'
      : 'We could not reach CareerConnect. Check your connection and try again.';
    setError({ message, status: err.status || 0, retryable: RETRYABLE_STATUSES.includes(err.status || 0) });
  }

  async function findJobs() {
    if (loading || !consent || cooldown > 0) return;
    const pending = new AbortController();
    controller.current = pending;
    cancelled.current = false;
    const timeout = setTimeout(() => pending.abort(), REQUEST_TIMEOUT_MS);
    setLoading(true);
    setError(null);
    setNotice('');
    setResult(null);

    try {
      const data = await getRecommendations({ resumeId, signal: pending.signal });
      if (controller.current !== pending) return;
      setResult(data);
    } catch (err) {
      if (controller.current !== pending) return; // left the page
      if (err.name === 'AbortError' && cancelled.current) {
        setNotice('Request cancelled. Nothing was saved.');
        return;
      }
      handleFailure(err);
    } finally {
      clearTimeout(timeout);
      if (controller.current === pending) setLoading(false);
    }
  }

  if (!saved.canSave) {
    return (
      <div className="page">
        <div className="page-header">
          <h1>Recommended Jobs</h1>
        </div>
        <div className="card empty-state">
          <h2>Recommendations are for job seekers</h2>
          <p>Sign in with a job seeker account to get job recommendations.</p>
          <Link to="/login" className="button primary">Sign in</Link>
        </div>
      </div>
    );
  }

  const recommendations = result?.recommendations || [];
  const buttonLabel = loading
    ? 'Finding jobs…'
    : cooldown > 0
      ? `Try again in ${cooldown}s`
      : result ? 'Refresh recommendations' : 'Find recommended jobs';

  return (
    <div className="page">
      <div className="page-header">
        <h1>Recommended Jobs</h1>
        <p>Open jobs that fit your skills and experience, with an explanation for each.</p>
      </div>

      <section className="card recommendation-controls" aria-label="Find recommendations">
        {resumesLoading ? (
          <p role="status">Loading your resumes…</p>
        ) : resumesFailed ? (
          <p>We could not load your resumes. Recommendations will use your latest resume.</p>
        ) : resumes.length === 0 ? (
          <p>
            You have not uploaded a resume yet. Recommendations will use the skills in your profile;
            for better results, <Link to="/resumes">upload a resume</Link>.
          </p>
        ) : resumes.length === 1 ? (
          <p>Using your resume <strong>{chosenResume.original_name}</strong>.</p>
        ) : (
          <div className="form-group">
            <label htmlFor="recommendation-resume">Resume to use</label>
            <select id="recommendation-resume" value={resumeId} onChange={chooseResume} disabled={loading}>
              <option value="">Latest upload ({resumes[0].original_name})</option>
              {resumes.map(resume => (
                <option key={resume.id} value={resume.id}>{resume.original_name}</option>
              ))}
            </select>
          </div>
        )}

        <div className="recommendation-consent">
          <input
            id="recommendation-consent"
            type="checkbox"
            checked={consent}
            onChange={changeConsent}
            disabled={loading}
          />
          <label htmlFor="recommendation-consent">
            I agree to send my resume text, profile skills and the open job postings to Google Gemini
            to get recommendations.
          </label>
        </div>
        <p className="field-help">
          Before sending, email addresses, phone numbers, links and your full name are removed. Other
          details in your resume, such as your address, are not, so edit your resume first if you
          do not want them shared. Google may use free-tier input to improve its models. Recommendations
          are AI guidance, not a hiring prediction. They are not saved: they only appear on this page
          and disappear when you leave it. Your choice is remembered on this device; untick the box to
          withdraw it.
        </p>

        <div className="recommendation-buttons">
          <button type="button" className="button primary" onClick={findJobs} disabled={loading || !consent || cooldown > 0}>
            {buttonLabel}
          </button>
          {loading && (
            <button type="button" className="button secondary" onClick={cancel}>Cancel</button>
          )}
        </div>
        {!consent && <p className="field-help">Tick the box above to turn on recommendations.</p>}
      </section>

      {loading && (
        <>
          <p role="status" className="recommendation-progress">{loadingMessage(elapsed)}</p>
          <LoadingSkeleton />
        </>
      )}

      {notice && <p role="status" className="field-help">{notice}</p>}

      {error && (
        <div className="banner error" role="alert">
          <p>{error.message}</p>
          {error.status === 422 && (
            <p>
              <Link to="/resumes">Upload a resume</Link> or <Link to="/profile">add skills to your profile</Link>.
            </p>
          )}
          {error.retryable && consent && (
            <button type="button" className="button secondary" onClick={findJobs} disabled={loading}>Try again</button>
          )}
        </div>
      )}

      {saved.error && <div className="banner error" role="alert">{saved.error}</div>}

      {result && (
        <section aria-label="Recommended jobs" className="recommendation-results">
          {result.summary && <p className="recommendation-summary">{result.summary}</p>}

          {recommendations.length === 0 ? (
            <div className="card empty-state">
              <h2>No recommendations right now</h2>
              <p>We could not find open jobs that fit yet. Check back when new jobs are posted.</p>
              <Link to="/jobs" className="button primary">Browse Jobs</Link>
            </div>
          ) : (
            <ul className="job-list recommendation-list">
              {recommendations.map(recommendation => (
                <li key={recommendation.job.id}>
                  <RecommendationCard
                    recommendation={recommendation}
                    saved={saved.isSaved(recommendation.job.id)}
                    savePending={saved.isPending(recommendation.job.id)}
                    onToggleSave={saved.toggleSave}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
