// Task 17.3 - Validate the AI's recommendations and write the matching explanations.
// The AI only proposes; everything shown to the job seeker is checked here against
// the job seeker's own material and our own job postings.

const normalize = text => String(text || '').replace(/\s+/g, ' ').trim().toLowerCase();
const escapeRegExp = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// True when `term` appears in `text` as a whole word or phrase, so "java" does not
// match "javascript". Lookarounds are used because \b fails on terms like "C++" or ".NET".
function containsTerm(text, term) {
  const wanted = normalize(term);
  if (!wanted) return false;
  return new RegExp(`(?<![a-z0-9])${escapeRegExp(wanted)}(?![a-z0-9])`).test(normalize(text));
}

const FIT_LABEL = { strong: 'Strong match', good: 'Good match', stretch: 'Stretch opportunity' };

function joinList(items) {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}
const sentence = text => (/[.!?]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`);

// Task 17.3 - Keep only recommendations that hold up.
//   items:    the AI's recommendations (already shape-checked by the schema)
//   jobs:     the postings that were sent to the AI
//   material: text written by the job seeker (profile fields and resume text)
// Rules:
//   - the job must be one we sent, and each job appears once
//   - reasons must not be blank
//   - a matched skill must appear as a whole word in BOTH the job seeker's material and the posting
//   - a gap that the job seeker's material actually contains is removed
//   - strong/good needs at least one confirmed matched skill, otherwise it becomes stretch
//   - strong with three or more gaps becomes good
function validateRecommendations(items, { jobs, material }) {
  const byId = new Map(jobs.map(job => [job.id, job]));
  const seen = new Set();
  const valid = [];

  for (const item of items) {
    const job = byId.get(item.jobId);
    if (!job || seen.has(item.jobId)) continue;

    const reasons = item.reasons.map(reason => reason.trim()).filter(Boolean);
    if (reasons.length === 0) continue;
    seen.add(item.jobId);

    const posting = [job.title, job.description, job.requirements].join(' ');
    const skillKeys = new Set();
    const matchedSkills = [];
    for (const skill of item.matchedSkills.map(s => s.trim())) {
      const key = normalize(skill);
      if (!key || skillKeys.has(key)) continue;
      if (containsTerm(material, key) && containsTerm(posting, key)) {
        skillKeys.add(key);
        matchedSkills.push(skill);
      }
    }
    const gaps = item.gaps.map(gap => gap.trim()).filter(gap => gap && !containsTerm(material, gap));

    let fit = item.fit;
    let fitNote = '';
    if (fit !== 'stretch' && matchedSkills.length === 0) {
      fit = 'stretch';
      fitNote = 'No skill could be confirmed in both your material and the posting, so this is rated as a stretch.';
    } else if (fit === 'strong' && gaps.length >= 3) {
      fit = 'good';
      fitNote = 'Several requirements are not covered yet, so this is rated as a good match rather than a strong one.';
    }

    valid.push({ job, fit, fitAdjusted: fit !== item.fit, fitNote, reasons, matchedSkills, gaps });
  }
  return valid;
}

// Task 17.3 - A plain-language explanation built only from validated facts.
function explainRecommendation({ job, fit, fitNote, reasons, matchedSkills, gaps }) {
  const parts = [`${FIT_LABEL[fit]} for ${job.title} at ${job.company}.`];
  if (matchedSkills.length) {
    parts.push(`Your ${joinList(matchedSkills)} ${matchedSkills.length > 1 ? 'skills match' : 'skill matches'} what this posting asks for.`);
  }
  parts.push(...reasons.map(sentence));
  parts.push(gaps.length
    ? `To strengthen your application, focus on: ${gaps.map(gap => gap.replace(/[.!?]+$/, '')).join('; ')}.`
    : 'No major gaps were identified.');
  if (fitNote) parts.push(fitNote);
  return parts.join(' ');
}

module.exports = { containsTerm, validateRecommendations, explainRecommendation };
