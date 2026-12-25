import type { Stage } from '../../stage';
import type * as voices from './voices';
import Voices from './worker?worker&inline';

export const thread = () => new Voices({ name: 'diufang rain' });

/** Each hollow below the eaves: how often a drop falls into it, how deep the water stands, how large its bubbles are, how loud, and where. */
const EAVES = [
  [1.37, 0.15, 2, -41, -0.5],
  [0.94, 1, 3.6, -41, 0.35],
  [2.3, 0.6, 2.6, -40, 0.8],
  [1.71, 0.3, 1.8, -43, 0],
  [3.1, 1, 4.4, -39, -0.85],
  [0.71, 0, 2, -46, 0.6],
  [2.7, 0.8, 3, -42, -0.2],
];

/** Rain that has set in for the day. */
export function scene(s: Stage<keyof typeof voices>, rich: boolean) {
  s.bed('roof', [], { calm: -43, gust: -49, wide: 0.9 });
  for (const [pace, deep, mm, loud, pan] of rich ? EAVES : EAVES.slice(0, 5)) s.singer('drop', [deep, mm], { pace, loose: 0.05, row: [40, 200], rest: [pace, 3 * pace], loud, pan, fresh: 0.4 });
}
