import React from 'react';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Jobs from './Jobs';

const sampleJobs = [
  {
    id: 1,
    title: 'Frontend Developer',
    company: 'Acme',
    location: 'Montreal',
    type: 'Full-time',
    category: 'Software Engineering'
  },
  {
    id: 2,
    title: 'Software Developer Intern',
    company: 'Nexora',
    location: 'Montreal',
    type: 'Internship',
    category: 'Software Engineering'
  },
  {
    id: 3,
    title: 'Data Analyst',
    company: 'TechNova',
    location: 'Toronto',
    type: 'Full-time',
    category: 'Data Science'
  }
];

function renderJobsWithData(jobs = sampleJobs) {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue({
    ok: true,
    json: async () => ({
      jobs,
      savedJobs: []
    })
  });

  return render(
    <MemoryRouter>
      <Jobs />
    </MemoryRouter>
  );
}

describe('Jobs page', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('shows a loading state while jobs are being fetched', () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      () => new Promise(() => { })
    );

    render(<Jobs />);

    expect(screen.getByText('Loading jobs...')).toBeInTheDocument();
  });

  it('shows an empty state when no jobs are available', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ jobs: [] }),
    });

    render(<Jobs />);

    expect(
      await screen.findByText('No jobs available yet')
    ).toBeInTheDocument();

    expect(
      screen.getByText('Check back later for new opportunities.')
    ).toBeInTheDocument();
  });

  it('shows an error when the jobs API request fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(
      new Error('Network error')
    );

    render(<Jobs />);

    await waitFor(() => {
      expect(
        screen.getByText('Unable to load jobs. Please try again.')
      ).toBeInTheDocument();
    });

    expect(
      screen.getByRole('button', { name: 'Try again' })
    ).toBeInTheDocument();
  });


  it('displays the number of available jobs', async () => {
    renderJobsWithData();

    expect(
      await screen.findByText('3 jobs found')
    ).toBeInTheDocument();

    expect(screen.getAllByRole('article')).toHaveLength(3);
  });

  it('combines keyword search and dropdown filters', async () => {
    renderJobsWithData();

    await screen.findByText('3 jobs found');

    fireEvent.change(screen.getByLabelText('Search jobs'), {
      target: { value: 'Developer' }
    });

    fireEvent.change(screen.getByLabelText('Job Type'), {
      target: { value: 'Internship' }
    });

    expect(screen.getByText('1 job found')).toBeInTheDocument();

    expect(
      screen.getByRole('heading', {
        name: 'Software Developer Intern'
      })
    ).toBeInTheDocument();

    expect(screen.getAllByRole('article')).toHaveLength(1);
  });

  it('restores all jobs when filters are reset', async () => {
    renderJobsWithData();

    await screen.findByText('3 jobs found');

    fireEvent.change(screen.getByLabelText('Location'), {
      target: { value: 'Montreal' }
    });
    fireEvent.click(
      screen.getByRole('option', {
        name: /Montreal/i
      })
    );

    expect(screen.getByText('2 jobs found')).toBeInTheDocument();

    const results = screen.getByRole('region', {
      name: 'Available opportunities'
    });

    fireEvent.click(
      within(results).getByRole('button', {
        name: 'Reset Filters'
      })
    );

    expect(screen.getByText('3 jobs found')).toBeInTheDocument();

    expect(screen.getByLabelText('Location')).toHaveValue('');

    expect(screen.getAllByRole('article')).toHaveLength(3);
  });

  it('filters by UTC deadline, combines with search, and resets to all deadlines', async () => {
    // It is already January 1 in UTC, even where the local date is still December 31.
    vi.setSystemTime(new Date('2027-01-01T00:30:00Z'));
    renderJobsWithData([
      { ...sampleJobs[0], id: 1, title: 'Yesterday', application_deadline: '2026-12-31' },
      { ...sampleJobs[0], id: 2, title: 'Due today', application_deadline: '2027-01-01' },
      { ...sampleJobs[0], id: 3, title: 'In three days', application_deadline: '2027-01-04' },
      { ...sampleJobs[0], id: 4, title: 'In four days', application_deadline: '2027-01-05' },
      { ...sampleJobs[0], id: 5, title: 'Rolling', application_deadline: null },
      { ...sampleJobs[0], id: 6, title: 'Legacy listing' },
    ]);
    const deadline = await screen.findByRole('combobox', { name: 'Deadline' });
    function selectDeadline(label) {
      const option = within(deadline).getByRole('option', { name: label });
      fireEvent.change(deadline, { target: { value: option.value } });
    }
    function visibleTitles() {
      return screen.getAllByRole('article').map(card => within(card).getByRole('heading').textContent);
    }

    expect(deadline).toHaveDisplayValue('All deadlines');
    expect(visibleTitles()).toHaveLength(6);
    selectDeadline('Closing soon');
    expect(visibleTitles()).toEqual(['Due today', 'In three days']);
    selectDeadline('Past deadline');
    expect(visibleTitles()).toEqual(['Yesterday']);
    selectDeadline('No deadline');
    expect(visibleTitles()).toEqual(['Rolling', 'Legacy listing']);

    fireEvent.change(screen.getByLabelText('Search jobs'), { target: { value: 'Legacy' } });
    expect(visibleTitles()).toEqual(['Legacy listing']);
    fireEvent.click(screen.getByRole('button', { name: 'Reset Filters' }));
    expect(deadline).toHaveDisplayValue('All deadlines');
    expect(screen.getByLabelText('Search jobs')).toHaveValue('');
    expect(visibleTitles()).toHaveLength(6);
  });

});
