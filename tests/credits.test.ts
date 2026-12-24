import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { dependencies, license } from '../package.json';
import { NOTICES } from '../src/content/credits';

const file = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

it('names whose work it brings along, in the game and beside the code', () => {
  const list = file('THIRD_PARTY_NOTICES.md');
  for (const name of Object.keys(dependencies)) {
    const licence = file(`node_modules/${name}/LICENSE`);
    const whose = /^Copyright.*$/m.exec(licence)![0];
    const terms = licence.slice(licence.indexOf('Permission is hereby')).replace(/\s+/g, ' ').trim();
    for (const text of [NOTICES, list]) {
      expect(text, name).toContain(whose);
      expect(text.replace(/\s+/g, ' '), name).toContain(terms);
    }
  }
  for (const font of ['zcoolxiaowei', 'notosanssc', 'mashanzheng'])
    expect(list).toContain(file(`src/assets/fonts/licenses/${font}-OFL.txt`).split('\n')[0].trim());
});

it('is under the Apache licence, wherever it says so', () => {
  expect(license).toBe('Apache-2.0');
  expect(file('LICENSE')).toContain('Version 2.0, January 2004');
  expect(file('engine/Cargo.toml')).toContain('license = "Apache-2.0"');
  expect(NOTICES).toContain('Licensed under the Apache License, Version 2.0');
  for (const readme of ['README.md', 'README.en.md']) expect(file(readme)).not.toMatch(/\bMIT\b/);
});
