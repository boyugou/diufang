import { flecks, sprays } from '../crown';
import { BRICK } from '../ground/brick';
import type { Place } from '../places';
import { brick as props } from '../props/brick';

export const brick: Place = {
  ground: BRICK,
  tree: { disc: [0.02, 0.16], crown: (n, r) => flecks(n, r, 60), branch: (n, r) => sprays(n, r, 2) },
  props,
};
