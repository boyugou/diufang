import { Fragment, h, type ComponentChildren, type VNode } from 'preact';

const VOID = new Set(['area', 'br', 'col', 'hr', 'img', 'input', 'link', 'meta', 'source']);
/** What is written in the display face: headings, and whatever has the class `d`. Nothing else may ask for it. */
const DISPLAY = /^h[1-4]$/;
const PARAGRAPH = /^(p|figcaption|li|dd|small)$/;

const safe = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const quoted = (s: string) => safe(s).replace(/"/g, '&quot;');

/**
 * The last words of a longer paragraph stay together, or its last line would now and then hold a single character: in
 * Chinese the last clause if it is short and otherwise three characters, elsewhere two words.
 */
function together(x: ComponentChildren, enough = 12): ComponentChildren {
  if (Array.isArray(x)) return [...x.slice(0, -1), together(x[x.length - 1], x.length > 1 ? 5 : enough)];
  if (typeof x !== 'string' || x.length < enough) return x;
  if (!/[\u4e00-\u9fff][。？”）]*$/.test(x)) return x.replace(/ (\S{1,9})$/, '\u00a0$1');
  const clause = /(?:^|[，。、；：？！“”（）])([^，。、；：？！“”（）]{1,8}[。？”）]*)$/.exec(x)?.[1] ?? /.{3}[。？”）]*$/.exec(x)![0];
  return [x.slice(0, -clause.length), h('span', { class: 'tail' }, clause)];
}

/** Chinese words in another language: with their reading, which goes into one line with them and is no matter for the display face, or alone. */
const WORD = /(\([\u4e00-\u9fff]+[ \u00a0][a-z\u00e0-\u01dc \u00a0]+\)|[\u4e00-\u9fff]+(?:[ \u00a0]\([a-z\u00e0-\u01dc \u00a0]+\))?)/;
const chinese = (words: string) => words.split(/([\u4e00-\u9fff]+)/).map((part, i) => (i % 2 ? h('span', { lang: 'zh-CN' }, part) : part));
const foreign = (text: string) => text.split(WORD).map((part, i) => (i % 2 ? (/[a-z]/.test(part) ? h('span', { class: 's gloss' }, chinese(part)) : chinese(part)) : part));

const dashed = (name: string) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

export interface Page {
  html: string;
  /** the characters that stand in each of the two faces */
  display: Set<string>;
  sans: Set<string>;
}

/**
 * Writes a page down as HTML. The site has no program that draws it in the browser, so this is all that is needed of
 * Preact: components are functions of what they are given, without hooks.
 */
export function render(root: VNode): Page {
  const page: Page = { html: '', display: new Set(), sans: new Set() };
  const note = (s: string, display: boolean) => {
    for (const c of s) (display ? page.display : page.sans).add(c);
  };
  const write = (x: ComponentChildren, display: boolean, tongue: string): string => {
    if (x === null || x === undefined || typeof x === 'boolean') return '';
    if (Array.isArray(x)) return x.map((y) => write(y, display, tongue)).join('');
    if (typeof x !== 'object') {
      if (!tongue.startsWith('zh') && WORD.test(String(x))) return write(foreign(String(x)), display, tongue);
      note(String(x), display);
      return safe(String(x));
    }
    const { type, props } = x as VNode<Record<string, unknown>>;
    if (type === Fragment) return write(props.children as ComponentChildren, display, tongue);
    if (typeof type === 'function') return write((type as (p: unknown) => ComponentChildren)(props), display, tongue);
    const { children, dangerouslySetInnerHTML: raw, ...rest } = props;
    const shown = DISPLAY.test(type) || String(rest.class ?? '').split(' ').includes('d') || (display && !String(rest.class ?? '').split(' ').includes('s'));
    let out = `<${type}`;
    for (const [name, value] of Object.entries(rest)) {
      if (value === false || value === null || value === undefined || name === 'key') continue;
      if (name === 'placeholder' || name === 'data-resume') note(String(value), shown);
      const text = name === 'style' && typeof value === 'object' ? Object.entries(value).map(([k, v]) => `${k.startsWith('--') ? k : dashed(k)}:${v}`).join(';') : value;
      out += text === true ? ` ${name}` : ` ${name}="${quoted(String(text))}"`;
    }
    if (VOID.has(type)) return `${out}>`;
    const inner = raw ? (raw as { __html: string }).__html : type === 'title' ? safe(String(children)) : write(PARAGRAPH.test(type) ? together(children as ComponentChildren) : (children as ComponentChildren), shown, String(rest.lang ?? tongue));
    return `${out}>${inner}</${type}>`;
  };
  page.html = `<!doctype html>\n${write(root, false, 'zh-CN')}\n`;
  return page;
}
