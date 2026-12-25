import { RAIN } from '../ground/rain';
import type { Place } from '../places';
import { rain as props } from '../props/rain';
import { OPEN } from './open';

export const rain: Place = { ground: RAIN, tree: OPEN, props };
