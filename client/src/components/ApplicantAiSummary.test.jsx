import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ApplicantAiSummary from './ApplicantAiSummary';
import { getApplicantSummary } from '../recruiterJobsApi';

vi.mock('../recruiterJobsApi', () => ({ getApplicantSummary: vi.fn() }));

const summary = {
  summary: 'A front-end developer with client React work.',
  strengths: [{ point: 'Client-facing React work', evidence: 'Built React dashboards for 3 clients.' }],
  gaps: [{ requirement: 'Docker experience', note: 'Docker is not shown.' }],
  insights: ['React experience is recent.'],
  interviewQuestions: ['Describe a SQL query you optimized.'],
  rating: 8,
  ratingReason: 'Most core requirements are shown.',
};

function renderSummary() {
  return render(<MemoryRouter initialEntries={['/review']}><Routes>
    <Route path="/review" element={<ApplicantAiSummary jobId={7} applicationId={9} />} />
    <Route path="/login" element={<h1>Sign in page</h1>} />
  </Routes></MemoryRouter>);
}

beforeEach(() => vi.clearAllMocks());

describe('AI applicant summary', () => {
  it('only calls the AI when the recruiter asks', () => {
    renderSummary();
    expect(getApplicantSummary).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Generate AI summary' })).toBeEnabled();
  });

  it('shows the summary, insights, questions and the rating at the bottom', async () => {
    getApplicantSummary.mockResolvedValue({ summary });
    renderSummary();
    fireEvent.click(screen.getByRole('button', { name: 'Generate AI summary' }));
    expect(await screen.findByText(summary.summary)).toBeInTheDocument();
    expect(getApplicantSummary).toHaveBeenCalledWith(7, 9, expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(screen.getByText('Built React dashboards for 3 clients.')).toBeInTheDocument();
    expect(screen.getByText('Docker experience')).toBeInTheDocument();
    expect(screen.getByText('React experience is recent.')).toBeInTheDocument();
    expect(screen.getByText('Describe a SQL query you optimized.')).toBeInTheDocument();
    const rating = screen.getByRole('img', { name: 'Rated 8 out of 10' });
    expect(screen.getByText('Strong fit')).toBeInTheDocument();
    const region = screen.getByRole('region', { name: 'Applicant summary report' });
    expect(region.lastElementChild).toContainElement(rating);
    expect(screen.getByRole('button', { name: 'Generate again' })).toBeInTheDocument();
  });

  it('shows server errors and redirects expired sessions', async () => {
    getApplicantSummary.mockRejectedValueOnce(Object.assign(new Error('AI applicant summaries are temporarily unavailable.'), { status: 503 }));
    const { unmount } = renderSummary();
    fireEvent.click(screen.getByRole('button', { name: 'Generate AI summary' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('temporarily unavailable');
    unmount();
    getApplicantSummary.mockRejectedValueOnce(Object.assign(new Error('Expired'), { status: 401 }));
    renderSummary();
    fireEvent.click(screen.getByRole('button', { name: 'Generate AI summary' }));
    expect(await screen.findByText('Sign in page')).toBeInTheDocument();
  });
});
