import { statSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { PieceId, SceneId } from '../src/scene/types';
import { photograph, portrait } from '../src/ui/portrait';
import { PIECES, SCENES } from '../src/ui/words';

const bytes = (address: string) => statSync(new URL(`..${address}`, import.meta.url)).size;

it('has a photograph of every place and a picture of every piece, small enough to be there at once', () => {
  const places = (Object.keys(SCENES) as SceneId[]).map((id) => [id, photograph(id)]);
  const pieces = (Object.keys(PIECES) as PieceId[]).flatMap((id) => ([0, 1] as const).map((side) => [id + side, portrait(id, side)]));
  expect([...places, ...pieces].filter(([, address]) => !address).map(([name]) => name)).toEqual([]);
  expect(places.reduce((sum, [, address]) => sum + bytes(address), 0)).toBeLessThan(150_000);
});
