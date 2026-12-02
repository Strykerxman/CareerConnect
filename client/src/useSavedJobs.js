
import { useEffect, useState } from 'react';
import { getSeekerToken } from './auth';
import { request } from './apiClient';

// US-09 - Manage saved jobs.
// RF-01.8 - Use centralized API and authentication utilities.

export default function useSavedJobs() {
  const [token] = useState(getSeekerToken);
  const [savedJobs, setSavedJobs] = useState([]);
  const [loading, setLoading] = useState(Boolean(token));
  const [error, setError] = useState('');
  const [pendingIds, setPendingIds] = useState([]);

  useEffect(() => {
    if (!token) return;

    const controller = new AbortController();

    async function loadSavedJobs() {
      try {
        const data = await request('/api/saved-jobs', {
          signal: controller.signal,
          errorMessage: 'Unable to load saved jobs.'
        });

        if (!controller.signal.aborted) {
          setSavedJobs(data?.savedJobs || []);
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

    loadSavedJobs();

    return () => controller.abort();
  }, [token]);

  const isSaved = jobId =>
    savedJobs.some(job => job.id === jobId);

  const isPending = jobId =>
    pendingIds.includes(jobId);

  async function toggleSave(job) {
    if (!token || isPending(job.id)) return;

    const wasSaved = isSaved(job.id);

    setPendingIds(ids => [...ids, job.id]);
    setError('');

    try {
      try {
        await request(`/api/saved-jobs/${job.id}`, {
          method: wasSaved ? 'DELETE' : 'POST',
          errorMessage: 'Unable to update saved jobs.'
        });
      } catch (err) {
        // An already removed job can be treated as unsaved.
        if (!(wasSaved && err.status === 404)) {
          throw err;
        }
      }

      setSavedJobs(jobs =>
        wasSaved
          ? jobs.filter(item => item.id !== job.id)
          : [
              job,
              ...jobs.filter(item => item.id !== job.id)
            ]
      );

    } catch (err) {
      setError(err.message);

    } finally {
      setPendingIds(ids =>
        ids.filter(id => id !== job.id)
      );
    }
  }

  return {
    canSave: Boolean(token),
    savedJobs,
    loading,
    error,
    isSaved,
    isPending,
    toggleSave
  };
}
