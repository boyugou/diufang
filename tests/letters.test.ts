import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { charactersOf, rulesOf, unwritten } from '../scripts/letters';
import { locale } from '../src/i18n';
import { LANGUAGES, type Script } from '../src/languages';

const font = (name: string) => fileURLToPath(new URL(`../src/assets/fonts/${name}.woff2`, import.meta.url));
const has = (name: string, chars: string) => {
  const there = charactersOf(font(name));
  return [...chars].filter((c) => !there.has(c.codePointAt(0)!)).join('');
};

describe('the fonts of a script', () => {
  // Without these rules every letter would be there, and nobody could read a word.
  it.each<[Script, string]>([
    ['arabic', 'init medi fina rlig mark mkmk'],
    ['devanagari', 'nukt akhn rphf rkrf half cjct pres abvs blws psts abvm blwm'],
    ['thai', 'ccmp mark mkmk'],
  ])('know what the letters do that meet in %s', (script, rules) => {
    for (const face of ['display', 'sans']) expect(rules.split(' ').filter((r) => !rulesOf(font(`${script}-${face}`)).has(r)), face).toEqual([]);
  });

  it('write the names of the languages with the same rules', () => {
    for (const rule of ['init', 'medi', 'fina']) expect([...rulesOf(font('names.arabic'))]).toContain(rule);
    expect([...rulesOf(font('names.devanagari'))]).toContain('half');
  });

  it('have the letters that only a few languages need', () => {
    const letters: [string, string][] = [
      ['latin', 'ʻʼ șțȘȚ őűŐŰ ěřůťďňčšžĚŘŮŤĎŇČŠŽ åäöÅÄÖ ijéëïó'],
      ['cyrillic', 'ʼґєіїҐЄІЇ әғқңөұүһіӘҒҚҢӨҰҮҺІ өүӨҮ ңөүҢӨҮ'],
      ['greek', 'άέήίόύώϊϋΐΰςΆΈΉΊΌΎΏ'],
      ['arabic', 'ءآأؤإئابةتثجحخدذرزسشصضطظعغفقكلمنهوىي،؛؟ًٌٍَُِّْـ'],
      ['devanagari', 'क़ख़ग़ज़ड़ढ़फ़ऑँंः।'],
      ['thai', 'กขฃคฅฆงจฉชซฌญฎฏฐฑฒณดตถทธนบปผฝพฟภมยรฤลวศษสหฬอฮะัาำิีึืฺุูเแโใไๅๆ็่้๊๋์ํ'],
    ];
    for (const [script, chars] of letters) for (const face of ['display', 'sans']) expect(has(`${script}-${face}`, chars.replace(/ /g, '').normalize()), `${script}-${face}`).toBe('');
  });
});

describe('what a browser writes by itself', () => {
  it('has the digits 0 to 9 in every language', () => {
    for (const { id } of LANGUAGES) expect(unwritten(locale(id)).match(/\p{Nd}/gu)!.filter((d) => !/\d/.test(d)), id).toEqual([]);
  });
});

it('finds no font that is not there', () => {
  for (const { id, ...l } of LANGUAGES) if ('script' in l) for (const face of ['display', 'sans']) expect(existsSync(font(`${l.script}-${face}`)), `${id}: npm run fonts`).toBe(true);
});
