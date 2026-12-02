import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from './recruiterJobsApi';
import { normalizeRecommendations } from './recommendationsApi';
import { readConsent, saveConsent } from './recommendationConsent';

const item = (id, extra = {}) => ({
  job: { id, title: `Job ${id}`, company: 'Acme', location: 'Montreal', type: 'Full-time', application_deadline: '2999-01-01' },
  fit: 'good', explanation: 'Good match.', matchedSkills: ['React'], gaps: ['Docker'], ...extra,
});

describe('normalizeRecommendations', () => {
  it('returns only the fields the page uses', () => {
    const out = normalizeRecommendations({
      summary: 'Fits.', resume: { id: 1, originalName: 'cv.pdf', path: '/secret' },
      recommendations: [{ ...item(1), extra: 'ignored', fitAdjusted: true }],
    });
    expect(out).toEqual({
      summary: 'Fits.', resumeName: 'cv.pdf',
      recommendations: [{
        job: { id: 1, title: 'Job 1', company: 'Acme', location: 'Montreal', type: 'Full-time', application_deadline: '2999-01-01' },
        fit: 'good', explanation: 'Good match.', matchedSkills: ['React'], gaps: ['Docker'],
      }],
    });
  });
  it('accepts an empty list and missing optional values', () => {
    expect(normalizeRecommendations({ recommendations: [] })).toEqual({ summary: '', recommendations: [], resumeName: '' });
    const [rec] = normalizeRecommendations({ recommendations: [item(1, { matchedSkills: undefined, gaps: [' ', 3, 'Go'] })] }).recommendations;
    expect(rec.matchedSkills).toEqual([]);
    expect(rec.gaps).toEqual(['Go']);
  });
  it('skips malformed and repeated entries', () => {
    const out = normalizeRecommendations({ recommendations: [
      item(1), item(1), null, {}, item(2, { fit: 'perfect' }), item(3, { explanation: 5 }),
      { ...item(4), job: { id: '4', title: 'x', company: 'y' } }, item(5),
    ] });
    expect(out.recommendations.map(rec => rec.job.id)).toEqual([1, 5]);
  });
  it.each([null, undefined, 'text', 5, [], {}, { recommendations: 'none' }])('throws a 502 for %j', data => {
    expect(() => normalizeRecommendations(data)).toThrow(ApiError);
    try { normalizeRecommendations(data); } catch (error) { expect(error.status).toBe(502); }
  });
  it('throws when nothing in a non-empty list is usable', () => {
    expect(() => normalizeRecommendations({ recommendations: [null, { job: {} }] })).toThrow(/unexpected response/);
  });
});

describe('recommendation consent', () => {
  afterEach(() => { localStorage.clear(); vi.restoreAllMocks(); });

  it('stores only a yes/no value per account', () => {
    expect(readConsent(1)).toBe(false);
    saveConsent(1, true);
    expect(readConsent(1)).toBe(true);
    expect(readConsent(2)).toBe(false);
    expect(Object.values(localStorage)).toEqual(['yes']);
    saveConsent(1, false);
    expect(readConsent(1)).toBe(false);
    expect(localStorage.length).toBe(0);
  });
  it('treats a missing account as not agreed', () => {
    saveConsent(undefined, true);
    expect(localStorage.length).toBe(0);
    expect(readConsent(undefined)).toBe(false);
  });
  it('ignores unavailable browser storage', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    expect(readConsent(1)).toBe(false);
    expect(() => saveConsent(1, true)).not.toThrow();
  });
});
