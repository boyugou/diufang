import { Fragment, h, type ComponentChildren, type VNode } from 'preact';

const VOID = new Set(['area', 'br', 'col', 'hr', 'img', 'input', 'link', 'meta', 'source']);
/** What is written in the display face: headings, and whatever has the class `d`. Nothing else may ask for it. */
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
const chinese = (words: string) => words.split(/([\u4e00-\u9fff]+)/).map((part, i) => (i % 2 ? h('span', { lang: 'zh-CN' }, part) : part));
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

export interface Page {
  html: string;
  /**
   * The characters that stand in each of the two faces, `display` and `sans`. What has a `data-script` is in the faces of that script: `cyrillic-sans`.
   * The names of the game's languages are in `names`, a font of the game.
   */
  faces: Record<string, Set<string>>;
}

/**
 * Writes a page down as HTML. The site has no program that draws it in the browser, so this is all that is needed of
 * Preact: components are functions of what they are given, without hooks.
 */
export function render(root: VNode): Page {
  const page: Page = { html: '', faces: {} };
  const note = (s: string, display: boolean, script: string) => {
    const face = (page.faces[script === 'names' ? script : script + (display ? 'display' : 'sans')] ??= new Set());
    for (const c of s) face.add(c);
  };
  const write = (x: ComponentChildren, display: boolean, tongue: string, script: string): string => {
    if (x === null || x === undefined || typeof x === 'boolean') return '';
    if (Array.isArray(x)) return x.map((y) => write(y, display, tongue, script)).join('');
    if (typeof x !== 'object') {
      const text = close(String(x), tongue);
      if (!/^(?:zh|ja)/.test(tongue) && WORD.test(text)) return write(foreign(text), display, tongue, script);
      note(text, display, script);
      return whole(safe(text), tongue);
    }
    const { type, props } = x as VNode<Record<string, unknown>>;
    if (type === Fragment) return write(props.children as ComponentChildren, display, tongue, script);
    if (typeof type === 'function') return write((type as (p: unknown) => ComponentChildren)(props), display, tongue, script);
    const { children, dangerouslySetInnerHTML: raw, ...rest } = props;
    const shown = DISPLAY.test(type) || String(rest.class ?? '').split(' ').includes('d') || (display && !String(rest.class ?? '').split(' ').includes('s'));
    const own = rest['data-script'] ? `${rest['data-script']}-` : rest.class === 'own-name' ? 'names' : script;
    let out = `<${type}`;
    for (const [name, value] of Object.entries(rest)) {
      if (value === false || value === null || value === undefined || name === 'key') continue;
      // What the browser writes there, and what site/client.ts does.
      if (/^(?:placeholder|data-(?:resume|copied|hand|long|sure))$/.test(name)) note(String(value), shown, own);
      const text = name === 'style' && typeof value === 'object' ? Object.entries(value).map(([k, v]) => `${k.startsWith('--') ? k : dashed(k)}:${v}`).join(';') : value;
      out += text === true ? ` ${name}` : ` ${name}="${quoted(String(text))}"`;
    }
    if (VOID.has(type)) return `${out}>`;
    const inner = raw ? (raw as { __html: string }).__html : type === 'title' ? safe(String(children)) : write(PARAGRAPH.test(type) ? together(children as ComponentChildren) : (children as ComponentChildren), shown, String(rest.lang ?? tongue), own);
    return `${out}>${inner}</${type}>`;
  };
  page.html = `<!doctype html>\n${write(root, false, 'zh-CN', '')}\n`;
  return page;
}
