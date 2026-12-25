import { empty } from '../crown';
import { WHEAT } from '../ground/wheat';
import type { Place } from '../places';
import { stack } from '../props/stack';
import { wheat as props } from '../props/wheat';

export const wheat: Place = {
  ground: WHEAT,
  // Nothing stands between the sun and the threshing floor but the top of a straw stack on one side.
  tree: { disc: [0.02, 0.08], crown: empty, branch: stack },
  props,
};
