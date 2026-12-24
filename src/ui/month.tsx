import { signal } from '@preact/signals';
import { useMemo, useRef } from 'preact/hooks';
import { PUZZLES } from '../content/puzzles';
import { puzzleFor } from '../game/solve';
import { daily, solved } from '../game/store';
import { joint, L } from '../i18n';
import { IconCell } from './kit';
import { dateOf, howItWent, monthOf, weekdays } from './puzzle-words';

const DAY = 86_400_000;
/** The first day of the month a day is in, or of one so many months later. Days are counted from 1970. */
const firstOf = (day: number, months = 0) => {
  const d = new Date(day * DAY);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months) / DAY;
};
/** The month in which the game came out. Before it nobody can have missed a puzzle. */
const BEGIN = Date.UTC(2026, 11) / DAY;

/** A day as it stands in the address, and back. Null if it is none. */
export const written = (day: number) => new Date(day * DAY).toISOString().slice(0, 10);
export function dayIn(address: string): number | null {
  const at = /^\d{4}-\d\d-\d\d$/.test(address) ? Date.parse(address) / DAY : NaN;
  return at >= BEGIN ? at : null;
}

/** A ring drawn by hand around a point, `rx` and `ry` away from it. */
export const ringAround = (x: number, y: number, rx: number, ry: number) =>
  `M${x - rx * 0.5} ${y - ry * 0.9}C${x - rx * 1.5} ${y - ry * 0.3} ${x - rx * 1.1} ${y + ry * 1.1} ${x} ${y + ry}S${x + rx * 1.3} ${y - ry * 0.2} ${x + rx * 0.7} ${y - ry * 0.8}S${x - rx * 0.5} ${y - ry * 1.15} ${x - rx * 0.86} ${y - ry * 0.44}`;

/** The month that was looked at last. It stays open while somebody makes up for one day after the other. */
const shown = signal<number | null>(null);

/** A month as on the calendar at the wall, with a ring around every day whose puzzle is solved. */
export function Month({ today, day, onPick, onOpen }: { today: number; day: number; onPick: (day: number) => void; onOpen: (day: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const first = shown.value ?? firstOf(day);
  const after = firstOf(first, 1);
  const days = useMemo(
    () => Array.from({ length: after - first }, (_, i) => ({ day: first + i, how: first + i > today ? undefined : solved.value[puzzleFor(first + i, PUZZLES).id] })),
    [first, today, solved.value, daily.value],
  );
  const done = days.filter((d) => d.how).length;
  // Not said before there is more than one.
  const year = +written(first).slice(0, 4);
  const past = year < +written(today).slice(0, 4);
  const last = Math.min(today, after - 1);
  // The day that keys can reach, although none in this month is chosen.
  const here = day >= first && day <= last ? day : last;
  const step = (e: KeyboardEvent) => {
    const to = here + ({ ArrowRight: 1, ArrowLeft: -1, ArrowDown: 7, ArrowUp: -7 }[e.key] ?? 0);
    if (to === here) return;
    e.preventDefault();
    if (to < first || to > last) return;
    onPick(to);
    box.current!.querySelectorAll<HTMLElement>('.cell')[to - first].focus();
  };
  return (
    <div class="month">
      <div class="month-head">
        <IconCell icon="prev" size={20} label={L('上个月', 'The month before')} disabled={first <= BEGIN} onClick={() => (shown.value = firstOf(first, -1))} />
        <p aria-live="polite">
          <b>{monthOf(first)}</b>
          <small>
            {past
              ? L('{year} 年，做了 {n} 天', '{year}, {n, plural, one {# day} other {# days}} solved', { year, n: done })
              : L('做了 {n} 天', '{n, plural, one {# day} other {# days}} solved', { n: done })}
          </small>
        </p>
        <IconCell icon="next" size={20} label={L('下个月', 'The month after')} disabled={after > today} onClick={() => (shown.value = after)} />
      </div>
      <div class="days" ref={box} role="radiogroup" aria-label={monthOf(first)} onKeyDown={step}>
        {weekdays().map((d) => (
          <i key={d} aria-hidden="true">
            {d}
          </i>
        ))}
        {days.map(({ day: d, how }) => (
          <button
            key={d}
            type="button"
            role="radio"
            class="cell"
            style={d === first ? { gridColumnStart: ((d + 3) % 7) + 1 } : undefined}
            aria-checked={d === day}
            aria-label={`${dateOf(d)}${joint('，', ', ')}${how ? howItWent(how) : L('还没做', 'Not solved yet')}`}
            data-today={d === today || undefined}
            tabIndex={d === here ? 0 : -1}
            disabled={d > today}
            onClick={() => onPick(d)}
            onDblClick={() => onOpen(d)}
          >
            {how && (
              <svg viewBox="0 0 40 40" aria-hidden="true">
                <path class="ring" data-help={how.help || undefined} d={ringAround(20, 20.5, 14.5, 13.5)} />
              </svg>
            )}
            <span>{d - first + 1}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
