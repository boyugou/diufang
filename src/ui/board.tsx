import type { RuleSpec } from '../engine/rules';

/** A small drawing of a board's lines, with stones if wanted. */
export function MiniBoard({ rule, cells, size = 52 }: { rule: RuleSpec; cells?: ArrayLike<number>; size?: number }) {
  const { cols, rows } = rule;
  const n = Math.max(cols, rows);
  const pad = 0.55;
  const w = cols - 1 + pad * 2;
  const h = rows - 1 + pad * 2;
  const mid = [(cols - 1) / 2, (rows - 1) / 2];
  const lines: string[] = [];
  for (let c = 0; c < cols; c++) lines.push(`M${c} 0V${rows - 1}`);
  for (let r = 0; r < rows; r++) lines.push(`M0 ${r}H${cols - 1}`);
  if (rule.palace) lines.push(`M${mid[0] - 1} ${mid[1] - 1}l2 2m0 -2l-2 2`);
  return (
    <svg class="mini" viewBox={`${-pad} ${-pad} ${w} ${h}`} width={size} height={(size * h) / (n - 1 + pad * 2)} aria-hidden="true">
      <path d={lines.join('')} />
      {cells &&
        Array.from(cells, (c, p) => {
          if (!c) return null;
          const x = p % cols;
          const y = Math.floor(p / cols);
          return c % 2 ? <circle key={p} class="a" cx={x} cy={y} r="0.33" /> : <path key={p} class="b" d={`M${x - 0.32} ${y + 0.16}L${x + 0.32} ${y - 0.16}`} />;
        })}
    </svg>
  );
}
