import type { SceneId } from '../scene/types';

/** Where people sit by day, from January on. */
const DAYS: SceneId[] = ['snow', 'snow', 'brick', 'slate', 'slate', 'loess', 'loess', 'loess', 'brick', 'brick', 'brick', 'snow'];

/** Where people of Guanzhong would sit down to a game at this moment: as the season has it, and by the lamp after dark. */
export function placeFor(t: Date): SceneId {
  const hour = t.getHours() + t.getMinutes() / 60;
  /** 1 at midsummer, -1 at midwinter */
  const light = Math.cos(((t.getMonth() + t.getDate() / 31 - 5.7) * Math.PI) / 6);
  return hour < 6.7 - 1.1 * light || hour > 19 + 1.2 * light ? 'lamp' : DAYS[t.getMonth()];
}
