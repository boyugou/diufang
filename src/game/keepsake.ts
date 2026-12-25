// What stays in this browser of a game with someone on another device, so that it can go on after
// a reload, or on another day.
import type { Ticket } from '../net/link';
import { readPlayer, readState, type Player, type State } from '../net/protocol';
import type { Name } from '../net/sdp';
import { number, orNull, record, string, yes } from '../readers';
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
}
const readKept = record<Kept>(
  {
    id: string,
    at: number(0, Infinity),
    ticket: orNull(
      record<Ticket>({ id: string, stun: yes, hosting: yes, name: record<Name>({ user: string, pass: string }), theirs: string, code: orNull(string) }),
    ),
    state: readState,
    them: orNull(readPlayer),
    sent: yes,
  },
  { by: number(0, Infinity) },
);

const KEY = 'diufang.friend';
/** After this long nobody is looking for the other one any more. */
const STALE = 12 * 3600_000;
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

/**
 * What is left of it by now. The way to the other side does not last, but the game does: it stays until the two go on
 * with it, by a new invitation, or begin another one.
 */
export function leftOf(k: Kept, now = Date.now()): Kept | null {
  if (now - k.at < STALE) return k;
  const log = k.them && k.state?.log;
  if (!log || log.over || log.actions.length < SCRAP) return null;
  // Codes that are out may still be answered.
  return k.ticket?.code ? k : { ...k, ticket: null, sent: false };
}
