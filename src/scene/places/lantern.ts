import { LANTERN } from '../ground/lantern';
import type { Place } from '../places';
import { lantern as props } from '../props/lantern';
import { OPEN } from './open';

export const lantern: Place = { ground: LANTERN, tree: OPEN, props };
