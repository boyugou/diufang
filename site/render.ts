import { Fragment, h, type ComponentChildren, type VNode } from 'preact';
import type { Script } from '../src/languages';
import { longest, thai } from './measure';

const VOID = new Set(['area', 'br', 'col', 'hr', 'img', 'input', 'link', 'meta', 'source']);
/** What is written in the display face: headings, and whatever has the class `d` and not `s`. Nothing else may ask for it. */
const DISPLAY = /^h[1-4]$/;
const PARAGRAPH = /^(p|figcaption|li|dt|dd|small)$/;

const safe = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const quoted = (s: string) => safe(s).replace(/"/g, '&quot;');

const letters = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, '').length;
/** With all signs and spaces. A syllable of Korean is as wide as two letters. */
export const lengthOf = (s: string) => s.replace(/[\uac00-\ud7af]/g, '··').length;
/** So many letters are a line in the narrowest columns. What is longer has to be divided there after all, and nobody makes one piece of it. */
const MOST = 17;
const flat = (x: ComponentChildren): ComponentChildren[] => (Array.isArray(x) ? x.flatMap(flat) : x === null || x === undefined || typeof x === 'boolean' || x === '' ? [] : [x]);
const INLINE = /^(a|b|em|i|span)$/;
/** Whether a text ends in Chinese or Japanese. English ones may well have Chinese words in them. */
const CHINESE = /(?:[\u3040-\u30ff\u4e00-\u9fff][^\p{L}\p{N}]*|[。？！）》])$/u;
const THAI = /\p{Script=Thai}[^\p{L}\p{N}]*$/u;
const WORDS = new Intl.Segmenter('zh', { granularity: 'word' });

/**
 * The last words of a paragraph stay together, or its last line would now and then hold a single character: in Chinese
 * the last clauses if they are short and otherwise as many words as make three characters, in Thai as many as make six
 * letters, elsewhere two words, or three if they are no longer than one. A link at the end counts like the words around it.
 */
export function together(children: ComponentChildren): ComponentChildren {
  const parts = flat(children);
  // Links in a row are no sentence.
  if (parts.length > 1 && parts.every((x) => typeof x === 'object')) return children;
  const end: ComponentChildren[] = [];
  for (let need = 3; need > 0 && parts.length; ) {
    const last = parts.pop();
    if (typeof last === 'object') {
      const { type, props } = last as VNode<{ children?: ComponentChildren; class?: string }>;
      const words = typeof type === 'string' && INLINE.test(type) && !props.class && flat(props.children);
      if (!words || words.some((w) => typeof w === 'object')) return children;
      // A short link stands with the words before it. A short span is something of its own, such as a place in a list.
      if (letters(words.join('')) < 8) {
        if (type === 'span') return children;
        end.unshift(last);
        need -= letters(words.join(''));
        continue;
      }
      // Nothing that closes a sentence begins a line, so a full stop after the link follows its words by itself.
      parts.push(h(type as string, props, together(words)), ...end);
      return parts;
    }
    const text = String(last);
    if (!letters(text)) end.unshift(text);
    else if (CHINESE.test(text)) {
      const clauses = text.split(/(?<=[，。、；：？！“”（）《》])/);
      let kept = '';
      while (clauses.length && letters(kept) < need && letters(clauses[clauses.length - 1] + kept) <= 8) kept = clauses.pop() + kept;
      if (letters(kept) < need || (kept === text && !parts.length && letters(kept) > 5)) {
        const words = [...WORDS.segment(text)].map((x) => x.segment);
        for (kept = ''; words.length && (letters(kept) < need || /^[“（《]$/.test(words[words.length - 1])); ) kept = words.pop() + kept;
      }
      if (kept.length < text.length) parts.push(text.slice(0, -kept.length));
      end.unshift(kept);
      need -= letters(kept);
      if (kept.length < text.length) break;
    } else if (THAI.test(text)) {
      const words = thai(text);
      let kept = '';
      while (words.length && letters(kept) < 6) kept = words.pop() + kept;
      if (letters(kept) > MOST || (!words.length && !parts.length)) return children;
      if (words.length) parts.push(words.join(''));
      end.unshift(kept);
      break;
    } else {
      const words = text.replace(/([^ ]*) ([^ ]*)$/, (both, before: string, last: string) => (lengthOf(last) > 9 || lengthOf(both) > MOST ? both : `${before}\u00a0${last}`));
      return [...parts, words.replace(/ ([^ ]+) ([^ ]+)$/, (both, before: string, last: string) => (lengthOf(both) > 13 ? both : ` ${before}\u00a0${last}`)), ...end];
    }
  }
  return parts.length ? [...parts, h('span', { class: 'tail' }, end)] : children;
}

/** Chinese words in another language: with their reading, and perhaps with what they mean, which goes into one line with them and is no matter for the display face, or alone. */
const WORD = /(\([\u4e00-\u9fff]+[ \u00a0][a-z\u00e0-\u01dc \u00a0]+(?:, [«„“”][^()]+)?\)|[\u4e00-\u9fff]+(?:[ \u00a0]\([a-z\u00e0-\u01dc \u00a0]+\))?)/;
const CHINA = 'zh-CN';
const chinese = (words: string) => words.split(/([\u4e00-\u9fff]+)/).map((part, i) => (i % 2 ? h('span', { lang: CHINA }, part) : part));
/** A reading that stands by itself, known by a tone that no language here writes in its own words. It is in the smaller of the two faces, which has all of them. */
const READING = /((?:[a-z\u00e0-\u01dc]+[ \u00a0])*[a-z\u00e0-\u01dc]*[āēīōū\u01cd-\u01dc][a-z\u00e0-\u01dc]*(?:[ \u00a0][a-z\u00e0-\u01dc]+)*)/;
const readings = (text: string) => text.split(READING).map((part, i) => (i % 2 ? h('span', { class: 's' }, part) : part));
const foreign = (text: string) => text.split(WORD).map((part, i) => (i % 2 ? (/[a-z]/.test(part) ? h('span', { class: 's gloss' }, chinese(part)) : chinese(part)) : part));

/** What stays with the word before it, or after it, where a printed book does not end a line. The texts are written without a thought of it. */
const STAY = '\u00a0';
type Rule = [what: RegExp, by: string];
const EVERYWHERE: Rule[] = [
  // The fonts have one space that does not break, and French asks for a narrower one here and there.
  [/\u202f/g, STAY],
  // No line begins with a dash, and none ends with a number whose thing stands in the next one.
  [/ (?=[—–](?![\p{L}\p{N}]))/gu, STAY],
  [/(?<![\p{L}\p{N}])(\d+(?:[.,]\d+)?) (?=\p{L})/gu, `$1${STAY}`],
  [/(\d) × (?=\d)/g, `$1${STAY}×${STAY}`],
];
/** Short words that lead to the next one, be it a link: a preposition, or «and». */
const leading = (words: string): Rule => [new RegExp(`(?<![\\p{L}\\p{N}])(${words}) (?=[\\p{L}\\p{N}«„“]|$)`, 'giu'), `$1${STAY}`];
const CLOSE: Record<string, Rule[]> = {
  // The particles же, ли and бы stay with what is before them.
  ru: [[/ (?=(?:же|ли|бы)(?!\p{L}))/gu, STAY], leading('[аивкосу]|во|да|до|за|из|ко|на|не|ни|но|об|от|по|со|с\\.')],
  uk: [[/ (?=(?:же?|би?)(?!\p{L}))/gu, STAY], leading('[аівузйо]|до|за|із|зі|на|не|ні|об|по|та|чи|від|під')],
  pl: [leading('[aiouwz]')],
  cs: [leading('[aikosuvz]')],
  fr: [
    [/ (?=[:;!?»])/g, STAY],
    [/« /g, `«${STAY}`],
  ],
  // The sign that ends a sentence, and the one that says a word twice.
  hi: [[/ (?=[।॥])/g, STAY]],
  th: [[/ (?=ๆ)/g, STAY]],
  // A Chinese word and how it is read, in brackets.
  ja: [[/(?<=（[^（）]*) (?=[^（）]*）)/g, STAY]],
};
export const close = (text: string, tongue: string) => [...EVERYWHERE, ...(CLOSE[tongue.split('-')[0]] ?? [])].reduce((s, [what, by]) => s.replace(what, by), text);
/** Where Chrome looks for the end of a phrase in Japanese it now and then finds one before a small letter, and in large type everybody sees it. */
const SMALL = /(?<=\p{L})(?=[っゃゅょッャュョー])/gu;
/**
 * Words that no line parts: at their hyphen, where the texts say so with a sign that nobody sees (U+2060), and where one
 * or two letters would be left alone, кто-то, по-своему, 1870-х. And those that a browser would divide before their
 * apostrophe, Цзін’юань and ottant’anni. That sign does the same without a hyphen, inside of a name in Thai and between a
 * bracket and an ending in Korean. There it stays: what it holds together is no word that could be marked.
 */
const WHOLE = /(?<![\p{L}\p{M}\p{N}’ʼ-])(?:\p{L}{1,2}-[\p{L}\p{M}-]+|[\p{L}\p{M}\p{N}-]+-\p{L}{1,2}|[^\s\u00a0<>]*[-‑]\u2060[^\s\u00a0<>]*|(?:\p{Script=Cyrillic}{2,}|\p{L}+nt)’\p{L}{1,9})(?![\p{L}\p{M}\p{N}’ʼ-])/gu;
const whole = (html: string) =>
  html
    .replace(WHOLE, (word) => `<span class="word">${word.replace(/\u2060/g, '')}</span>`)
    // One that stays with it is part of it, or Chrome would take both for one long word and divide the first.
    .replace(/(?<![\p{L}\p{M}\p{N}’ʼ-])(\p{L}{5,10}\u00a0)<span class="word">/gu, '<span class="word">$1')
    // A place where a long word may be broken after all.
    .replace(/\u200b/g, '<wbr>');
/** Nobody sees these, so no font has to have them. */
const UNSEEN = /[\u00ad\u200b\u2060\u2066-\u2069]/g;

/** Besides headings, what is only as large as its column allows, see `--long` in site.css. A seal and a field to press have one line. */
const SIZED = /(?:^| )(?:last|slip|year|seal|plaque cell|land-\d)(?: |$)/;
const ONE = /(?:^| )(?:seal|plaque cell)(?: |$)/;
/** What stands upright where characters do, from its first to its last one. */
const UPRIGHT = /(?:^| )(?:big|slip)(?: |$)/;

const dashed = (name: string) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

/** What a text is written in: one of the two faces, the letters of the language menu, or as if carved into the ground. */
type Hand = 'display' | 'sans' | 'names' | 'earth';
const HANDS: Record<string, Hand> = { d: 'display', s: 'sans', 'own-name': 'names', earth: 'earth' };

export interface Page {
  html: string;
  /**
   * The characters that stand in each of the two faces, `display` and `sans`. What has a `data-script` is in the faces of that script, `cyrillic-sans`,
   * apart from what is Chinese in it. `names` is a font of the game, and `earth` has two characters.
   */
  faces: Record<string, Set<string>>;
}

/**
 * Writes a page down as HTML. The site has no program that draws it in the browser, so this is all that is needed of
 * Preact: components are functions of what they are given, without hooks.
 */
export function render(root: VNode): Page {
  const page: Page = { html: '', faces: {} };
  const note = (s: string, hand: Hand, script: string) => {
    const face = (page.faces[hand === 'names' || hand === 'earth' ? hand : script + hand] ??= new Set());
    for (const c of s) face.add(c);
  };
  const write = (x: ComponentChildren, before: Hand, tongue: string, script: string): string => {
    if (x === null || x === undefined || typeof x === 'boolean') return '';
    if (Array.isArray(x)) return x.map((y) => write(y, before, tongue, script)).join('');
    if (typeof x !== 'object') {
      const closed = close(String(x), tongue);
      const text = before === 'display' && tongue === 'ja' ? closed.replace(SMALL, '\u2060') : closed;
      if (!/^(?:zh|ja)/.test(tongue) && WORD.test(text)) return write(foreign(text), before, tongue, script);
      if (before === 'display' && READING.test(text)) return write(readings(text), before, tongue, script);
      note(text.replace(UNSEEN, ''), before, script);
      return whole(safe(text));
    }
    const { type, props } = x as VNode<Record<string, unknown>>;
    if (type === Fragment) return write(props.children as ComponentChildren, before, tongue, script);
    if (typeof type === 'function') return write((type as (p: unknown) => ComponentChildren)(props), before, tongue, script);
    const { children, dangerouslySetInnerHTML: raw, ...rest } = props;
    const classes = String(rest.class ?? '').split(' ');
    const said = classes.find((c) => c in HANDS);
    const hand = said ? HANDS[said] : DISPLAY.test(type) ? 'display' : before;
    // Chinese words come from the fonts of the Chinese pages, and the styles have to know from which of the two.
    const abroad = rest.lang === CHINA && tongue !== CHINA && type !== 'html';
    if (abroad && !said && (hand === 'display' || hand === 'sans')) rest.class = `${rest.class ? `${rest.class} ` : ''}${hand[0]}`;
    const own = abroad ? '' : rest['data-script'] ? `${rest['data-script']}-` : script;
    const inner = VOID.has(type) ? '' : raw ? (raw as { __html: string }).__html : type === 'title' ? safe(String(children).replace(UNSEEN, '')) : write(PARAGRAPH.test(type) ? together(children as ComponentChildren) : (children as ComponentChildren), hand, String(rest.lang ?? tongue), own);
    const kind = classes.join(' ');
    if (!abroad && (DISPLAY.test(type) || type === 'blockquote' || SIZED.test(kind))) {
      const dense = /^(?:zh|ja)/.test(String(rest.lang ?? tongue));
      const long = dense && type !== 'h1' && !UPRIGHT.test(kind) ? 0 : longest(inner, (own.slice(0, -1) || undefined) as Script | undefined, dense || ONE.test(kind));
      if (long > 3.5) rest.style = `${rest.style ? `${rest.style};` : ''}--long:${(Math.ceil(long * 10) / 10).toFixed(1)}`;
    }
    let out = `<${type}`;
    for (const [name, value] of Object.entries(rest)) {
      if (value === false || value === null || value === undefined || name === 'key') continue;
      // What the browser writes there, and what site/client.ts does.
      if (/^(?:placeholder|data-(?:resume|copied|hand|long|sure))$/.test(name)) note(String(value).replace(UNSEEN, ''), hand, own);
      const text = name === 'style' && typeof value === 'object' ? Object.entries(value).map(([k, v]) => `${k.startsWith('--') ? k : dashed(k)}:${v}`).join(';') : value;
      out += text === true ? ` ${name}` : ` ${name}="${quoted(String(text).replace(/[\u200b\u2060]/g, ''))}"`;
    }
    if (VOID.has(type)) return `${out}>`;
    return `${out}>${inner}</${type}>`;
  };
  page.html = `<!doctype html>\n${write(root, 'sans', CHINA, '')}\n`;
  return page;
}
