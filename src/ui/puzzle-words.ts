// What the puzzle pages say. In the display face 一 is nothing but a dash, so the big lines
// do without it, and numbers that matter are told in the small ones.
import type { Puzzle, Theme } from '../content/puzzles';
import { madeText, spelled, zhNumber } from '../content/say';
import { decodeView, END_FEW, END_STUCK, kindOf, Phase, PLACE, TAKE, type Side } from '../engine/engine';
import type { RuleSpec } from '../engine/rules';
import type { Solve, Turn, Why } from '../game/solve';
import type { Solved } from '../game/store';
import { dateText, joint, L, lang, percent, tr, type Lang, type Text } from '../i18n';
import { refusal, sideOf, type Prompt } from './words';

/** How hard a puzzle is, in the measures of somebody with an afternoon to spare. */
export const EFFORT: Record<Puzzle['level'], Text> = {
  1: { zh: '瞅两眼', en: 'A glance' },
  2: { zh: '喝口茶', en: 'A sip of tea' },
  3: { zh: '吃碗面', en: 'A bowl of noodles' },
  4: { zh: '熬壶茶', en: 'A pot of tea' },
  5: { zh: '蹲半天', en: 'Half a day' },
};

/** What a puzzle was about, once it is solved. */
const IDEA: Record<Theme, Text> = {
  take: { zh: '掐哪个，差得远着哩', en: 'It matters which stone you take' },
  line: { zh: '不光方能掐，连成线也能掐', en: 'A full line takes as well as a square does' },
  double: { zh: '一子落下去，两处都成了', en: 'One stone, and both came together' },
  mill: { zh: '方拆开再合上，又能掐', en: 'Open a square, close it, and it takes again' },
  fork: { zh: '他堵得了这头，堵不了那头', en: 'They can stop one. They cannot stop both' },
  block: { zh: '先把他的口子堵上', en: 'First of all, close their door' },
  siege: { zh: '四面围严，整片都得拿走', en: 'Shut in on every side, they all come off' },
  starve: { zh: '子还在，路没了，这叫撑死', en: 'Stones left, and not one of them can move' },
  quiet: { zh: '看着平常，要紧得很', en: 'Quiet, but everything hangs on it' },
};

/** In the middle of an English sentence: the pebbles, but plain black. */
const the = (s: Side): Text => {
  const side = sideOf(s);
  return side.is === 'pieces' ? { ...side, en: `the ${side.en}` } : side;
};

/** Whether there is as much to be had whichever stone is taken, and all that matters is to lose none for it. */
function givesBack({ start, wins, net, line }: Puzzle) {
  const { pending } = decodeView(start);
  return pending > 0 && !wins && net === pending && line.filter((a) => kindOf(a) === TAKE).length === pending;
}

/** Whose turn it is and what is asked, in one sentence. */
export function question(p: Puzzle): string {
  const { phase, pending } = decodeView(p.start);
  const values = {
    who: sideOf(p.side),
    foe: the((1 - p.side) as Side),
    take: spelled(pending),
    goal: p.wins ? (p.theme === 'starve' ? 'block' : 'win') : p.net < 1 ? 'hold' : 'gain',
    n: spelled(p.net),
  };
  if (givesBack(p)) return L('掐哪{take, plural, =1 {个} other {#子}}，才不吃亏？', 'Take the right {take} and give nothing back', values);
  if (pending)
    return L(
      '掐哪{take, plural, =1 {个} other {#子}}，才能{goal, select, block {把{foe}困死} win {赢下这盘} hold {守住这盘} other {{n, plural, =1 {占个便宜} other {净赚#子}}}}？',
      'Take the right {take} and {goal, select, block {block {foe} in} win {win} hold {hold the game} other {gain {n, plural, =1 {a stone} other {# stones}}}}',
      values,
    );
  return phase === Phase.Place
    ? L(
        '{who}先丢，{goal, select, block {把{foe}困死} win {赢下这盘} hold {守住这盘} other {{n, plural, =1 {占个便宜} other {净赚#子}}}}',
        '{Who} to place and {goal, select, block {block {foe} in} win {win} hold {hold the game} other {gain {n, plural, =1 {a stone} other {# stones}}}}',
        values,
      )
    : L(
        '{who}先走，{goal, select, block {把{foe}困死} win {赢下这盘} hold {守住这盘} other {{n, plural, =1 {占个便宜} other {净赚#子}}}}',
        '{Who} to move and {goal, select, block {block {foe} in} win {win} hold {hold the game} other {gain {n, plural, =1 {a stone} other {# stones}}}}',
        values,
      );
}

/** What a turn brought about, in a few words, or nothing if it was just a move. */
function tell(t: Turn, rule: RuleSpec): string {
  const [who, other] = [t.side, (1 - t.side) as Side];
  const values = { who: sideOf(who), foe: sideOf(other) };
  if (t.end === END_STUCK) return L('{foe}没路走了', '{Foe} had nowhere left to go', values);
  if (t.end === END_FEW) return L('{foe}剩得不够数了', 'Not enough {foe} left to go on', values);
  const made = madeText(t, rule);
  const picked = t.took - t.surrounded.length;
  if (made)
    return picked
      ? L('{who}{made}，掐{n}子', '{Made} for {who}, and {n} taken', { who: the(who), made, n: spelled(picked) })
      : L('{who}{made}', '{Made} for {who}', { who: the(who), made });
  if (t.took) return L('{who}掐了{n}子', '{Who} took {n}', { ...values, n: spelled(t.took) });
  if (t.gave) return L('{who}让出一子，给{foe}腾条路', '{Who} gave up a stone to let {foe} out', { ...values, foe: the(other) });
  if (t.shut) return L('{who}把口子堵上了', '{Who} closed the door', values);
  if (t.opens > 1) return L('{who}两头都能掐了', '{Who} threatened in two places', values);
  if (t.opens) return L('{who}下一步就要掐', '{Who} got ready to take', values);
  return '';
}

/** A turn of which there is nothing more to say. */
function plain(t: Turn, p: Puzzle) {
  const who = sideOf(t.side);
  return kindOf(p.line[t.from]) === PLACE ? L('{who}丢了一子', '{Who} placed one', { who }) : L('{who}走了一步', '{Who} moved', { who });
}

/** So many tenths of a chance. */
const tenth = (n: number): Text => ({ ...percent(n / 10), zh: `${zhNumber(n)}成` });

/** What went wrong, as far as it can be seen on the board or known from the engine. */
function because({ mine, theirs, fall, gain }: Why, p: Puzzle): string {
  if (!fall) return L('书上不是这么走的', 'The book has a different move');
  const [from, to] = fall;
  if (mine.end || theirs?.end) return to > 0 ? L('这么走就和了', 'That only draws') : L('这么走，这盘就输了', 'That loses the game');
  const lost = theirs?.took ?? 0;
  if (lost && mine.took) return L('你掐{n}子，他掐回{lost}子', 'You take {n}, they take {lost} back', { n: spelled(mine.took), lost: spelled(lost) });
  if (lost && theirs?.surrounded.length === lost) return L('他回手就围死{n}子', 'They surround {n, plural, =1 {a stone} other {# stones}} at once', { n: spelled(lost) });
  if (lost) return L('他回手就掐了{n}子', 'They take {n} straight away', { n: spelled(lost) });
  if (theirs?.shut) return L('他回手就把口子堵上了', 'They close the door at once');
  if (theirs && theirs.opens > 1) return L('他接着就有两头能掐', 'Now they threaten in two places');
  if (theirs?.opens) return L('他接着就要掐子', 'Now they are about to take');
  if (p.theme === 'starve') return L('他还有路走', 'They can still move');
  if (from - to < 0.1 && p.net > 0 && !p.wins) return L('这么走不亏，可也没赚着', 'Nothing lost, but nothing gained either');
  if (gain < 0) return L('再走几步，你要亏{n}子', 'A few turns on, you are down {n, plural, =1 {a stone} other {# stones}}', { n: spelled(-gain) });
  const [had, has] = [from, to].map((x) => Math.round(x * 10));
  if (had === has) return L('还差那么一点', 'It falls just short');
  return has
    ? L('你的赢面从{from}落到{to}', 'Your chances fall from {from} to {to}', { from: tenth(had), to: tenth(has) })
    : L('你的赢面从{from}落到一成都没有', 'Your chances fall from {from} to almost nothing', { from: tenth(had) });
}

/** The line at the bottom while a puzzle is being worked on. */
export function promptOf(s: Solve): Prompt {
  const { table, puzzle: p } = s;
  const v = table.view.value;
  const note = table.note.value;
  const state = s.state.value;
  if (state === 'shown') return { big: L('解法', 'The solution'), small: s.last ? tell(s.last, table.rule) || plain(s.last, p) : question(p) };
  if (note?.t === 'refused') return refusal(note.why, table);
  if (state === 'look') return { big: L('书上没这么走', 'Not in the book'), small: L('再瞅瞅成不成', 'Let me see whether it works') };
  const why = s.why.value;
  if (why?.near && state === 'spoil') return { big: L('也是好棋', 'A good move'), small: L('可还有更好的', 'But there is a better one') };
  if (why?.near) return { big: L('再寻寻', 'Look again'), small: L('刚才那步也好，可还有更好的', 'That was a good move, but there is a better one') };
  if (why) return { big: state === 'spoil' ? L('不成', 'That fails') : L('再想想', 'Think again'), small: because(why, p) };

  const moving = !v.pending && v.phase === Phase.Move;
  if (s.hinting) {
    if (s.clue.value!.size === 2) return { big: moving ? L('走到这搭', 'It goes here') : v.pending ? L('掐这个子', 'Take this one') : L('丢在这搭', 'Place it here'), small: question(p) };
    return moving ? { big: L('动这个子', 'This is the stone'), small: L('往哪搭走，你再想想', 'Where it goes is up to you') } : { big: L('在这三个里头挑', 'One of these three'), small: question(p) };
  }
  if (state === 'ask' && table.at.value && v.pending && v.side === p.side)
    return {
      big: v.pending === 1 ? L('掐哪个？', 'Which one to take?') : L('掐哪{n}子？', 'Which {n} to take?', { n: spelled(v.pending) }),
      small: s.stray.value ? L('先掐了，再看成不成', 'Take first, and then we shall see') : L('不是哪个都行', 'Not every one will do'),
    };
  if (s.found.value && s.goal > 1) {
    // The last stone may still be on its way when nothing is left to find.
    const left = Math.max(1, s.goal - s.found.value);
    const last = s.last;
    return { big: left === 1 ? L('对着哩，该收尾了', 'Right so far. Now finish it') : L('对着哩，还有{n}步', 'Right so far, {n} to go', { n: spelled(left) }), small: last && last.side !== p.side ? tell(last, table.rule) : '' };
  }
  const n = spelled(s.goal);
  // Of a single stone the question in Chinese says only that there is something to be had.
  const one = p.net === 1 && !p.wins && !givesBack(p);
  const small =
    s.goal === 1
      ? one ? L('只要一步，净赚一子', 'One move does it') : L('只要一步', 'One move does it')
      : one ? L('走对{n}步就成，净赚一子', '{N} right moves do it', { n }) : L('走对{n}步就成', '{N} right moves do it', { n });
  return { big: question(p), small };
}

/** Picks one of several ways to say something, always the same one for the same puzzle. */
const pick = (id: string, ...of: Text[]) => tr(of[[...id].reduce((n, c) => n + c.charCodeAt(0), 0) % of.length]);

export function praise(s: Solve): string {
  const { id, level } = s.puzzle;
  if (s.own.value) return L('这么走也成', 'That works just as well');
  if (s.help.value > 1) return pick(id, { zh: '记住这手棋', en: 'One to remember' }, { zh: '下回就认得了', en: 'You will know it next time' });
  if (s.help.value) return pick(id, { zh: '对路了', en: 'That is the way' }, { zh: '就是它', en: 'That is the one' });
  if (s.tries > 3) return pick(id, { zh: '磨出来了', en: 'Worked out in the end' }, { zh: '到底叫你寻见了', en: 'Found it at last' });
  if (s.tries > 1) return pick(id, { zh: '这就对了', en: 'That is the way' }, { zh: '寻见了', en: 'There it is' });
  if (level > 3) return pick(id, { zh: '好眼力', en: 'What an eye' }, { zh: '美得很', en: 'Beautiful' });
  return pick(id, { zh: '看准了', en: 'Well seen' }, { zh: '好眼力', en: 'A good eye' }, { zh: '美得很', en: 'Nicely done' });
}

/** What the puzzle was about. Some of that may still lie ahead when the last question is answered. */
function idea({ puzzle: { theme, side, line, ask }, turns }: Solve): string {
  const mine = turns.filter((t) => t.side === side && t.from < ask);
  const last = mine[mine.length - 1];
  const calm = ({ shapes, took }: Turn) => !shapes.length && !took;
  if (theme === 'double' && !mine.some((t) => t.shapes.length > 1)) return L('后头等着一子，落下去两处都成', 'It prepares one stone that completes two at once');
  if (theme === 'starve' && ask < line.length) return L('再走几步，他的子就没路了', 'A few more turns, and they have nowhere to go');
  if (theme === 'block' && !mine[0].shut) return L('走到半路，还得堵他的口子', 'Half way through, their door has to be closed');
  if (theme === 'quiet' && calm(mine[0]) && !calm(last)) return L('头一步看着平常，要紧得很', 'The first move looks like nothing, and everything hangs on it');
  if (theme === 'take' && !line.slice(0, ask).some((a) => kindOf(a) === TAKE)) return L('能成的不止一处，成哪个差得远', 'More than one can be completed, and it matters which');
  return tr(IDEA[theme]);
}

/** The smaller line under the praise: the idea, what comes of it as the rest is played, and at the end the idea again. */
export function after(s: Solve): string {
  if (s.own.value && s.stray.value) return L('书上走的是另一手', 'The book has a different move');
  const beyond = !s.through.value && s.table.at.value !== s.puzzle.ask && s.last?.to !== s.puzzle.ask;
  return (beyond && s.last && tell(s.last, s.table.rule)) || idea(s);
}

// ---- days ----

const DAYS = '零一二三四五六七八九';
/** 1 to 31 the way dates are read out. */
const spoken = (n: number) => (n > 9 ? `${n > 19 ? DAYS[Math.floor(n / 10)] : ''}十` : '') + (n % 10 ? DAYS[n % 10] : '');
const dateFrom = (day: number) => new Date(day * 86_400_000);
const written = (day: number, how: Intl.DateTimeFormatOptions) => dateText(dateFrom(day), { ...how, timeZone: 'UTC' });

/** The date of a day counted from 1970. */
export const dateOf = (day: number) =>
  lang.value === 'zh' ? `${spoken(dateFrom(day).getUTCMonth() + 1)}月${spoken(dateFrom(day).getUTCDate())}` : written(day, { day: 'numeric', month: 'long' });
export const weekdayOf = (day: number) => (lang.value === 'zh' ? `礼拜${'天一二三四五六'[dateFrom(day).getUTCDay()]}` : written(day, { weekday: 'long' }));
/** The short names are whole words there, so calendars have letters. */
const BY_LETTER: Lang[] = ['ar', 'th', 'vi'];
/** What stands at the head of a calendar, from Monday on. */
export const weekdays = () =>
  // The fifth day of 1970 was a Monday.
  Array.from({ length: 7 }, (_, i) => (lang.value === 'zh' ? '一二三四五六日'[i] : lang.value === 'en' ? weekdayOf(i + 4).slice(0, 2) : written(i + 4, { weekday: BY_LETTER.includes(lang.value) ? 'narrow' : 'short' })));
/** The month a day is in. */
export const monthOf = (day: number) => (lang.value === 'zh' ? `${spoken(dateFrom(day).getUTCMonth() + 1)}月` : written(day, { month: 'long' }));

/** How many days in a row, for people who see no strokes. `open`: today's is still to be solved. */
export const inARow = (n: number, open = false) =>
  n > 1 ? L('连着做了 {n} 天', '{n} days in a row', { n }) : open ? L('昨天开的头，今天接上', 'You began yesterday. Go on today') : L('今天开的头', 'The first day of a new run');

/** How it went, without giving anything away. */
export function howItWent({ tries, help = 0 }: Solved): string {
  if (help === 3) return L('看了解法才会的', 'After a look at the solution');
  if (tries === 1) return help ? L('头一下就对了，有人指点', 'Right the first time, with a hint') : L('头一下就对了', 'Right the first time');
  return help ? L('试了 {n} 回，有人指点', 'It took {n} tries, with a hint', { n: tries }) : L('试了 {n} 回', 'It took {n} tries', { n: tries });
}

/** What to send to a friend about today's puzzle. */
export function report(day: number, how: Solved, run: number, link: string | null): string {
  const went = howItWent(how) + (run > 1 ? joint('，', '. ') + inARow(run) : '');
  return [L('丢方残局，{date}', 'Diufang puzzle, {date}', { date: dateOf(day) }), went, ...(link ? [link] : [])].join('\n');
}
