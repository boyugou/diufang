import { describe, expect, it } from 'vitest';
import { placeFor } from '../src/game/season';

describe('the place that suits the hour', () => {
  const at = (month: number, hour: number, minute = 0) => placeFor(new Date(2026, month - 1, 15, hour, minute));
  it('is the kang and the snow in winter, the threshing floor in June, the shade of the tree after that, and the eaves when it rains', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((m) => at(m, 12))).toEqual(
      ['kang', 'snow', 'brick', 'shore', 'slate', 'wheat', 'loess', 'loess', 'rain', 'brick', 'brick', 'snow'],
    );
  });
  it('is by the lamp after dark, which comes early in December and late in June', () => {
    for (let m = 1; m <= 12; m++) expect([at(m, 0), at(m, 4), at(m, 22)]).toEqual(['lamp', 'lamp', 'lamp']);
    expect([at(12, 17), at(12, 18, 30), at(7, 18, 30), at(7, 19, 45), at(7, 20, 45)]).toEqual(['snow', 'lamp', 'loess', 'loess', 'lamp']);
    expect([at(12, 7), at(12, 8, 30), at(7, 6)]).toEqual(['lamp', 'snow', 'loess']);
  });
  it('is under the lanterns from the evening before the New Year to the fifteenth of its first month', () => {
    // 2026 began on 17 February by the old calendar, 2027 begins on 6 February.
    const night = (y: number, m: number, d: number) => placeFor(new Date(y, m - 1, d, 21));
    expect([night(2026, 2, 15), night(2026, 2, 16), night(2026, 2, 17), night(2026, 3, 3), night(2026, 3, 4)]).toEqual(['lamp', 'lantern', 'lantern', 'lantern', 'lamp']);
    expect([night(2027, 2, 4), night(2027, 2, 5), night(2027, 2, 20), night(2027, 2, 21)]).toEqual(['lamp', 'lantern', 'lantern', 'lamp']);
    expect(placeFor(new Date(2027, 1, 6, 12))).toBe('snow');
    // Nobody has reckoned further than 2050 yet.
    expect([night(2025, 1, 29), night(2050, 1, 23), night(2051, 2, 11)]).toEqual(['lamp', 'lantern', 'lamp']);
  });
  it('knows the old calendar as well as the browser does, or better', () => {
    const old = new Intl.DateTimeFormat('en-u-ca-chinese', { month: 'numeric', day: 'numeric', timeZone: 'Asia/Shanghai' });
    for (let y = 2026; y <= 2050; y++) {
      const first = [...Array(80).keys()].map((d) => new Date(y, 0, 1 + d, 21)).findIndex((t) => placeFor(t) === 'lantern') + 1;
      const said = old.format(new Date(Date.UTC(y, 0, 1 + first, 4)));
      expect(['1/1', ...(y === 2027 ? ['12/30'] : y === 2030 ? ['1/2'] : [])], `${y}: ${said}`).toContain(said);
    }
  });
});
