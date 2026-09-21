const PENDING_KEY = "probe-welcome-pending";
const SEEN_KEY = "probe-welcome-seen";

function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private mode: the intro is skipped next launch.
  }
}

function remove(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    // Nothing to clear.
  }
}

/** First successful activate on this device, until the user dismisses Welcome. */
export function markWelcomePending() {
  if (read(SEEN_KEY) === "1") return;
  write(PENDING_KEY, "1");
}

export function welcomeIsPending() {
  return read(PENDING_KEY) === "1" && read(SEEN_KEY) !== "1";
}

export function dismissWelcome() {
  remove(PENDING_KEY);
  write(SEEN_KEY, "1");
}
