import { execFileSync } from 'node:child_process';
import { expect, it } from 'vitest';

/** What git tracks, as lines of mode, hash, stage and path. Null where there is no repository, as in a downloaded archive. */
const tracked = () => {
  try {
    return execFileSync('git', ['ls-files', '-s'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().split('\n');
  } catch {
    return null;
  }
};

// A link carries a path of somebody's machine into the repository, and git puts it in the place of whatever folder has its name.
it.skipIf(!tracked())('tracks no links', () => {
  expect(tracked()!.filter((line) => line.startsWith('120000'))).toEqual([]);
});
