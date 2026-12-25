import { fits, markOf } from './code';

/** Where anyone can open the game: "homepage" in package.json, empty as long as it has no address of its own. */
declare const __HOMEPAGE__: string;

/**
 * Whether others can open the address this page is at. A copy opened from a file, one that another app
 * handed to the browser, and our own apps live at addresses that mean nothing elsewhere.
 */
export const reachable = () => /^http/.test(location.protocol) && !window.phone;

/** A link that opens the game on one of its pages, or null if there is no address that others could open. */
export function linkTo(page: string): string | null {
  const home = reachable() ? location.origin + location.pathname : __HOMEPAGE__;
  return home ? `${home}#/${page}` : null;
}
/** A link with an invitation or a reply in it. */
export const linkFor = (code: string) => linkTo(`online/${code}`);

// A reply that comes as a link opens in a tab of its own, while the invitation waits in
// another. The reply is laid down in storage for that one. A phone wakes a tab only when it
// is looked at, so the waiting tab also checks whenever it is shown.
const KEY = 'diufang.reply';

/** Lays down a reply for the tab that waits for it. True if that tab took it at once; otherwise it stays there. */
export async function handOver(reply: string): Promise<boolean> {
  try {
    localStorage.setItem(KEY, reply);
    for (let i = 0; i < 15; i++) {
      await new Promise((r) => setTimeout(r, 100));
      if (localStorage.getItem(KEY) !== reply) return true;
    }
  } catch {
    // no storage here: the reply can still be pasted
  }
  return false;
}

/** Calls `take` with a reply to one of `invites` that was opened in another tab. Returns how to stop waiting. */
export function awaitReply(invites: string[], take: (reply: string) => void): () => void {
  const check = () => {
    try {
      const reply = localStorage.getItem(KEY);
      // Another one may belong to another tab.
      if (!reply || !invites.some((i) => fits(reply, markOf(i)))) return;
      localStorage.removeItem(KEY);
      take(reply);
    } catch {
      // no storage here
    }
  };
  if (!invites.length) return () => {};
  window.addEventListener('storage', check);
  document.addEventListener('visibilitychange', check);
  return () => {
    window.removeEventListener('storage', check);
    document.removeEventListener('visibilitychange', check);
  };
}
