// Task 17.5 - Limits for the AI recommendation requests, per signed-in user.
// Each request sends personal data to a third party and uses AI quota, so
//   - only one request per user may run at a time, and
//   - a user may start only a limited number of requests in a time window.
// The limits are kept in memory: they reset when the server restarts.

// Raised when a limit is reached. `retryAfterSeconds` tells the client when to try again.
class RateLimitError extends Error {
  constructor(message, retryAfterSeconds) {
    super(message);
    this.status = 429;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

function describeWait(seconds) {
  if (seconds < 60) return `${seconds} ${seconds === 1 ? 'second' : 'seconds'}`;
  const minutes = Math.ceil(seconds / 60);
  return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
}

function createGuard({ limit = 10, windowMs = 10 * 60 * 1000, now = Date.now, action = 'asked for recommendations' } = {}) {
  const running = new Set();
  const starts = new Map(); // user -> start times inside the window

  function prune(time) {
    for (const [key, times] of starts) {
      const recent = times.filter(start => time - start < windowMs);
      if (recent.length) starts.set(key, recent); else starts.delete(key);
    }
  }

  // Returns a function that must be called when the request ends.
  function acquire(key) {
    const time = now();
    if (starts.size > 500) prune(time);

    if (running.has(key)) {
      throw new RateLimitError('Your previous request is still running. Please wait for it to finish.', 5);
    }

    const recent = (starts.get(key) || []).filter(start => time - start < windowMs);
    if (recent.length >= limit) {
      starts.set(key, recent);
      const wait = Math.max(1, Math.ceil((recent[0] + windowMs - time) / 1000));
      throw new RateLimitError(
        `You have ${action} several times recently. Please try again in ${describeWait(wait)}.`,
        wait
      );
    }

    recent.push(time);
    starts.set(key, recent);
    running.add(key);

    let released = false;
    return () => {
      if (released) return;
      released = true;
      running.delete(key);
    };
  }

  function reset() {
    running.clear();
    starts.clear();
  }

  return { acquire, reset };
}

const recommendationGuard = createGuard({
  limit: Number(process.env.RECOMMENDATION_LIMIT) || 10,
  windowMs: (Number(process.env.RECOMMENDATION_WINDOW_MINUTES) || 10) * 60 * 1000,
});

// Recruiters often review a whole list of applicants, so they get a larger allowance.
const applicantSummaryGuard = createGuard({
  limit: Number(process.env.APPLICANT_SUMMARY_LIMIT) || 30,
  windowMs: (Number(process.env.APPLICANT_SUMMARY_WINDOW_MINUTES) || 10) * 60 * 1000,
  action: 'requested applicant summaries',
});

module.exports = { createGuard, recommendationGuard, applicantSummaryGuard, RateLimitError };
