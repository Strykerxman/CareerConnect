// Task 17.3 - validation of AI recommendations and generated explanations
const { containsTerm, validateRecommendations, explainRecommendation } = require('../src/recommendationExplanations');
const service = require('../src/jobRecommendations');

const job = (id, extra = {}) => ({
  id, title: `Job ${id}`, company: 'Acme', location: 'Montreal', type: 'Full-time', category: 'IT',
  description: 'Build React dashboards with SQL and C++ tools.', requirements: 'Docker experience.',
  application_deadline: null, ...extra,
});
const item = (jobId, extra = {}) => ({
  jobId, fit: 'strong', reasons: ['Built React dashboards.'], matchedSkills: ['React'], gaps: [], ...extra,
});
const material = 'Developer. Built React dashboards. Studied SQL and C++. Know Java.';
const run = (items, jobs = [job(1), job(2)]) => validateRecommendations(items, { jobs, material });

describe('containsTerm', () => {
  test.each([
    ['Built React dashboards', 'react', true],
    ['Know JavaScript', 'java', false],
    ['Studied C++ daily', 'c++', true],
    ['Uses Node.js', 'node.js', true],
    ['Uses Node.js', 'node', true],
    ['Reactive systems', 'react', false],
    ['anything', '', false],
  ])('%s / %s', (text, term, expected) => expect(containsTerm(text, term)).toBe(expected));
});

describe('validateRecommendations', () => {
  test('keeps skills found as whole words in both the material and the posting', () => {
    const [rec] = run([item(1, { matchedSkills: ['React', 'react', 'Java', 'Kubernetes', 'Docker', 'C++'] })]);
    // Java: in the material but only "JavaScript" is not in the posting; Kubernetes: nowhere;
    // Docker: only in the posting; duplicates are removed.
    expect(rec.matchedSkills).toEqual(['React', 'C++']);
    expect(rec.fit).toBe('strong');
    expect(rec.fitAdjusted).toBe(false);
  });
  test('does not treat "Java" as matching "JavaScript"', () => {
    const jsJob = job(1, { description: 'JavaScript only.', requirements: '' });
    const [rec] = run([item(1, { matchedSkills: ['Java'] })], [jsJob]);
    expect(rec.matchedSkills).toEqual([]);
  });
  test('lowers strong/good to stretch when no skill can be confirmed', () => {
    for (const fit of ['strong', 'good']) {
      const [rec] = run([item(1, { fit, matchedSkills: ['Kubernetes'] })]);
      expect(rec).toMatchObject({ fit: 'stretch', fitAdjusted: true });
      expect(rec.fitNote).toMatch(/stretch/);
    }
    const [stretch] = run([item(1, { fit: 'stretch', matchedSkills: [] })]);
    expect(stretch.fitAdjusted).toBe(false);
  });
  test('lowers strong to good with three or more gaps, but not good', () => {
    const gaps = ['Docker', 'Kubernetes', 'Go'];
    expect(run([item(1, { gaps })])[0]).toMatchObject({ fit: 'good', fitAdjusted: true });
    expect(run([item(1, { fit: 'good', gaps })])[0]).toMatchObject({ fit: 'good', fitAdjusted: false });
    expect(run([item(1, { gaps: gaps.slice(0, 2) })])[0].fit).toBe('strong');
  });
  test('removes gaps the job seeker material contradicts', () => {
    const [rec] = run([item(1, { gaps: ['SQL', 'Docker', 'React'] })]);
    expect(rec.gaps).toEqual(['Docker']);
  });
  test('drops unknown, duplicate and blank-reason recommendations', () => {
    const out = run([
      item(99), item(1, { reasons: ['   '] }), item(1), item(1, { fit: 'good' }), item(2),
    ]);
    expect(out.map(r => [r.job.id, r.fit])).toEqual([[1, 'strong'], [2, 'strong']]);
  });
  test('trims reasons and gaps', () => {
    const [rec] = run([item(1, { reasons: ['  Uses React.  '], gaps: ['  Docker  '] })]);
    expect(rec.reasons).toEqual(['Uses React.']);
    expect(rec.gaps).toEqual(['Docker']);
  });
});

describe('explainRecommendation', () => {
  const base = { job: job(1), fit: 'strong', fitNote: '', reasons: ['Built React dashboards'], matchedSkills: ['React', 'SQL'], gaps: ['Docker experience.'] };
  test('combines fit, skills, reasons and gaps into one explanation', () => {
    expect(explainRecommendation(base)).toBe(
      'Strong match for Job 1 at Acme. Your React and SQL skills match what this posting asks for. ' +
      'Built React dashboards. To strengthen your application, focus on: Docker experience.');
  });
  test('handles one skill, several gaps, and no gaps', () => {
    const one = explainRecommendation({ ...base, matchedSkills: ['React'], gaps: ['Docker', 'Go'] });
    expect(one).toContain('Your React skill matches');
    expect(one).toContain('focus on: Docker; Go.');
    expect(explainRecommendation({ ...base, gaps: [] })).toContain('No major gaps were identified.');
  });
  test('says when the fit was lowered and works with no matched skills', () => {
    const text = explainRecommendation({ ...base, fit: 'stretch', matchedSkills: [], fitNote: 'Rated as a stretch.' });
    expect(text.startsWith('Stretch opportunity for Job 1 at Acme.')).toBe(true);
    expect(text).not.toMatch(/Your .* match/);
    expect(text.endsWith('Rated as a stretch.')).toBe(true);
  });
});

describe('recommendJobs output', () => {
  const profile = { fullName: 'Jordan', headline: 'Developer', location: '', bio: '', skills: ['React', 'SQL'] };
  const resume = { id: 1, originalName: 'r.pdf', text: 'Built React dashboards.' };
  const fake = data => ({ models: { generateContent: jest.fn().mockResolvedValue({ text: JSON.stringify(data) }) } });

  test('adds an explanation and fitAdjusted flag to every recommendation', async () => {
    const out = await service.recommendJobs({ profile, resume, jobs: [job(1), job(2)] }, {
      ai: fake({ summary: 'ok', recommendations: [
        item(2, { matchedSkills: ['Kubernetes'], fit: 'good' }), item(1),
      ] }) });
    expect(out.recommendations.map(r => [r.job.id, r.fit, r.fitAdjusted])).toEqual([[1, 'strong', false], [2, 'stretch', true]]);
    expect(out.recommendations[0].explanation).toContain('Strong match for Job 1 at Acme.');
    expect(out.recommendations[1].explanation).toContain('Stretch opportunity');
  });
});
