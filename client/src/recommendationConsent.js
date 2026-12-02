// Task 17.5 - Remembers, per account and in this browser only, that the job seeker agreed
// to send their resume and profile to Google Gemini. Only a yes/no value is stored,
// never any resume, profile or recommendation content.

const keyFor = userId => `careerconnect.recommendationConsent.${userId}`;

export function readConsent(userId) {
  if (userId == null) return false;
  try {
    return localStorage.getItem(keyFor(userId)) === 'yes';
  } catch {
    return false; // storage unavailable: ask every time
  }
}

export function saveConsent(userId, agreed) {
  if (userId == null) return;
  try {
    if (agreed) localStorage.setItem(keyFor(userId), 'yes');
    else localStorage.removeItem(keyFor(userId));
  } catch {
    // Storage unavailable: the choice only lasts for this page.
  }
}
