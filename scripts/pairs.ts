// Reads every text of the game out of its source: `npm run texts`.
//
// A text is a pair, Chinese and English, and stands in the source as it is: at a call of `L` or `T`, at a call of
// any function whose first parameters are named `zh` and `en`, or as `{ zh: '…', en: '…' }`. Whatever is put
// together otherwise would be out of reach of the other languages, so it is reported.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { pair, parse, type Part } from '../src/i18n';

export interface Entry {
  zh: string;
  en: string;
  /** where it stands, as file:line. The same pair may stand in several places. */
  at: string[];
}

/** Has a language of its own: the words of the file format, which knows Chinese and English and no others. */
const APART = ['src/game/notation.ts:WORDS', 'src/game/notation.ts:PHASES', 'src/game/notation.ts:WINNERS', 'src/game/notation.ts:ENDINGS', 'src/game/notation.ts:HEAD'];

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

/** Every text there is, in the order of the source, and what is wrong with the way it is written there. */
export function collect(root: string): { entries: Entry[]; wrong: string[] } {
  const known = new Map<string, Entry>();
  const wrong: string[] = [];
  const add = (zh: string, en: string, at: string) => {
    // One of the two may have nothing to say, both together are no text.
    if (!zh && !en) return;
    const key = pair(zh, en);
    const had = known.get(key);
    if (had) had.at.push(at);
    else known.set(key, { zh, en, at: [at] });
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
      if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && takers.has(n.expression.text)) {
        const [a, b, values] = n.arguments;
        const both = a && b && ts.isArrayLiteralExpression(a) && ts.isArrayLiteralExpression(b) ? a.elements.map((x, i) => [x, b.elements[i]]) : [[a, b]];
        for (const [x, y] of both) {
          const [zh, en] = [constant(x), constant(y)];
          // Inside a function that takes a pair, it is passed on.
          if (zh === null || en === null) {
            if (!/^zh\b.*,en\b/s.test(`${x?.getText()},${y?.getText()}`)) wrong.push(`${at(n)}: a text is written out as it is, and what changes in it is a value: ${n.getText().slice(0, 80)}`);
            continue;
          }
          add(zh, en, at(n));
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
          if (zh !== null && en !== null) add(zh, en, at(n));
          // Both halves of a pair that stands somewhere else.
          else if (x.getText().replace(/\bzh\b/g, 'en') !== y.getText()) wrong.push(`${at(n)}: a text that is put together has to say what \`other\` languages have: ${n.getText().slice(0, 80)}`);
        }
      }
      ts.forEachChild(n, visit);
    };
    visit(file);
  }

  const presets = JSON.parse(readFileSync(join(root, 'rules/presets.json'), 'utf8')) as { presets?: unknown[] };
  for (const p of (Array.isArray(presets) ? presets : presets.presets!) as { id: string; zh: Record<string, string>; en: Record<string, string> }[])
    for (const what of ['name', 'tag', 'brief']) add(p.zh[what], p.en[what], `rules/presets.json:${p.id}`);
  return { entries: [...known.values()], wrong };
}
