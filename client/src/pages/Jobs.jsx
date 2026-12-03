import { canonicalizeLocation } from '../data/locationNormalization';
import { normalizeLocation } from '../data/locations';
import React, { useEffect, useState } from 'react';
import JobCard from '../components/JobCard';
import useSavedJobs from '../useSavedJobs';
import { request } from '../apiClient';
import LocationAutocomplete from '../components/LocationAutocomplete';
import { getDeadlineStatus } from '../utils/deadlines';

const deadlineOptions = {
  '': 'All deadlines',
  soon: 'Closing soon',
  past: 'Past deadline',
  none: 'No deadline',
};

function matchesDeadline(deadline, filter, now) {
  if (!filter) return true;
  if (filter === 'none') return deadline == null || deadline === '';
  const status = getDeadlineStatus(deadline, now)?.type;
  if (filter === 'soon') return status === 'today' || status === 'soon';
  return filter === 'past' && status === 'expired';
}

function Jobs() {
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  const [search, setSearch] = useState('');
  const [selectedLocation, setSelectedLocation] = useState('');
  const [locationQuery, setLocationQuery] = useState('');
  const [selectedType, setSelectedType] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedDeadline, setSelectedDeadline] = useState('');
  const saved = useSavedJobs();


  useEffect(() => {
    const controller = new AbortController();

    async function loadJobs() {
      setLoading(true);
      setError('');
      setJobs([]);

      try {
        const data = await request('/api/jobs', {
          auth: false,
          signal: controller.signal,
          errorMessage: 'Jobs request failed.'
        });

        if (
          !Array.isArray(data?.jobs) ||
          !data.jobs.every(
            job =>
              job &&
              Number.isInteger(job.id) &&
              typeof job.title === 'string' &&
              typeof job.company === 'string' &&
              (job.location == null ||
                typeof job.location === 'string') &&
              (job.type == null ||
                typeof job.type === 'string')
          )
        ) {
          throw new Error('Invalid jobs response.');
        }

        if (!controller.signal.aborted) {
          setJobs(data.jobs);
        }

      } catch {
        if (!controller.signal.aborted) {
          setError('Unable to load jobs. Please try again.');
        }

      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadJobs();

    return () => controller.abort();
  }, [attempt]);


  // Generate dropdown options from available jobs.
  const locations = [
    ...new Set(jobs
      .map(job => canonicalizeLocation(job.location))
      .filter(Boolean)),
  ].sort();

  const types = [
    ...new Set(jobs.map(job => job.type).filter(Boolean)),
  ].sort();

  const categories = [
    ...new Set(jobs.map(job => job.category).filter(Boolean)),
  ].sort();

  // Apply keyword and dropdown filters together.
  const searchValue = search.trim().toLowerCase();
  const now = new Date();

  const filteredJobs = jobs.filter(job => {
    const matchesSearch =
      !searchValue ||
      [
        job.title,
        job.company,
        job.description,
        job.requirements,
        job.location,
        job.type,
        job.category,
      ].some(value =>
        String(value || '').toLowerCase().includes(searchValue)
      ) ||
      (
        normalizeLocation(search).length > 0 &&
        (
          normalizeLocation(
            canonicalizeLocation(job.location)
          ).includes(normalizeLocation(search)) ||
          canonicalizeLocation(search) ===
          canonicalizeLocation(job.location)
        )
      );

    const matchesLocation =
      !selectedLocation ||
      canonicalizeLocation(job.location) === selectedLocation;

    const matchesType =
      !selectedType || job.type === selectedType;

    const matchesCategory =
      !selectedCategory || job.category === selectedCategory;

    return (
      matchesSearch &&
      matchesLocation &&
      matchesType &&
      matchesCategory &&
      matchesDeadline(job.application_deadline, selectedDeadline, now)
    );
  });

  const hasActiveFilters =
    search.trim() !== '' ||
    selectedLocation !== '' ||
    selectedType !== '' ||
    selectedCategory !== '' ||
    selectedDeadline !== '';

  function resetFilters() {
    setSearch('');
    setSelectedLocation('');
    setLocationQuery('');
    setSelectedType('');
    setSelectedCategory('');
    setSelectedDeadline('');
  }


  return (
    <div className="page jobs-page">

      {/* Search banner */}
      <header className="jobs-hero">
        <span className="jobs-hero-eyebrow">
          EXPLORE YOUR NEXT CAREER MOVE
        </span>

        <h1>Jobs</h1>

        <h2>Find your next opportunity.</h2>

        <p>
          Discover available jobs that match your skills
          and ambitions.
        </p>

        {!loading && !error && (
          <div className="jobs-search-box">
            <label htmlFor="job-search">Search jobs</label>

            <div className="jobs-search-input">
              <svg
                width="21"
                height="21"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m16 16 5 5" />
              </svg>

              <input
                id="job-search"
                type="search"
                placeholder="Search jobs by keyword..."
                value={search}
                onChange={event => setSearch(event.target.value)}
              />
            </div>
          </div>
        )}
      </header>

      {saved.error && (
        <div className="banner error" role="alert">
          {saved.error}
        </div>
      )}

      <div
        className={`jobs-browser ${loading || error ? 'jobs-browser-single' : ''
          }`}
      >

        {/* Filter sidebar */}
        {!loading && !error && (
          <aside
            className="jobs-filter-panel"
            aria-label="Job filters"
          >

            <div className="jobs-filter-fields">

              {/* Location */}
              <div className="jobs-filter-field">
                <label htmlFor="location-filter">
                  Location
                </label>

                <LocationAutocomplete
                  id="location-filter"
                  value={locationQuery}
                  selectedValue={selectedLocation}
                  availableLocations={locations}
                  placeholder="Search locations..."
                  onChange={value => {
                    setLocationQuery(value);
                    setSelectedLocation('');
                  }}
                  onSelect={location => {
                    setLocationQuery(location);
                    setSelectedLocation(location);
                  }}
                />
              </div>

              {/* Job Type */}
              <div className="jobs-filter-field">
                <label htmlFor="type-filter">
                  Job Type
                </label>

                <select
                  id="type-filter"
                  value={selectedType}
                  onChange={event =>
                    setSelectedType(event.target.value)
                  }
                >
                  <option value="">All job types</option>

                  {types.map(type => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </div>

              {/* Category */}
              <div className="jobs-filter-field">
                <label htmlFor="category-filter">
                  Category
                </label>

                <select
                  id="category-filter"
                  value={selectedCategory}
                  onChange={event =>
                    setSelectedCategory(event.target.value)
                  }
                >
                  <option value="">All categories</option>

                  {categories.map(category => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>
              </div>

              <div className="jobs-filter-field">
                <label htmlFor="deadline-filter">Deadline</label>
                <select
                  id="deadline-filter"
                  value={selectedDeadline}
                  onChange={event => setSelectedDeadline(event.target.value)}
                >
                  {Object.entries(deadlineOptions).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </div>

            </div>


            <div className="jobs-filter-footer">
              <p>
                Narrow your search to find relevant
                opportunities.
              </p>
            </div>
          </aside>
        )}

        {/* Job results */}
        <section
          className="jobs-results"
          aria-label="Available opportunities"
          aria-busy={loading}
        >

          {!loading && !error && (
            <div className="jobs-results-header">
              <h2>Available jobs</h2>

              <span
                className="jobs-result-count"
                aria-live="polite"
              >
                {filteredJobs.length}{' '}
                {filteredJobs.length === 1
                  ? 'job found'
                  : 'jobs found'}
              </span>
            </div>
          )}

          {/* Active filters */}
          {!loading && !error && hasActiveFilters && (
            <div className="active-filters">
              <div className="active-filters-list">
                <span className="active-filters-label">
                  Active filters:
                </span>

                {search.trim() && (
                  <span className="filter-chip">
                    Search: {search.trim()}
                  </span>
                )}

                {selectedLocation && (
                  <span className="filter-chip">
                    Location: {selectedLocation}
                  </span>
                )}

                {selectedType && (
                  <span className="filter-chip">
                    Type: {selectedType}
                  </span>
                )}

                {selectedCategory && (
                  <span className="filter-chip">
                    Category: {selectedCategory}
                  </span>
                )}
                {selectedDeadline && (
                  <span className="filter-chip">
                    Deadline: {deadlineOptions[selectedDeadline]}
                  </span>
                )}
              </div>

              <button
                type="button"
                className="button secondary"
                onClick={resetFilters}
              >
                Reset Filters
              </button>
            </div>
          )}

          {/* Loading, error and empty states */}
          {loading ? (
            <div className="card jobs-loading-state">
              <div
                className="jobs-spinner"
                aria-hidden="true"
              />

              <p role="status">Loading jobs...</p>
            </div>
          ) : error ? (
            <div className="card jobs-error-state">
              <h2>Something went wrong</h2>

              <p role="alert">{error}</p>

              <button
                className="button secondary"
                type="button"
                onClick={() => setAttempt(value => value + 1)}
              >
                Try again
              </button>
            </div>
          ) : jobs.length === 0 ? (
            <div className="card empty-state jobs-empty-state">
              <h2>No jobs available yet</h2>

              <p>Check back later for new opportunities.</p>
            </div>
          ) : filteredJobs.length === 0 ? (
            <div className="card empty-state jobs-empty-state">
              <h2>No jobs found</h2>

              <p>No jobs match your current filters.</p>

              <button
                type="button"
                className="button secondary"
                onClick={resetFilters}
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <ul className="job-list">
              {filteredJobs.map(job => (
                <li key={job.id}>
                  <JobCard
                    job={job}
                    saved={saved.isSaved(job.id)}
                    savePending={saved.isPending(job.id)}
                    onToggleSave={
                      saved.canSave
                        ? saved.toggleSave
                        : undefined
                    }
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

export default Jobs;
