import { flecks, sprays } from '../crown';
import { LOESS } from '../ground/loess';
import type { Place } from '../places';
import { loess as props } from '../props/loess';

export const loess: Place = {
  ground: LOESS,
  tree: { disc: [0.02, 0.1], crown: (n, r) => flecks(n, r, 34), branch: (n, r) => sprays(n, r, 3) },
  props,
};
