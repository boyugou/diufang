import { empty, type Tree } from '../crown';

/** There is no tree, or none that gives a shade. */
export const OPEN: Tree = { disc: [0.02, 0.1], crown: empty, branch: empty };
