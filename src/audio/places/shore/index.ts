import type { Stage } from '../../stage';
import type * as voices from './voices';
import Voices from './worker?worker&inline';

export const thread = () => new Voices({ name: 'diufang shore' });

/** The Wei in the morning. It is wide here, and its waves are small. */
export function scene(s: Stage<keyof typeof voices>, rich: boolean) {
  s.singer('wave', [], { pace: 4.4, loose: 0.3, row: [9, 40], rest: [6, 10], loud: -39, pan: 0, fresh: 0.5 });
  s.bed('river', [], { calm: -43, wide: 0.7 });
  s.sometimes([18, 60], 'wagtail', -45);
  if (rich) s.wind(420, 1.2, { calm: -52, gust: -47 });
}
