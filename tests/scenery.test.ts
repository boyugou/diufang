import { readFileSync, statSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { PieceId, SceneId } from '../src/scene/types';
import { photograph, portrait } from '../src/ui/portrait';
import { PIECES, SCENES } from '../src/ui/words';

const bytes = (address: string) => statSync(new URL(`..${address}`, import.meta.url)).size;
const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

it('has a photograph of every place and a picture of every piece, small enough to be there at once', () => {
  const places = (Object.keys(SCENES) as SceneId[]).map((id) => [id, photograph(id)]);
  const pieces = (Object.keys(PIECES) as PieceId[]).flatMap((id) => ([0, 1] as const).map((side) => [id + side, portrait(id, side)]));
  expect([...places, ...pieces].filter(([, address]) => !address).map(([name]) => name)).toEqual([]);
  expect(places.reduce((sum, [, address]) => sum + bytes(address), 0)).toBeLessThan(150_000);
});

it('has every place in the apps too: the ground they start on, and whether what the system writes on it is light', () => {
  const places = Object.keys(SCENES).sort();
  const styles = [...read('android/res/values/theme.xml').matchAll(/<style name="(\w+)" parent="([\w:.]+)">\s*<item name="android:colorBackground">(#\w+)/g)];
  const first = new Map([...read('index.html').matchAll(/html(?:\[data-scene="(\w+)"\])? \{ --ground: (#\w+)/g)].map(([, id = 'loess', colour]) => [id, colour]));
  expect(styles.map(([, id]) => id).sort()).toEqual(places);
  expect(new Map(styles.map(([, id, , colour]) => [id, colour]))).toEqual(first);
  expect([...read('android/java/Main.java').matchAll(/case "(\w+)": return R\.style\.\1;/g)].map(([, id]) => id).concat('loess').sort()).toEqual(places);
  const dark = styles.filter(([, id, parent]) => [id, parent].includes('lamp')).map(([, id]) => id).sort();
  expect(JSON.parse(read('apple/App/Phone.swift').match(/dark = (\[.*\])\.contains\(scene\)/)![1]!)).toEqual(dark);
});
