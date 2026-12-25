// What a player's own story tells besides the games against the engine: how it went with other people, which
// lessons are done and which puzzles are solved. Of all this only what there is something to say about is shown.
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { LESSONS } from '../content/lessons';
import { PUZZLES } from '../content/puzzles';
import { meIn, scored, whoIn, type Score } from '../game/book';
import { dayOf, runOn } from '../game/solve';
import { daily, learned, past, records, solved } from '../game/store';
import { L, named, tr } from '../i18n';
import { Tallied } from './icons';
import { Group, Item, together } from './kit';
import { EFFORT } from './puzzle-words';
import { ruleName } from './words';

/** Counted the way it is done on a wall: five strokes make a 正. */
const Strokes = ({ n }: { n: number }) => (
  <span class="strokes" aria-hidden="true">
    {Array.from({ length: Math.ceil(Math.min(n, 50) / 5) }, (_, i) => (
      <Tallied key={i} n={Math.min(5, n - i * 5)} size={21} />
    ))}
  </span>
);

/** Somebody or something, strokes for how often, and the rest in figures. The strokes stand below each other, behind the longest name `among` all of them. */
export const Counted = ({ name, among = [name], n, children }: { name: string; among?: string[]; n: number; children: ComponentChildren }) => (
  <div class="row" data-many={n > 15 || undefined} style={{ '--long': together(among) }}>
    <b title={name}>{name}</b>
    <Strokes n={n} />
    <small>{children}</small>
  </div>
);
export const Fared = ({ won, lost, drawn }: Pick<Score, 'won' | 'lost' | 'drawn'>) => (
  <>
    {won > 0 && <span>{L('赢 {n}', '{n} won', { n: won })}</span>}
    {lost > 0 && <span>{L('输 {n}', '{n} lost', { n: lost })}</span>}
    {drawn > 0 && <span>{L('和 {n}', '{n} drawn', { n: drawn })}</span>}
  </>
);

/** Friends far away and people at this screen, whoever played last first. */
function people() {
  const all = Object.entries(scored(records.value, past.value))
    .sort(([, a], [, b]) => b.at - a.at)
    .map(([key, score]) => ({ ...whoIn(key), ...score }));
  return { far: all.filter((p) => p.far), here: all.filter((p) => !p.far) };
}
type Person = ReturnType<typeof people>['far'][number];
const sum = (list: Person[], by: 'won' | 'lost' | 'drawn') => list.reduce((n, p) => n + p[by], 0);

/** What to say first where the engine has nobody to tell of. */
export function withoutEngine(): { big: string; small: string } {
  const { far, here } = people();
  const won = sum(far, 'won');
  const all = won + sum(far, 'lost') + sum(far, 'drawn');
  if (all) {
    const values = { all, won };
    if (!won) return { big: L('跟朋友下了 {all} 盘，还没赢过', 'No wins in {all, plural, one {# game} other {# games}} with friends yet', values), small: '' };
    if (won < all) return { big: L('跟朋友下的 {all} 盘里赢了 {won} 盘', '{won} won out of {all} with friends', values), small: '' };
    return { big: all === 1 ? L('跟朋友头一盘就赢了', 'One game with a friend, one win') : L('跟朋友下了 {all} 盘，全赢了', 'Won all {all} with friends', values), small: '' };
  }
  const [first, second] = [...here].sort((a, b) => b.won - a.won);
  if (first) {
    const values = { who: named(first.name), n: first.won };
    if (second && second.won === first.won) return { big: L('眼下不分高下', 'All square so far'), small: '' };
    return { big: second ? L('眼下{who}赢得最多', '{Who} has won the most', values) : L('{who}赢了 {n} 盘', '{Who} won {n, plural, one {# game} other {# games}}', values), small: '' };
  }
  if (records.value.some((r) => r.start && meIn(r) !== null && r.setup.seats.some((s) => s.kind === 'ai')))
    return {
      big: L('还没跟机器从头下过', 'No whole games against the computer yet'),
      small: L('从空盘下完一盘，输赢就记在这里。摆好残局再下的不算。', 'Finish one that began on an empty board and it is counted here. Games from a position are not.'),
    };
  return {
    big: L('还没跟机器交过手', 'No games against the computer yet'),
    small: L('跟机器下完一盘，输赢就记在这里，学过的棋、做出来的残局也一样。碎娃好说话，先拿他练练手。', 'Finish one and it is counted here, like the lessons and puzzles you have done. The Kid is easy going, and a good place to begin.'),
  };
}

/** As many people as there are fingers on a hand, before the rest is folded away. */
const FEW = 5;
function People({ title, all }: { title: string; all: Person[] }) {
  const [open, setOpen] = useState(false);
  const more = all.length - FEW;
  return (
    <Group title={title} class="beaten people">
      {(open || more < 2 ? all : all.slice(0, FEW)).map((p) => (
        <Counted key={p.name} name={p.name || L('没留名字的', 'No name given')} n={p.won}>
          <Fared {...p} />
        </Counted>
      ))}
      {more > 1 && <Item title={open ? L('一共 {n} 个人', '{n} people in all', { n: all.length }) : L('还有 {n} 个人', '{n} more people', { n: more })} end={open ? L('收起', 'Close') : L('翻开', 'Open')} aria-expanded={open} onClick={() => setOpen(!open)} />}
    </Group>
  );
}

const SETS = [...new Set(LESSONS.map((l) => l.rule))];
const LEVELS = [1, 2, 3, 4, 5] as const;

/** Everything but the engine, each only if there is something to tell. */
export function Others() {
  const { far, here } = people();
  const lessons = SETS.map((set) => LESSONS.filter((l) => l.rule === set)).map((all) => ({ name: ruleName(all[0].rule), all: all.length, done: all.filter((l) => learned.value[l.id]).length }));
  const puzzles = LEVELS.map((level) => PUZZLES.filter((p) => p.level === level)).map((all, i) => ({ name: tr(EFFORT[LEVELS[i]]), all: all.length, done: all.filter((p) => solved.value[p.id]).length }));
  const { best } = daily.value;
  const run = runOn(dayOf(new Date()));
  const everyDay = L('天天做', 'Every day');
  const part = (rows: typeof lessons, ...more: string[]) =>
    rows.map(
      ({ name, all, done }) =>
        done > 0 && (
          <Counted key={name} name={name} among={[...rows.map((r) => r.name), ...more]} n={done}>
            <span>
              {done} / {all}
            </span>
          </Counted>
        ),
    );
  return (
    <>
      {far.length > 0 && <People title={L('跟远处的朋友', 'Against friends far away')} all={far} />}
      {here.length > 0 && <People title={L('坐在一搭下的', 'Around one board')} all={here} />}
      {puzzles.some((p) => p.done) && (
        <Group title={L('做出来的残局', 'Puzzles solved')} class="beaten solved">
          {part(puzzles, everyDay)}
          {best > 1 && (
            <Counted name={everyDay} among={[...puzzles.map((p) => p.name), everyDay]} n={best}>
              {run > 1 && run < best && <span>{L('眼下 {n} 天', '{n} so far', { n: run })}</span>}
              <span>{run === best ? L('连着 {n} 天', '{n} in a row', { n: best }) : L('最长 {n} 天', '{n} at best', { n: best })}</span>
            </Counted>
          )}
        </Group>
      )}
      {lessons.some((l) => l.done) && (
        <Group title={L('学过的棋', 'Lessons done')} class="beaten solved">
          {part(lessons)}
        </Group>
      )}
    </>
  );
}
