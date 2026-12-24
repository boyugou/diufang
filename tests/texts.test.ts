import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { collect, names } from '../scripts/pairs';
import { fill, listed, named, parse, passage, percent, same, T, type Values } from '../src/i18n';
import { num } from '../src/ui/words';

const { entries, wrong } = collect(fileURLToPath(new URL('..', import.meta.url)));

describe('the texts in the source', () => {
  it('are written out as they are, with values for whatever changes in them', () => {
    expect(wrong).toEqual([]);
    expect(entries.length).toBeGreaterThan(1000);
  });

  it('are found wherever they stand', () => {
    const found = (zh: string, en: string) => entries.find((e) => e.zh === zh && e.en === en)?.at[0].split(':')[0];
    expect(found('开局', 'Play')).toBe('src/ui/home.tsx');
    expect(found('{who}认输了', '{Who} resigned')).toBe('src/ui/words.ts');
    expect(found('关中七方', 'Guanzhong Seven')).toBe('rules/presets.json');
  });

  it('have forms for every number and every case', () => {
    for (const { zh, en, at } of entries)
      for (const text of [zh, en]) {
        if (!text.includes('{')) continue;
        for (const [name, forms] of names(parse(text))) if (forms.size) expect(forms, `{${name}} in ${at[0]}`).toContain('other');
      }
  });
});

describe('a message', () => {
  const en = (text: string, values: Values) => fill(text, values, 'en');
  const zh = (text: string, values: Values) => fill(text, values, 'zh');

  it('takes numbers, words and names', () => {
    expect(en('{n} to go', { n: 3 })).toBe('3 to go');
    expect(en('{n} to go', { n: num(3) })).toBe('three to go');
    expect(zh('还有{n}子', { n: num(2) })).toBe('还有两子');
    expect(en('{Who} resigned', { who: T('朋友', 'your friend') })).toBe('Your friend resigned');
    // Nobody's own name is written another way.
    expect(en('{Who} resigned', { who: named('bob') })).toBe('bob resigned');
  });

  it('chooses by the number, and by what something is', () => {
    const stones = '{n, plural, =0 {no stone} one {# stone} other {# stones}}';
    expect([0, 1, 2].map((n) => en(stones, { n }))).toEqual(['no stone', '1 stone', '2 stones']);
    expect(en(stones, { n: num(2) })).toBe('two stones');
    const has = '{Who} {who, select, you {have} other {has}} {n, plural, one {a stone} other {{n} stones}} left';
    expect(en(has, { who: { zh: '你', en: 'you', is: 'you' }, n: 1 })).toBe('You have a stone left');
    expect(en(has, { who: T('方王', 'the King'), n: 4 })).toBe('The King has 4 stones left');
  });

  it('puts lists together', () => {
    const shapes = [T('方', 'square'), T('溜', 'line'), T('斜线', 'diagonal')];
    expect([1, 2, 3].map((n) => zh('{shapes, or}', { shapes: shapes.slice(0, n) }))).toEqual(['方', '方或溜', '方、溜或斜线']);
    expect([1, 2, 3].map((n) => en('{shapes, and}', { shapes: shapes.slice(0, n) }))).toEqual(['square', 'square and line', 'square, line and diagonal']);
    expect(en('{shapes, " or ", other {a {shapes}}}', { shapes: ['x'] })).toBe('a x');
    expect(listed(shapes, 'and')).toMatchObject({ zh: '方、溜和斜线', en: 'square, line and diagonal' });
    expect(passage(T('一。', 'One.'), false, T('二。', 'Two.'))).toMatchObject({ zh: '一。二。', en: 'One. Two.' });
    expect([percent(0.256), same(7)]).toMatchObject([{ zh: '26%', en: '26%' }, { zh: '7', en: '7' }]);
  });

  it('says what is wrong with it', () => {
    for (const text of ['{', '}', '{who', '{n, plural, one {# stone}', '{n, plural, one # stone}', '{Who} } left', '{}']) expect(() => parse(text), text).toThrow(SyntaxError);
  });
});
