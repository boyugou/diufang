import { afterEach, describe, expect, it } from 'vitest';
import { beforeLast, byHand } from '../src/calendar';
import { dateText, fill, joint, lang, type Lang } from '../src/i18n';
import { LANGUAGES } from '../src/languages';
import { weekdays } from '../src/ui/puzzle-words';

afterEach(() => void (lang.value = 'zh'));
/** Every way in which the game writes a date. */
const WAYS: Intl.DateTimeFormatOptions[] = [{ day: 'numeric', month: 'long' }, { day: 'numeric', month: 'long', year: 'numeric' }, { day: 'numeric', month: 'short' }, { month: 'short', year: 'numeric' }, { month: 'long' }, { weekday: 'long' }, { weekday: 'short' }];
const all = LANGUAGES.map((l): Lang => l.id);
const own = all.filter((l) => beforeLast(l, 'and'));

describe('a date', () => {
  it('is what Unicode says, where a browser may not know it', () => {
    expect(own).toEqual(['uz', 'kk', 'ky', 'mn']);
    // The words, for how they stand together changes now and then.
    const words = (s: string) => s.toLowerCase().match(/[\p{L}\d]+(-р)?/gu)!.sort().join(' ');
    for (const l of own)
      for (const way of WAYS)
        for (let i = 0; i < 12; i++) {
          const d = new Date(Date.UTC(2026, i, i + 8));
          expect(words(byHand(l, d, { ...way, timeZone: 'UTC' })!), `${l} ${JSON.stringify(way)}`).toBe(words(new Intl.DateTimeFormat(l, { ...way, timeZone: 'UTC' }).format(d)));
        }
  });

  it('stands below a short name, seven of which fit beside each other on a small phone', () => {
    for (const l of all) {
      lang.value = l;
      expect(new Set(weekdays()).size, l).toBe(7);
      expect(weekdays().filter((d) => [...d].length > 6), l).toEqual([]);
    }
    lang.value = 'ar';
    expect(weekdays().join(' ')).toBe('ن ث ر خ ج س ح');
  });

  it('stands in the order of the language', () => {
    const d = new Date(2026, 8, 14, 18, 5);
    const written = (l: Lang) => ((lang.value = l), WAYS.map((way) => dateText(d, way)));
    expect(written('uz')).toEqual(['14-sentabr', '14-sentabr, 2026', '14-sen', 'sen, 2026', 'Sentabr', 'dushanba', 'Dush']);
    expect(written('kk')).toEqual(['14 қыркүйек', '2026 ж. 14 қыркүйек', '14 қыр.', '2026 ж. қыр.', 'Қыркүйек', 'дүйсенбі', 'дс']);
    expect(written('ky')).toEqual(['14-сентябрь', '2026-ж., 14-сентябрь', '14-сен.', '2026-ж. сен.', 'Сентябрь', 'дүйшөмбү', 'дүй.']);
    expect(written('mn')).toEqual(['есдүгээр сарын 14', '2026 оны есдүгээр сарын 14', '9-р сарын 14', '2026 оны 9-р сар', 'Есдүгээр сар', 'Даваа', 'Да']);
    expect(written('tr').slice(0, 2)).toEqual(['14 Eylül', '14 Eylül 2026']);
    // The day of a puzzle is the same all over the world.
    const eve = new Date(Date.UTC(2026, 11, 31, 23, 59));
    expect(byHand('uz', eve, { day: 'numeric', month: 'long', timeZone: 'UTC' })).toBe('31-dekabr');
  });
});

describe('what stands between things', () => {
  const list = (l: Lang, how: string, ...of: string[]) => ((lang.value = l), fill(`{all${how && `, ${how}`}}`, { all: of }, l));

  it('is what the language has there', () => {
    expect(['uz', 'kk', 'ky', 'mn'].map((l) => list(l as Lang, 'and', 'A', 'B', 'C'))).toEqual(['A, B va C', 'A, B және C', 'A, B жана C', 'A, B, C']);
    expect(['uz', 'kk', 'ky', 'mn'].map((l) => list(l as Lang, 'or', 'A', 'B'))).toEqual(['A yoki B', 'A не B', 'A же B', 'A эсвэл B']);
    expect([list('tr', 'and', 'A', 'B', 'C'), list('tr', 'or', 'A', 'B'), list('uk', 'and', 'A', 'B')]).toEqual(['A, B ve C', 'A veya B', 'A і B']);
    expect([list('ar', '', 'أ', 'ب'), list('fr', '', 'A', 'B'), list('ja', '', 'A', 'B')]).toEqual(['أ، ب', 'A, B', 'A、B']);
    for (const l of own) {
      const words = (s: string) => s.match(/\p{L}+/gu)!.join(' ');
      for (const [how, type] of [['and', 'conjunction'], ['or', 'disjunction']] as const) expect(words(list(l, how, 'A', 'B')), l).toBe(words(new Intl.ListFormat(l, { type }).format(['A', 'B'])));
    }
  });

  it('is what the language has between sentences', () => {
    const between = (l: Lang) => ((lang.value = l), [joint('，', ', '), joint('。', '. '), joint('', ' ')]);
    expect(between('zh')).toEqual(['，', '。', '']);
    expect(between('ja')).toEqual(['、', '。', '']);
    expect(between('en')).toEqual([', ', '. ', ' ']);
    expect(between('ar')).toEqual(['، ', '. ', ' ']);
    expect(between('hi')).toEqual([', ', '। ', ' ']);
    expect(between('th')).toEqual([', ', ' ', ' ']);
  });
});
