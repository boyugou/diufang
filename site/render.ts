import { Fragment, h, type ComponentChildren, type VNode } from 'preact';

const VOID = new Set(['area', 'br', 'col', 'hr', 'img', 'input', 'link', 'meta', 'source']);
/** What is written in the display face: headings, and whatever has the class `d` and not `s`. Nothing else may ask for it. */
const DISPLAY = /^h[1-4]$/;
const PARAGRAPH = /^(p|figcaption|li|dt|dd|small)$/;

const safe = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const quoted = (s: string) => safe(s).replace(/"/g, '&quot;');

const letters = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, '').length;
const flat = (x: ComponentChildren): ComponentChildren[] => (Array.isArray(x) ? x.flatMap(flat) : x === null || x === undefined || typeof x === 'boolean' || x === '' ? [] : [x]);
const INLINE = /^(a|b|em|i|span)$/;
/** Whether a text ends in Chinese. English ones may well have Chinese words in them. */
const CHINESE = /(?:[\u4e00-\u9fff][^\p{L}\p{N}]*|[。？！）》])$/u;
const WORDS = new Intl.Segmenter('zh', { granularity: 'word' });

/**
 * The last words of a paragraph stay together, or its last line would now and then hold a single character: in Chinese
 * the last clauses if they are short and otherwise as many words as make three characters, elsewhere two words, or three
 * if they are no longer than one. A link at the end counts like the words around it.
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
    } else {
      const words = text.replace(/ ([^ ]{0,9})$/, '\u00a0$1');
      return [...parts, words.replace(/ (?=[^ ]+ [^ ]+$)(?=.{1,12}$)([^ ]+) /, ' $1\u00a0'), ...end];
    }
  }
  return parts.length ? [...parts, h('span', { class: 'tail' }, end)] : children;
}

/** Chinese words in another language: with their reading, which goes into one line with them and is no matter for the display face, or alone. */
const WORD = /(\([\u4e00-\u9fff]+[ \u00a0][a-z\u00e0-\u01dc \u00a0]+\)|[\u4e00-\u9fff]+(?:[ \u00a0]\([a-z\u00e0-\u01dc \u00a0]+\))?)/;
const CHINA = 'zh-CN';
const chinese = (words: string) => words.split(/([\u4e00-\u9fff]+)/).map((part, i) => (i % 2 ? h('span', { lang: CHINA }, part) : part));
const foreign = (text: string) => text.split(WORD).map((part, i) => (i % 2 ? (/[a-z]/.test(part) ? h('span', { class: 's gloss' }, chinese(part)) : chinese(part)) : part));

/** Where a printed book does not end a line, by the language of the text. The texts are written without a thought of it. */
const CLOSE: Record<string, [RegExp, string][]> = {
  ru: [
    // With this the game keeps a word such as кто-то whole. A page does so below, in WHOLE, and needs no font to know it.
    [/\u2060/g, ''],
    // A dash and the particles же, ли and бы stay with what is before them.
    [/ (?=—|(?:же|ли|бы)(?!\p{L}))/gu, '\u00a0'],
    // Short prepositions and conjunctions stay with what comes after them, be it a link, and a number with what is counted.
    [/(?<![\p{L}\p{N}])([аивкосу]|во|да|до|за|из|ко|на|не|ни|но|об|от|по|со|с\.|\d+) (?=[\p{L}\p{N}«„]|$)/giu, '$1\u00a0'],
    [/(\d) × (?=\d)/g, '$1\u00a0×\u00a0'],
  ],
};
const close = (text: string, tongue: string) => (CLOSE[tongue] ?? []).reduce((s, [what, by]) => s.replace(what, by), text);
/** Words that no line parts at their hyphen, because one or two letters would be left alone: кто-то, по-своему, 1870-х. */
const WHOLE: Record<string, RegExp> = { ru: /(?<![\p{L}\p{N}-])(?:\p{L}{1,2}-[\p{L}-]+|[\p{L}\p{N}-]+-\p{L}{1,2})(?![\p{L}\p{N}-])/gu };
const whole = (html: string, tongue: string) => (WHOLE[tongue] ? html.replace(WHOLE[tongue], '<span class="word">$&</span>') : html);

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
      const text = close(String(x), tongue);
      if (!/^(?:zh|ja)/.test(tongue) && WORD.test(text)) return write(foreign(text), before, tongue, script);
      note(text, before, script);
      return whole(safe(text), tongue);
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
    let out = `<${type}`;
    for (const [name, value] of Object.entries(rest)) {
      if (value === false || value === null || value === undefined || name === 'key') continue;
      // What the browser writes there, and what site/client.ts does.
      if (/^(?:placeholder|data-(?:resume|copied|hand|long|sure))$/.test(name)) note(String(value), hand, own);
      const text = name === 'style' && typeof value === 'object' ? Object.entries(value).map(([k, v]) => `${k.startsWith('--') ? k : dashed(k)}:${v}`).join(';') : value;
      out += text === true ? ` ${name}` : ` ${name}="${quoted(String(text))}"`;
    }
    if (VOID.has(type)) return `${out}>`;
    const inner = raw ? (raw as { __html: string }).__html : type === 'title' ? safe(String(children)) : write(PARAGRAPH.test(type) ? together(children as ComponentChildren) : (children as ComponentChildren), hand, String(rest.lang ?? tongue), own);
    return `${out}>${inner}</${type}>`;
  };
  page.html = `<!doctype html>\n${write(root, 'sans', CHINA, '')}\n`;
  return page;
}
