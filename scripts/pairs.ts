// Reads every text of the game out of its source, and those of the website: `npm run texts`.
//
// A text is a pair, Chinese and English, and stands in the source as it is: at a call of `L` or `T`, at a call of
// any function whose first parameters are named `zh` and `en`, or as `{ zh: '…', en: '…' }`. Whatever is put
// together otherwise would be out of reach of the other languages, so it is reported. The website has its own texts
// in site/texts, and those in both places are the game's.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { keyOf, parse, type Part } from '../src/i18n';
import { namesIn } from './palladius';
import { ofSite, type OfSite } from './site-texts';

export interface Entry {
  /** what it is called in the files of src/texts */
  key: string;
  zh: string;
  en: string;
  /** whether values are put into it */
  values: boolean;
  /** where it stands, as file:line, or as site/page:name on the website. The same pair may stand in several places. */
  at: string[];
  /** what it is there */
  kinds: Kind[];
  /** for a short one, what stands beside it in each of these places, with itself in brackets: a word alone may mean many things */
  beside: string[];
  /** what holds it in each of these places, from the inside out, as file:name. The name of an object is its `id`. */
  within: string[][];
  /** the keys of other texts that this one calls by their name, such as a button to press */
  calls: string[];
  /** the Chinese names in the English */
  names: string[];
}

/**
 * What a text is on the screen. For the narrow ones, how many letters or how many characters of the Chinese sort fit
 * there, whatever the Chinese and the English have, and how long a single word can be, because words do not break.
 */
export const KINDS = {
  menu: { what: 'a field on the title page', room: [11, 4], word: 11 },
  icon: { what: 'the word under an icon', room: [9, 4], word: 9 },
  three: { what: 'one of three short words side by side', room: [8, 4], word: 8 },
  title: { what: 'the title in the small plaque at the top left', room: [15, 5], word: 12 },
  count: { what: 'a word beside a number', room: [9, 4], word: 9 },
  chapter: { what: 'one of seven words side by side', room: [8, 3], word: 8 },
  part: { what: 'one of four words side by side', room: [11, 4], word: 11 },
  fifth: { what: 'one of five small fields side by side', room: [18, 5], word: 8 },
  place: { what: 'the name below a picture, in one line', room: [17, 6], word: 17 },
  end: { what: 'a word at the end of a line in a list', room: [10, 5], word: 10 },
  under: { what: 'a few words below a player’s name', room: [18, 8], word: 14 },
  choice: { what: 'one of a few answers side by side', room: [14, 6], word: 11 },
  card: { what: 'the name of a lesson', room: [20, 7], word: 9 },
  below: { what: 'the line below the name of a lesson', room: [40, 14], word: 12 },
  seal: { what: 'the big red button', room: [20, 8], word: 14 },
  button: { what: 'a button', room: [18, 8], word: 14 },
  heading: { what: 'a heading', room: [20, 9], word: 14 },
  item: { what: 'a line in a list', room: [26, 11], word: 16 },
  label: { what: 'the name of a setting or a number', room: [26, 11], word: 16 },
  big: { what: 'the big line under the board', room: [30, 12], word: 18 },
  small: { what: 'the small line below the big one', room: [88, 36], word: 24 },
  message: { what: 'a message that goes away by itself', room: [60, 24], word: 24 },
  note: { what: 'the line that explains the one above it', room: [60, 24], word: 24 },
  aloud: { what: 'not on the screen, only read aloud' },
  prose: { what: 'a text to read' },
  quote: { what: 'a quotation, set apart from everything else' },
  word: { what: 'a word that goes into other sentences' },
  // On the website.
  top: { what: 'a short word at the top of the website on a phone', room: [9, 4], word: 9 },
  strip: { what: 'a field in the menu at the top of the website', room: [18, 7], word: 14 },
  field: { what: 'a field on the title page of the website', room: [14, 5], word: 14 },
  slip: { what: 'a heading on a strip that lies on a photograph', room: [22, 8], word: 13 },
  headline: { what: 'a heading on a page of the website', room: [26, 11], word: 14 },
  ask: { what: 'a question to people who know the game', room: [40, 16], word: 16 },
  answer: { what: 'an answer to the question above', room: [40, 16], word: 18 },
  answers: { what: 'the answers to the question above, with | between them: as many as here, and in this order', room: [40, 16], word: 18 },
  marks: { what: 'a list with | between its things: as many as here, and in this order', room: [13, 5], word: 8 },
  things: { what: 'a list of things to choose from, with | between them: as many as you need', room: [24, 10], word: 20 },
  lines: { what: 'a few lines, with | between them: as many as you need', room: [90, 9], word: 24 },
  offer: { what: 'a link in one line', room: [45, 18], word: 24 },
  tab: { what: 'the title of a page, for the browser and for search engines', room: [60, 28], word: 24 },
  found: { what: 'what a search engine shows below the title of the page', room: [160, 80], word: 24 },
  paper: { what: 'printed on a sheet of paper that is nearly full', room: [16, 8], word: 16 },
  file: { what: 'the name of a file, when somebody saves it', room: [36, 16], word: 20 },
  picture: { what: 'what a picture shows, for people who cannot see it' },
  caption: { what: 'the words below a photograph' },
  onward: { what: 'a link that leads on to another page' },
} satisfies Record<string, { what: string; room?: [spaced: number, dense: number]; word?: number }>;
export type Kind = keyof typeof KINDS;

/** What the text is that stands in this attribute of a component, or in this component. */
const PARTS: Record<string, Kind> = {
  'Act name': 'icon',
  'Tool name': 'icon',
  'Item title': 'item',
  'Way title': 'item',
  'Item end': 'end',
  'Item sub': 'note',
  'Way sub': 'note',
  'Panel title': 'heading',
  'Group title': 'heading',
  'Chapter title': 'heading',
  'TitleTag title': 'heading',
  'Switch label': 'label',
  'Slider label': 'label',
  'Setting label': 'label',
  'Field label': 'label',
  'Field placeholder': 'label',
  'textarea placeholder': 'prose',
  'Switch hint': 'note',
  'Setting about': 'note',
  'Where about': 'note',
  'Sure ask': 'button',
  'Words big': 'big',
  'Notice big': 'big',
  'Big text': 'big',
  'Notice small': 'small',
  'Notice label': 'button',
  'Taken small': 'small',
  'Frame title': 'heading',
  'PlayOn title': 'heading',
  'PlayOn note': 'note',
  'PlayOn names': 'choice',
  Seal: 'seal',
  SealLink: 'seal',
  Way: 'seal',
  Cell: 'button',
  Sure: 'button',
  h1: 'heading',
  h2: 'heading',
  h3: 'heading',
  p: 'prose',
  li: 'prose',
  Words: 'prose',
  small: 'note',
};
/** The same for a property of an object, and for what a function is called with, one after the other. */
const PROPERTIES: Record<string, Kind> = { big: 'big', small: 'small', title: 'item', label: 'choice', about: 'note', hint: 'note', brief: 'prose', story: 'prose' };
const CALLS: Record<string, Kind[]> = {
  toast: ['message'],
  copy: ['message', 'message', 'message'],
  'this.call': ['message', 'message'],
  'this.follow': ['message', 'message'],
  say: ['big', 'small'],
  warn: ['big', 'small'],
  undone: ['message', 'message'],
  choose: ['word', 'word', 'label', 'choice'],
  toggle: ['word', 'word', 'label', 'note'],
};
/** What is left in a file, where most of it is of one sort. */
const OTHERWISE: Record<string, Kind> = {
  'src/content/glossary.ts': 'word',
  'src/content/say.ts': 'word',
  'src/content/puzzles.ts': 'item',
  'src/game/friend.ts': 'message',
  'src/ui/puzzle-words.ts': 'small',
  'src/ui/review.tsx': 'small',
  'src/ui/words.ts': 'small',
};
const SPECIAL: Record<string, Kind> = {
  'src/content/lessons.ts:title': 'card',
  'src/content/lessons.ts:about': 'below',
  'src/content/own.ts:label': 'label',
  'src/content/phone.ts:save': 'item',
  'src/content/phone.ts:update': 'button',
  'src/content/tradition.ts:title': 'heading',
  'src/content/tradition.ts:when': 'heading',
  'src/content/tradition.ts:what': 'heading',
  'src/content/tradition.ts:land': 'heading',
  'src/content/tradition.ts:map': 'note',
  'src/content/tradition.ts:from': 'note',
  'src/content/tradition.ts:quotes': 'quote',
  'src/content/tradition.ts:EVENING': 'quote',
  'src/net/protocol.ts:PHRASES': 'item',
  'src/ui/browse.tsx:nameOf': 'item',
  'src/ui/moving.tsx:taps': 'item',
  'src/ui/online.tsx:title': 'heading',
  'src/ui/online.tsx:ways': 'button',
  'src/ui/records.tsx:AGES': 'heading',
  'src/ui/records.tsx:HOW': 'note',
  'src/ui/settings.tsx:TIERS': 'choice',
  'src/ui/words.ts:name': 'choice',
  'src/ui/rules.tsx:parts': 'chapter',
  'src/ui/tradition.tsx:parts': 'part',
  'src/ui/own.tsx:names': 'chapter',
  'src/ui/puzzle-words.ts:question': 'big',
  'src/ui/puzzle-words.ts:EFFORT': 'fifth',
  'src/ui/words.ts:LEVELS': 'word',
  'src/ui/words.ts:PIECES': 'word',
  'src/ui/words.ts:SIDES': 'word',
  'src/ui/words.ts:YOU': 'word',
  'src/ui/words.ts:FRIEND': 'word',
  'src/ui/words.ts:SOMEBODY': 'word',
  'src/ui/words.ts:SCENES': 'place',
  'src/ui/words.ts:SPEEDS': 'choice',
};
/** Some stand in a narrower place than one would think, by their English. */
const NARROW: Record<string, Kind> = {
  'takes {n}': 'fifth',
  'in hand': 'count',
  'on board': 'count',
  '{n} won': 'count',
  '{n} lost': 'count',
  '{n} drawn': 'count',
  'took {n}': 'under',
  '{n} to take later': 'under',
  'Put it back': 'button',
  'Show me again': 'button',
  'Key turns': 'button',
  'Play on': 'button',
  'Watch on': 'button',
  'Set up a position': 'title',
  Dead: 'three',
  'Take off': 'three',
  Clear: 'three',
  Done: 'choice',
  'Play it': 'choice',
  'In hand': 'count',
  'To play': 'count',
};

/** The name that `p` gives to its part `c`, or to all that is in it: a property, a variable, a function, or an object by its `id`. */
function nameOf(p: ts.Node, c: ts.Node): string {
  if (ts.isObjectLiteralExpression(p)) return constant(property(p, 'id') as ts.Expression | undefined) ?? '';
  return (ts.isPropertyAssignment(p) && p.initializer === c) || ts.isVariableDeclaration(p) || ts.isFunctionDeclaration(p) || ts.isMethodDeclaration(p) ? p.name!.getText() : '';
}

/** What the text at `n` is, by what is around it in the source. */
function kindOf(n: ts.Node, path: string): Kind {
  for (let p = n.parent, c = n; p; c = p, p = p.parent) {
    if (ts.isJsxAttribute(p)) return PARTS[`${(p.parent.parent as ts.JsxOpeningLikeElement).tagName.getText()} ${p.name.getText()}`] ?? 'aloud';
    if (ts.isJsxElement(p)) {
      const tag = p.openingElement.tagName.getText();
      if (path === 'src/ui/home.tsx' && tag === 'b') return 'menu';
      if (PARTS[tag]) return PARTS[tag];
    }
    const name = nameOf(p, c);
    if (SPECIAL[`${path}:${name}`]) return SPECIAL[`${path}:${name}`];
    if (ts.isPropertyAssignment(p) && PROPERTIES[name]) {
      if (name !== 'label') return PROPERTIES[name];
      if (path === 'src/ui/home.tsx') return 'menu';
      // What stands on the button of a message.
      for (let up: ts.Node = p; up; up = up.parent) if (ts.isCallExpression(up) && up.expression.getText() === 'toast') return 'button';
      return 'choice';
    }
    if (ts.isCallExpression(p) && p.expression !== c) {
      const called = CALLS[p.expression.getText()];
      if (called) return called[Math.min(p.arguments.indexOf(c as ts.Expression), called.length - 1)];
    }
    // One of several answers, with a line that explains it.
    if (ts.isArrayLiteralExpression(p) && path === 'src/content/own.ts' && p.elements.indexOf(c as ts.Expression) === 2) return 'note';
  }
  return OTHERWISE[path] ?? 'prose';
}

/** Has a language of its own: the words of the file format, which knows Chinese and English and no others. */
const APART = ['src/game/notation.ts:WORDS', 'src/game/notation.ts:PHASES', 'src/game/notation.ts:WINNERS', 'src/game/notation.ts:ENDINGS', 'src/game/notation.ts:HEAD', 'src/game/notation.ts:SIGNS', 'src/game/notation.ts:EXAMPLE'];

/** What a message has around its values, in all forms one after the other. */
export const literal = (parts: Part[]): string => parts.map((p) => (typeof p === 'string' ? p : `\u0000${Object.values(p.cases ?? {}).map(literal).join('\u0000')}\u0000`)).join('');
/** The names in a message, with the forms that are given for each. */
export function names(parts: Part[], found = new Map<string, Set<string>>()): Map<string, Set<string>> {
  for (const p of parts) {
    if (typeof p === 'string') continue;
    const forms = found.get(p.name) ?? new Set();
    found.set(p.name, forms);
    for (const [form, inner] of Object.entries(p.cases ?? {})) {
      forms.add(form);
      names(inner, found);
    }
  }
  return found;
}

const constant = (n: ts.Node | undefined): string | null => {
  if (!n) return null;
  if (ts.isStringLiteralLike(n)) return n.text;
  if (ts.isParenthesizedExpression(n)) return constant(n.expression);
  if (!ts.isBinaryExpression(n) || n.operatorToken.kind !== ts.SyntaxKind.PlusToken) return null;
  const [a, b] = [constant(n.left), constant(n.right)];
  return a !== null && b !== null ? a + b : null;
};
const property = (o: ts.ObjectLiteralExpression, name: string): ts.Node | undefined => {
  for (const p of o.properties) if (p.name?.getText() === name) return ts.isPropertyAssignment(p) ? p.initializer : p.name;
  return undefined;
};

/** What a name was given in the blocks around it. */
function declared({ text, parent }: ts.Identifier): ts.Expression | undefined {
  for (let n: ts.Node = parent; n; n = n.parent)
    if (ts.isBlock(n) || ts.isSourceFile(n) || ts.isCaseClause(n))
      for (const s of n.statements) if (ts.isVariableStatement(s)) for (const d of s.declarationList.declarations) if (d.name.getText() === text) return d.initializer;
  return undefined;
}

/** The names of the values in an object, or in what a function returns, or null if that cannot be read here. */
function given(n: ts.Expression | undefined): string[] | null {
  if (!n) return null;
  if (ts.isParenthesizedExpression(n)) return given(n.expression);
  if (ts.isIdentifier(n)) return given(declared(n));
  if (ts.isCallExpression(n)) return given(n.expression);
  if (ts.isArrowFunction(n)) return ts.isBlock(n.body) ? null : given(n.body);
  if (!ts.isObjectLiteralExpression(n)) return null;
  const out: string[] = [];
  for (const p of n.properties) {
    const some = p.name ? [p.name.getText()] : ts.isSpreadAssignment(p) ? given(p.expression) : null;
    if (!some) return null;
    out.push(...some);
  }
  return out;
}

/** `[words](where)`, as on the website: `where` is a page, or a source by its short name. */
export const LINK = /\[([^\]]+)\]\(([^)]+)\)/g;
/** What there is to read of a text: of a link its words. */
export const seen = (text: string) => text.replace(LINK, '$1');

/** Whether it is on the website alone, and no text of the game. */
export const isOfSite = ({ at }: Entry) => at[0].startsWith('site/');
/** Whether the game shows it. What the systems say about the game is in their own letters. */
export const shown = ({ at }: Entry) => at.some((place) => !place.startsWith('src/content/phone.ts') && !place.startsWith('site/'));

/** Texts longer than this speak for themselves. */
export const SHORT = 30;
type Found = { key: string; en: string; node: ts.Node };
/** The texts of a file that share the smallest part of its source with `one`, and the one above them, which often is their heading. */
function around(one: Found, all: Found[]): string | null {
  const within = (p: ts.Node) => all.filter(({ node }) => node.pos >= p.pos && node.end <= p.end);
  const show = (f: Found) => {
    const en = seen(f.en);
    return f === one ? `[${en}]` : en.length > SHORT ? `${en.slice(0, SHORT - 2).trim()}…` : en;
  };
  for (let p = one.node.parent; p && !ts.isSourceFile(p); p = p.parent) {
    const some = within(p);
    if (new Set(some.map((f) => f.key)).size < 2) continue;
    const i = some.indexOf(one);
    const near = some.slice(Math.max(0, i - 3), i + 5).map(show).join(' | ');
    for (let up = p.parent; up && !ts.isBlock(up) && !ts.isSourceFile(up); up = up.parent) {
      const [head] = within(up);
      if (!some.includes(head)) return `${show(head)}:  ${near}`;
    }
    return near;
  }
  return null;
}

/** The short texts that stand next to one of the website, with itself in brackets. */
function beside(at: string, site: OfSite[]): string | null {
  const parent = (place: string) => place.replace(/[.:][^.:]*$/, '');
  const some = site.filter((x) => parent(x.at) === parent(at));
  const i = some.findIndex((x) => x.at === at);
  const near = some.slice(Math.max(0, i - 3), i + 5).filter((x) => x.at === at || (!/^(?:picture|found)$/.test(x.kind) && seen(x.en).length <= SHORT * 2));
  if (near.length < 2) return null;
  return near.map((x) => (x.at === at ? `[${seen(x.en)}]` : seen(x.en).length > SHORT ? `${seen(x.en).slice(0, SHORT - 2).trim()}…` : seen(x.en))).join(' | ');
}

/** Every text there is, in the order of the source, and what is wrong with the way it is written there. */
export function collect(root: string): { entries: Entry[]; wrong: string[] } {
  const known = new Map<string, Entry>();
  const wrong: string[] = [];
  let found: Found[] = [];
  const add = (zh: string, en: string, at: string, kind: Kind, node?: ts.Node, values = false) => {
    // One of the two may have nothing to say, both together are no text.
    if (!zh && !en) return;
    const key = keyOf(zh, en);
    if (node) found.push({ key, en, node });
    const had = known.get(key);
    if (!had) known.set(key, { key, zh, en, values, at: [at], kinds: [kind], beside: [], within: [], calls: [], names: [] });
    else {
      if (had.zh !== zh || had.en !== en) wrong.push(`${at}: “${zh}” would have the same key as “${had.zh}”: change one of them a little`);
      had.at.push(at);
      if (!had.kinds.includes(kind)) had.kinds.push(kind);
    }
  };

  const files = readdirSync(join(root, 'src'), { recursive: true, encoding: 'utf8' })
    .map((f) => `src/${f.replace(/\\/g, '/')}`)
    .filter((f) => /\.tsx?$/.test(f) && f !== 'src/i18n.ts')
    .sort();
  for (const path of files) {
    const file = ts.createSourceFile(path, readFileSync(join(root, path), 'utf8'), ts.ScriptTarget.Latest, true);
    const at = (n: ts.Node) => `${path}:${file.getLineAndCharacterOfPosition(n.getStart()).line + 1}`;

    /** what takes a pair here, by its name in this file, and whether values can go with it */
    const takers = new Map<string, boolean>();
    const seek = (n: ts.Node) => {
      if (ts.isImportDeclaration(n) && /(^|\/)i18n$/.test((n.moduleSpecifier as ts.StringLiteral).text)) {
        const bindings = n.importClause?.namedBindings;
        if (bindings && ts.isNamedImports(bindings)) for (const b of bindings.elements) if (/^[LT]$/.test((b.propertyName ?? b.name).text)) takers.set(b.name.text, true);
      }
      if (ts.isVariableDeclaration(n) && n.initializer && ts.isArrowFunction(n.initializer) && `${n.initializer.parameters.slice(0, 2).map((p) => p.name.getText())}` === 'zh,en') takers.set(n.name.getText(), false);
      ts.forEachChild(n, seek);
    };
    seek(file);

    const visit = (n: ts.Node) => {
      if (ts.isVariableDeclaration(n) && APART.includes(`${path}:${n.name.getText()}`)) return;
      // What the glossary says about a word is for those who write, and not shown in the game.
      if (ts.isPropertyAssignment(n) && n.name.getText() === 'gloss') return;
      if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && takers.has(n.expression.text)) {
        const [a, b, values] = n.arguments;
        const both = a && b && ts.isArrayLiteralExpression(a) && ts.isArrayLiteralExpression(b) ? a.elements.map((x, i) => [x, b.elements[i]]) : [[a, b]];
        for (const [i, [x, y]] of both.entries()) {
          const [zh, en] = [constant(x), constant(y)];
          // Inside a function that takes a pair, it is passed on.
          if (zh === null || en === null) {
            if (!/^zh\b.*,en\b/s.test(`${x?.getText()},${y?.getText()}`)) wrong.push(`${at(n)}: a text is written out as it is, and what changes in it is a value: ${n.getText().slice(0, 80)}`);
            continue;
          }
          add(zh, en, at(n), NARROW[en] ?? (both.length > 1 ? CALLS.say[i] : kindOf(n, path)), both.length > 1 ? x : n, !!values && takers.get(n.expression.text));
          if (!takers.get(n.expression.text)) continue;
          if (!values) {
            if (/[{}]/.test(zh + en)) wrong.push(`${at(n)}: there are no values for “${zh}”`);
            continue;
          }
          const has = given(values);
          if (!has) wrong.push(`${at(n)}: nobody can tell which values this gives: ${values.getText()}`);
          else
            for (const text of [zh, en])
              try {
                for (const name of names(parse(text)).keys()) if (!has.includes(name)) wrong.push(`${at(n)}: there is no value {${name}} for “${text}”`);
              } catch (e) {
                wrong.push(`${at(n)}: ${(e as Error).message}`);
              }
        }
      }
      if (ts.isObjectLiteralExpression(n)) {
        const [x, y] = [property(n, 'zh'), property(n, 'en')];
        const [zh, en] = [constant(x), constant(y)];
        if (x && y && !property(n, 'other')) {
          if (zh !== null && en !== null) add(zh, en, at(n), kindOf(n, path), n);
          // Both halves of a pair that stands somewhere else.
          else if (x.getText().replace(/\bzh\b/g, 'en') !== y.getText()) wrong.push(`${at(n)}: a text that is put together has to say what \`other\` languages have: ${n.getText().slice(0, 80)}`);
        }
      }
      ts.forEachChild(n, visit);
    };
    found = [];
    visit(file);
    for (const f of found) {
      const { beside, within } = known.get(f.key)!;
      const near = seen(f.en).length <= SHORT && around(f, found);
      if (near && !beside.includes(near)) beside.push(near);
      const chain: string[] = [];
      for (let p = f.node.parent, c = f.node; p; c = p, p = p.parent) {
        const name = nameOf(p, c);
        if (name) chain.push(`${path}:${name}`);
      }
      within.push(chain);
    }
  }

  const presets = JSON.parse(readFileSync(join(root, 'rules/presets.json'), 'utf8')) as { presets?: unknown[] };
  for (const p of (Array.isArray(presets) ? presets : presets.presets!) as { id: string; zh: Record<string, string>; en: Record<string, string> }[])
    for (const what of ['name', 'tag', 'brief']) add(p.zh[what], p.en[what], `rules/presets.json:${p.id}`, what === 'brief' ? 'prose' : what === 'tag' ? 'note' : 'item');

  const site = ofSite();
  for (const { zh, en, at, within, kind } of site) {
    add(zh, en, at, kind, undefined, /[{}]/.test(zh + en));
    const e = known.get(keyOf(zh, en))!;
    e.within.push(within);
    const near = seen(en).length <= SHORT && beside(at, site);
    if (near && !e.beside.includes(near)) e.beside.push(near);
  }

  // In both languages, with its capital letters. The words of the game stand in texts as words, not as names.
  const entries = [...known.values()];
  const words = new Set(entries.filter((e) => e.at[0].startsWith('src/content/glossary.ts')).map((e) => e.zh));
  const named = entries.filter((e) => e.en.length <= SHORT && !e.values && !words.has(e.zh));
  const small = new Set(entries.flatMap((e) => seen(e.en).match(/(?<![\p{L}’])\p{Ll}+/gu) ?? []));
  for (const e of entries) {
    e.names = namesIn(seen(e.en), small);
    const quoted = [...e.zh.matchAll(/“([^”]+)”/g)].map((m) => m[1]);
    // The website speaks of the game, and the game never of the website.
    if (quoted.length) e.calls = named.filter((n) => n !== e && (isOfSite(e) || !isOfSite(n)) && quoted.includes(n.zh) && /^\p{Lu}/u.test(n.en) && e.en.includes(n.en)).map((n) => n.key);
  }
  return { entries, wrong };
}
