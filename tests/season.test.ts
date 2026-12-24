import { describe, expect, it } from 'vitest';
import { placeFor } from '../src/game/season';

describe('the place that suits the hour', () => {
  const at = (month: number, hour: number, minute = 0) => placeFor(new Date(2026, month - 1, 15, hour, minute));
  it('is snow in winter, the shade of the tree in summer, and the stone table when the locust flowers', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((m) => at(m, 12))).toEqual(
      ['snow', 'snow', 'brick', 'slate', 'slate', 'loess', 'loess', 'loess', 'brick', 'brick', 'brick', 'snow'],
    );
  });
  it('is by the lamp after dark, which comes early in December and late in June', () => {
    for (let m = 1; m <= 12; m++) expect([at(m, 0), at(m, 4), at(m, 22)]).toEqual(['lamp', 'lamp', 'lamp']);
    expect([at(12, 17), at(12, 18, 30), at(6, 18, 30), at(6, 19, 45), at(6, 20, 45)]).toEqual(['snow', 'lamp', 'loess', 'loess', 'lamp']);
    expect([at(12, 7), at(12, 8, 30), at(6, 6)]).toEqual(['lamp', 'snow', 'loess']);
  });
});
