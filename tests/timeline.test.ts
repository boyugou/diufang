import { expect, test } from 'vitest';
import { Timeline } from '../src/scene/timeline';

test('finish() ends every clip, whatever the rounding', () => {
  let seed = 1;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 20000; i++) {
    const t = new Timeline();
    t.update(rnd() * 100);
    let last = 0;
    let ended = 0;
    t.add(rnd(), rnd(), (k) => (last = k), { end: () => ended++ });
    t.finish();
    expect([last, ended, t.busy]).toEqual([1, 1, false]);
  }
});

test('clips scheduled while finishing are finished too', () => {
  const t = new Timeline();
  const log: string[] = [];
  t.add(0, 1, () => {}, { end: () => (log.push('a'), t.call(0.5, () => log.push('b'))) });
  t.finish();
  expect(log).toEqual(['a', 'b']);
});
