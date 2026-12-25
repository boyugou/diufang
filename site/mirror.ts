// Turns the styles round for a language that is written from right to left: what stood at the left stands at the right.
// Columns, rows and the ends of lines do so by themselves. The styles are written once, for everybody, and the build
// makes the other sheet: Chromium 86 does not know all of the properties that would follow the direction.
//
// What lies on a photograph stays where the photograph has room for it. Such a rule has a comment before it that says so:
const KEPT = 'not mirrored';

const other = (s: string) => s.replace(/left|right/g, (side) => (side === 'left' ? 'right' : 'left'));
/** `0 calc(1px + 2px) 3px` in its three parts. */
const parts = (value: string) => value.match(/(?:[^\s()]|\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))+/g) ?? [];
const minus = (length: string) => (/^-?0(?!\.)/.test(length) ? length : length.startsWith('-') ? length.slice(1) : `-${length}`);

function turned(name: string, value: string): string {
  // The notch of a telephone is where it is, but what keeps away from it has changed sides.
  const v = value.replace(/safe-area-inset-(?:left|right)/g, other);
  if (/^(?:margin|padding|border-width|inset)$/.test(name)) {
    const [, right, , left] = parts(v);
    if (!left || right === left) return v;
    // Only the second and the fourth change places, whatever stands between them.
    let i = 0;
    return v.replace(/(?:[^\s()]|\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))+/g, (part) => (++i === 2 ? left : i === 4 ? right : part));
  }
  if (/^(?:text-align|float|clear)$/.test(name)) return other(v);
  if (name === 'transform') return v.replace(/(translate|translateX|rotate)\(([^,()]+)/g, (_, how: string, by: string) => `${how}(${minus(by)}`);
  return v;
}

export function mirror(css: string): string {
  let out = '';
  let kept = false;
  for (let at = 0; at < css.length; ) {
    if (css.startsWith('/*', at)) {
      const end = css.indexOf('*/', at) + 2;
      kept = css.slice(at, end).includes(KEPT);
      out += css.slice(at, end);
      at = end;
      continue;
    }
    const next = /[{};]|\/\*/g;
    next.lastIndex = at;
    const end = next.exec(css)?.index ?? css.length;
    const text = css.slice(at, end);
    if (css[end] === '{' && kept) {
      // The whole block as it is, with whatever stands in it.
      let depth = 0;
      let close = end;
      do depth += css[close] === '{' ? 1 : css[close] === '}' ? -1 : 0;
      while (depth && ++close < css.length);
      out += css.slice(at, close + 1);
      at = close + 1;
      kept = false;
      continue;
    }
    const line = css[end] === '{' ? null : /^(\s*)([\w-]+)(\s*:\s*)([\s\S]+)$/.exec(text);
    out += line ? line[1] + (line[2].startsWith('--') ? line[2] : other(line[2])) + line[3] + turned(line[2], line[4]) : text;
    if (css.startsWith('/*', end)) at = end;
    else {
      out += css[end] ?? '';
      at = end + 1;
    }
  }
  return out;
}
