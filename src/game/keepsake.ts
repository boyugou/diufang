// What stays in this browser of a game with someone on another device, so that it can go on after
// a reload, or on another day.
import type { Sent, Ticket } from '../net/link';
import { readPlayer, readState, type Player, type State } from '../net/protocol';
import type { Name } from '../net/sdp';
import { list, number, orNull, record, string, yes } from '../readers';
import { SCRAP } from './store';

export interface Kept {
  /** of the link; one tab at a time may use it */
  id: string;
  /** when it was written */
  at: number;
  ticket: Ticket | null;
  state: State | null;
  them: Player | null;
  sent: boolean;
  /** the last invitation between the two */
  by?: number;
  /** The two were connected when it was written. Versions up to 1.1 do not say. */
  open?: boolean;
}
const readName = record<Name>({ user: string, pass: string });
const readKept = record<Kept>(
  {
    id: string,
    at: number(0, Infinity),
    ticket: orNull(
      record<Ticket>(
        { id: string, stun: yes, hosting: yes, name: readName, theirs: string, code: orNull(string) },
        { earlier: list(record<Sent>({ name: readName, invite: string }, { lapsed: yes }), 0, 10) },
      ),
    ),
    state: readState,
    them: orNull(readPlayer),
    sent: yes,
  },
  { by: number(0, Infinity), open: yes },
);

const KEY = 'diufang.friend';
/** After this long nobody is looking for the other one any more. */
const STALE = 12 * 3600_000;
/** So often a page writes that the two are still at the board, and after so long without that it sleeps or is gone. */
export const BEAT = 60_000;
const SILENT = 5 * BEAT;
/** Each tab has its own friend. */
const here = () => sessionStorage;
/** The copy for all of them is for when a tab is gone. */
const everywhere = () => localStorage;

function read(store: () => Storage): Kept | null {
  try {
    return readKept(JSON.parse(store().getItem(KEY) ?? 'null')) ?? null;
  } catch {
    return null;
  }
}
/** What this tab was doing. */
export const ownKept = () => read(here);
/** What was done last, in whatever tab. */
export const lastKept = () => read(everywhere);

export function keep(k: Kept) {
  for (const store of [here, everywhere]) {
    try {
      store().setItem(KEY, JSON.stringify(k));
    } catch {
      // no storage here: after a reload the game is gone
    }
  }
}
export function forget(id: string) {
  for (const store of [here, everywhere]) if (read(store)?.id === id) store().removeItem(KEY);
}

/** Calls `run` when another page has written something, also if that was while this one slept. */
export function whenKept(run: () => void): () => void {
  const look = (e: Event) => {
    if (!(e instanceof StorageEvent) || e.key === KEY) run();
  };
  window.addEventListener('storage', look);
  document.addEventListener('visibilitychange', look);
  return () => {
    window.removeEventListener('storage', look);
    document.removeEventListener('visibilitychange', look);
  };
}

export const isRecent = ({ at }: Kept, now = Date.now()) => now - at < STALE;
/** Whether the two are at the board on the page that wrote this. */
export const isBusy = ({ open = true, at }: Kept, now = Date.now()) => open && now - at < SILENT;

/**
 * Whether it is for the page that wrote `k` to go on with the game of `mine`: it has got further. Of two that are
 * equally far, it is the one where the two are at the board, or else the one whose link is younger.
 */
export function isAhead(k: Kept, mine: Kept): boolean {
  const [a, b] = [k.state?.log, mine.state?.log];
  if (!a || !b || a.match !== b.match) return false;
  const by = [a.game - b.game, a.cuts - b.cuts, a.actions.length - b.actions.length, +!!k.open - +!!mine.open].find((n) => n);
  return by ? by > 0 : k.id > mine.id;
}

/** Whether another page has gone on since with what this one was doing: as the same player, or by another invitation. Then `own` is a picture of the past. */
export const hasPassed = (last: Kept, own: Kept): boolean => (last.id === own.id ? last.at > own.at : isAhead(last, own));

/**
 * What is left of it by now. The way to the other side does not last, but the game does: it stays until the two go on
 * with it, by a new invitation, or begin another one.
 */
export function leftOf(k: Kept, now = Date.now()): Kept | null {
  // A code that is out may still be answered.
  if (isRecent(k, now) || k.ticket?.code) return k;
  const log = k.them && k.state?.log;
  return log && !log.over && log.actions.length >= SCRAP ? { ...k, ticket: null, sent: false } : null;
}
