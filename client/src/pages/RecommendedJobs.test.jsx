import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import RecommendedJobs from './RecommendedJobs';
import { makeToken } from '../test/makeToken';
import { readConsent } from '../recommendationConsent';

// Task 17.4 - Recommended Jobs interface tests

const TOKEN = makeToken(3600);
const CONSENT_KEY = 'careerconnect.recommendationConsent.1';

const resumeList = [
  { id: 2, original_name: 'new-resume.pdf' },
  { id: 1, original_name: 'old-resume.pdf' },
];

const recommendations = {
  summary: 'Your React experience fits several open roles.',
  resume: { id: 2, originalName: 'new-resume.pdf' },
  recommendations: [
    {
      job: { id: 7, title: 'Frontend Developer', company: 'Acme', location: 'Montreal', type: 'Full-time', application_deadline: null },
      fit: 'strong', fitAdjusted: false,
      explanation: 'Strong match for Frontend Developer at Acme. Your React skill matches what this posting asks for.',
      reasons: ['Built React dashboards.'], matchedSkills: ['React'], gaps: ['Docker experience'],
    },
    {
      job: { id: 9, title: 'Data Analyst', company: 'Globex', location: 'Laval', type: 'Contract', application_deadline: null },
      fit: 'stretch', fitAdjusted: true,
      explanation: 'Stretch opportunity for Data Analyst at Globex.',
      reasons: ['Some SQL study.'], matchedSkills: [], gaps: [],
    },
  ],
};

// Answers each API call by method and path.
function mockApi({ resumes = resumeList, recommend, resumesFail = false, savedJobsStatus = 200 } = {}) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, options = {}) => {
    const path = String(url).replace(/^https?:\/\/[^/]+/, '');
    const method = options.method || 'GET';
    const reply = (status, body) => ({ ok: status < 400, status, json: async () => body });
    if (path === '/api/resume') return resumesFail ? reply(500, { error: 'Unable to load resumes.' }) : reply(200, { resumes });
    if (path === '/api/saved-jobs' && savedJobsStatus !== 200) return reply(savedJobsStatus, { error: 'Unable to load saved jobs.' });
    if (path === '/api/saved-jobs') return reply(200, { savedJobs: [] });
    if (path.startsWith('/api/saved-jobs/') && method === 'POST') return reply(201, {});
    if (path === '/api/recommendations') return recommend ? recommend(options) : reply(200, recommendations);
    throw new Error(`Unexpected request: ${method} ${path}`);
  });
}

// A request that stays open until the page aborts it.
const untilAborted = options => new Promise((resolve, reject) => {
  options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
});
const failure = (status, body) => () => ({ ok: false, status, json: async () => body });
const tick = ms => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

const calls = (fetchMock, path) => fetchMock.mock.calls.filter(([url]) => String(url).endsWith(path));

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/recommended-jobs']}>
      <Routes>
        <Route path="/recommended-jobs" element={<RecommendedJobs />} />
        <Route path="/login" element={<p>Login page</p>} />
        <Route path="/jobs/:id" element={<p>Job details page</p>} />
      </Routes>
    </MemoryRouter>
  );
}

describe('Recommended Jobs page', () => {
  beforeEach(() => {
    localStorage.setItem('token', TOKEN);
    localStorage.setItem('user', JSON.stringify({ id: 1, role: 'job_seeker' }));
    localStorage.setItem(CONSENT_KEY, 'yes');
  });
  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('waits for the job seeker before calling the AI service', async () => {
    const fetchMock = mockApi();
    renderPage();
    expect(await screen.findByRole('button', { name: 'Find recommended jobs' })).toBeEnabled();
    expect(screen.getByLabelText(/I agree to send my resume text/)).toBeChecked();
    expect(screen.getByText(/full name are removed/)).toBeInTheDocument();
    expect(calls(fetchMock, '/api/recommendations')).toHaveLength(0);
  });

  it('shows recommendations with fit labels, explanations, skills and gaps', async () => {
    const fetchMock = mockApi();
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Find recommended jobs' }));

    expect(await screen.findByText('Your React experience fits several open roles.')).toBeInTheDocument();
    const cards = screen.getAllByRole('article');
    expect(cards).toHaveLength(2);

    const first = within(cards[0]);
    expect(first.getByRole('heading', { name: 'Frontend Developer' })).toBeInTheDocument();
    expect(first.getByText('Strong match', { selector: '.fit-badge' })).toBeInTheDocument();
    expect(first.getByText(/Your React skill matches/)).toBeInTheDocument();
    expect(first.getByText('Montreal · Full-time')).toBeInTheDocument();
    expect(first.getByRole('list', { name: 'Matching skills' })).toHaveTextContent('React');
    expect(first.getByText('Docker experience')).toBeInTheDocument();
    expect(first.getByRole('link', { name: 'View Details' })).toHaveAttribute('href', '/jobs/7');

    const second = within(cards[1]);
    expect(second.getByText('Stretch', { selector: '.fit-badge' })).toBeInTheDocument();
    expect(second.queryByText('Skills that match')).not.toBeInTheDocument();
    expect(second.queryByText(/Where to build up/)).not.toBeInTheDocument();

    const [, options] = calls(fetchMock, '/api/recommendations')[0];
    expect(options.method).toBe('POST');
    expect(JSON.parse(options.body)).toEqual({ consent: true });
    expect(options.headers.Authorization).toBe(`Bearer ${TOKEN}`);
  });

  it('lets the job seeker choose which resume to use', async () => {
    const fetchMock = mockApi();
    renderPage();
    const select = await screen.findByLabelText('Resume to use');
    expect(within(select).getByRole('option', { name: 'Latest upload (new-resume.pdf)' })).toBeInTheDocument();
    await userEvent.selectOptions(select, 'old-resume.pdf');
    fireEvent.click(screen.getByRole('button', { name: 'Find recommended jobs' }));

    await screen.findByText('Frontend Developer');
    expect(JSON.parse(calls(fetchMock, '/api/recommendations')[0][1].body)).toEqual({ consent: true, resumeId: 1 });
  });

  it('explains what is used when there is one resume or none', async () => {
    mockApi({ resumes: [resumeList[0]] });
    const { unmount } = renderPage();
    expect(await screen.findByText('new-resume.pdf')).toBeInTheDocument();
    expect(screen.queryByLabelText('Resume to use')).not.toBeInTheDocument();
    unmount();

    vi.restoreAllMocks();
    mockApi({ resumes: [] });
    renderPage();
    expect(await screen.findByText(/have not uploaded a resume yet/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'upload a resume' })).toHaveAttribute('href', '/resumes');
  });

  it('shows a loading state and prevents a second request', async () => {
    let finish;
    const fetchMock = mockApi({
      recommend: () => new Promise(resolve => { finish = () => resolve({ ok: true, status: 200, json: async () => recommendations }); }),
    });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Find recommended jobs' }));

    const busy = await screen.findByRole('button', { name: 'Finding jobs…' });
    expect(busy).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('Reading your profile and resume');
    expect(document.querySelectorAll('.skeleton-line').length).toBeGreaterThan(0);
    fireEvent.click(busy);
    expect(calls(fetchMock, '/api/recommendations')).toHaveLength(1);

    finish();
    expect(await screen.findByRole('button', { name: 'Refresh recommendations' })).toBeEnabled();
  });

  it('shows an empty state when nothing fits', async () => {
    mockApi({ recommend: () => ({ ok: true, status: 200, json: async () => ({ summary: 'Nothing fits yet.', recommendations: [], resume: null }) }) });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Find recommended jobs' }));

    expect(await screen.findByText('No recommendations right now')).toBeInTheDocument();
    expect(screen.getByText('Nothing fits yet.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Browse Jobs' })).toHaveAttribute('href', '/jobs');
  });

  it('shows the server message, with next steps when there is nothing to go on', async () => {
    mockApi({ recommend: () => ({ ok: false, status: 422, json: async () => ({ error: 'Upload a resume or add skills to your profile to get job recommendations.' }) }) });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Find recommended jobs' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Upload a resume or add skills');
    expect(within(alert).getByRole('link', { name: 'Upload a resume' })).toHaveAttribute('href', '/resumes');
    expect(within(alert).getByRole('link', { name: 'add skills to your profile' })).toHaveAttribute('href', '/profile');
    expect(screen.getByRole('button', { name: 'Find recommended jobs' })).toBeEnabled();
  });

  it('shows temporary AI failures and lets the job seeker retry', async () => {
    const fetchMock = mockApi({ recommend: () => ({ ok: false, status: 503, json: async () => ({ error: 'Job recommendations are temporarily unavailable. Please try again in a minute.' }) }) });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Find recommended jobs' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('temporarily unavailable');
    expect(screen.queryByRole('link', { name: 'Upload a resume' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(calls(fetchMock, '/api/recommendations')).toHaveLength(2));
  });

  it('sends an expired session to the login page', async () => {
    mockApi({ recommend: () => ({ ok: false, status: 401, json: async () => ({ error: 'Unauthorized' }) }) });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Find recommended jobs' }));
    expect(await screen.findByText('Login page')).toBeInTheDocument();
  });

  it('saves a recommended job from its card', async () => {
    const fetchMock = mockApi();
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Find recommended jobs' }));
    const card = (await screen.findAllByRole('article'))[0];
    fireEvent.click(within(card).getByRole('button', { name: 'Save' }));

    expect(await within(card).findByRole('button', { name: 'Saved' })).toBeInTheDocument();
    expect(calls(fetchMock, '/api/saved-jobs/7')[0][1].method).toBe('POST');
  });

  it('asks recruiters and signed-out users to sign in as a job seeker', () => {
    localStorage.setItem('user', JSON.stringify({ id: 3, role: 'recruiter' }));
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    renderPage();
    expect(screen.getByText('Recommendations are for job seekers')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  describe('privacy', () => {
    it('keeps the button off until the job seeker agrees, and sends nothing before that', async () => {
      localStorage.removeItem(CONSENT_KEY);
      const fetchMock = mockApi();
      renderPage();
      const button = await screen.findByRole('button', { name: 'Find recommended jobs' });
      const checkbox = screen.getByRole('checkbox', { name: /I agree to send my resume text/ });
      expect(checkbox).not.toBeChecked();
      expect(button).toBeDisabled();
      expect(screen.getByText('Tick the box above to turn on recommendations.')).toBeInTheDocument();
      fireEvent.click(button);
      expect(calls(fetchMock, '/api/recommendations')).toHaveLength(0);

      await userEvent.click(checkbox);
      expect(button).toBeEnabled();
      expect(localStorage.getItem(CONSENT_KEY)).toBe('yes');
    });

    it('remembers consent on this device and lets the job seeker withdraw it', async () => {
      localStorage.removeItem(CONSENT_KEY);
      mockApi();
      const first = renderPage();
      await userEvent.click(await screen.findByRole('checkbox', { name: /I agree/ }));
      first.unmount();

      renderPage();
      const checkbox = await screen.findByRole('checkbox', { name: /I agree/ });
      expect(checkbox).toBeChecked();
      fireEvent.click(await screen.findByRole('button', { name: 'Find recommended jobs' }));
      await screen.findByText('Frontend Developer');

      await userEvent.click(checkbox);
      expect(localStorage.getItem(CONSENT_KEY)).toBeNull();
      expect(readConsent(1)).toBe(false);
      expect(screen.queryByText('Frontend Developer')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Find recommended jobs' })).toBeDisabled();
    });

    it('keeps each account\'s choice separate', async () => {
      localStorage.setItem('user', JSON.stringify({ id: 2, role: 'job_seeker' }));
      mockApi();
      renderPage();
      expect(await screen.findByRole('checkbox', { name: /I agree/ })).not.toBeChecked();
    });

    it('tells the job seeker what is and is not removed, and that nothing is saved', async () => {
      mockApi();
      renderPage();
      const help = await screen.findByText(/email addresses, phone numbers, links and your full name are removed/);
      expect(help).toHaveTextContent(/address, are not/);
      expect(help).toHaveTextContent(/not saved/);
    });

    it('stores no recommendation content in the browser, and shows none after leaving', async () => {
      mockApi();
      const first = renderPage();
      fireEvent.click(await screen.findByRole('button', { name: 'Find recommended jobs' }));
      await screen.findByText('Frontend Developer');

      const stored = Object.keys(localStorage).map(key => `${key}=${localStorage.getItem(key)}`).join('\n');
      expect(stored).not.toMatch(/Frontend Developer|Acme|React|Docker/);
      expect(Object.keys(sessionStorage)).toHaveLength(0);

      first.unmount();
      const fetchMock = mockApi();
      renderPage();
      await screen.findByRole('button', { name: 'Find recommended jobs' });
      expect(screen.queryByText('Frontend Developer')).not.toBeInTheDocument();
      expect(calls(fetchMock, '/api/recommendations')).toHaveLength(0);
    });
  });

  describe('loading states', () => {
    it('shows progress that changes while waiting, then can be cancelled', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const fetchMock = mockApi({ recommend: untilAborted });
      renderPage();
      fireEvent.click(await screen.findByRole('button', { name: 'Find recommended jobs' }));

      const status = await screen.findByText('Reading your profile and resume…');
      expect(status).toHaveAttribute('role', 'status');
      expect(screen.getByRole('checkbox', { name: /I agree/ })).toBeDisabled();
      await tick(9000);
      expect(screen.getByText('Comparing your background with open jobs…')).toBeInTheDocument();
      await tick(20000);
      expect(screen.getByText(/Still working/)).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(await screen.findByText('Request cancelled. Nothing was saved.')).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(document.querySelectorAll('.skeleton-line')).toHaveLength(0);
      expect(screen.getByRole('button', { name: 'Find recommended jobs' })).toBeEnabled();
      expect(calls(fetchMock, '/api/recommendations')[0][1].signal.aborted).toBe(true);
    });

    it('gives up after 100 seconds and offers another try', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      mockApi({ recommend: untilAborted });
      renderPage();
      fireEvent.click(await screen.findByRole('button', { name: 'Find recommended jobs' }));
      await screen.findByText('Reading your profile and resume…');
      await tick(100000);

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('took too long');
      expect(within(alert).getByRole('button', { name: 'Try again' })).toBeEnabled();
    });

    it('shows that resumes are loading instead of claiming there are none', async () => {
      let finish;
      vi.spyOn(globalThis, 'fetch').mockImplementation(url => (String(url).endsWith('/api/resume')
        ? new Promise(resolve => { finish = () => resolve({ ok: true, status: 200, json: async () => ({ resumes: [] }) }); })
        : Promise.resolve({ ok: true, status: 200, json: async () => ({ savedJobs: [] }) })));
      renderPage();
      expect(screen.getByText('Loading your resumes…')).toBeInTheDocument();
      expect(screen.queryByText(/have not uploaded a resume yet/)).not.toBeInTheDocument();
      finish();
      expect(await screen.findByText(/have not uploaded a resume yet/)).toBeInTheDocument();
    });
  });

  describe('error handling', () => {
    it('counts down after a rate limit and then allows a new request', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const fetchMock = mockApi({ recommend: failure(429, { error: 'You have asked for recommendations several times recently. Please try again in 3 seconds.', retryAfterSeconds: 3 }) });
      renderPage();
      fireEvent.click(await screen.findByRole('button', { name: 'Find recommended jobs' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('several times recently');
      const button = screen.getByRole('button', { name: 'Try again in 3s' });
      expect(button).toBeDisabled();
      expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
      fireEvent.click(button);
      expect(calls(fetchMock, '/api/recommendations')).toHaveLength(1);

      for (let i = 0; i < 3; i += 1) await tick(1000);
      expect(await screen.findByRole('button', { name: 'Find recommended jobs' })).toBeEnabled();
    });

    it('uses a default wait when the server does not say how long', async () => {
      mockApi({ recommend: failure(429, { error: 'Your previous request is still running. Please wait for it to finish.' }) });
      renderPage();
      fireEvent.click(await screen.findByRole('button', { name: 'Find recommended jobs' }));
      expect(await screen.findByRole('button', { name: 'Try again in 30s' })).toBeDisabled();
    });

    it('explains a network failure and retries', async () => {
      let attempts = 0;
      const fetchMock = mockApi({
        recommend: () => {
          attempts += 1;
          if (attempts === 1) throw new TypeError('Failed to fetch');
          return { ok: true, status: 200, json: async () => recommendations };
        },
      });
      renderPage();
      fireEvent.click(await screen.findByRole('button', { name: 'Find recommended jobs' }));

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('could not reach CareerConnect');
      fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
      expect(await screen.findByText('Frontend Developer')).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(calls(fetchMock, '/api/recommendations')).toHaveLength(2);
    });

    it.each([502, 503, 504, 500])('offers a retry for server error %i', async status => {
      mockApi({ recommend: failure(status, { error: 'Something failed on the server.' }) });
      renderPage();
      fireEvent.click(await screen.findByRole('button', { name: 'Find recommended jobs' }));
      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('Something failed on the server.');
      expect(within(alert).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    });

    it.each([400, 422])('does not offer a pointless retry for error %i', async status => {
      mockApi({ recommend: failure(status, { error: 'Fix this first.' }) });
      renderPage();
      fireEvent.click(await screen.findByRole('button', { name: 'Find recommended jobs' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Fix this first.');
      expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    });

    it('falls back to the latest resume when the chosen one was removed', async () => {
      const fetchMock = mockApi({ recommend: failure(404, { error: 'Resume not found.' }) });
      renderPage();
      const select = await screen.findByLabelText('Resume to use');
      await userEvent.selectOptions(select, 'old-resume.pdf');
      fireEvent.click(screen.getByRole('button', { name: 'Find recommended jobs' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('no longer available');
      await waitFor(() => expect(select).toHaveValue(''));
      await waitFor(() => expect(calls(fetchMock, '/api/resume')).toHaveLength(2));
      expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    });

    it('rejects a response that is not what the server promised', async () => {
      mockApi({ recommend: () => ({ ok: true, status: 200, json: async () => ({ unexpected: true }) }) });
      renderPage();
      fireEvent.click(await screen.findByRole('button', { name: 'Find recommended jobs' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('unexpected response');
      expect(screen.queryByRole('article')).not.toBeInTheDocument();
    });

    it('shows the usable recommendations when some entries are malformed', async () => {
      const [good] = recommendations.recommendations;
      mockApi({ recommend: () => ({ ok: true, status: 200, json: async () => ({
        ...recommendations,
        recommendations: [good, { job: { id: 'x' }, fit: 'strong', explanation: 'bad' }, { ...good, fit: 'perfect' }, good],
      }) }) });
      renderPage();
      fireEvent.click(await screen.findByRole('button', { name: 'Find recommended jobs' }));
      await screen.findByText('Frontend Developer');
      expect(screen.getAllByRole('article')).toHaveLength(1);
    });

    it('clears the previous results while a new request runs', async () => {
      let finish;
      let first = true;
      mockApi({ recommend: () => {
        if (first) { first = false; return { ok: true, status: 200, json: async () => recommendations }; }
        return new Promise(resolve => { finish = () => resolve({ ok: true, status: 200, json: async () => recommendations }); });
      } });
      renderPage();
      fireEvent.click(await screen.findByRole('button', { name: 'Find recommended jobs' }));
      await screen.findByText('Frontend Developer');
      fireEvent.click(screen.getByRole('button', { name: 'Refresh recommendations' }));
      await screen.findByRole('button', { name: 'Finding jobs…' });
      expect(screen.queryByText('Frontend Developer')).not.toBeInTheDocument();
      finish();
      expect(await screen.findByText('Frontend Developer')).toBeInTheDocument();
    });
  });
});

// Task 17.6 - more edge cases, keyboard use and accessibility
describe('Recommended Jobs page - edge cases and accessibility', () => {
  beforeEach(() => {
    localStorage.setItem('token', TOKEN);
    localStorage.setItem('user', JSON.stringify({ id: 1, role: 'job_seeker' }));
    localStorage.setItem(CONSENT_KEY, 'yes');
  });
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  const bodyOf = (fetchMock, index = 0) => JSON.parse(calls(fetchMock, '/api/recommendations')[index][1].body);
  const findJobsButton = () => screen.findByRole('button', { name: 'Find recommended jobs' });

  it('says so when the resumes cannot be loaded, and still works', async () => {
    const fetchMock = mockApi({ resumesFail: true });
    renderPage();
    expect(await screen.findByText(/could not load your resumes/)).toBeInTheDocument();
    expect(screen.queryByText(/have not uploaded a resume yet/)).not.toBeInTheDocument();
    fireEvent.click(await findJobsButton());
    await screen.findByText('Frontend Developer');
    expect(bodyOf(fetchMock)).toEqual({ consent: true });
  });

  it('sends no resume when there are none, and none when "Latest upload" is chosen again', async () => {
    const none = mockApi({ resumes: [] });
    const first = renderPage();
    fireEvent.click(await findJobsButton());
    await screen.findByText('Frontend Developer');
    expect(bodyOf(none)).toEqual({ consent: true });
    first.unmount();
    vi.restoreAllMocks();

    const fetchMock = mockApi();
    renderPage();
    const select = await screen.findByLabelText('Resume to use');
    await userEvent.selectOptions(select, 'old-resume.pdf');
    await userEvent.selectOptions(select, 'Latest upload (new-resume.pdf)');
    fireEvent.click(screen.getByRole('button', { name: 'Find recommended jobs' }));
    await screen.findByText('Frontend Developer');
    expect(bodyOf(fetchMock)).toEqual({ consent: true });
  });

  it('keeps the chosen resume when refreshing', async () => {
    const fetchMock = mockApi();
    renderPage();
    await userEvent.selectOptions(await screen.findByLabelText('Resume to use'), 'old-resume.pdf');
    fireEvent.click(screen.getByRole('button', { name: 'Find recommended jobs' }));
    await screen.findByText('Frontend Developer');
    fireEvent.click(screen.getByRole('button', { name: 'Refresh recommendations' }));
    await waitFor(() => expect(calls(fetchMock, '/api/recommendations')).toHaveLength(2));
    expect(bodyOf(fetchMock, 0)).toEqual({ consent: true, resumeId: 1 });
    expect(bodyOf(fetchMock, 1)).toEqual({ consent: true, resumeId: 1 });
  });

  it('clears results and errors when another resume is chosen', async () => {
    mockApi();
    renderPage();
    fireEvent.click(await findJobsButton());
    await screen.findByText('Frontend Developer');
    await userEvent.selectOptions(screen.getByLabelText('Resume to use'), 'old-resume.pdf');
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Find recommended jobs' })).toBeInTheDocument();
  });

  it('shows the server message for a missing profile, without the resume fallback or a retry', async () => {
    mockApi({ recommend: failure(404, { error: 'Profile not found.' }) });
    renderPage();
    fireEvent.click(await findJobsButton());
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Profile not found.');
    expect(alert).not.toHaveTextContent('no longer available');
    expect(within(alert).queryByRole('button')).not.toBeInTheDocument();
  });

  it('hides an empty summary but still shows the recommendations', async () => {
    mockApi({ recommend: () => ({ ok: true, status: 200, json: async () => ({ ...recommendations, summary: '' }) }) });
    renderPage();
    fireEvent.click(await findJobsButton());
    await screen.findByText('Frontend Developer');
    expect(document.querySelector('.recommendation-summary')).toBeNull();
  });

  it('keeps working when saved jobs cannot be loaded', async () => {
    mockApi({ savedJobsStatus: 500 });
    renderPage();
    expect(await screen.findByText('Unable to load saved jobs.')).toBeInTheDocument();
    fireEvent.click(await findJobsButton());
    expect(await screen.findByText('Frontend Developer')).toBeInTheDocument();
  });

  it('cancels the request when the job seeker leaves the page', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchMock = mockApi({ recommend: untilAborted });
    const view = renderPage();
    fireEvent.click(await findJobsButton());
    await screen.findByRole('button', { name: 'Finding jobs…' });
    view.unmount();
    expect(calls(fetchMock, '/api/recommendations')[0][1].signal.aborted).toBe(true);
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(errors).not.toHaveBeenCalled();
  });

  it('can be used with the keyboard only', async () => {
    localStorage.removeItem(CONSENT_KEY);
    const fetchMock = mockApi();
    renderPage();
    const checkbox = await screen.findByRole('checkbox', { name: /I agree/ });
    checkbox.focus();
    await userEvent.keyboard(' ');
    expect(checkbox).toBeChecked();

    const button = screen.getByRole('button', { name: 'Find recommended jobs' });
    button.focus();
    await userEvent.keyboard('{Enter}');
    await screen.findByText('Frontend Developer');
    expect(calls(fetchMock, '/api/recommendations')).toHaveLength(1);
  });

  it('has a clear structure for assistive technology', async () => {
    let finish;
    mockApi({ recommend: () => new Promise(resolve => { finish = () => resolve({ ok: true, status: 200, json: async () => recommendations }); }) });
    renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: 'Recommended Jobs' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Find recommendations' })).toBeInTheDocument();
    expect(screen.getByLabelText(/I agree to send my resume text/)).toHaveAttribute('type', 'checkbox');

    fireEvent.click(await findJobsButton());
    await screen.findByRole('status');
    expect(document.querySelector('.recommendation-list[aria-hidden="true"]')).not.toBeNull();   // placeholders are hidden from screen readers

    finish();
    const results = await screen.findByRole('region', { name: 'Recommended jobs' });
    expect(within(results).getAllByRole('heading', { level: 2 }).map(h => h.textContent)).toEqual(['Frontend Developer', 'Data Analyst']);
    expect(document.querySelector('.recommendation-list[aria-hidden="true"]')).toBeNull();
  });
});
