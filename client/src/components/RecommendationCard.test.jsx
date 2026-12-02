import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import RecommendationCard from './RecommendationCard';

// Task 17.6 - RecommendationCard

const baseJob = { id: 7, title: 'Frontend Developer', company: 'Acme', location: 'Montreal', type: 'Full-time', application_deadline: null };
const base = { job: baseJob, fit: 'strong', explanation: 'Strong match for Frontend Developer at Acme.', matchedSkills: ['React', 'SQL'], gaps: ['Docker'] };

function renderCard(recommendation = {}, props = {}) {
  return render(
    <MemoryRouter>
      <RecommendationCard recommendation={{ ...base, ...recommendation }} {...props} />
    </MemoryRouter>
  );
}

const daysFromNow = days => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);

describe('RecommendationCard', () => {
  it('shows the job, the explanation and a link to the full posting', () => {
    renderCard();
    const card = screen.getByRole('article');
    expect(within(card).getByRole('heading', { level: 2, name: 'Frontend Developer' })).toBeInTheDocument();
    expect(within(card).getByText('Acme')).toBeInTheDocument();
    expect(within(card).getByText('Montreal · Full-time')).toBeInTheDocument();
    expect(within(card).getByText('Strong match for Frontend Developer at Acme.', { selector: 'p' })).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'View Details' })).toHaveAttribute('href', '/jobs/7');
  });

  it.each([
    ['strong', 'Strong match'],
    ['good', 'Good match'],
    ['stretch', 'Stretch'],
  ])('labels a %s fit with text, not only colour', (fit, label) => {
    renderCard({ fit });
    const badge = screen.getByText(label, { selector: '.fit-badge' });
    expect(badge).toHaveClass(`fit-${fit}`);
  });

  it('shows an unknown fit as it is instead of hiding it', () => {
    renderCard({ fit: 'other' });
    expect(screen.getByText('other', { selector: '.fit-badge' })).toBeInTheDocument();
  });

  it('shows only the details it has', () => {
    renderCard({ job: { ...baseJob, location: '', type: '' } });
    expect(document.querySelector('.job-meta')).toBeNull();
    renderCard({ job: { ...baseJob, type: '' } });
    expect(screen.getByText('Montreal')).toBeInTheDocument();
  });

  it.each([
    ['2000-01-01', 'Deadline passed', 'deadline-expired'],
    [daysFromNow(0), 'Due today', 'deadline-today'],
    [daysFromNow(2), '2 days left', 'deadline-soon'],
    [daysFromNow(30), '30 days left', 'deadline-later'],
  ])('shows the deadline %s as "%s"', (deadline, label, cssClass) => {
    renderCard({ job: { ...baseJob, location: '', type: '', application_deadline: deadline } });
    expect(screen.getByText(label)).toHaveClass('deadline-badge', cssClass);
  });

  it.each([null, '', 'tomorrow', '2024-13-45'])('ignores an unusable deadline %j', deadline => {
    renderCard({ job: { ...baseJob, application_deadline: deadline } });
    expect(document.querySelector('.deadline-badge')).toBeNull();
  });

  it('lists matching skills, and leaves the section out when there are none', () => {
    const { unmount } = renderCard();
    expect(within(screen.getByRole('list', { name: 'Matching skills' })).getAllByRole('listitem').map(li => li.textContent)).toEqual(['React', 'SQL']);
    unmount();
    renderCard({ matchedSkills: [] });
    expect(screen.queryByText('Skills that match')).not.toBeInTheDocument();
  });

  it('lists gaps with a count, and leaves them out when there are none', () => {
    const { unmount } = renderCard({ gaps: ['Docker', 'Go'] });
    expect(screen.getByText(/Where to build up/)).toHaveTextContent('(2)');
    expect(screen.getByText('Go')).toBeInTheDocument();
    unmount();
    renderCard({ gaps: [] });
    expect(screen.queryByText(/Where to build up/)).not.toBeInTheDocument();
  });

  it('tolerates missing skill and gap lists', () => {
    renderCard({ matchedSkills: undefined, gaps: undefined });
    expect(screen.getByRole('article')).toBeInTheDocument();
  });

  it('shows the Save button only when saving is possible, and reports clicks', () => {
    const { unmount } = renderCard();
    expect(screen.queryByRole('button', { name: /Save/ })).not.toBeInTheDocument();
    unmount();

    const onToggleSave = vi.fn();
    renderCard({}, { onToggleSave });
    const button = screen.getByRole('button', { name: 'Save' });
    expect(button).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(button);
    expect(onToggleSave).toHaveBeenCalledWith(baseJob);
  });

  it('reflects the saved and pending states', () => {
    const { unmount } = renderCard({}, { onToggleSave: vi.fn(), saved: true });
    expect(screen.getByRole('button', { name: 'Saved' })).toHaveAttribute('aria-pressed', 'true');
    unmount();
    renderCard({}, { onToggleSave: vi.fn(), savePending: true });
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('shows server text as plain text, never as markup', () => {
    renderCard({
      job: { ...baseJob, title: '<img src=x onerror=alert(1)>' },
      explanation: '<script>alert(1)</script> <b>bold</b>',
      matchedSkills: ['<i>React</i>'],
      gaps: ['<u>Docker</u>'],
    });
    const card = screen.getByRole('article');
    expect(card.querySelector('img, script, b, i, u')).toBeNull();
    expect(card).toHaveTextContent('<script>alert(1)</script> <b>bold</b>');
  });
});
