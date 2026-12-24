import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Level } from '../engine/ai';
import type { Side } from '../engine/engine';
import { PRESETS } from '../engine/rules';
import { isArchive } from '../game/archive';
import { meIn } from '../game/book';
import { findCode, LONGEST, NotationError, pack, read, replay, SAMPLE, turnsOf, unpack, type Game } from '../game/notation';
import { KEEP, records, streak, tally, type Ending, type GameRecord } from '../game/store';
import { desk, lay, stage, still, table, takeUp, waits } from '../game/world';
import { L, lang, tr, type Text } from '../i18n';
import { canFile, canPaste, canShare } from '../wechat';
import { useNames, useView } from './app';
import { MiniBoard } from './board';
import { useLot } from './browse';
import { copy } from './copy';
import { Icon, Tallied, type IconName } from './icons';
import { Cell, Group, Item, Panel, Pick, Seal, Switch } from './kit';
import { bring } from './moving';
import './records.css';
import { copyText, gameLink, inside, pairing, save, send, setupOf, take } from './review';
import { back, go, on } from './route';
import { useBoard } from './solving';
import { toast } from './toast';
import { called, goOn, LEVELS, ruleName, seatName } from './words';

// ---- what a game looks like in a list ----

/** The board at the end of a game, and how many turns it took. Worked out once per game. */
const looked = new WeakMap<number[], { cells: number[]; turns: number }>();
function look(g: Game) {
  let x = looked.get(g.actions);
  if (!x) {
    const turns = turnsOf(replay(desk, g)).length;
    looked.set(g.actions, (x = { cells: [...desk.view().cells].map((c) => (c > 2 ? 0 : c)), turns }));
  }
  return x;
}
const Picture = ({ g }: { g: Game }) => <MiniBoard rule={g.setup.rule} cells={look(g).cells} size={54} />;

const HOW: Record<Ending, Text> = {
  few: { zh: '子不够了', en: 'too few stones' },
  stuck: { zh: '没路走了', en: 'nowhere to go' },
  quiet: { zh: '谁也掐不动谁', en: 'a quiet end' },
  resign: { zh: '认输', en: 'resigned' },
  time: { zh: '时间到了', en: 'out of time' },
  slow: { zh: '一步超时', en: 'too slow' },
  agreed: { zh: '说和', en: 'agreed' },
  open: { zh: '没下完', en: 'not finished' },
};
const facts = (g: Game) => {
  const n = look(g).turns;
  return [ruleName(g.setup.ruleId), L(`${n} 手`, `${n} turns`), tr(HOW[g.result.how])].join(L(' · ', ', '));
};

/** Who beat whom, in one sentence. */
function story(g: Game): string {
  const { winner, how } = g.result;
  const { seats } = setupOf(g);
  if (how === 'open') return pairing(g);
  const me = meIn(g);
  if (winner === 2) {
    const [a, b]: Side[] = me === 1 ? [1, 0] : [0, 1];
    return L(`${seatName(seats, a)}跟${seatName(seats, b)}下和了`, `${called(seats, a)} drew with ${inside(seats, b)}`);
  }
  const loser = (1 - winner) as Side;
  if (me === loser) return L(`你输给了${seatName(seats, winner)}`, `You lost to ${inside(seats, winner)}`);
  return L(`${seatName(seats, winner)}赢了${seatName(seats, loser)}`, `${called(seats, winner)} beat ${inside(seats, loser)}`);
}

const DAY = 86_400_000;
/** How many midnights ago. */
const ago = (ms: number) => Math.round((new Date().setHours(0, 0, 0, 0) - new Date(ms).setHours(0, 0, 0, 0)) / DAY);
function when(ms: number) {
  const d = new Date(ms);
  const tongue = lang.value === 'zh' ? 'zh-CN' : 'en-GB';
  // A game that came as a link has a day but no hour, and is put down as noon sharp.
  if (ago(ms) < 2) return d.getHours() === 12 && ms % 3_600_000 === 0 ? undefined : d.toLocaleTimeString(tongue, { hour: '2-digit', minute: '2-digit' });
  // Without the year, a day is clear for almost as long. After that the day no longer matters.
  return d.toLocaleDateString(tongue, ago(ms) < 330 ? { month: 'short', day: 'numeric' } : { year: 'numeric', month: 'short' });
}
const AGES: [days: number, name: Text][] = [
  [0, { zh: '今天', en: 'Today' }],
  [1, { zh: '昨天', en: 'Yesterday' }],
  [6, { zh: '前几天', en: 'This past week' }],
  [Infinity, { zh: '早些时候', en: 'Earlier' }],
];

/** The games as the book shows them. One that was copied in stands where its day belongs, whenever that was done. */
const byAge = (all: GameRecord[]) => AGES.map(([days, name], i) => ({ name, games: all.filter((r) => ago(r.date) <= days && ago(r.date) > (AGES[i - 1]?.[0] ?? -Infinity)) }));
const inOrder = (all: GameRecord[]) => byAge(all).flatMap(({ games }) => games);

/** A leaf that has just been turned up is read from the top. */
const turnUp = (el: Element) => (el.closest('.scroll')!.scrollTop = 0);

// ---- the page ----

const leaf = signal<'games' | 'story' | 'copy'>('games');
/** which game lies open; it stays so while the book is closed */
const chosen = signal<string | null>(null);
/** what is being copied into the book, and whether the "me" in it is whoever sits here */
const draft = signal('');
const mine = signal(false);

const begin = (text: string) => {
  if (!text.trim()) return;
  if (isArchive(text)) return bring(text);
  leaf.value = 'copy';
  // Of a whole library, enough to see that it is not a game.
  draft.value = text.slice(0, LONGEST + 1);
};
/** The same goes for a film that somebody drops here. A letter takes up to four bytes. */
const beginWith = (file: File | undefined) => void file?.slice(0, 4 * LONGEST + 4).text().then(begin);

export function RecordsPage() {
  useView('game');
  useNames();
  const ours = useBoard('records');
  const all = records.value;
  const sample = useMemo<Game | null>(() => (all.length ? null : { ...unpack(desk, SAMPLE), foreign: true }), [!all.length]);
  const { games, chooser } = useLot(all);
  const open = games.find((r) => r.id === chosen.value) ?? inOrder(games)[0] ?? null;
  const shown: Game = open ?? sample!;
  const got = useMemo(() => (draft.value.trim() ? parse(draft.value) : null), [draft.value]);

  // The game that lies open in the book lies on the ground as well.
  useEffect(() => {
    // Taking up a game puts another one into the book, while this page is on its way out.
    if (!ours || !on('records')) return;
    const { rule } = shown.setup;
    stage.setNear(meIn(shown) ?? 0);
    lay(rule, 0.9);
    table.open(rule, { start: shown.start, actions: shown.actions, seconds: still() ? 0 : 0.55 });
  }, [ours, shown.actions]);

  // A game may be pasted or dropped anywhere on the page.
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      if ((e.target as Element).closest?.('textarea')) return;
      e.preventDefault();
      begin(e.clipboardData?.getData('text/plain') ?? '');
    };
    const over = (e: DragEvent) => {
      e.preventDefault();
      leaf.value = 'copy';
    };
    const drop = (e: DragEvent) => {
      e.preventDefault();
      const [file] = e.dataTransfer?.files ?? [];
      if (file) beginWith(file);
      else begin(e.dataTransfer?.getData('text/plain') ?? '');
    };
    window.addEventListener('paste', paste);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('paste', paste);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
      if (leaf.value === 'copy') leaf.value = 'games';
      draft.value = '';
      mine.value = false;
    };
  }, []);

  const at = leaf.value;
  return (
    <Panel
      title={L('棋谱', 'Game book')}
      onClose={back}
      data-inset="right"
      class="records"
      foot={
        at === 'copy' ? (
          <Seal disabled={!got || got instanceof NotationError} onClick={() => add(got as Game)}>
            {L('抄下来', 'Add it')}
          </Seal>
        ) : at === 'story' ? undefined : open ? (
          <Tools r={open} among={games} />
        ) : (
          <Seal onClick={() => go('setup')}>{L('去下棋', 'Play a game')}</Seal>
        )
      }
    >
      <Pick
        class="leaves"
        label={L('翻到', 'Turn to')}
        value={at}
        onPick={(v) => (leaf.value = v)}
        options={[
          { value: 'games', label: L('棋局', 'Games') },
          { value: 'story', label: L('战绩', 'Your story') },
          { value: 'copy', label: L('抄谱', 'Add a game') },
        ]}
      />
      {at === 'copy' ? <Copying got={got} /> : at === 'story' ? <Story /> : open ? [chooser, <Games all={games} open={open} />] : <Empty game={sample!} />}
    </Panel>
  );
}

/** How many games are put on the page at once. Drawing hundreds of boards would take a weak phone a while. */
const PAGE = 40;

function Games({ all, open }: { all: GameRecord[]; open: GameRecord }) {
  const box = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLElement>(null);
  const [room, setRoom] = useState(PAGE);
  const listed = inOrder(all).slice(0, Math.max(room, inOrder(all).indexOf(open) + PAGE / 2));
  const whole = listed.length === all.length;
  useEffect(() => {
    if (whole) return;
    const watch = new IntersectionObserver(([e]) => e.isIntersecting && setRoom(listed.length + PAGE), { root: box.current!.closest('.scroll'), rootMargin: '600px' });
    watch.observe(end.current!);
    return () => watch.disconnect();
  }, [whole, listed.length]);
  const now = () => box.current?.querySelector<HTMLElement>('[aria-selected="true"]');
  // The one that lies open is in sight when one comes back to the book.
  useLayoutEffect(() => {
    turnUp(box.current!);
    now()?.scrollIntoView({ block: 'nearest' });
  }, []);
  const step = (e: KeyboardEvent) => {
    const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    e.stopPropagation();
    const next = listed[listed.indexOf(open) + by];
    if (!next) return;
    chosen.value = next.id;
    requestAnimationFrame(() => now()?.focus());
  };
  return (
    <div ref={box} role="listbox" aria-label={L('下过的棋', 'Games played')} onKeyDown={step}>
      {byAge(listed).map(
        ({ name, games }) =>
          games.length > 0 && (
            <Group key={name.en} title={tr(name)}>
              {games.map((r) => (
                <Item
                  key={r.id}
                  class="game"
                  role="option"
                  aria-selected={r === open}
                  tabIndex={r === open ? 0 : -1}
                  data-kept={r.kept || undefined}
                  image={<Picture g={r} />}
                  title={story(r)}
                  sub={facts(r)}
                  end={when(r.date)}
                  onClick={() => (r === open ? go('review', r.id) : (chosen.value = r.id))}
                />
              ))}
            </Group>
          ),
      )}
      <i ref={end} />
      {whole && records.value.length > KEEP / 2 && (
        <p class="about" role="note">
          {L(`本子记最近的 ${KEEP} 盘，再早的就翻过去了。折了角的不算在里头，多少盘都留着。`, `The book holds your latest ${KEEP} games; older ones drop out. Those with a corner turned down are not counted, and stay.`)}
        </p>
      )}
    </div>
  );
}

/** What can be done with the game that lies open. */
function Tools({ r, among }: { r: GameRecord; among: GameRecord[] }) {
  const [passing, setPassing] = useState(false);
  useEffect(() => setPassing(false), [r.id]);
  // More at the bottom leaves less for the list. The game it is about stays in sight.
  useLayoutEffect(() => void (passing && document.querySelector('.records [aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })), [passing]);
  const link = passing && gameLink(r);
  const keep = () => {
    records.value = records.value.map((x) => (x === r ? { ...r, kept: !r.kept } : x));
    if (!r.kept) toast(L('折了个角，本子再满也不会丢', 'Corner turned down: it stays, however full the book gets'));
  };
  const remove = () => {
    const before = records.value;
    const listed = inOrder(among);
    const i = listed.indexOf(r);
    records.value = before.filter((x) => x !== r);
    chosen.value = (listed[i + 1] ?? listed[i - 1])?.id ?? null;
    toast(L('撕掉了这一页', 'Page torn out'), {
      label: L('粘回去', 'Put it back'),
      run: () => {
        records.value = [...records.value, r].sort((a, b) => before.indexOf(a) - before.indexOf(b));
        chosen.value = r.id;
      },
    });
  };
  return (
    <>
      {passing && (
        <div class="passing">
          <Cell onClick={() => go('rubbing', r.id)}>{L('拓一张', 'Rubbing')}</Cell>
          <Cell onClick={() => void copyText(r)}>{L('拷成文字', 'Copy as text')}</Cell>
          {canFile && <Cell onClick={() => save(r)}>{L('存成文件', 'Save a file')}</Cell>}
          {link && <Cell onClick={() => void copy(link)}>{L('拷个链接', 'Copy a link')}</Cell>}
          {canShare() && <Cell onClick={() => void send(r)}>{L('发给朋友', 'Send')}</Cell>}
        </div>
      )}
      <div class="tools" data-many={waits(r) || undefined}>
        {waits(r) ? (
          <>
            <Seal
              onClick={() => {
                takeUp(r);
                go('game');
              }}
            >
              {goOn(r.setup.seats)}
            </Seal>
            <Tool icon="answer" name={L('复盘', 'Review')} onClick={() => go('review', r.id)} />
          </>
        ) : (
          <Seal onClick={() => go('review', r.id)}>{L('复盘', 'Review')}</Seal>
        )}
        <Tool icon="keep" name={L('留着', 'Keep')} title={L('折个角，本子满了也不丢', 'Turn down the corner: it stays, however full the book gets')} aria-pressed={!!r.kept} onClick={keep} />
        <Tool icon="share" name={L('给人', 'Pass on')} aria-expanded={passing} onClick={() => setPassing(!passing)} />
        <Tool icon="bin" name={L('撕掉', 'Tear out')} onClick={remove} />
      </div>
    </>
  );
}

const Tool = ({ icon, name, ...rest }: { icon: IconName; name: string; title?: string; 'aria-pressed'?: boolean; 'aria-expanded'?: boolean; onClick: () => void }) => (
  <Cell class="tool" {...rest}>
    <Icon name={icon} />
    <span>{name}</span>
  </Cell>
);

/** What there is to say on a page that is not a list, in large letters and in small ones. */
export function Words({ big, children }: { big: string; children: ComponentChildren }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => void turnUp(box.current!), []);
  return (
    <div class="words" ref={box}>
      <strong>{big}</strong>
      <p>{children}</p>
    </div>
  );
}

function Empty({ game }: { game: Game }) {
  return (
    <>
      <Words big={L('本子还是空的', 'Nothing in here yet')}>
        {L('你下完的棋都记在这里。哪一步走得好，哪一步走岔了，都能把子摆回去慢慢看。', 'Every game you finish is written down here. You can put the stones back later, and see which turns were good and which were not.')}
      </Words>
      <Group title={L('先看一盘别人的', 'Meanwhile, somebody else’s')}>
        <Item class="game" image={<Picture g={game} />} title={story(game)} sub={facts(game)} end={L('复盘', 'Review')} onClick={() => go('review', pack(desk, game))} />
      </Group>
      <Group title={L('在别处下过', 'Played elsewhere')}>
        <Item title={L('搬过来', 'Bring your games in')} sub={L('从别的设备，或者别的浏览器', 'From another device or browser')} end={<Icon name="forward" size={20} />} onClick={() => go('moving')} />
      </Group>
    </>
  );
}

// ---- copying a game in ----

function parse(text: string): Game | NotationError {
  try {
    const code = findCode(text);
    return code ? unpack(desk, code) : read(desk, text);
  } catch (e) {
    if (e instanceof NotationError) return e;
    throw e;
  }
}

const played = (g: Game) => String([g.setup.ruleId, g.start, g.actions]);

function add(g: Game) {
  const before = records.value;
  const same = before.find((r) => played(r) === played(g));
  const r = same ?? take(g, mine.value && meIn(g) !== null);
  leaf.value = 'games';
  draft.value = '';
  mine.value = false;
  chosen.value = r.id;
  if (same) toast(L('这盘本子里已经有了', 'This one is in the book already'));
  else toast(L('抄好了', 'Copied in'), { label: L('不要了', 'Undo'), run: () => (records.value = records.value.filter((x) => x.id !== r.id)) });
}

function Copying({ got }: { got: Game | NotationError | null }) {
  const box = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const text = draft.value;
  const wrong = got instanceof NotationError ? got : null;
  const game = got && !wrong ? (got as Game) : null;
  const one = !!game && meIn(game) !== null;
  useLayoutEffect(() => {
    turnUp(box.current!);
    if (matchMedia('(hover: hover)').matches) area.current!.focus();
  }, []);

  /** Marks the line that the trouble is about. */
  const point = () => {
    const el = area.current!;
    const lines = text.split('\n');
    const from = lines.slice(0, wrong!.line - 1).reduce((n, l) => n + l.length + 1, 0);
    el.focus();
    el.setSelectionRange(from, from + lines[wrong!.line - 1].length);
    el.scrollTop = Math.max(0, (el.scrollHeight * (wrong!.line - 3)) / lines.length);
  };
  const paste = () => void navigator.clipboard.readText().then(begin, () => area.current?.focus());
  return (
    <div class="copying" ref={box}>
      <label class="field">
        <span>{matchMedia('(hover: hover)').matches ? L('把棋谱或者链接粘到这搭，拖个文件进来也行', 'Paste a game or a link here, or drop a file') : L('把棋谱或者链接粘到这搭', 'Paste a game or a link here')}</span>
        <textarea ref={area} value={text} spellcheck={false} placeholder={L('规矩：五方\n1. c3   2. b2\n3. c4   4. d4xc3', 'Rules: Little Five\n1. c3   2. b2\n3. c4   4. d4xc3')} onInput={(e) => (isArchive(e.currentTarget.value) ? bring(e.currentTarget.value) : (draft.value = e.currentTarget.value))} />
      </label>
      <div class="verdict" role="status">
        {!got && canFile && (
          <div class="pick" style={{ '--cols': canPaste() ? 2 : 1 }}>
            {canPaste() && <Cell onClick={paste}>{L('粘上来', 'Paste')}</Cell>}
            <Cell onClick={() => file.current!.click()}>{L('打开文件', 'Open a file')}</Cell>
            <input ref={file} type="file" accept=".txt,text/plain" hidden onChange={(e) => beginWith(e.currentTarget.files?.[0])} />
          </div>
        )}
        {wrong && (
          <div class="wrong">
            <p>{tr(wrong.text)}</p>
            {wrong.line > 0 && <Cell onClick={point}>{L('指给我看', 'Show me')}</Cell>}
          </div>
        )}
        {game && (
          <>
            <div class="cell item found">
              <Picture g={game} />
              <span class="two">
                <b>{story({ ...game, foreign: !(one && mine.value) })}</b>
                <small>{facts(game)}</small>
              </span>
            </div>
            {one && <Switch label={L('谱上的“我”就是我', 'The “me” in it is me')} value={mine.value} onChange={(v) => (mine.value = v)} />}
          </>
        )}
      </div>
    </div>
  );
}

// ---- the player's own story ----

/** Counted the way it is done on a wall: five strokes make a 正. */
const Strokes = ({ n }: { n: number }) => (
  <span class="strokes" aria-hidden="true">
    {Array.from({ length: Math.ceil(Math.min(n, 50) / 5) }, (_, i) => (
      <Tallied key={i} n={Math.min(5, n - i * 5)} size={21} />
    ))}
  </span>
);

const OWN = 'own';
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

function Story() {
  const rows = Object.entries(tally.value).map(([key, [won, lost, drawn]]) => {
    const at = key.lastIndexOf('.');
    return { set: key.slice(0, at), level: +key.slice(at + 1) as Level, won, lost, drawn };
  });
  const won = sum(rows.map((r) => r.won));
  const all = won + sum(rows.map((r) => r.lost + r.drawn));
  if (!all)
    return (
      <Words big={L('还没跟机器交过手', 'No games against the computer yet')}>{L('跟机器下完一盘，输赢就记在这里。碎娃好说话，先拿他练练手。', 'Finish one and it is counted here. The Kid is easy going, and a good place to begin.')}</Words>
    );

  const setName = (id: string) => ruleName(id === OWN ? null : id);
  const { now, best } = streak.value;
  const top = rows.filter((r) => r.won).sort((a, b) => b.level - a.level || b.won - a.won)[0];
  const alone = records.value.filter((r) => meIn(r) !== null && r.result.winner === meIn(r) && !r.hints && !r.undos && r.setup.seats.some((s) => s.kind === 'ai')).length;
  const lines = [
    top && L(`你赢过的人里，${tr(LEVELS[top.level].name)}最硬，下的是${setName(top.set)}。`, `The strongest you have beaten is the ${tr(LEVELS[top.level].name)}, at ${setName(top.set)}.`),
    now >= 3 && L(`眼下连赢 ${now} 盘。在新疆，连赢三盘叫一梭，才算真赢。`, `${now} wins in a row right now. In Xinjiang it takes three to win at all.`),
    now === 2 && L('眼下连赢两盘。', 'Two wins in a row right now.'),
    now <= -3 && L(`连输 ${-now} 盘了。新疆人打趣这样的人，叫半步子。`, `${-now} losses in a row. In Xinjiang they would call you a half-stepper, kindly enough.`),
    best >= 3 && best > now && L(`最长连赢过 ${best} 盘。`, `Your longest run was ${best} wins.`),
    alone > 0 && L(`本子里有 ${alone} 盘，是没悔棋、也没叫人支招赢下来的。`, alone === 1 ? 'One win in this book came without a hint or a move taken back.' : `${alone} wins in this book came without a hint or a move taken back.`),
  ].filter(Boolean);
  const big = !won ? L(`下了 ${all} 盘，还没赢过`, `No wins in ${all} ${all === 1 ? 'game' : 'games'} yet`) : won === all ? L(all === 1 ? '头一盘就赢了' : `${all} 盘全赢了`, all === 1 ? 'One game, one win' : `Won all ${all}`) : L(`${all} 盘里赢了 ${won} 盘`, `${won} won out of ${all}`);
  return (
    <>
      <Words big={big}>{lines.join(L('', ' '))}</Words>
      {[...PRESETS.map((p) => p.id), OWN].map((id) => {
        const mine = rows.filter((r) => r.set === id).sort((a, b) => b.level - a.level);
        return (
          mine.length > 0 && (
            <Group key={id} title={setName(id)} class="beaten">
              {mine.map((r) => (
                <div key={r.level} class="row">
                  <b>{tr(LEVELS[r.level].name)}</b>
                  <Strokes n={r.won} />
                  <small>{[r.won && L(`赢 ${r.won}`, `${r.won} won`), r.lost && L(`输 ${r.lost}`, `${r.lost} lost`), r.drawn && L(`和 ${r.drawn}`, `${r.drawn} drawn`)].filter(Boolean).map((s) => <span key={s}>{s}</span>)}</small>
                </div>
              ))}
            </Group>
          )
        );
      })}
    </>
  );
}
