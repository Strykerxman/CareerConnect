import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { makeToken } from './makeToken';

// Task 17.6 - Recommended Jobs inside the real app: access rules, navigation and the full journey.

vi.mock('../pages/Login', () => ({ default: () => <h1>Sign in page</h1> }));
vi.mock('../pages/Profile', () => ({ default: () => <h1>Profile page</h1> }));
// Stand-in for the job page: this file only checks that the card's link gets there.
vi.mock('../pages/JobDetails', () => ({ default: () => { const { useParams } = require('react-router-dom'); return <h1>Job page {useParams().id}</h1>; } }));

const reply = (status, body) => ({ ok: status < 400, status, json: async () => body });
const RECOMMENDATIONS = {
  summary: 'Your React experience fits an open role.',
  resume: { id: 1, originalName: 'cv.pdf' },
  recommendations: [{
    job: { id: 7, title: 'Frontend Developer', company: 'Acme', location: 'Montreal', type: 'Full-time', application_deadline: null },
    fit: 'strong', fitAdjusted: false,
    explanation: 'Strong match for Frontend Developer at Acme.',
    reasons: ['Built React dashboards.'], matchedSkills: ['React'], gaps: [],
  }],
};

function signIn(role, expSecondsFromNow = 3600) {
  localStorage.setItem('token', makeToken(expSecondsFromNow));
  localStorage.setItem('user', JSON.stringify({ id: 1, email: 'a@example.com', role }));
}

function mockApi() {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, options = {}) => {
    const { pathname } = new URL(url);
    const method = options.method || 'GET';
    if (pathname === '/api/resume') return reply(200, { resumes: [{ id: 1, original_name: 'cv.pdf' }] });
    if (pathname === '/api/saved-jobs') return reply(200, { savedJobs: [] });
    if (pathname === '/api/recommendations' && method === 'POST') return reply(200, RECOMMENDATIONS);
    return reply(200, {});
  });
}
const callsTo = (spy, prefix) => spy.mock.calls.filter(([url]) => new URL(url).pathname.startsWith(prefix));
const renderApp = path => render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});
function openNavigationGroup(label) {
  const navigation = screen.getByRole('navigation', {
    name: 'Main navigation'
  });

  const trigger = within(navigation).getByText(label, {
    selector: 'summary',
    exact: true
  });

  if (!trigger.closest('details').open) {
    fireEvent.click(trigger);
  }

  return within(navigation);
}

async function openRecommendedJobsLink() {
  const navigation = openNavigationGroup('Jobs');

  return navigation.findByRole('link', {
    name: 'Recommended Jobs',
    exact: true
  });
}

describe('Recommended Jobs route access', () => {
  it('sends a signed-out visitor to sign in without calling the API', async () => {
    const spy = mockApi();
    renderApp('/recommended-jobs');
    expect(await screen.findByRole('heading', { name: 'Sign in page' })).toBeInTheDocument();
    expect(callsTo(spy, '/api/recommendations')).toHaveLength(0);
    expect(callsTo(spy, '/api/resume')).toHaveLength(0);
  });

  it('sends a visitor with an expired session to sign in and clears it', async () => {
    signIn('job_seeker', -60);
    const spy = mockApi();
    renderApp('/recommended-jobs');
    expect(await screen.findByRole('heading', { name: 'Sign in page' })).toBeInTheDocument();
    expect(localStorage.getItem('token')).toBeNull();
    expect(callsTo(spy, '/api/recommendations')).toHaveLength(0);
  });

  it('keeps a recruiter out without calling the API', async () => {
    signIn('recruiter');
    const spy = mockApi();
    renderApp('/recommended-jobs');
    expect(await screen.findByRole('heading', { name: 'Profile page' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Recommended Jobs' })).not.toBeInTheDocument();
    expect(callsTo(spy, '/api/recommendations')).toHaveLength(0);
    expect(callsTo(spy, '/api/resume')).toHaveLength(0);
  });

  it('opens the page for a job seeker', async () => {
    signIn('job_seeker');
    mockApi();
    renderApp('/recommended-jobs');
    expect(await screen.findByRole('heading', { level: 1, name: 'Recommended Jobs' })).toBeInTheDocument();
  });
});

describe('Recommended Jobs navigation link', () => {
  it('is shown to job seekers, marks the current page, and points to the page', async () => {
    signIn('job_seeker');
    mockApi();
    renderApp('/recommended-jobs');

    const link = await openRecommendedJobsLink();

    expect(link).toHaveAttribute('href', '/recommended-jobs');
    expect(link).toHaveAttribute('aria-current', 'page');
  });

  it('is not the current page elsewhere', async () => {
    signIn('job_seeker');
    mockApi();
    renderApp('/saved-jobs');

    const link = await openRecommendedJobsLink();

    expect(link).not.toHaveAttribute('aria-current');
  });

  it('is not shown to recruiters', async () => {
    signIn('recruiter');
    mockApi();
    renderApp('/saved-jobs');

    await screen.findByRole('link', { name: 'Dashboard' });

    const navigation = screen.getByRole('navigation', {
      name: 'Main navigation'
    });

    expect(
      navigation.querySelector('a[href="/recommended-jobs"]')
    ).not.toBeInTheDocument();
  });
});

describe('Recommended Jobs journey', () => {
  it('goes from the navigation bar to a recommendation and its job page', async () => {
    signIn('job_seeker');
    const spy = mockApi();
    renderApp('/saved-jobs');

    fireEvent.click(await openRecommendedJobsLink());
    const button = await screen.findByRole('button', { name: 'Find recommended jobs' });
    expect(button).toBeDisabled();                       // nothing is sent before the job seeker agrees
    fireEvent.click(screen.getByRole('checkbox', { name: /I agree to send my resume text/ }));
    fireEvent.click(button);

    expect(await screen.findByText('Your React experience fits an open role.')).toBeInTheDocument();
    const [, options] = callsTo(spy, '/api/recommendations')[0];
    expect(options.headers.Authorization).toBe(`Bearer ${localStorage.getItem('token')}`);
    expect(JSON.parse(options.body)).toEqual({ consent: true });

    const card = screen.getByRole('article');
    fireEvent.click(within(card).getByRole('link', { name: 'View Details' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Job page 7' })).toBeInTheDocument();
    expect(screen.queryByText('Your React experience fits an open role.')).not.toBeInTheDocument();
  });

  it('leaves no recommendations behind after logging out', async () => {
    signIn('job_seeker');
    localStorage.setItem('careerconnect.recommendationConsent.1', 'yes');
    const spy = mockApi();
    renderApp('/recommended-jobs');
    fireEvent.click(await screen.findByRole('button', { name: 'Find recommended jobs' }));
    await screen.findByText('Frontend Developer');

    const navigation = openNavigationGroup('Profile');

    fireEvent.click(
      navigation.getByRole('button', { name: 'Log Out' })
    );
    expect(await screen.findByRole('heading', { name: 'Sign in page' })).toBeInTheDocument();
    expect(screen.queryByText('Frontend Developer')).not.toBeInTheDocument();
    expect(localStorage.getItem('token')).toBeNull();
    expect(localStorage.getItem('user')).toBeNull();
    // Only the yes/no consent value remains, and no recommendation content.
    expect(Object.keys(localStorage)).toEqual(['careerconnect.recommendationConsent.1']);
    expect(localStorage.getItem('careerconnect.recommendationConsent.1')).toBe('yes');
    await waitFor(() => expect(callsTo(spy, '/api/recommendations')).toHaveLength(1));
  });
});
