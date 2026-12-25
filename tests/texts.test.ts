import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { appFiles, appleTag } from '../scripts/apps';
import { check, forms, lacking, review, save, tidy } from '../scripts/check';
import { charactersOf, unwritten } from '../scripts/letters';
import { AROUND, NOTES, PAGES, valueOf } from '../scripts/notes';
import { namesIn, palladius } from '../scripts/palladius';
import { collect, isOfSite, LINK, names, shown, type Entry, type Kind } from '../scripts/pairs';
import { longest, onSite, read, room, samples, written, type Own, type Owns } from '../scripts/translations';
import { glossary, spelled, termsIn } from '../scripts/words';
import { gameOf, textsOf } from '../site/texts';
import en from '../site/texts/en';
import zh from '../site/texts/zh';
import { notices } from '../src/content/phone';
import { fill, keyOf, L, lang, learn, listed, named, parse, passage, percent, same, T, tr, type Lang, type Values } from '../src/i18n';
import { isLang, isSource, LANGUAGES } from '../src/languages';
import { num } from '../src/ui/words';

const root = fileURLToPath(new URL('..', import.meta.url));
const { entries, wrong } = collect(root);
afterEach(() => void (lang.value = 'zh'));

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
    expect(found('跳到正文', 'Skip to the text')).toBe('site/around');
    // What both have is the game's.
    expect(found('学棋', 'Learn')).toBe('src/ui/home.tsx');
  });

  it('have forms for every number and every case', () => {
    for (const { zh, en, at } of entries)
      for (const text of [zh, en]) {
        if (!text.includes('{')) continue;
        for (const [name, forms] of names(parse(text))) if (forms.size) expect(forms, `{${name}} in ${at[0]}`).toContain('other');
      }
  });

  it('lead to the same places in both languages', () => {
    const leads = (s: string) => [...s.matchAll(LINK)].map((m) => m[2]).sort();
    for (const { zh, en, at } of entries) expect(leads(en), at[0]).toEqual(leads(zh));
  });

  it('come with what a translator has to know', () => {
    const files = new Set(entries.map((e) => e.at[0].replace(/:[^:]*$/, '')));
    expect([...files].filter((f) => !PAGES[f]), 'say in PAGES of scripts/notes.ts what these are about').toEqual([]);
    expect(Object.keys(PAGES).filter((f) => !files.has(f)), 'these have no texts').toEqual([]);
    const unknown = entries.flatMap((e) => (e.values ? [...names(parse(e.zh)).keys(), ...names(parse(e.en)).keys()] : []).filter((name) => !valueOf(e, name)).map((name) => `{${name}} in ${e.at[0]}`));
    expect(unknown, 'say in VALUES of scripts/notes.ts what these stand for').toEqual([]);
    const pairs = new Set(entries.map((e) => `${e.zh} / ${e.en}`));
    expect(Object.keys(NOTES).filter((pair) => !pairs.has(pair)), 'the texts of these notes in scripts/notes.ts have changed or are gone').toEqual([]);
    const places = new Set(entries.flatMap((e) => e.within.flat()));
    expect(Object.keys(AROUND).filter((place) => !places.has(place)), 'these places in scripts/notes.ts have another name now or are gone').toEqual([]);
  });

  it('know which other texts they call by their name', () => {
    const calls = (zh: string) => entries.find((e) => e.zh.startsWith(zh))!.calls.map((key) => entries.find((e) => e.key === key)!.en);
    expect(calls('要接着下，就按“重新接”')).toEqual(['Rejoin']);
    // Here the word itself is what is talked about.
    expect(calls('吃子叫“掐”')).toEqual([]);
  });

  it('have fonts with every character', () => {
    const fonts = ['display', 'sans'].map((f) => charactersOf(join(root, `src/assets/fonts/${f}.woff2`)));
    const all = [...entries.filter(shown).flatMap((e) => [e.zh, e.en]), unwritten('zh-CN'), unwritten('en-GB')];
    const lost = [...new Set(all.join(''))].filter((c) => c > ' ' && !/[\u00ad\u2060]/.test(c) && !fonts.some((f) => f.has(c.codePointAt(0)!)));
    expect(lost.join(''), 'npm run fonts').toBe('');
  });
});

describe('the languages of src/texts', () => {
  it.each(written(root))('%s has nothing wrong and all its letters', (l) => {
    if (!isLang(l)) throw new Error(`src/texts/${l}.json needs a line in src/languages.ts`);
    const own = read(root, l);
    expect(review(entries, own, l).wrong.map(([e, why]) => `${e.key} ${e.en}: ${why.join('; ')}`)).toEqual([]);
    expect(lacking(root, l, entries, own), 'npm run fonts').toBe('');
  });

  it('can all be called by their names', () => {
    const letters = new Set(['names', 'names.arabic', 'names.devanagari'].flatMap((f) => [...charactersOf(join(root, `src/assets/fonts/${f}.woff2`))]));
    for (const { id, name } of LANGUAGES) if (id !== 'zh' && id !== 'en') expect([...name].filter((c) => !letters.has(c.codePointAt(0)!)).join(''), `${name}: npm run fonts`).toBe('');
  });

  it('have a script if their letters are not in the first fonts', () => {
    for (const { id, tag, ...l } of LANGUAGES) {
      expect('script' in l || id === 'zh' || id === 'en', id).toBe(true);
      expect(Intl.getCanonicalLocales(tag)).toEqual([tag]);
    }
  });
});

/** A text that is not in the game. */
const text = (zh: string, en: string, kind: Kind = 'prose', at = 'src/ui/game.tsx:1'): Entry => ({ key: keyOf(zh, en), zh, en, values: /[{}]/.test(zh + en), at: [at], kinds: [kind], beside: [], within: [], calls: [], names: [] });

describe('a translation', () => {
  const wrongs = (e: Entry, own: string, l: Lang = 'es') => check(e, own, l).wrong.join('; ');
  const odds = (e: Entry, own: string, l: Lang = 'es') => check(e, own, l).odd.join('; ');
  const togo = text('还有{n}步', '{n, plural, one {# turn} other {# turns}} to go');

  it('has the values of the text, and a form for every number', () => {
    expect(wrongs(togo, '{n, plural, one {Falta # turno} other {Faltan # turnos}}')).toBe('');
    expect(wrongs(togo, '{n, plural, =1 {Falta un turno} other {Faltan # turnos}}')).toBe('');
    expect(wrongs(togo, 'あと{n}手', 'ja')).toBe('');
    expect(wrongs(togo, '{n, plural, other {Faltan # turnos}}')).toMatch('no form `one`, which 1 takes');
    expect(wrongs(togo, '{n, plural, one {Falta # turno}}')).toMatch('no form `other`');
    expect(wrongs(togo, '{n, plural, one {Falta # turno} few {x} other {Faltan # turnos}}')).toMatch('never `few`');
    expect(wrongs(togo, 'Faltan turnos')).toMatch('{n} is missing');
    expect(wrongs(togo, 'Faltan {m} turnos de {n}')).toMatch('there is no {m}');
    expect(wrongs(togo, 'Faltan {n turnos')).toMatch('is missing');
    expect(odds(togo, 'Faltan {n} turnos')).toMatch('change with the number');
    // Nothing has to change where no word follows.
    expect(odds(togo, 'Turnos que faltan: {n}')).toBe('');
    const won = text('{who}赢了', '{Who} {who, select, you {win} pieces {win} other {wins}}');
    expect(wrongs(won, '{who, select, you {Ganas} pieces {Ganan {who}} name {Gana {who}} other {Gana {who}}}')).toBe('');
    expect(wrongs(won, '{who, select, me {Gano} other {Gana {who}}}')).toMatch('never `me`');
    // What only one of the two says.
    expect(wrongs(text('掐{n}子', 'Take from {who}'), 'Toma {n}', 'es')).toBe('');
    // A value may be Chinese words, which would stand like that in the middle of another language.
    const safe = text('{where}的子掐不得', 'Stones in {shapes, or} are safe');
    expect(wrongs(safe, '{shapes, or}の石はつまめません', 'ja')).toBe('');
    expect(wrongs(safe, '{where}の石はつまめません', 'ja')).toMatch('Write {shapes, or} in its place');
  });

  it('is written as this game writes', () => {
    const plain = text('成了', 'Make a square on c3, then c4xd4.');
    expect(wrongs(plain, 'Haz un cuadrado en c3 y luego c4xd4.')).toBe('');
    expect(wrongs(plain, 'Haz un cuadrado en c3.')).toMatch('c4xd4 is missing');
    for (const [own, why] of [['¡Bien! c3 c4xd4', 'exclamation'], ['“c3” "c4xd4"', 'for programs'], ['c3... c4xd4', 'one character'], [' c3 c4xd4', 'a space'], ['c3  c4xd4', 'two spaces'], ['c3\nc4xd4', 'line breaks'], ['c3 c4xd4 {x}', 'no values'], ['c3 c4xd4 掐', '掐 is Chinese']])
      expect(wrongs(plain, own), own).toMatch(why);
    expect(wrongs(text('丢方', 'Diufang keeps 掐 as a word.'), 'Diufang conserva la palabra.')).toMatch('掐 is missing');
    expect(wrongs(text('丢方是个好东西', 'Diufang is a good thing.'), 'Es algo bueno.')).toMatch('called Diufang');
    expect(wrongs(text('丢方是个好东西', 'Diufang is a good thing.'), 'Хорошая игра дю\u00a0фон.', 'ru')).toBe('');
    expect(wrongs(text('丢方是个好东西', 'Diufang is a good thing.'), 'Diufang — хорошая игра.', 'ru')).toMatch('called Дю фон');
  });

  it('fits where it stands', () => {
    const hint = text('支招', 'Hint', 'icon');
    expect(odds(hint, 'Pista')).toBe('');
    expect(odds(hint, 'Sugerencias')).toBe('');
    expect(odds(hint, 'Una sugerencia')).toMatch('room for about 9');
    expect(odds(hint, 'ヒント', 'ja')).toBe('');
    expect(odds(hint, 'ヒントを見る', 'ja')).toMatch('room for about 4');
    const long = text('不计时', 'No clock', 'choice');
    expect(odds(long, 'Descontroladas')).toMatch('too long a word');
    expect(odds(long, 'Descon\u00adtroladas')).toBe('');
    const tea = text('喝口茶', 'A Sip of Tea', 'fifth');
    expect(odds(tea, 'お茶一口', 'ja')).toMatch('“お茶一口” is too long for one line');
    expect(odds(tea, 'お茶\u200b一口', 'ja')).toBe('');
    expect(wrongs(tea, 'お茶\u200b一口', 'ja')).toBe('');
    expect(wrongs(tea, 'Un sorbo\u200b de té')).toMatch('invisible character');
  });

  it('is asked about where something looks like a slip', () => {
    const plain = text('一人一子，先后各 13 子', 'Each places 13 stones');
    expect(odds(plain, 'Cada uno pone 13 piedras')).toBe('');
    expect(odds(plain, 'Cada uno pone 12 piedras')).toMatch('other numbers');
    expect(odds(text('一家十三子', 'Thirteen stones each'), 'Cada uno, 13 piedras')).toBe('');
    expect(odds(plain, 'Cada uno pone 13 piedras.')).toMatch('it ends with .');
    expect(odds(plain, 'cada uno pone 13 piedras')).toMatch('capital');
    expect(odds(plain, plain.en)).toMatch('still the English');
    expect(odds(plain, 'Cada uno pone the 13 piedras')).toMatch('“the” is still English');
    expect(odds(plain, 'Каждый ставит 13 stones', 'ru')).toMatch('“stones” is still English');
    expect(odds(plain, '各自13石头', 'ja')).toMatch('头 is not a Japanese character');
    expect(odds(plain, '一人13石, 交互に', 'ja')).toMatch('not , ? :');
    expect(odds(plain, '«Cada uno pone 13 piedras»')).toMatch('all of it stands in quotation marks');
    expect(odds(plain, 'Cada uno pone «13 piedras')).toMatch('not closed');
    // What is one word in many languages may be the same here, and a stop that one of the two texts has.
    expect(odds(text('歇', 'Pause', 'button'), 'Pause', 'de')).toBe('');
    expect(odds(text('先看', 'Look first.'), 'Mira primero')).toBe('');
    expect(odds(text('谁先走？', 'Who moves first?'), 'Quién mueve primero?')).toMatch('begins with ¿');
    expect(odds(text('谁先走？', 'Who moves first?'), '¿Quién mueve primero?')).toBe('');
  });

  it('is as long as it should be', () => {
    const three = text('先丢子。再逼子。然后走子。', 'First the stones are placed. Then there is an exchange. After that they move.');
    expect(odds(three, 'Primero se ponen las piedras. Después hay un cambio. Luego se mueven.')).toBe('');
    expect(odds(three, 'Primero se ponen las piedras. Luego se mueven.')).toMatch('2 of 3 sentences');
    expect(odds(three, 'Se ponen piedras.')).toMatch('very short');
    // What the Chinese says in one sentence may be one here as well.
    expect(odds(text('先丢子，丢满了再走子', 'First the stones are placed. Then they move, when it is full.'), 'Se ponen las piedras y luego se mueven.')).toBe('');
  });

  it('has the numbers of the English', () => {
    const then = text('1995年，在wuhuqi.com', 'In 1995, on wuhuqi.com');
    expect(odds(then, 'В 1995 году, на wuhuqi.com', 'ru')).toBe('');
    expect(odds(then, 'В 1996 году, на wuhuqi.com', 'ru')).toMatch('other numbers than in the English: 1996 and 1995');
    // Czech speaks of the 70th years of the 20th century.
    expect(odds(text('上世纪七八十年代', 'In the 1970s and 80s'), 'V 70. a 80. letech 20. století', 'cs')).toBe('');
    // A small number may be a word here and a figure there.
    expect(odds(text('掐2子还是3子', 'It takes 2 or 3'), 'Son dos o tres')).toBe('');
    expect(odds(text('头一批', 'The second list'), 'La lista n.º 2')).toBe('');
  });

  it('keeps every link, and translates its words', () => {
    const story = text('新疆。[天山网](@tianshan)，[更多](research)', 'Xinjiang. [Tianshan News](@tianshan), [more](research)');
    expect(wrongs(story, 'Xinjiang. [Noticias de Tianshan](@tianshan), [más](research)')).toBe('');
    // Another order is another language's own affair.
    expect(wrongs(story, '[Más](research) de Xinjiang. [Noticias de Tianshan](@tianshan)')).toBe('');
    expect(wrongs(story, 'Xinjiang. [Noticias de Tianshan](@tianshan), más')).toMatch('link to research is missing');
    expect(wrongs(story, 'Xinjiang. [Noticias de Tianshan] (@tianshan), [más](research)')).toMatch('link to @tianshan is missing');
    expect(wrongs(story, 'Xinjiang. [Noticias](@noticias), [más](research)')).toMatch('one link to @noticias too many: the English has none');
    expect(wrongs(story, '[Xinjiang](@tianshan). [Noticias de Tianshan](@tianshan), [más](research)')).toMatch('one link to @tianshan too many');
  });

  it('stands upright in Japanese where the Chinese does', () => {
    const quote = text('甚至羊粪蛋|都可以', 'Even sheep droppings will do', 'quote');
    expect(wrongs(quote, 'Hasta las cagarrutas|sirven')).toMatch('Leave it out');
    expect(wrongs(quote, '羊の糞でも|駒になる', 'ja')).toBe('');
    expect(odds(quote, '夏は門の前の木陰で、冬は日のあたる塀の下で', 'ja')).toBe('');
    expect(odds(quote, '羊の糞でも盤の上に置けば立派な駒になる', 'ja')).toMatch('has 19');
  });

  it('is Russian as it is printed', () => {
    const ask = text('谁先走', 'Who moves first');
    expect(odds(ask, 'Кто ходит первым', 'ru')).toBe('');
    expect(odds(ask, 'Кто пойдет первым', 'ru')).toMatch('“пойдет”: ё is written');
    // Here it is no slip.
    expect(odds(ask, 'Кто выйдет, вышел, падает, станет первым. Легко, и все мертвы', 'ru')).not.toMatch('ё');
    expect(odds(ask, 'Кто “ходит” первым', 'ru')).toMatch('« »');
    expect(wrongs(ask, 'Ктo ходит первым', 'ru')).toMatch('two alphabets');
    expect(wrongs(ask, 'Кто - первый', 'ru')).toMatch('A dash');
    expect(tidy('Игра дю фон — для двоих', 'ru')).toBe('Игра дю\u00a0фон\u00a0— для двоих');
    for (const l of ['kk', 'ky'] as const) expect(tidy('Дю фон', l), l).toBe('Дю\u00a0фон');
    expect(tidy('On joue « ici » ?', 'es')).toBe('On joue «\u00a0ici\u00a0»\u00a0?');
    expect(tidy('Кто-то в 1970-х, по-своему: c3-c4', 'ru')).toBe('Кто-\u2060то в 1970-\u2060х, по-своему: c3-c4');
    expect(tidy('따먹기(掐 qiā)라고 해요. 같은 Wi-Fi에서', 'ko')).toBe('따먹기(掐 qiā)\u2060라고 해요. 같은 Wi-\u2060Fi에서');
    const some = text('掐{n}子', 'Take {n, plural, one {# stone} other {# stones}}');
    expect(wrongs(some, '{n, plural, one {Бей # камень} few {Бей # камня} many {Бей # камней} other {Бей # камня}}', 'ru')).toBe('');
    expect(wrongs(some, '{n, plural, one {Бей # камень} other {Бей # камней}}', 'ru')).toMatch(/no form `many`, which 0 takes; .*no form `few`, which 2 takes/);
    expect(odds(some, '{n, plural, one {Бей камень} few {Бей # камня} many {Бей # камней} other {Бей # камня}}', 'ru')).toMatch('`one` is for 21, 31');
    expect(odds(some, '{n, plural, =1 {Бей камень} one {Бей # камень} few {Бей # камня} many {Бей # камней} other {Бей # камня}}', 'ru')).toBe('');
    expect([...forms('ru').keys()].sort()).toEqual(['few', 'many', 'one']);
  });

  it('has the marks of its own script', () => {
    const two = text('先看。谁先走？', 'Look first. Who begins?');
    expect(odds(two, 'पहले देखो। कौन शुरू करता है?', 'hi')).toBe('');
    expect(odds(two, 'पहले देखो. कौन शुरू करता है?', 'hi')).toMatch('ends with ।');
    expect(odds(two, 'انظر أولًا. من يبدأ؟', 'ar')).toBe('');
    expect(odds(two, 'انظر أولًا. من يبدأ?', 'ar')).toMatch('، ؛ ؟');
    expect(odds(two, 'Κοίτα πρώτα. Ποιος αρχίζει;', 'el')).toBe('');
    expect(odds(two, 'Κοίτα πρώτα. Ποιοσ αρχίζει?', 'el')).toMatch(/asks with ;.*it is ς/);
    // Thai does without, and its letters have no size.
    expect(odds(two, 'ดูก่อน ใครเริ่ม', 'th')).toBe('');
    expect(odds(two, 'ดูก่อน. ใครเริ่ม', 'th')).toMatch('no full stop');
    expect(odds(two, 'ดูก่อน ใครเริ่ม ๒ คน', 'th')).toMatch('0 to 9');
    // Hindi says with an invisible character how two letters join, and other languages have no use for it.
    expect(wrongs(two, 'पहले देखो। कौन शुरू करता है\u200d?', 'hi')).toBe('');
    expect(wrongs(two, 'Mira\u200d primero. ¿Quién empieza?')).toMatch('invisible character');
  });

  it('has the quotation marks of its language', () => {
    const says = text('这叫“死子”', 'We call it “dead”');
    for (const [l, own] of [['uk', 'Ми кажемо «мертвий»'], ['cs', 'Říkáme „mrtvý“'], ['hu', 'Úgy mondjuk: „halott”'], ['ro', 'Îi zicem „mort”'], ['sv', 'Vi säger ”död”'], ['nl', 'We zeggen “dood”'], ['el', 'Το λέμε «νεκρό»']] as const) {
      expect(odds(says, own, l), l).toBe('');
      expect(odds(says, own.replace(/[«„”“](?=\p{L})/u, '‹').replace(/[»“”]/, '›').replace('‹', l === 'nl' ? '«' : '“').replace('›', l === 'nl' ? '»' : '”'), l), l).toMatch('quotation marks of your language');
    }
  });

  it('has no letters of its neighbours', () => {
    const plain = text('桌子', 'Table');
    for (const [l, slip, why] of [['ro', 'Maşa', 'no cedilla'], ['uz', 'O’yin', 'U+02BB'], ['uk', 'Рыба', 'of Russian'], ['ky', 'Қара', 'of Kazakh'], ['hu', 'Õsz', 'ő and ű'], ['ms', 'Karena meja', 'Indonesian']] as const) expect(odds(plain, slip, l), l).toMatch(why);
    for (const [l, right] of [['ro', 'Masă, și țara, neînvins'], ['uz', 'Oʻyin, maʼno'], ['uk', 'Стіл, їжа'], ['ky', 'Үстөл'], ['ms', 'Meja, kerana cuba']] as const) expect(odds(plain, right, l), l).toBe('');
    // What the English has in Cyrillic letters stays, and what the Dungans say may come from the Russian.
    expect(odds(text('叫 дю фын', 'It is called дю фын'), 'Це зветься дю фын', 'uk')).toBe('');
    expect(odds(text('五角子', 'Five corners'), 'П’ять кутів, вуҗүәзы', 'uk')).toBe('');
  });

  it('may write a number that the English has in words', () => {
    const many = text('一家二十八子', 'Twenty-eight stones each');
    expect(odds(many, 'Cada uno, 28 piedras')).toBe('');
    expect(odds(many, 'Cada uno, 27 piedras')).toMatch('other numbers');
    // After a number a thing keeps its form in some languages.
    expect(odds(togo, '{n} sıra kaldı', 'tr')).toBe('');
    // Phones do not speak every language, and there one taps what they show.
    const share = text('点“共享”', 'Tap “Share”');
    expect(odds(share, '«Share» (Бөлісу) дегенді түрт', 'kk')).toBe('');
    expect(odds(share, 'Нажми «Share»', 'ru')).toMatch('“Share” is still English');
    // A name of a game that everybody writes in Latin letters is no English.
    expect(odds({ ...text('宁夏方棋', 'Ningxia Fangqi'), names: ['Ningxia', 'Fangqi'] }, 'Fangqi แห่งหนิงเซี่ย', 'th')).toBe('');
  });

  it('writes Chinese names as Russian does', () => {
    const names = { Guanzhong: 'Гуаньчжун', 'Xi’an': 'Сиань', 'Yan’an': 'Яньань', 'Chang’an': 'Чанъань', Jingyuan: 'Цзинъюань', Zhouzhi: 'Чжоучжи', Huxian: 'Хусянь', Wugong: 'Угун', Longmen: 'Лунмэнь', Shangluo: 'Шанло', Henan: 'Хэнань', Xuzhou: 'Сюйчжоу', Sichuan: 'Сычуань', Shaanxi: 'Шэньси', Beijing: 'Пекин' };
    for (const [name, own] of Object.entries(names)) expect(palladius(name), name).toBe(own);
    for (const none of ['Kid', 'Play', 'Home', 'Go', 'Black']) expect(palladius(none), none).toBeNull();
    // “Long” and “Like” would do as pinyin, but are written small elsewhere.
    expect(namesIn('Long ago Wang Zhijie played in Xi’an’s parks. Like a WeChat game', new Set(['long', 'like']))).toEqual(['Wang', 'Zhijie', 'Xi’an']);
    // A kang is a bed, and Kang Laosan somebody.
    expect(namesIn('Kang. Kang Laosan’s blog', new Set(['kang']))).toEqual(['Kang', 'Laosan']);
    expect(namesIn('Kang', new Set(['kang']))).toEqual([]);
    const place = { ...text('在千阳', 'In Qianyang'), names: ['Qianyang'] };
    expect(odds(place, 'В Цяньяне', 'ru')).toBe('');
    expect(odds(place, 'В Куаньянге', 'ru')).toBe('in Russian Qianyang is Цяньян');
  });

  it('has its own word between the things of a list', () => {
    const idle = text('没人{idle, "或者", taking {掐子} other {再逼子}}', 'nobody {idle, " or ", taking {taking a stone} other {holding another exchange}}');
    expect(wrongs(idle, 'nadie {idle, " o ", taking {quita piedra} other {hace otro cambio}}')).toBe('');
    expect(wrongs(idle, 'nadie {idle, " or ", taking {quita piedra} other {hace otro cambio}}')).toMatch('" or " is still English');
    expect(wrongs(idle, '誰も{idle, "または", taking {取らず} other {交換せず}}', 'ja')).toBe('');
  });

  it('begins a sentence with a capital letter, whatever is put in', () => {
    const plays = text('该{who}了', '{Who} to play');
    learn('es', { any: { [keyOf('老把式', 'the Old Hand')]: { es: 'el Viejo' }, [keyOf('你', 'you')]: { es: 'tú' } } });
    expect(odds(plays, 'Juega {who}')).toBe('');
    expect(odds(plays, '{Who} juega')).toBe('');
    expect(odds(plays, '{who} juega')).toMatch('write {Who} instead');
    expect(odds(plays, 'Ahora {Who}')).toMatch('In the middle of one it is {who}');
    // Here the capital letters are those of the form.
    expect(odds(text('还有{n}步', '{n, plural, one {One turn} other {# turns}} to go'), '{n, plural, one {Falta # turno} other {Faltan # turnos}}')).toBe('');
  });

  it('has the capital letters of its language', () => {
    const begins = (l: Lang, word: string) => fill('{Who}…', { who: { ...text('白', 'white'), other: () => word } }, (lang.value = l));
    expect(begins('el', 'άσπρα')).toBe('Άσπρα…');
    expect(begins('tr', 'iri')).toBe('İri…');
    expect(begins('vi', 'đen')).toBe('Đen…');
    expect(begins('ar', 'أبيض')).toBe('أبيض…');
  });

  it('is shown with something in the place of its values', () => {
    expect(samples(togo, '{n, plural, one {Falta # turno} other {Faltan # turnos}}', 'es')).toEqual(['Falta 1 turno', 'Faltan 2 turnos', 'Faltan 5 turnos']);
    expect(lang.value).toBe('zh');
  });
});

describe('the words of the game', () => {
  const stone = entries.find((e) => e.zh === '子' && e.en === 'stone')!;
  const some = ['你的子', '他的子', '这些子', '那些子', '他们的子'].map((zh, i) => text(zh, `Stones ${i}`));
  /** Which of these texts have the word, in which forms. */
  const used = (l: Lang, word: string, ...own: string[]) => {
    const { forms, without, instead } = glossary([stone, ...some], new Map([[stone.key, { zh: stone.zh, en: stone.en, text: word }], ...own.map((s, i): [string, Own] => [some[i].key, { zh: some[i].zh, en: some[i].en, text: s }])]), l).find((u) => u.term.key === stone.key)!;
    return { forms: [...forms.keys()].sort(), without: without.length, instead: instead.map((x) => x.word) };
  };

  it('are found in all their forms', () => {
    expect(used('es', 'ficha', 'Tu ficha', 'Sus fichas')).toEqual({ forms: ['ficha', 'fichas'], without: 0, instead: [] });
    // The vowels of a word come and go in Slavic languages and in Arabic, where other words stick to it as well.
    expect(used('uk', 'камінь', 'Твої камені', 'Немає каменя')).toMatchObject({ forms: ['каменя', 'камені'], without: 0 });
    expect(used('cs', 'kámen', 'Tvoje kameny')).toMatchObject({ without: 0 });
    expect(used('ar', 'حجر', 'أحجارك', 'وللحجر', 'لاعب')).toMatchObject({ without: 1 });
    expect(used('ar', 'خط', 'والخطوط', 'مربّع')).toMatchObject({ forms: ['والخطوط'], without: 1 });
    // Nothing stands between the words of Thai.
    expect(used('th', 'หมาก', 'กองหมากของคุณ', 'ขยับ')).toEqual({ forms: ['หมาก'], without: 1, instead: [] });
    expect(used('hi', 'गोटी', 'तुम्हारी गोटियाँ', 'उसकी चाल')).toMatchObject({ without: 1 });
    // German writes one word on to the next, and some words only look like the one that is meant.
    expect(used('de', 'Stein', 'Dein Spielstein', 'Sein Haus')).toMatchObject({ forms: ['spielstein'], without: 1 });
    expect(used('ro', 'pătrat', 'Două pătrate', 'Patru la rând')).toMatchObject({ forms: ['pătrate'], without: 1 });
    expect(used('ja', '方', '方が一つ', '丢方のルール')).toMatchObject({ forms: ['方'], without: 1 });
  });

  it('are asked about by what stands in their place', () => {
    const texts = ['Tu canto', 'Sus cantos', 'Este canto', 'Aquel canto', 'Los cantos'];
    expect(used('es', 'ficha', ...texts)).toEqual({ forms: [], without: 5, instead: ['canto'] });
  });

  it('have one spelling for one place', () => {
    const about = ['在周至', '周至县志', '周至人说'].map((zh, i) => ({ ...text(zh, `Zhouzhi ${i}`), names: ['Zhouzhi'] }));
    const others = (l: Lang, ...own: string[]) => spelled(about, new Map(about.map((e, i) => [e.key, { zh: e.zh, en: e.en, text: own[i] }])), l).map(({ as, without }) => [as, ...without.map((e) => e.zh)]);
    expect(others('cs', 'V Zhouzhi', 'Kronika okresu Zhouzhi', 'Zhouzhi tomu říká věž')).toEqual([]);
    expect(others('cs', 'V Zhouzhi', 'Kronika okresu Zhouzhi', 'V Čou-č’ tomu říkají věž')).toEqual([['Zhouzhi', '周至人说']]);
    expect(others('uk', 'У Чжоучжі', 'Хроніка Чжоучжі', 'Люди в Чжоуджі')).toEqual([['Чжоучжі', '周至人说']]);
    expect(others('ar', 'في تشوتشي', 'سجلّ مقاطعة تشوتشي', 'وتشوتشي تقول')).toEqual([]);
    expect(others('th', 'ที่โจวจื้อ', 'บันทึกโจวจื้อ', 'คนฉ่วยจีว่า')).toEqual([['โจวจื้อ', '周至人说']]);
    // An ending or a small letter makes no other name.
    expect(others('hu', 'Zhouzhiban', 'zhouzhii krónika', 'Zhouzhi')).toEqual([]);
    expect(others('uk', 'Яньань', 'Літопис Яньань', 'У Яньані')).toEqual([]);
    expect(others('kk', 'Чжоучжидің', 'Чжоучжидің жылнамасы', 'Чжоучжи')).toEqual([]);
    expect(others('cs', 'Čou-čžsko', 'V Čou-čžsku', 'Čoučžská kronika')).toEqual([]);
    expect(others('cs', 'V Čou-č’', 'Kronika okresu Čou-č’', 'Zhouzhi tomu říká věž')).toEqual([['Čou-č’', '周至人说']]);
    expect(others('ja', '周至で', '周至県志', '盩厔では')).toEqual([]);
  });
});

describe('the file of a language', () => {
  const all = [text('开局', 'Play', 'menu', 'src/ui/home.tsx:3'), text('学棋', 'Learn', 'menu', 'src/ui/home.tsx:9'), text('再走{n}步', '{n} more', 'big', 'src/ui/words.ts:1')];
  const own: Owns = new Map(all.slice(0, 2).map((e, i) => [e.key, { zh: e.zh, en: e.en, text: ['Jugar', 'Aprender'][i] }]));
  const inFolder = (run: (folder: string) => void) => {
    const folder = mkdtempSync(join(tmpdir(), 'texts-'));
    mkdirSync(join(folder, 'src/texts'), { recursive: true });
    try {
      run(folder);
    } finally {
      rmSync(folder, { recursive: true });
    }
  };

  it('has every text on a line of its own, and those that are missing as empty ones', () =>
    inFolder((folder) => {
      save(folder, 'es', all, own);
      expect(written(folder)).toEqual(['es']);
      const file = readFileSync(join(folder, 'src/texts/es.json'), 'utf8');
      expect(file).toContain(`\n    "${all[0].key}": { "zh": "开局", "en": "Play", "es": "Jugar" },\n`);
      expect(file).toContain(`"en": "{n} more", "es": "" }`);
      const again = read(folder, 'es');
      expect([...again.values()].map((o) => o.text)).toEqual(['Jugar', 'Aprender', '']);
      save(folder, 'es', all, again);
      expect(readFileSync(join(folder, 'src/texts/es.json'), 'utf8')).toBe(file);
      expect(review(all, again, 'es')).toMatchObject({ missing: [all[2]], wrong: [], odd: [], gone: 0 });
    }));

  it('keeps a translation when one of the two texts changes, and says so', () =>
    inFolder((folder) => {
      const [play, learnIt, more] = all;
      const now = [text(play.zh, 'New game', 'menu', play.at[0]), more];
      expect(review(now, own, 'es')).toMatchObject({ missing: now, gone: 2 });
      save(folder, 'es', now, own);
      const again = read(folder, 'es');
      expect(again.get(now[0].key)).toEqual({ zh: '开局', en: 'New game', text: 'Jugar', was: 'Play' });
      expect(again.has(learnIt.key)).toBe(false);
      expect(review(now, again, 'es').odd[0][1][0]).toMatch('“Play”');
    }));

  it('has a second one for the website as soon as there is something in it', () =>
    inFolder((folder) => {
      mkdirSync(join(folder, 'site/texts'), { recursive: true });
      const [skip, menu] = [text('跳到正文', 'Skip to the text', 'aloud', 'site/around:skip'), text('目录', 'Contents', 'top', 'site/around:menu')];
      save(folder, 'es', [...all, skip, menu], own);
      expect(onSite(folder, 'es')).toBe(false);
      save(folder, 'es', [...all, skip, menu], new Map([...own, [skip.key, { zh: skip.zh, en: skip.en, text: 'Ir al texto' }]]));
      expect(readFileSync(join(folder, 'site/texts/es.json'), 'utf8')).toBe(
        `{\n  "site/around": {\n    "${skip.key}": { "zh": "跳到正文", "en": "Skip to the text", "es": "Ir al texto" },\n    "${menu.key}": { "zh": "目录", "en": "Contents", "es": "" }\n  }\n}\n`,
      );
      expect(readFileSync(join(folder, 'src/texts/es.json'), 'utf8')).not.toContain('Skip');
      expect(read(folder, 'es').get(skip.key)?.text).toBe('Ir al texto');
    }));

  it('writes down what is better for the lines of a page, in a file that is older than the rule as well', () =>
    inFolder((folder) => {
      const [play] = all;
      save(folder, 'es', [play], new Map([[play.key, { zh: play.zh, en: play.en, text: '¿Wi-Fi ?' }]]));
      const [{ text }] = read(folder, 'es').values();
      expect(text).toBe('¿Wi-\u2060Fi\u00a0?');
      // No word may be divided after that hyphen, so all of it counts.
      expect(longest([text])).toBe('¿Wi-Fi');
    }));
});

it('are counted in the documents, which name them all', () => {
  expect(LANGUAGES, 'one more: say so in the files below, and in the lists of the two READMEs').toHaveLength(30);
  for (const [file, said] of [['README.md', '三十种文字'], ['README.en.md', 'Thirty languages'], ['README.en.md', 'twenty-eight more languages'], ['docs/android.md', 'twenty-eight more languages'], ['scripts/release.mjs', '三十种文字'], ['scripts/release.mjs', 'twenty-eight more languages']])
    expect(readFileSync(join(root, file), 'utf8'), file).toContain(said);
});

describe('the apps for iPhone, Mac and Android', () => {
  const all = (['zh', 'en', ...written(root)] as const).filter(isLang);

  it('have their name and the questions of the system in every language', () => {
    const files = all.flatMap((l) => appFiles(l, isSource(l) ? null : read(root, l)));
    const old = files.filter(([path, text]) => !existsSync(join(root, path)) || readFileSync(join(root, path), 'utf8') !== text).map(([path]) => path);
    expect(old, 'npm run texts update').toEqual([]);
  });

  it('let Android put into a sentence what only the phone knows', () => {
    const said = (l: Lang, own: Owns | null) => Object.fromEntries([...appFiles(l, own)[1][1].matchAll(/<string name="(\w+)">(.*)<\/string>/g)].map(([, id, s]) => [id, s]));
    const signs = (s: string) => (s.match(/%\d\$s/g) ?? []).sort().join(' ');
    const english = said('en', null);
    expect(Object.entries(english).flatMap(([id, s]) => (signs(s) ? [`${id} ${signs(s)}`] : []))).toEqual(['missing %1$s', 'outdated %1$s %2$s %3$s', 'broken %1$s']);
    for (const l of all)
      for (const [id, s] of Object.entries(said(l, isSource(l) ? null : read(root, l)))) {
        expect(signs(s), `${l} ${id}`).toBe(signs(english[id]));
        expect(s, `${l} ${id}`).not.toMatch(/[{}]|undefined|(?<!\\)'/);
      }
    const { zh, en } = notices('{name}', '{version}', '{oldest}').outdated;
    expect(said('fr', new Map([[keyOf(zh, en), { zh, en, text: `Il faut {oldest} & pas {version} : "{name}" n'est pas à jour` }]]))).toEqual({ outdated: `Il faut %3$s &amp; pas %2$s : \\"%1$s\\" n\\'est pas à jour` });
  });

  it('are known to Xcode in every language', () => {
    const project = readFileSync(join(root, 'apple/Diufang.xcodeproj/project.pbxproj'), 'utf8');
    const known = /knownRegions = \(([^)]*)\)/.exec(project)![1].match(/[\w-]+/g);
    expect(known, 'add it to knownRegions in the project').toEqual(expect.arrayContaining(all.map(appleTag)));
  });

  it('have a menu bar on a Mac in Chinese for whoever plays in Chinese, whichever characters', () => {
    const menus = readFileSync(join(root, 'apple/App/Mac.swift'), 'utf8');
    const chinese = /!\[([^\]]*)\]\.contains\(game\.store\.all\?\["diufang\.lang"\]/.exec(menus)![1].match(/\w+/g);
    expect(chinese).toEqual(LANGUAGES.filter((l) => l.tag.startsWith('zh')).map((l) => l.id));
  });
});

describe('the texts of the website', () => {
  const answers = text('不算 | 算', 'No | Yes', 'answers', 'site/rules:key.questions.slant.answers');
  const names_ = text('丢方 | 丁方', 'diufang | dingfang', 'things', 'site/yours:questions.name.answers');
  const wrongs = (e: Entry, own: string, l: Lang = 'es') => check(e, own, l).wrong.join('; ');
  const odds = (e: Entry, own: string, l: Lang = 'es') => check(e, own, l).odd.join('; ');

  it('are the same tree in every language', () => {
    expect(textsOf('zh')).toBe(zh);
    expect(textsOf('en')).toBe(en);
    // An empty file is enough for pages, and what is missing is English.
    const shape = (x: unknown): unknown => (Array.isArray(x) ? (typeof x[0] === 'string' ? 'texts' : x.map(shape)) : typeof x === 'object' ? Object.fromEntries(Object.entries(x!).map(([k, v]) => [k, shape(v)])) : typeof x);
    for (const l of written(root).filter(isLang)) {
      const own = textsOf(l);
      expect(!!own, l).toBe(onSite(root, l));
      if (!own) continue;
      expect(shape(own)).toEqual(shape(zh));
      expect(own.rules.key.questions.placed.answers).toHaveLength(zh.rules.key.questions.placed.answers.length);
      expect(own.pages.story).toBe(Object.values(gameOf(l)!).flatMap((x) => Object.values(x)).find((x) => x.zh === '来历' && x.en === 'Origins')![l]);
    }
    const { name, front, yours } = textsOf('ru')!;
    expect([name, front.lines.length, yours.said.comma, yours.questions.where.answers, yours.sheet.file]).toEqual(['Дю\u00a0фон', 3, ', ', [], 'Как у вас играли в дю фон']);
  });

  it('are asked for once, and after those of the game', () => {
    const site = entries.filter(isOfSite);
    expect(site.length).toBeGreaterThan(250);
    expect(site.every((e) => !shown(e))).toBe(true);
    expect(entries.findIndex(isOfSite)).toBe(entries.length - site.length);
    for (const place of ['name', 'yours.said.comma']) expect(site.some((e) => e.at.some((at) => at.endsWith(`:${place}`)))).toBe(false);
  });

  it('are lists where several belong together', () => {
    expect(wrongs(answers, 'No | Sí')).toBe('');
    expect(wrongs(answers, 'No, sí')).toMatch('1 things, and the English has 2');
    expect(wrongs(answers, 'No|Sí')).toMatch('with a space on each side');
    expect(wrongs(answers, 'No | ')).toMatch('with a space on each side');
    expect(odds(answers, 'No | sí')).toMatch('capital');
    expect(odds(answers, 'No | Sí, y siempre, de cualquier modo y en todas partes')).toMatch('room for about 40');
    // Here every country has its own.
    expect(wrongs(names_, 'diufang | dingfang | tianfang')).toBe('');
    expect(odds(names_, 'diufang | dingfang | tianfang')).toBe('');
    expect(room(names_, 'es')).toMatchObject({ kind: 'things', all: 24 });
  });

  it('keep what is not theirs to change', () => {
    const file = text('下载 丢方.html', 'Download diufang.html', 'button', 'site/front:take.file.link');
    expect(wrongs(file, 'Descargar diufang.html')).toBe('');
    expect(wrongs(file, 'diufang.html を保存', 'ja')).toBe('');
    expect(wrongs(file, 'Descargar el juego')).toMatch('diufang.html is missing');
    const title = text('{name}咋下', '{name}: the rules', 'tab', 'site/rules:set.title');
    expect(wrongs(title, '{name}: las reglas')).toBe('');
    expect(wrongs(title, '{Name}: las reglas')).toMatch('no capital letter and no forms');
    expect(wrongs(text('丢方棋盘', 'Diufang board', 'file', 'site/how:sheet.file'), '¿Diufang?')).toMatch('the name of a file');
    // A sentence may say “the game”, the title of a page may not.
    expect(odds(text('丢方', 'About Diufang', 'prose', 'site/how:lead'), 'Sobre el juego')).toMatch('has the name of the game');
    expect(wrongs(text('丢方', 'About Diufang', 'tab', 'site/how:title'), 'Sobre el juego')).toMatch('the game is called');
  });
});

describe('a language as a whole', () => {
  const pairs: [string, string, string][] = [
    ['方', 'square', 'cuadrado'],
    ['双方', 'double square', 'cuadrado doble'],
    ['走子', 'move', 'mover'],
    ['成一方', 'Make a square', 'Forma un cuadrado'],
    ['成两方', 'Make two squares', 'Forma dos cuadrados'],
    ['开这个方', 'Open this square', 'Abre esta casilla'],
    ['一个双方', 'One double square', 'Un cuadrado doble'],
    ['轮着走子', 'Take turns to move', 'Se mueve por turnos'],
    ['先围这个格', 'Stay with this box', 'Quédate en esta casilla'],
  ];
  const all = pairs.map(([zh, en], i) => text(zh, en, i < 3 ? 'word' : 'prose', i < 3 ? 'src/content/glossary.ts:1' : 'src/ui/game.tsx:1'));
  const own = (change: Record<string, string> = {}): Owns => new Map(all.map((e, i) => [e.key, { zh: e.zh, en: e.en, text: change[e.en] ?? pairs[i][2] }]));
  const odd = (o: Owns, some = all) => review(some, o, 'es').odd.map(([e, why]) => `${e.en}: ${why.join('; ')}`);

  it('has one word for one thing', () => {
    // A sentence may well do without it. Where many have the same other word, there are two for one thing.
    expect(odd(own())).toEqual([]);
    const many = [all[0], ...Array.from({ length: 8 }, (_, i) => text(`第${i}个方`, `Square number ${i}`))];
    const called = (word: string): Owns => new Map(many.map((e, i) => [e.key, { zh: e.zh, en: e.en, text: i ? `${i < 6 ? word : 'Cuadrado'} ${i - 1}` : 'cuadrado' }]));
    expect(odd(called('Cuadrados'), many)).toEqual([]);
    expect(odd(called('Casilla'), many)).toEqual([expect.stringMatching(new RegExp(`^square: 5 of 8 texts about 方 square have “casilla” in its place: ${many.slice(1, 6).map((e) => e.key).join(', ')}\\. One thing has one word`))]);
    expect(termsIn(all[6]).map((t) => t.en)).toEqual(['double square']);
    // What only the Chinese says is not asked for.
    expect(termsIn(text('没有散子，方也拆得', 'No loose stones left')).map((t) => t.en)).toEqual(['loose stone']);
    expect(odd(own({ 'Stay with this box': 'Quédate en este cuadrado' }))).toMatchObject([expect.stringMatching(/Stay with this box: .*The English speaks of a box/)]);
  });

  it('has short words for the chapters of a page, which stand side by side', () => {
    const seven = ['丢子', '成形', '掐子', '逼子', '走子', '输赢', '来历'].map((zh, i) => ({ ...text(zh, `Chapter ${i}`, 'chapter'), within: [['src/ui/rules.tsx:parts']] }));
    const called = (...names: string[]): Owns => new Map(seven.map((e, i) => [e.key, { zh: e.zh, en: e.en, text: names[i] }]));
    expect(odd(called('Poner', 'Formas', 'Comer', 'Cambio', 'Mover', 'Final', 'Origen'), seven)).toEqual([]);
    expect(odd(called('Colocar', 'Formas', 'Capturar', 'Cambio', 'Moverse', 'Desenlace', 'Origen'), seven)).toEqual([expect.stringMatching(/^Chapter 5: .*the 7 words side by side have 49 letters together/)]);
  });

  it('is told how a word begins in other forms', () => {
    const move = (o: Owns) => glossary(all, o, 'es').find((g) => g.term.en === 'move')!;
    expect(move(own())).toMatchObject({ word: 'mover', without: [all[7]] });
    const told = own();
    told.set(all[2].key, { ...told.get(all[2].key)!, also: 'muev' });
    expect([...move(told).forms.keys()]).toEqual(['mueve']);
    expect(move(told).without).toEqual([]);
  });

  it('calls a button by its name, and has two names for two of them', () => {
    const [rejoin, go, stop, end] = [text('重新接', 'Rejoin', 'button'), text('要接着下，就按“重新接”', 'To go on, press “Rejoin”'), text('不下了', 'Stop here', 'button'), text('认输', 'Resign', 'button')];
    go.calls = [rejoin.key];
    end.beside = ['Stop here | [Resign]'];
    const some = [rejoin, go, stop, end];
    const with_ = (...texts: string[]): Owns => new Map(some.map((e, i) => [e.key, { zh: e.zh, en: e.en, text: texts[i] }]));
    expect(odd(with_('Reconectar', 'Para seguir, pulsa «Reconectar»', 'Dejarlo', 'Rendirse'), some)).toEqual([]);
    expect(odd(with_('Al «inicio»', 'Para seguir, pulsa «Al “inicio”»', 'Dejarlo', 'Rendirse'), some)).toEqual([]);
    expect(odd(with_('Reconectar', 'Para seguir, pulsa «Volver»', 'Dejarlo', 'Dejarlo'), some)).toEqual([
      'To go on, press “Rejoin”: 重新接 Rejoin is called “Reconectar” where it stands, and here it has another name',
      'Resign: “Dejarlo” is also what you have for 不下了 Stop here. Can one tell them apart where they stand?',
    ]);
    // A word may bend in a sentence, and one that stands elsewhere may be the same.
    expect(odd(with_('Reconectar', 'Para seguir, reconecta', 'Dejarlo', 'Rendirse'), some)).toEqual([]);
    end.beside = [];
    expect(odd(with_('Reconectar', 'Para seguir, pulsa «Reconectar»', 'Dejarlo', 'Dejarlo'), some)).toEqual([]);
    expect(odd(with_('Conectar', 'Para seguir, pulsa «Otra vez conectar»', 'Dejarlo', 'Rendirse'), some)).toEqual(['To go on, press “Rejoin”: 重新接 Rejoin is called “Conectar” where it stands, and here “otra vez conectar”']);
  });

  it('has one spelling for a name', () => {
    const some = [1, 2, 3].map((n) => ({ ...text(`宝鸡${n}`, `Baoji ${n}`), names: ['Baoji'] }));
    expect(odd(new Map(some.map((e, i) => [e.key, { zh: e.zh, en: e.en, text: i ? `Baoji ${i + 1}` : 'Baoyi 1' }])), some)).toEqual(['Baoji 1: Baoji is “Baoji” in 2 other texts, and not in here. Which is right?']);
  });
});

describe('a language that is not in the source', () => {
  const words = (texts: [string, string, string][]) => learn('es', { any: Object.fromEntries(texts.map(([zh, en, es]) => [keyOf(zh, en), { es }])) });

  it('says a text in its own words, and in English what it does not have', () => {
    words([['开局', 'Play', 'Jugar'], ['放一遍', 'Play', 'Reproducir'], ['学棋', 'Learn', '']]);
    lang.value = 'es';
    expect([L('开局', 'Play'), L('放一遍', 'Play'), L('学棋', 'Learn'), tr({ zh: '设置', en: 'Settings' })]).toEqual(['Jugar', 'Reproducir', 'Learn', 'Settings']);
    lang.value = 'zh';
    expect(L('开局', 'Play')).toBe('开局');
  });

  it('writes digits, and chooses its forms by them', () => {
    words([['还有{n}步', '{n, plural, one {# turn} other {# turns}} to go', '{n, plural, one {Falta # turno} other {Faltan # turnos}}'], ['{who}赢了', '{Who} won', '{who, select, you {Ganas} other {Gana {who}}}'], ['碎娃', 'the Kid', 'el Crío']]);
    const togo = (n: number) => L('还有{n}步', '{n, plural, one {# turn} other {# turns}} to go', { n: num(n) });
    expect(togo(2)).toBe('还有两步');
    lang.value = 'es';
    expect([togo(1), togo(2)]).toEqual(['Falta 1 turno', 'Faltan 2 turnos']);
    const won = (who: Values[string]) => L('{who}赢了', '{Who} won', { who });
    expect([won({ zh: '你', en: 'you', is: 'you' }), won({ zh: '碎娃', en: 'the Kid' }), won(named('Ana'))]).toEqual(['Ganas', 'Gana el Crío', 'Gana Ana']);
    expect(tr(listed([same('a'), same('b')], 'or'))).toBe('a o b');
  });
});

describe('the letters of a font', () => {
  it('are also those that a browser writes by itself', () => {
    expect(unwritten('ja')).toMatch('木曜日');
    expect(unwritten('zh-CN')).toMatch('星期四');
    expect(unwritten('ko')).toMatch('또는');
    expect(unwritten('pl')).toMatch('października');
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
    // Each thing takes the form that goes with it, and in there it is alone.
    const several = [{ ...T('方', 'a square'), is: 'square' }, T('溜', 'a line'), T('斜线', 'a diagonal')];
    expect(en('{shapes, or, square {one box} other {{shapes}}} counts', { shapes: several })).toBe('one box, a line or a diagonal counts');
    expect(en('{shapes, " or ", other {a {shapes}}}', { shapes: ['x', 'y'] })).toBe('a x or a y');
    expect(listed(shapes, 'and')).toMatchObject({ zh: '方、溜和斜线', en: 'square, line and diagonal' });
    expect(passage(T('一。', 'One.'), false, T('二。', 'Two.'))).toMatchObject({ zh: '一。二。', en: 'One. Two.' });
    expect([percent(0.256), same(7)]).toMatchObject([{ zh: '26%', en: '26%' }, { zh: '7', en: '7' }]);
  });

  it('says what is wrong with it', () => {
    for (const text of ['{', '}', '{who', '{n, plural, one {# stone}', '{n, plural, one # stone}', '{Who} } left', '{}']) expect(() => parse(text), text).toThrow(SyntaxError);
  });
});
