import type { Stage } from '../../stage';
import type * as voices from './voices';
import Voices from './worker?worker&inline';

export const thread = () => new Voices({ name: 'diufang lantern' });

/** The village celebrates, but not in this lane. */
export function scene(s: Stage<keyof typeof voices>, rich: boolean) {
  s.sometimes([14, 60], 'crackers', -40, { echo: false });
  s.sometimes([10, 48], 'bang', -41, { echo: false });
  s.sometimes([50, 160], 'troupe', -39, { echo: false });
  s.wind(560, 2.2, { calm: -58, gust: -52 });
  if (rich) s.sometimes([14, 60], 'bang', -46, { echo: false });
}
