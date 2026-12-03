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

function renderJobsWithData() {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue({
    ok: true,
    json: async () => ({
      jobs: sampleJobs,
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

});