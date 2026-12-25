// Chinese names in Russian. They are written syllable by syllable, by a table that Palladius Kafarov made in the
// nineteenth century, so nobody has to guess them, and `npm run texts` can say what is right.

const INITIALS: Record<string, string> = { b: 'б', p: 'п', m: 'м', f: 'ф', d: 'д', t: 'т', n: 'н', l: 'л', g: 'г', k: 'к', h: 'х', j: 'цз', q: 'ц', x: 'с', zh: 'чж', ch: 'ч', sh: 'ш', r: 'ж', z: 'цз', c: 'ц', s: 'с', y: '', w: '' };
const FINALS: Record<string, string> = {
  a: 'а', o: 'о', e: 'э', ai: 'ай', ei: 'эй', ao: 'ао', ou: 'оу', an: 'ань', en: 'энь', ang: 'ан', eng: 'эн', er: 'эр', ong: 'ун',
  i: 'и', ia: 'я', ie: 'е', iao: 'яо', iu: 'ю', ian: 'янь', in: 'инь', iang: 'ян', ing: 'ин', iong: 'юн',
  u: 'у', ua: 'уа', uo: 'о', uai: 'уай', ui: 'уй', uan: 'уань', un: 'унь', uang: 'уан',
  ü: 'юй', üe: 'юэ', üan: 'юань', ün: 'юнь',
};
/** What y, w and the letters after j, q, x stand for, and the few that go their own way. */
const OWN: Record<string, string> = {
  zi: 'цзы', ci: 'цы', si: 'сы', hui: 'хуэй',
  ya: 'я', ye: 'е', yao: 'яо', you: 'ю', yan: 'янь', yang: 'ян', yong: 'юн', yi: 'и', yin: 'инь', ying: 'ин', yu: 'юй', yue: 'юэ', yuan: 'юань', yun: 'юнь', yo: 'йо',
  wa: 'ва', wo: 'во', wai: 'вай', wei: 'вэй', wan: 'вань', wen: 'вэнь', wang: 'ван', weng: 'вэн', wu: 'у',
};
/** Older than the table, and in every Russian atlas. */
const ATLAS: Record<string, string> = { Beijing: 'Пекин', Nanjing: 'Нанкин', Shaanxi: 'Шэньси', Anhui: 'Аньхой', Hongkong: 'Гонконг' };

/** One syllable in Russian. Those that Chinese does not have are none, or half of all English words would be names. */
function syllable(s: string): string | null {
  if (OWN[s]) return OWN[s];
  const initial = /^(zh|ch|sh|[bpmfdtnlgkhjqxrzcs])?/.exec(s)![0];
  let final = s.slice(initial.length);
  if (/^[jqx]$/.test(initial)) {
    if (/^u/.test(final)) final = final.replace('u', 'ü');
    if (!/^[iü]/.test(final)) return null;
  } else if (/^(zh|ch|sh|[rzcsgkh])$/.test(initial) && /^(i.|ü)/.test(final)) return null;
  else if (/^([gkhf])$/.test(initial) && final === 'i') return null;
  else if (/^[bpmf]$/.test(initial) && /^u./.test(final)) return null;
  if (!initial && !/^(a|ai|an|ang|ao|e|en|er|ou|o)$/.test(final)) return null;
  if (initial && final === 'er') return null;
  if (final === 'o' && !/^[bpmf]?$/.test(initial)) return null;
  return FINALS[final] === undefined ? null : INITIALS[initial] === undefined ? FINALS[final] : INITIALS[initial] + FINALS[final];
}

/** The longest syllables first, as pinyin is read. An apostrophe always divides, and it stands wherever a vowel begins the next one: Henan is He-nan. */
function syllables(word: string, begins = true): string[] | null {
  if (!word) return [];
  if (word[0] === '’' || word[0] === '\'') return syllables(word.slice(1));
  if (!begins && /^[aeo]/.test(word)) return null;
  for (let n = Math.min(6, word.length); n; n--) {
    const s = word.slice(0, n);
    if (/[’']/.test(s) || syllable(s) === null) continue;
    // A consonant between two vowels belongs to the second: Zhouzhi, and not Zhouz-hi.
    const rest = syllables(word.slice(n), false);
    if (rest) return [s, ...rest];
  }
  return null;
}

/** A name in Russian, or nothing if it is none that pinyin can write. */
export function palladius(name: string): string | null {
  if (ATLAS[name]) return ATLAS[name];
  const parts = syllables(name.toLowerCase());
  if (!parts) return null;
  // Without ъ one would read Цзи-нюань for Jingyuan.
  const all = parts.map((s) => syllable(s)!);
  const out = all.map((s, i) => s + (/ng$/.test(parts[i]) && /^[аеёиоуэюя]/.test(all[i + 1] ?? '') ? 'ъ' : '')).join('');
  return out[0].toUpperCase() + out.slice(1);
}

/** Words that could be Chinese names by their letters and are none, or keep their Latin letters in Russian. */
const OTHERS = 'American Apache Asia China Chinese Diufang Erase Fine Gate Haha House June Landing License Ma Manchu Masukawa Mute Radio Resume Safari Shade Shan Xiaomi Zheng'.split(' ');
/** The Chinese names in an English text. `small` has the words that English also writes with a small letter: they are names only before another one, as in Kang Laosan. */
export function namesIn(en: string, small: Set<string>): string[] {
  const words = [...en.matchAll(/(?<![\p{L}’])\p{Lu}[\p{Ll}’]+(?!\p{L})/gu)].map((m) => ({ w: m[0].replace(/’s?$/, ''), next: /^ (\p{Lu}[\p{Ll}’]+)/u.exec(en.slice(m.index + m[0].length))?.[1].replace(/’s?$/, '') }));
  const could = (w: string) => palladius(w) && !OTHERS.includes(w);
  const sure = (w: string) => could(w) && !small.has(w.toLowerCase());
  return [...new Set(words.filter(({ w, next }) => sure(w) || (could(w) && next && sure(next))).map(({ w }) => w))];
}
