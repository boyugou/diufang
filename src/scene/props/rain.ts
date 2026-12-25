import { drops } from './drops';
import type { Kit, Part } from './kit';
import { wet } from './wet';

/** Under the eaves of a farmhouse while the autumn rain comes down. */
export function rain(kit: Kit): Part[] {
  return [wet(kit), drops(kit)];
}
