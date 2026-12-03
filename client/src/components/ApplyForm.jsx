import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import ResumeJobMatch from './ResumeJobMatch';
import { request } from '../apiClient';
import { getToken, getUser } from '../auth';


export default function ApplyForm({ jobId }) {
  const [resumes, setResumes] = useState([]);
  const [resumeId, setResumeId] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [applied, setApplied] = useState(false);

  const token = getToken();
  const user = getUser();
  const isRecruiter = user?.role === 'recruiter';

  useEffect(() => {
    if (!token || isRecruiter) {
      setLoading(false);
      return;
    }

    const controller = new AbortController();

    async function loadResumes() {
      try {
        setLoading(true);

        const data = await request('/api/resume', {
          signal: controller.signal,
          errorMessage: 'Unable to load resumes.'
        });

        if (!controller.signal.aborted) {
          const list = data?.resumes || [];

          setResumes(list);

          // Automatically select the primary resume.
          const primary = list.find(
            resume => resume.is_primary
          );

          setResumeId(
            String(primary?.id || list[0]?.id || '')
          );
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

    loadResumes();

    return () => controller.abort();
  }, [token, isRecruiter]);



  async function handleApply(event) {
    event.preventDefault();

    if (
      !getToken() ||
      isRecruiter ||
      !resumeId ||
      submitting ||
      applied
    ) {
      return;
    }

    setSubmitting(true);
    setError('');
    setMessage('');

    try {
      await request('/api/applications', {
        method: 'POST',
        body: {
          jobId: Number(jobId),
          resumeId: Number(resumeId)
        },
        errorMessage: 'Application failed.'
      });

      setApplied(true);
      setMessage('Application submitted successfully!');

    } catch (err) {
      setError(err.message);

    } finally {
      setSubmitting(false);
    }
  }


  if (!token) {
    return (
      <section className="card application-form">
        <h2>Apply for this job</h2>
        <p className="application-form-intro">
          Select a resume to submit your application.
        </p>
        <p>Please sign in to submit your application.</p>
        <Link to="/login" className="button primary">Sign in</Link>
      </section>
    );
  }


  if (isRecruiter) {
    return null;
  }

  return (
    <section className="card application-form">
      <h2>Apply for this job</h2>

      {error && <div className="banner error" role="alert">{error}</div>}
      {message && <div className="banner success" role="status">{message}</div>}

      {loading ? (
        <p>Loading your resumes...</p>
      ) : applied ? (
        <Link to="/applications" className="button secondary">
          View My Applications
        </Link>
      ) : resumes.length === 0 ? (
        <p>
          You need to upload a resume before applying.{' '}
          <Link to="/resumes">Upload a resume</Link>
        </p>
      ) : (
        <>
          <form
            className="job-application-fields"
            onSubmit={handleApply}
          >            <label htmlFor="application-resume">Choose your resume</label>

            <select
              id="application-resume"
              value={resumeId}
              onChange={event => setResumeId(event.target.value)}
              required
            >
              {resumes.map(resume => (
                <option key={resume.id} value={resume.id}>
                  {resume.original_name}
                  {resume.is_primary ? ' (Primary)' : ''}
                </option>
              ))}
            </select>

            <div className="job-application-actions">              <button
              type="submit"
              className="button primary job-apply-button"
              disabled={submitting || !resumeId}
            >
              {submitting ? 'Submitting...' : 'Apply Now'}
            </button>
            </div>
          </form>
          <ResumeJobMatch key={`${jobId}-${resumeId}`} jobId={jobId} resumeId={resumeId}
            resumeName={resumes.find(resume => String(resume.id) === resumeId)?.original_name || 'your resume'} />
        </>
      )}
    </section>
  );
}