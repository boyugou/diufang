import type { Side } from '../engine/engine';
import { isSmall, RULE_RANGES, SMALL_RANGES, type RuleSpec } from '../engine/rules';
import { fingerprint } from './fingerprint';
import { cleanName, type Note, type Terms } from './protocol';
import { formOf, type Form, type Peer, type Route } from './sdp';
import { LinkError } from './trouble';

// A code is a letter that says what it is, the packed description, and three characters
// of checksum. Letters and digits only: chat apps cannot take any of it for markup, and a
// double click selects all of it. The letters are for 丢 and 方; a new format takes new ones.
//
// An invitation also says who sends it and to which game, for the guest to read. With a board that
// first came later it has a letter of its own, so that older versions say that they are too old.

export type Kind = 'invite' | 'reply';
const LETTER: Record<Kind, string> = { invite: 'D', reply: 'F' };
const LARGE = 'E';

const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const ICE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const HEX = '0123456789abcdef';
const CHECK = 3;
/** as many as `readSdp` ever lets through */
const MAX_ROUTES = 9;

/**
 * Passes a number below `range` through. Writing, it stores the number; reading, it
 * ignores its argument and returns the stored one. One walk over the fields does both,
 * so reader and writer cannot fall out of step.
 */
type Tape = (value: bigint, range: bigint) => bigint;

const FORMS: Form[] = ['v4', 'v6', 'name'];
const toHex = (n: bigint, digits: number) => n.toString(16).padStart(digits, '0');

function toNumber(address: string): bigint {
  const form = formOf(address);
  if (form === 'v4') return address.split('.').reduce((n, x) => n * 256n + BigInt(x), 0n);
  if (form === 'name') return BigInt('0x' + address.slice(0, 36).replaceAll('-', ''));
  const [head, tail] = address.split('::').map((s) => (s ? s.split(':') : []));
  const gap = tail ? Array<string>(8 - head.length - tail.length).fill('0') : [];
  return [...head, ...gap, ...(tail ?? [])].reduce((n, x) => n * 65536n + BigInt('0x' + x), 0n);
}

function toAddress(form: Form, n: bigint): string {
  if (form === 'v4') return [24n, 16n, 8n, 0n].map((s) => (n >> s) & 255n).join('.');
  const hex = toHex(n, 32);
  if (form === 'v6') return hex.match(/.{4}/g)!.join(':');
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-') + '.local';
}

interface Content {
  peer: Peer;
  /** ties a reply to the invitation it answers */
  tag: number;
  note: Note | null;
}

function walk(tape: Tape, { peer: p, tag, note }: Content, large: boolean): Content {
  const num = (value: number, range: number) => Number(tape(BigInt(value), BigInt(range)));
  const yes = (value: boolean) => num(value ? 1 : 0, 2) === 1;
  const word = (s: string) => {
    // Firefox writes hex, the others the 64 characters that ICE allows.
    const letters = yes(!/^[0-9a-f]+$/.test(s)) ? ICE : HEX;
    const length = num(s.length, 64);
    return Array.from({ length }, (_, i) => letters[num(letters.indexOf(s[i]), letters.length)]).join('');
  };
  const route = (r: Route): Route => {
    const outer = yes(r.outer);
    const form = FORMS[num(FORMS.indexOf(formOf(r.address)), FORMS.length)];
    return { outer, port: num(r.port, 65536), address: toAddress(form, tape(toNumber(r.address), form === 'v4' ? 1n << 32n : 1n << 128n)) };
  };
  const text = (s: string) => {
    const bytes = new TextEncoder().encode(s);
    return new TextDecoder().decode(Uint8Array.from({ length: num(bytes.length, 128) }, (_, i) => num(bytes[i] ?? 0, 256)));
  };
  const seconds = (ms: number) => num(Math.round(ms / 1000), 86_401) * 1000;
  const terms = ({ rule, clock, side }: Terms): Terms => ({
    rule: Object.fromEntries(
      Object.entries(large ? RULE_RANGES : SMALL_RANGES).map(([key, [min, max, count]]) => {
        const v = rule[key as keyof RuleSpec];
        const one = (x: number) => min + num(x - min, max - min + 1);
        return [key, count ? Array.from({ length: count }, (_, i) => one((v as number[])[i])) : one(v as number)];
      }),
    ) as unknown as RuleSpec,
    clock: yes(clock !== null) ? { game: seconds(clock?.game ?? 0), turn: seconds(clock?.turn ?? 0), byStones: yes(clock?.byStones ?? false) } : null,
    side: num(side, 2) as Side,
  });
  return {
    tag: num(tag, DIGITS.length),
    peer: {
      user: word(p.user),
      pass: word(p.pass),
      print: toHex(tape(BigInt('0x' + p.print), 1n << 256n), 64),
      routes: Array.from({ length: num(p.routes.length, MAX_ROUTES + 1) }, (_, i) => route(p.routes[i] ?? NOWHERE)),
    },
    note: yes(note !== null) ? { name: cleanName(text(note?.name ?? '')), terms: terms(note?.terms ?? NO_TERMS) } : null,
  };
}

// What goes in while reading, where only the shape matters.
const NOWHERE: Route = { address: '0.0.0.0', port: 0, outer: false };
const NO_TERMS: Terms = {
  rule: Object.fromEntries(Object.entries(RULE_RANGES).map(([key, [min, , count]]) => [key, count ? Array<number>(count).fill(min) : min])) as unknown as RuleSpec,
  clock: null,
  side: 0,
};
const NOTHING: Content = { peer: { user: '', pass: '', print: '0', routes: [] }, tag: 0, note: null };

function digits(n: number | bigint): string {
  let out = '';
  for (let rest = BigInt(n); rest > 0n; rest /= 62n) out = DIGITS[Number(rest % 62n)] + out;
  return out;
}

const hash = (text: string) => fingerprint(new TextEncoder().encode(text));
const checksum = (text: string) => digits(hash(text) % 62 ** CHECK).padStart(CHECK, '0');

/** What an invitation is known by. It stays the same when its note is changed, so that replies to either wording fit. */
export const markOf = (invite: string) => hash(unpack(invite, 'invite').peer.pass);
const tagOf = (invite: string) => markOf(invite) % DIGITS.length;
/** Whether a reply may answer the invitation with this mark. One in 62 of all others passes as well. */
export const fits = (reply: string, mark: number) => unpack(reply, 'reply').tag === mark % DIGITS.length;
/** Whether replies could not tell these two invitations apart. */
export const alike = (a: string, b: string) => tagOf(a) === tagOf(b);

/** Packs a description: as the reply to `invite`, or else as an invitation, with a note if there is one. */
export function toCode(peer: Peer, invite?: string, note: Note | null = null): string {
  const large = note !== null && !isSmall(note.terms.rule);
  let sum = 0n;
  let unit = 1n;
  walk(
    (value, range) => {
      sum += value * unit;
      unit *= range;
      return value;
    },
    { peer, tag: invite ? tagOf(invite) : 0, note },
    large,
  );
  const body = (large ? LARGE : LETTER[invite ? 'reply' : 'invite']) + digits(sum);
  return body + checksum(body);
}

/** Reads a code back. `invite` is the one a reply has to answer. */
export function fromCode(code: string, want: Kind, invite?: string): Peer {
  const { peer, tag } = unpack(code, want);
  if (invite && tag !== tagOf(invite)) throw new LinkError('stale');
  return peer;
}

/** What an invitation says about the game, if it says anything. */
export const noteIn = (invite: string): Note | null => unpack(invite, 'invite').note;

function unpack(code: string, want: Kind): Content {
  const body = code.slice(0, -CHECK);
  if (code.length > 1000 || /[^0-9A-Za-z]/.test(code) || checksum(body) !== code.slice(-CHECK)) throw new LinkError('damaged');
  const kind = kindOf(code);
  if (!kind) throw new LinkError('newer');
  if (kind !== want) throw new LinkError(want === 'reply' ? 'needsReply' : 'needsInvite');

  let rest = 0n;
  for (const c of body.slice(1)) rest = rest * 62n + BigInt(DIGITS.indexOf(c));
  const content = walk(
    (_, range) => {
      const value = rest % range;
      rest /= range;
      return value;
    },
    NOTHING,
    code[0] === LARGE,
  );
  // The checksum only catches accidents. Anyone can make up a code that passes it.
  const { user, pass, routes } = content.peer;
  if (rest !== 0n || user.length < 4 || pass.length < 22 || routes.some((r) => r.port === 0)) throw new LinkError('damaged');
  return content;
}

export const kindOf = (code: string): Kind | null =>
  code[0] === LETTER.invite || code[0] === LARGE ? 'invite' : code[0] === LETTER.reply ? 'reply' : null;

/**
 * Finds the code in whatever was pasted or scanned: the code alone, a link that carries
 * it, or a message around either. Some apps break long words, so spaces are tried away.
 */
export function findCode(text: string): string | null {
  for (const t of [text, text.replace(/[\s\u200b-\u200d\ufeff]+/g, '')]) {
    for (const [word] of t.matchAll(/[0-9A-Za-z]{60,1000}/g)) {
      if (checksum(word.slice(0, -CHECK)) === word.slice(-CHECK)) return word;
    }
  }
  return null;
}
