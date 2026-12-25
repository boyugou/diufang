import type { Kit, Part } from './kit';
import { river } from './river';

export function shore(kit: Kit): Part[] {
  return [river(kit)];
}
