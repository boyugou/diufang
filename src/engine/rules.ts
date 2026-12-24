import data from '../../rules/presets.json';
import { list, record, whole, type Read } from '../readers';

/** Mirrors `Rule` in engine/src/rule.rs; field order is the wire order. */
export interface RuleSpec {
  cols: number;
  rows: number;
  hand: [number, number];
  centerFirst: number;
  noCorners: number;
  /** 0 nothing, 1 lift at once, 2 mark and lift later, 3 tally and settle at the end */
  placeMode: number;
  press: number;
  pressBonus: number;
  pressFirst: number;
  moveFirst: number;
  slide: number;
  palace: number;
  square: number;
  lineEdge: number;
  lineInner: number;
  diag: number[];
  tigerBig: number;
  tigerSmall: number;
  protect: number;
  loseBelow: number;
  /** what becomes of a side that cannot move: 0 it loses, 1 the enemy has to lift a stone of his own, 2 both take another one of the other's */
  stuck: number;
  quiet: number;
  /** and then: 0 a draw, 1 more stones left wins, 2 more stones taken wins */
  quietResult: number;
  repeat: number;
  surround: number;
}

export interface RuleText {
  name: string;
  tag: string;
  brief: string;
}

export interface RuleSet {
  id: string;
  zh: RuleText;
  en: RuleText;
  engine: RuleSpec;
  sources: string[];
  gap: { zh: string; en: string };
}

export const PRESETS = data as unknown as RuleSet[];

export const presetById = (id: string) => PRESETS.find((p) => p.id === id);

export function encodeRule(r: RuleSpec): Uint8Array {
  const b = [
    r.cols, r.rows, r.hand[0], r.hand[1], r.centerFirst, r.noCorners, r.placeMode, r.press, r.pressBonus,
    r.pressFirst, r.moveFirst, r.slide, r.palace, r.square, r.lineEdge, r.lineInner, ...r.diag, r.tigerBig,
    r.tigerSmall, r.protect, r.loseBelow, r.stuck, r.quiet, r.quietResult, r.repeat, r.surround,
  ];
  const out = new Uint8Array(40);
  out.set(b);
  return out;
}

/**
 * What the numbers of a rule set may be: least, most, and how many if it is a list. Wide enough
 * for any rules someone may make up, narrow enough to keep the engine out of trouble. Invitations
 * carry them in this order.
 */
export const RULE_RANGES: { [K in keyof RuleSpec]: [min: number, max: number, count?: number] } = {
  cols: [3, 15],
  rows: [3, 15],
  hand: [1, 113, 2],
  centerFirst: [0, 1],
  noCorners: [0, 1],
  placeMode: [0, 3],
  press: [0, 2],
  pressBonus: [0, 1],
  pressFirst: [0, 2],
  moveFirst: [0, 2],
  slide: [0, 1],
  palace: [0, 1],
  square: [0, 9],
  lineEdge: [0, 9],
  lineInner: [0, 9],
  diag: [0, 9, 6],
  tigerBig: [0, 9],
  tigerSmall: [0, 9],
  protect: [0, 2],
  loseBelow: [1, 32],
  stuck: [0, 2],
  quiet: [0, 100],
  quietResult: [0, 2],
  repeat: [0, 2],
  surround: [0, 1],
};
/**
 * The boards that there were at first. Links and invitations give them the ranges they had then, so that
 * old ones still open here and new ones in old versions.
 */
export const SMALL_RANGES: typeof RULE_RANGES = { ...RULE_RANGES, cols: [3, 8], rows: [3, 8], hand: [1, 32, 2] };
export const isSmall = (r: RuleSpec) => Math.max(r.cols, r.rows) <= SMALL_RANGES.cols[1] && Math.max(...r.hand) <= SMALL_RANGES.hand[1];

export const readRule: Read<RuleSpec> = record(
  Object.fromEntries(
    Object.entries(RULE_RANGES).map(([k, [min, max, count]]) => [k, count ? list(whole(min, max), count) : whole(min, max)]),
  ) as { [K in keyof RuleSpec]: Read<RuleSpec[K]> },
);

/** Two rule sets with the same shape of network can share trained weights, and all boards of more than 64 points do. */
export function netShape(r: RuleSpec): string {
  if (r.cols * r.rows > 64) return 'large';
  const lines = r.lineEdge + r.lineInner > 0;
  const diag = r.diag.some((d) => d > 0);
  return [r.cols, r.rows, r.placeMode === 2, lines, diag].join();
}

/** The preset whose network fits these rules, preferring the closest in spirit. */
export function netFor(r: RuleSpec): { id: string; exact: boolean } | null {
  const same = PRESETS.filter((p) => netShape(p.engine) === netShape(r));
  if (!same.length) return null;
  const distance = (a: RuleSpec, b: RuleSpec) => {
    const x = encodeRule(a);
    const y = encodeRule(b);
    return x.reduce((n, v, i) => n + (v !== y[i] ? 1 : 0), 0);
  };
  const best = same.sort((a, b) => distance(a.engine, r) - distance(b.engine, r))[0];
  const d = distance(best.engine, r);
  return { id: best.id, exact: d === 0 };
}

/** Splits the points between the two hands, first player taking the odd one. */
export function fillHands(r: RuleSpec): RuleSpec {
  const n = r.cols * r.rows - (r.noCorners ? 4 : 0);
  return { ...r, hand: [Math.ceil(n / 2), Math.floor(n / 2)] };
}
