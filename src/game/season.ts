import type { SceneId } from '../scene/types';

/**
 * Where people sit by day, from January on: up on the kang in the coldest weeks, by the river once it is warm, on the
 * threshing floor when the wheat is in, and under the eaves in September, for then it rains for days in Guanzhong.
 */
const DAYS: SceneId[] = ['kang', 'snow', 'brick', 'shore', 'slate', 'wheat', 'loess', 'loess', 'rain', 'brick', 'brick', 'snow'];

/**
 * On which day of the year the old calendar begins its own, from 2026 on. Browsers can work it out, too, but with some
 * of them it comes a day late in 2027, when the new moon is four minutes before midnight, and a day early in 2030.
 */
const NEW_YEAR = [48, 37, 26, 44, 34, 23, 42, 31, 50, 39, 28, 46, 35, 24, 43, 32, 22, 41, 30, 48, 37, 26, 45, 33, 23];

/** Whether the lanterns hang: from the evening before the New Year to the Lantern Festival, its fifteenth day. */
function festive(t: Date): boolean {
  const day = Math.round((Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()) - Date.UTC(t.getFullYear(), 0, 0)) / 864e5);
  const after = day - NEW_YEAR[t.getFullYear() - 2026];
  return after >= -1 && after < 15;
}

/** Where people of Guanzhong would sit down to a game at this moment: as the season has it, and by a light after dark. */
export function placeFor(t: Date): SceneId {
  const hour = t.getHours() + t.getMinutes() / 60;
  /** 1 at midsummer, -1 at midwinter */
  const light = Math.cos(((t.getMonth() + t.getDate() / 31 - 5.7) * Math.PI) / 6);
  if (hour < 6.7 - 1.1 * light || hour > 19 + 1.2 * light) return festive(t) ? 'lantern' : 'lamp';
  return DAYS[t.getMonth()];
}
