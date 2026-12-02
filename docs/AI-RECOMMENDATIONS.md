# AI job recommendations (US-17)

This document explains how the **Recommended Jobs** feature uses AI, how its output is checked,
what it cannot do, and how to configure the model. It is the reference for `POST /api/recommendations`.

- [What the feature is, and is not](#what-the-feature-is-and-is-not)
- [How a request flows](#how-a-request-flows)
- [Model configuration](#model-configuration)
- [How the AI output is validated](#how-the-ai-output-is-validated)
- [Limitations](#limitations)
- [Privacy](#privacy)
- [API reference](#api-reference)
- [Checking it with a real key](#checking-it-with-a-real-key)
- [Changing the prompt, schema or limits](#changing-the-prompt-schema-or-limits)
- [Where the code is](#where-the-code-is)

## What the feature is, and is not

A signed-in job seeker asks for recommendations. The server sends their profile, one resume and up
to 20 open job postings to Google Gemini. Gemini proposes which postings fit and why. The server
**checks that proposal against its own data** and turns what survives into the response.

It is **guidance for the job seeker**. It is not a hiring tool:

- Recruiters never see recommendations, and nothing is shared with them.
- The fit rating (`strong`, `good`, `stretch`) is not a score, is not comparable between people, and says
  nothing about hiring odds or suitability.
- Nothing is saved: no recommendation is stored, and nothing in the database changes.

## How a request flows

1. **Access.** The caller must be a signed-in job seeker. The body must contain `consent: true`, and
   `resumeId` (if present) must be a positive integer. This is checked before any personal data is read.
2. **Gather** (`recommendationInputs.js`). Read the job seeker's profile, the chosen resume (default: the
   latest upload) and its text, and the available jobs. A job is available when it is `open`, its
   deadline has not passed, and the job seeker has not already applied. Newest first.
3. **Limit.** One request per user at a time, and a maximum number per time window (see
   [Rate limits](#rate-limits)).
4. **Prepare** (`jobRecommendations.js`). Keep the 20 newest jobs. Remove contact details and the job
   seeker's name. Shorten long text. Build one JSON document with the job seeker and the postings.
5. **Ask Gemini.** One call with a fixed system prompt, a JSON response schema and a timeout.
6. **Validate** (`recommendationExplanations.js`). Check and correct the reply (see
   [validation](#how-the-ai-output-is-validated)).
7. **Explain.** The server writes an `explanation` paragraph from the validated facts.
8. **Respond.** Return the result with `Cache-Control: private, no-store`. The browser shows it and
   keeps it in memory only.

If there are no available jobs, or the job seeker has nothing to go on (no resume, no skills, no
headline, no bio), steps 4 to 6 are skipped and Gemini is not called.

## Model configuration

### Environment variables

Set these in `server/.env` (see `server/.env.example`). They are read **once, when the server starts**:
restart the server after changing them. `npm run dev` restarts on source changes, not on `.env` changes.

| Variable | Default | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | none | Google AI Studio key. Without a key (and without `GOOGLE_API_KEY`) every request fails with 503 "temporarily unavailable"; the rest of the app is not affected. |
| `GOOGLE_API_KEY` | none | Accepted instead of `GEMINI_API_KEY`. **If both are set, the Google SDK uses `GOOGLE_API_KEY`** and prints a warning. |
| `GEMINI_MODEL` | `gemini-3.5-flash` | Model name sent with every request. |
| `RECOMMENDATION_LIMIT` | `10` | Requests one user may start per window. |
| `RECOMMENDATION_WINDOW_MINUTES` | `10` | Length of that window. |

Notes:

- **`GEMINI_MODEL` is shared.** Resume feedback (US-15), the resume-to-job match and job
  recommendations all use the same helper, so changing it changes all three.
- A missing, zero or non-numeric `RECOMMENDATION_LIMIT` or `RECOMMENDATION_WINDOW_MINUTES` falls back
  to the default. There is no value that turns the limit off, and a **negative** limit would refuse every request.
- The model name is passed as given. A model name or API key that Google does not accept makes every
  request fail with **502** ("could not be generated"), because Gemini answers with a client error.

### What is sent with every request

| Setting | Value |
| --- | --- |
| System prompt | `SYSTEM_PROMPT` in `server/src/jobRecommendations.js` |
| Response format | `application/json`, constrained by a JSON schema built from the same Zod schema the server validates with, so the two cannot drift apart |
| Timeout | 45 seconds per attempt |
| Retry | One retry after 1.5 seconds, **only** when Gemini answers 503 (overloaded) |
| Temperature, top-p, output length | Not set: the provider's defaults apply |

A request that needs the retry can take about 92 seconds in the worst case (45 + 1.5 + 45). The
page gives up after 100 seconds. Each request makes one Gemini call, or two when the retry happens,
so the limits above also cap quota use.

Because no temperature is set, **the same inputs can give different recommendations** on different requests.

### Size limits

These are constants in the code. Changing one needs a code change and updated tests.

| Limit | Value | File |
| --- | --- | --- |
| Postings sent to Gemini | 20 (newest) | `jobRecommendations.js` |
| Recommendations returned | at most 10 | `jobRecommendations.js` |
| Posting description / requirements sent | 600 / 400 characters | `jobRecommendations.js` |
| Profile: headline / location / about | 200 / 100 / 1,500 characters | `jobRecommendations.js` |
| Profile: skills | 50 skills, 60 characters each | `jobRecommendations.js` |
| Posting: title / company | 150 / 100 characters | `jobRecommendations.js` |
| Resume text | 30,000 characters. Longer is **rejected** (422), not cut | `resumeFeedback.js` |
| Browser timeout | 100 seconds | `client/src/pages/RecommendedJobs.jsx` |

There is no separate limit on the total request size: it is bounded by the limits above.

### Rate limits

`server/src/aiRequestGuard.js` allows **one running request per user** (a second one gets 429 with
`retryAfterSeconds: 5`) and at most `RECOMMENDATION_LIMIT` started requests per user per window (429 with
the time left). The counters live in the server's memory: they **reset when the server restarts and are not
shared between several server processes**.

### Changing the model

1. Pick a model that supports **system instructions** and **JSON-schema constrained output**. Prefer a
   fixed, versioned model name over a moving alias if Google offers one, so behaviour does not change unannounced.
2. Set `GEMINI_MODEL` and restart the server.
3. Try it with a real key ([checklist below](#checking-it-with-a-real-key)) on a few realistic resumes.
4. Remember it also changes resume feedback and the resume-to-job match: try those too.

The automated tests use a fake Gemini client, so **they cannot tell you whether a different model gives good
or even valid answers**.

## How the AI output is validated

The AI is treated as an untrusted source of *suggestions*. Everything shown to the job seeker passes
these layers:

| # | Layer | Rule | If it fails |
| --- | --- | --- | --- |
| 1 | Input | Inputs are data, not instructions. The prompt says so, and posting and resume text appear only inside the data document, never in the system prompt | n/a |
| 2 | Shape | The reply must be JSON that matches the schema: a `summary` of 1 to 1,000 characters; at most 10 recommendations; each with an integer `jobId`, a `fit` of `strong`/`good`/`stretch`, 1 to 4 `reasons` (up to 500 characters), up to 10 `matchedSkills` (100) and up to 4 `gaps` (300) | **502** |
| 3 | Real job | `jobId` must be one of the postings that were sent. Unknown ids are dropped; each job appears once (the first valid entry wins) | Dropped. If the AI returned recommendations but **none** are valid: **502** |
| 4 | Reasons | Reasons are trimmed. A recommendation with no non-blank reason is dropped | Dropped |
| 5 | Matched skills | A skill must appear as a **whole word or phrase, case-insensitively, in both** the job seeker's own material (headline, about, skills, resume) and the posting. So "Java" does not match "JavaScript", and "C++" and "Node.js" work. Repeats are removed | Skill removed |
| 6 | Gaps | A gap that appears, as a phrase, in the job seeker's own material contradicts it | Gap removed |
| 7 | Fit consistency | A `strong` or `good` fit with **no** confirmed matched skill becomes `stretch`. A `strong` fit with **three or more** gaps becomes `good` | Fit lowered, `fitAdjusted: true`, and a sentence in the explanation says so. Fits are never raised |
| 8 | Our data | Job details (title, company, location, type, category, deadline) come from the database. The AI's version is never shown | n/a |
| 9 | Order | Recommendations are sorted by fit; within a fit level the AI's order is kept | n/a |
| 10 | Explanation | The `explanation` is written by the server from the validated fit, skills, reasons and gaps, in a fixed pattern | n/a |
| 11 | Browser | The page re-checks the response: it must be an object with a `recommendations` array; entries need an integer job id, text title and company, a known fit and a text explanation; repeated ids are skipped. Nothing usable means an error, not a blank page | Entry skipped, or error |
| 12 | Display | All text is shown as text, never as HTML | n/a |

The prompt also tells the model not to infer protected traits (age, gender, ethnicity, religion,
disability, nationality or similar), not to rank people against others, not to predict hiring
outcomes, and not to give numeric scores. These are requests to the model, **not** something the server can check.

## Limitations

Validation removes some kinds of error. It does not make the output correct.

### Accuracy

- **Reasons, gaps and the summary are the AI's own words.** The server checks their length and that
  they are not blank, not that they are true. A reason can claim experience the resume does not show, and the
  `explanation` repeats it. The `summary` is only length-checked and may not agree with the list.
- **Gaps are not checked against the posting.** The server only removes gaps the job seeker's material
  contains. A gap can be wrong, trivial, or miss a real requirement.
- **Skill matching is literal.** Synonyms and abbreviations ("JS" for "JavaScript") and some plurals
  ("API" in the posting, "APIs" in the resume) are not matched, so real matches can be removed.
  A downgrade to `stretch` can follow.
- **The fit rating is a judgment, not a measurement.** It is the model's opinion with two consistency rules
  applied. It is not calibrated and can change between requests.
- **Recommendations are not exhaustive.** Only the 20 newest available jobs are considered, and the model
  sees only the first 600 characters of each description and 400 of its requirements. A good job that is
  older or ranks beyond that is never suggested, and a requirement late in a long posting is invisible.
- **Quality has not been measured.** The repository has no evaluation set, and the automated tests fake
  Gemini. They prove the checks work; they do not prove the real model recommends well.
- English prompts only. Resumes or postings in other languages have not been tried.

### Safety and fairness

- **Prompt injection is reduced, not eliminated.** Text in a resume or posting can try to steer the model.
  The prompt, the fixed schema and the checks above limit the damage: the AI has no tools and cannot read or change
  data, every job is checked against the database, and all text is displayed as text. A successful
  injection can still change which jobs are suggested, their order, rating and wording.
- **Bias is possible.** The instruction not to consider protected traits is a request to the model. Resumes can
  contain such information and models can reflect biases. Nothing checks for this. This is one reason the
  output is shown only to the job seeker and never used to rank, filter or screen candidates.

### Privacy and data sharing

- **Data goes to a third party.** See [Privacy](#privacy). Google's terms for the key's plan apply; on the free
  tier Google may use inputs to improve its models, and the project cannot promise zero retention.
- **Redaction is partial.** Email addresses, links and 10-digit North American style phone numbers are
  replaced, and so is the job seeker's **full name exactly as in their profile** (any capitalisation or spacing).
  Not removed: addresses, employers, schools, references, dates of birth, initials, "Last, First" forms,
  phone numbers in other formats, and anything in the resume that does not match those patterns. The page says
  so, and tells the job seeker to edit their resume first if they do not want such details shared.

### Operations

- **Not all failures can be seen.** The shared AI helper logs unexpected errors and Gemini errors other
  than 429/5xx, with the prefix "AI resume feedback" even for recommendations. When a reply fails the schema
  or the checks above (a 502), **nothing is logged and nothing is counted**, so a model change that makes
  answers unusable shows up only as users seeing errors.
- **Limits are per process.** See [Rate limits](#rate-limits).
- **Text extraction.** Only PDF and DOCX resumes with readable text work. A scanned PDF with no text
  fails with 422.
- **Slow requests.** Up to about 92 seconds in the worst case; users can cancel.

## Privacy

| What | Behaviour |
| --- | --- |
| Consent | Required on every request (`consent: true`). The page asks once per account and remembers only yes/no in the browser (`careerconnect.recommendationConsent.<user id>`). Unticking the box withdraws it |
| Sent to Gemini | Resume text, profile headline, location, about and skills, and the open postings (title, company, location, type, category, shortened description and requirements) |
| Removed first | Email addresses, links, phone numbers (see [Redaction is partial](#privacy-and-data-sharing)), and the job seeker's full name, in every field including the postings |
| Never sent | Account email, password, phone and LinkedIn from the profile, other users' data, the job seeker's applications, and anything from the request body other than `consent` and `resumeId` |
| Stored | Nothing. Resume text, the prompt and the result exist only while the request runs. The browser keeps the result in memory only |
| Logged | No resume, profile or posting content |
| Caching | `Cache-Control: private, no-store` |

## API reference

`POST /api/recommendations`. Requires a `Bearer` token for a **job seeker**.

Request body:

```json
{ "consent": true, "resumeId": 12 }
```

`consent` must be `true`. `resumeId` is optional; the latest resume is used by default, and the resume must
belong to the caller.

Response `200` (illustrative):

```json
{
  "summary": "Your React experience fits several open roles.",
  "resume": { "id": 12, "originalName": "cv.pdf" },
  "recommendations": [
    {
      "job": { "id": 7, "title": "Frontend Developer", "company": "Acme", "location": "Montreal",
               "type": "Full-time", "category": "IT", "application_deadline": null },
      "fit": "strong",
      "fitAdjusted": false,
      "explanation": "Strong match for Frontend Developer at Acme. Your React skill matches what this posting asks for. Built React dashboards. To strengthen your application, focus on: Docker experience.",
      "reasons": ["Built React dashboards."],
      "matchedSkills": ["React"],
      "gaps": ["Docker experience"]
    }
  ]
}
```

`resume` is `null` when the job seeker has no resume. `recommendations` can be empty.

| Status | Meaning |
| --- | --- |
| 200 | Recommendations (possibly none) |
| 400 | `resumeId` is not a positive integer, or `consent` is not `true`. Nothing was read or sent |
| 401 | Not signed in, or the session expired |
| 403 | Not a job seeker |
| 404 | The resume is not the caller's or does not exist, its file is missing, or the profile is missing |
| 422 | Nothing to go on (no resume, skills, headline or bio), the resume is too long (over 30,000 characters), or its text cannot be read |
| 429 | Another request is still running (`retryAfterSeconds: 5`), or too many requests. Includes `retryAfterSeconds` and a `Retry-After` header |
| 502 | Gemini's reply was unusable (not JSON, wrong shape, or no valid recommendation), or Gemini rejected the request (for example an invalid model name or API key) |
| 503 | No API key, or Gemini is overloaded or unavailable |
| 504 | Gemini did not answer in time |

Messages for 502, 503 and 504 are written for recommendations and never include details from the AI service.

## Checking it with a real key

Automated tests never call Gemini. After changing the model, the prompt or the key, check by hand:

1. Put a key in `server/.env`, restart the server, and sign in as a job seeker with a profile and an
   uploaded resume. Make sure at least a few open jobs exist.
2. In the app open **Recommended**, tick the box and click **Find recommended jobs**. Or with `curl`:

   ```bash
   curl -s -X POST http://localhost:4000/api/recommendations \
     -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
     -d '{"consent": true}'
   ```

3. Check that:
   - the answer is `200` within about a minute, with recommendations that make sense for the resume;
   - every matched skill really appears in the resume and the posting;
   - gaps are real requirements the resume does not show;
   - the explanation reads well and no recommendation is for a job that is closed, expired or already applied for;
   - repeating the request gives broadly similar results.
4. Try the failure paths: no key (expect 503), a bad `GEMINI_MODEL` (expect 502), and two quick requests
   (expect 429 on the second).
5. Repeat on a few different resumes (short, long, different fields). If you see many 502 errors, the model
   is probably not following the schema well: try another model.

## Changing the prompt, schema or limits

- **Prompt.** Edit `SYSTEM_PROMPT` in `jobRecommendations.js`. A test checks that the safety rules are
  still present: the instructions to treat input as untrusted data, to use only listed job ids, to avoid
  protected traits, to avoid hiring predictions and to avoid numeric scores. Keep those rules.
- **Schema.** Edit the Zod schema in `jobRecommendations.js`. The JSON schema sent to Gemini is generated from
  it. If you change the response shape, update `normalizeRecommendations` in `client/src/recommendationsApi.js`
  and the contract test in `recommendations-integration.test.js`.
- **Validation rules.** Edit `recommendationExplanations.js` and `recommendation-explanations.test.js` together.
- **Size limits.** They are asserted in `recommendations-integration.test.js` and
  `recommendation-edge-cases.test.js`; update the tests with the constants.
- If the **fit rules** (layer 7) change, also update the wording in the explanation text.

Run `npm test` in `server` and `client` after any of these.

## Where the code is

| Area | File |
| --- | --- |
| Route, consent, error wording | `server/src/routes/recommendations.js` |
| Gathering profile, resume and jobs | `server/src/recommendationInputs.js` |
| Prompt, schema, redaction, calling Gemini | `server/src/jobRecommendations.js` |
| Shared Gemini helper (model, timeout, retry, errors) | `server/src/resumeFeedback.js` |
| Validation and explanations | `server/src/recommendationExplanations.js` |
| Rate limits | `server/src/aiRequestGuard.js` |
| Page, card, API calls, consent storage | `client/src/pages/RecommendedJobs.jsx`, `client/src/components/RecommendationCard.jsx`, `client/src/recommendationsApi.js`, `client/src/recommendationConsent.js` |
| Tests | see the table in `docs/database.md` under "Tests (Task 17.6)" |
