import { afterEach } from 'vitest';

/**
 * Many tests only calculate, one after the other, and on a slow machine that takes minutes. After each of them
 * the thread listens for a moment, or vitest would take it for dead and call the whole run a failure.
 */
const soon = setImmediate;
export const breathe = () => new Promise<void>((r) => void soon(r));
afterEach(breathe);
