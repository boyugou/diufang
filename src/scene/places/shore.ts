import { SHORE } from '../ground/shore';
import type { Place } from '../places';
import { shore as props } from '../props/shore';
import { OPEN } from './open';

export const shore: Place = { ground: SHORE, tree: OPEN, props };
