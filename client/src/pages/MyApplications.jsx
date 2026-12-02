
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import ApplicationHistory from '../components/ApplicationHistory';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';

export default function MyApplications() {
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Task 19.6 - Track the expanded application history.
  const [expandedApplicationId, setExpandedApplicationId] = useState(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  function toggleHistory(applicationId) {
    setExpandedApplicationId(previous =>
      previous === applicationId ? null : applicationId
    );
  }

  useEffect(() => {
    const controller = new AbortController();
    const token = localStorage.getItem('token');

    async function loadApplications() {
      if (!token) {
        setError('Please sign in to view your applications.');
        setLoading(false);
        return;
      }

      try {
        const response = await fetch(`${API_URL}/api/applications`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
          signal: controller.signal,
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || 'Unable to load applications.');
        }

        if (!controller.signal.aborted) {
          setApplications(data.applications || []);
        }
      } catch (err) {
        if (!controller.signal.aborted) setError(err.message);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    loadApplications();
    return () => controller.abort();
  }, []);


  const statuses = [
    'Applied',
    'Under Review',
    'Interview',
    'Offered',
    'Rejected'
  ];

  const countStatus = status =>
    applications.filter(item => item.status === status).length;

  const summary = [
    {
      label: 'Total applications',
      count: applications.length,
      icon: '▤',
      color: 'blue'
    },
    {
      label: 'Currently under review',
      count: countStatus('Under Review'),
      icon: '◷',
      color: 'amber'
    },
    {
      label: 'Interview stage',
      count: countStatus('Interview'),
      icon: '▦',
      color: 'purple'
    },
    {
      label: 'Offers received',
      count: countStatus('Offered'),
      icon: '✓',
      color: 'green'
    }
  ];

  const filteredApplications = applications.filter(application => {
    const keyword = search.trim().toLowerCase();

    const matchesSearch = [
      application.title,
      application.company,
      application.location,
      application.type
    ].some(value =>
      String(value || '').toLowerCase().includes(keyword)
    );

    const matchesStatus =
      !statusFilter || application.status === statusFilter;

    return matchesSearch && matchesStatus;
  });

  function clearFilters() {
    setSearch('');
    setStatusFilter('');
  }

  function formatAppliedDate(value) {
    if (!value) return 'Unknown';

    const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)
      ? value.replace(' ', 'T') + 'Z'
      : value;

    const date = new Date(normalized);

    return Number.isNaN(date.getTime())
      ? value
      : date.toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      });
  }

  return (
    <div className="page applications-page">

      <header className="tracking-page-header">
        <h1>My Applications</h1>
        <p>Track the status of your submitted job applications.</p>
      </header>

      {loading ? (
        <div className="card tracking-empty-state">
          <p role="status">Loading applications...</p>
        </div>
      ) : error ? (
        <div className="banner error" role="alert">
          {error}
        </div>
      ) : (
        <>
          {/* Application overview */}
          <section
            className="application-overview-grid"
            aria-label="Application overview"
          >
            {summary.map(item => (
              <article
                className="application-overview-card"
                key={item.label}
              >
                <div className="application-overview-heading">
                  <span>{item.label}</span>

                  <span
                    className={`overview-icon ${item.color}`}
                    aria-hidden="true"
                  >
                    {item.icon}
                  </span>
                </div>

                <strong>{item.count}</strong>
              </article>
            ))}
          </section>

          {applications.length === 0 ? (
            <div className="card empty-state tracking-empty-state">
              <h2>No applications yet</h2>

              <p>
                Browse available jobs and submit your first application.
              </p>

              <Link to="/jobs" className="button primary">
                Browse Jobs
              </Link>
            </div>
          ) : (
            <>
              {/* Search and filtering */}
              <div className="application-list-heading">
                <h2>Application history</h2>

                <span aria-live="polite">
                  {filteredApplications.length}{' '}
                  {filteredApplications.length === 1
                    ? 'application'
                    : 'applications'}
                </span>
              </div>

              <div className="application-filters">

                <div className="application-search-field">
                  <label htmlFor="application-search">
                    Search applications
                  </label>

                  <input
                    id="application-search"
                    type="search"
                    placeholder="Search by job title or company..."
                    value={search}
                    onChange={event => setSearch(event.target.value)}
                  />
                </div>

                <div className="application-status-field">
                  <label htmlFor="application-status-filter">
                    Filter by status
                  </label>

                  <select
                    id="application-status-filter"
                    value={statusFilter}
                    onChange={event => setStatusFilter(event.target.value)}
                  >
                    <option value="">All statuses</option>

                    {statuses.map(status => (
                      <option key={status} value={status}>
                        {status}
                      </option>
                    ))}
                  </select>
                </div>

              </div>

              {filteredApplications.length === 0 ? (
                <div className="card empty-state tracking-empty-state">
                  <h2>No matching applications</h2>

                  <p>Try changing your search or status filter.</p>

                  <button
                    className="button secondary"
                    type="button"
                    onClick={clearFilters}
                  >
                    Clear Filters
                  </button>
                </div>
              ) : (
                <div className="job-list modern-application-list">

                  {filteredApplications.map(application => (
                    <article
                      className="card modern-application-card"
                      key={application.id}
                    >

                      <div className="application-card-header">

                        <div
                          className="job-company-avatar"
                          aria-hidden="true"
                        >
                          {application.company
                            ?.trim()
                            .charAt(0)
                            .toUpperCase() || '?'}
                        </div>

                        <div className="application-card-identity">
                          <h2>{application.title}</h2>
                          <p>{application.company}</p>
                        </div>

                        <span
                          className="application-status-badge"
                          data-status={application.status}
                        >
                          {application.status}
                        </span>

                      </div>

                      <div className="application-card-meta">

                        <p className="job-meta">
                          {[application.location, application.type]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>

                        <p>
                          <strong>Applied:</strong>{' '}
                          {formatAppliedDate(application.appliedAt)}
                        </p>

                      </div>

                      <div className="application-actions">

                        <button
                          type="button"
                          className="button secondary"
                          onClick={() => toggleHistory(application.id)}
                          aria-expanded={
                            expandedApplicationId === application.id
                          }
                        >
                          {expandedApplicationId === application.id
                            ? 'Hide History'
                            : 'View History'}
                        </button>

                        <Link
                          to={`/jobs/${application.jobId}`}
                          className="button primary"
                        >
                          View Job
                        </Link>

                      </div>

                      {expandedApplicationId === application.id && (
                        <ApplicationHistory
                          applicationId={application.id}
                        />
                      )}

                    </article>
                  ))}

                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
