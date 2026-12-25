import { LOESS } from '../ground/loess';
import type { Place } from '../places';
import { lamp as props } from '../props/lamp';
import { OPEN } from './open';

/** The same earth by night. */
export const lamp: Place = { ground: LOESS, tree: OPEN, props };
