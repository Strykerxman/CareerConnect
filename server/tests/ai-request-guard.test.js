const { createGuard, RateLimitError } = require('../src/aiRequestGuard');

function guardWithClock(options) {
  const clock = { time: 1_000_000 };
  const guard = createGuard({ ...options, now: () => clock.time });
  return { guard, clock };
}

describe('AI request guard', () => {
  test('allows one running request per user, and releases it once', () => {
    const { guard } = guardWithClock({ limit: 10 });
    const release = guard.acquire(1);
    expect(() => guard.acquire(1)).toThrow(RateLimitError);
    expect(() => guard.acquire(1)).toThrow(/still running/);
    guard.acquire(2)(); // another user is fine
    release();
    release(); // releasing twice is harmless
    expect(() => guard.acquire(1)()).not.toThrow();
  });
  test('limits requests inside the window and reports when to retry', () => {
    const { guard, clock } = guardWithClock({ limit: 2, windowMs: 60_000 });
    guard.acquire(1)();
    clock.time += 10_000;
    guard.acquire(1)();
    clock.time += 5_000;
    let error;
    try { guard.acquire(1); } catch (e) { error = e; }
    expect(error).toBeInstanceOf(RateLimitError);
    expect(error.status).toBe(429);
    expect(error.retryAfterSeconds).toBe(45);
    expect(error.message).toMatch(/try again in 45 seconds/);
  });
  test('allows requests again as old ones leave the window', () => {
    const { guard, clock } = guardWithClock({ limit: 1, windowMs: 60_000 });
    guard.acquire(1)();
    expect(() => guard.acquire(1)).toThrow(RateLimitError);
    clock.time += 60_000;
    expect(() => guard.acquire(1)()).not.toThrow();
  });
  test('reports minutes for longer waits and never reports zero', () => {
    const { guard, clock } = guardWithClock({ limit: 1, windowMs: 10 * 60_000 });
    guard.acquire(1)();
    expect(() => guard.acquire(1)).toThrow(/10 minutes/);
    clock.time += 10 * 60_000 - 400;
    let error;
    try { guard.acquire(1); } catch (e) { error = e; }
    expect(error.retryAfterSeconds).toBe(1);
    expect(error.message).toMatch(/1 second\./);
  });
  test('a refused request does not use up the allowance', () => {
    const { guard } = guardWithClock({ limit: 1 });
    const release = guard.acquire(1);
    expect(() => guard.acquire(1)).toThrow(/still running/);
    release();
    expect(() => guard.acquire(1)).toThrow(/several times/);
  });
  test('reset clears everything', () => {
    const { guard } = guardWithClock({ limit: 1 });
    guard.acquire(1);
    guard.reset();
    expect(() => guard.acquire(1)).not.toThrow();
  });
});
