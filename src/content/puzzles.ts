import type { Side } from '../engine/engine';
import type { Text } from '../i18n';
import data from './puzzles.json';

/** The idea a puzzle turns on. */
export type Theme = 'take' | 'line' | 'double' | 'mill' | 'fork' | 'block' | 'siege' | 'starve' | 'quiet';

export interface Puzzle {
  /** made from the position, so it survives a new batch of puzzles */
  id: string;
  /** rule set id */
  rule: string;
  /** what `Engine.load` takes */
  start: Uint8Array;
  /** who has to find the answer; also the side to act at the start */
  side: Side;
  /**
   * Every action from the start: the only good ones for `side`, and the enemy's best
   * replies. Load `start` and apply them in order; whoever `View.side` names acts next.
   */
  line: number[];
  /**
   * The first `ask` actions are the puzzle, and the last of them is the solver's. The rest
   * have no single answer; they show what it was all for and can be played by themselves.
   */
  ask: number;
  /** the line wins the game; otherwise it takes `net` stones more than it loses */
  wins: boolean;
  net: number;
  level: 1 | 2 | 3 | 4 | 5;
  theme: Theme;
}

export const THEMES: Record<Theme, Text> = {
  take: { zh: '掐哪一子', en: 'Which stone to take' },
  line: { zh: '连线', en: 'A full line' },
  double: { zh: '双方', en: 'Two squares at once' },
  mill: { zh: '拆合', en: 'Open and close' },
  fork: { zh: '两头掐', en: 'Two threats' },
  block: { zh: '堵口', en: 'Close the door' },
  siege: { zh: '围死', en: 'Surrounded' },
  starve: { zh: '困死', en: 'Nowhere to go' },
  quiet: { zh: '静手', en: 'A quiet move' },
};

type Stored = Omit<Puzzle, 'start'> & { start: string };

export const PUZZLES: Puzzle[] = (data as Stored[]).map((p) => ({
  ...p,
  start: Uint8Array.from(atob(p.start), (c) => c.charCodeAt(0)),
}));
