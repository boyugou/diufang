import { flecks, sprays } from '../crown';
import { SLATE } from '../ground/slate';
import { Table, tableHalf } from '../ground/table';
import type { Place } from '../places';
import { slate as props } from '../props/slate';

export const slate: Place = {
  ground: SLATE,
  tree: { disc: [0.5, 0.35], crown: (n, r) => flecks(n, r, 40), branch: (n, r) => sprays(n, r, 3) },
  props,
  table: { half: tableHalf, make: ({ renderer, view, quality, lit }, picture) => new Table(renderer, view, quality, lit, picture()) },
};
