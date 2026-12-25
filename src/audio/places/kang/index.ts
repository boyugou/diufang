import type { Stage } from '../../stage';
import type * as voices from './voices';
import Voices from './worker?worker&inline';

export const thread = () => new Voices({ name: 'diufang kang' });

/** Indoors, in the depth of winter. The wind has to stay outside. */
export function scene(s: Stage<keyof typeof voices>, rich: boolean) {
  s.bed('kettle', [], { calm: -46, pan: -0.45 });
  s.bed('fire', [], { calm: -45, pan: 0.35 });
  s.sometimes([40, 140], 'sparrows', -47, { hz: 2900 });
  if (rich) s.wind(300, 2, { calm: -57, gust: -54 });
}
