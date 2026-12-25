import { h } from 'preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apart, fill, lang, listed, named, rtl, same, tr, type Lang, type Values } from '../src/i18n';
import { languageOf, LANGUAGES } from '../src/languages';
import { size } from '../src/ui/words';

vi.mock('../src/game/world', () => ({ stage: {}, table: {} }));
vi.mock('../src/ui/route', () => ({ route: { value: { page: 'home' } } }));
vi.stubGlobal('window', { addEventListener() {} });
const { arrow } = await import('../src/ui/keys');
const { across, fromStart, InTime, together, wordsOf } = await import('../src/ui/kit');

afterEach(() => void (lang.value = 'zh'));
/** The two signs that nobody sees, as brackets. */
const seen = (s: string) => s.replace(/\u2068/g, '[').replace(/\u2069/g, ']');
const say = (l: Lang, text: string, values: Values) => seen(fill(text, values, (lang.value = l)));

it('Arabic alone is written from right to left', () => {
  expect(LANGUAGES.filter((l) => languageOf(l.id).rtl).map((l) => l.id)).toEqual(['ar']);
});

describe('in a line that runs from right to left', () => {
  it('points, moves, sizes and names from elsewhere keep their own order', () => {
    expect(say('ar', 'الدور {k}: {from} إلى {point}', { k: 3, from: 'a1', point: same('c4') })).toBe('الدور 3: [a1] إلى [c4]');
    expect(say('ar', 'الساعة {clock}', { clock: '3:05' })).toBe('الساعة [3:05]');
    expect(say('ar', '{Who} على {game}', { who: named('Ana 2'), game: '丢方' })).toBe('[Ana 2] على [丢方]');
    expect(seen(size({ cols: 7, rows: 9 }))).toBe('[7 × 9]');
  });

  it('a list goes from right to left, and each thing in it the way it is written', () => {
    expect(say('ar', '{points, and}', { points: ['a1', 'b2'] })).toBe('[a1] و[b2]');
    expect(say('ar', '{points}: {who}', { points: ['a1', 'b2'], who: 'ليلى' })).toBe('[a1]، [b2]: ليلى');
    expect(seen(tr(listed([same('a1'), same('b2')], 'or')))).toBe('[a1] أو [b2]');
    expect(say('ar', 'سقط {points}', { points: listed([same('a1')], 'and') })).toBe('سقط [a1]');
  });

  it('and all else is left as it is', () => {
    expect(say('ar', '{who}: {n} من {all}', { who: named('ليلى'), n: 12, all: 28 })).toBe('ليلى: 12 من 28');
    expect(seen(apart(apart('a1')))).toBe('[a1]');
    for (const l of ['zh', 'en', 'th'] as const) {
      lang.value = l;
      expect(say(l, '{point} {size}', { point: 'a1', size: size({ cols: 7, rows: 7 }) })).toBe('a1 7 × 7');
    }
  });
});

describe('on a page that is read from right to left', () => {
  it('the arrow keys go where they point', () => {
    const goes = () => ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'x'].map((key) => arrow(key, 7) + 0);
    expect(goes()).toEqual([1, -1, 7, -7, 0]);
    lang.value = 'ar';
    expect(goes()).toEqual([-1, 1, 7, -7, 0]);
  });

  it('progress begins on the right, and time still on the left', () => {
    const buttons = [1, 2, 3].map((n) => h('i', null, n));
    const order = () => [InTime({ children: buttons })].flatMap((v) => v.props.children as { props: { children: number } }[]).map((v) => v.props.children);
    expect([rtl(), fromStart('9%'), order()]).toEqual([false, { left: '9%' }, [1, 2, 3]]);
    lang.value = 'ar';
    expect([rtl(), fromStart('9%'), order()]).toEqual([true, { right: '9%' }, [3, 2, 1]]);
  });
});

describe('a label', () => {
  it('ends its lines at spaces and hyphens', () => {
    lang.value = 'en';
    expect(wordsOf('Half-made shapes, on Wi-\u2060Fi')).toEqual(['Half-', 'made ', 'shapes, ', 'on ', 'Wi-\u2060Fi']);
    expect([together('Half-made shapes'), together('Wi-\u2060Fi'), together(['a', 'stones']), together('')]).toEqual([6, 5, 6, 1]);
  });

  it('ends them in Chinese and Japanese only where a sign says so', () => {
    lang.value = 'ja';
    expect([together('置く場所を\u200b選ぶ'), wordsOf('子が残った')]).toEqual([5, ['子が残った']]);
  });

  it('ends them in Thai between two words, but not within a name', () => {
    lang.value = 'th';
    expect(wordsOf('หมากตัวแรก คุณวางก่อน').map((w) => w.trim()).filter(Boolean)).toEqual(['หมาก', 'ตัว', 'แรก', 'คุณ', 'วาง', 'ก่อน']);
    expect(wordsOf('เชีย\u2060น\u2060หยาง')).toEqual(['เชีย\u2060น\u2060หยาง']);
  });

  it('is as long as the letters that stand side by side', () => {
    expect([across('ที่มา'), across('مربّعًا'), across('ज़मीन'), across('Tiếng Việt'), across('ç')]).toEqual([3, 5, 4, 10, 1]);
  });
});
