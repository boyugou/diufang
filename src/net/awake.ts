// A phone that locks itself stops answering, and the other player sees the line go dead.
// So the screen stays on for as long as someone is on the line, or about to be.

let wanted = false;
let lock: Promise<WakeLockSentinel | null> | null = null;

export function keepAwake(on: boolean) {
  if (on === wanted) return;
  wanted = on;
  if (on) {
    ask();
    document.addEventListener('visibilitychange', ask);
  } else {
    document.removeEventListener('visibilitychange', ask);
    void lock?.then((l) => l?.release());
    lock = null;
  }
}

/** Browsers take the lock back whenever the page is hidden, so this runs again when it returns. */
function ask() {
  if (document.visibilityState === 'visible') lock = navigator.wakeLock?.request('screen').catch(() => null) ?? null;
}
