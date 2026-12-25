import type { Stage } from '../../stage';
import type * as voices from './voices';
import Voices from './worker?worker&inline';

export const thread = () => new Voices({ name: 'diufang wheat' });

/** Noon in June, and the harvest is in. */
export function scene(s: Stage<keyof typeof voices>, rich: boolean) {
  s.bed('straw', [rich ? 0 : 1], { calm: rich ? -50 : -48, gust: -39 });
  s.singer('suanhuang', [], { pace: 2.4, loose: 0.03, row: [3, 8], rest: [30, 90], loud: -41, pan: -0.5, echo: true });
  s.singer('lark', [], { row: [12, 28], rest: [30, 110], loud: -44, pan: 0.35, passing: true, kept: 1, fresh: 1 });
  if (rich) s.wind(700, 2.4, { calm: -51, gust: -42 });
}
