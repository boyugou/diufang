import { signal } from '@preact/signals';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { capital, spelled } from '../content/say';
import type { Level } from '../engine/ai';
import type { Side } from '../engine/engine';
import { presetById } from '../engine/rules';
import { challenge, friend } from '../game/friend';
import { brisk, choice, settings, tally, type Choice, type Speed } from '../game/store';
import { lay, leaveMatch, match, setupFrom, startMatch, still, table } from '../game/world';
import { L, tr } from '../i18n';
import { useView } from './app';
import { MiniBoard } from './board';
import { useEscape } from './keys';
import { Cell, Field, Group, IconCell, Item, Panel, Pick, Seal } from './kit';
import { Newcomer } from './newcomer';
import { RuleList } from './own';
import { back, go } from './route';
import { Scenery } from './scenery';
import { LEVELS, levelOptions, PIECES, presetText, ruleName, size, SPEEDS } from './words';

const set = (c: Partial<Choice>) => (choice.value = { ...choice.value, ...c });
const listing = signal(false);

const Levels = ({ label, value, onPick }: { label: string; value: Level; onPick: (l: Level) => void }) => (
  <Pick label={label} cols={3} value={value} onPick={onPick} options={levelOptions.map((l) => ({ value: l, label: tr(LEVELS[l].name) }))} />
);

/** Who sits where, for two at this screen. Whoever writes nothing goes by the stones that stand there instead. */
function Names() {
  const box = useRef<HTMLDivElement>(null);
  const { names } = choice.value;
  const swap = () => set({ names: [names[1], names[0]] });
  const name = (side: Side, onEnter: () => void) => (
    <Field
      label={side ? L('后手', 'Second player') : L('先手', 'First player')}
      placeholder={capital(tr(PIECES[settings.value.pieces][side]))}
      maxLength={16}
      value={names[side]}
      onChange={(v) => set({ names: side ? [names[0], v] : [v, names[1]] })}
      onEnter={onEnter}
    />
  );
  const inputs = () => box.current!.querySelectorAll('input');
  return (
    <Group title={L('名字', 'Names')}>
      <div class="names" ref={box}>
        {name(0, () => inputs()[1].focus())}
        <IconCell icon="swap" label={L('换个先后', 'Swap who begins')} onClick={swap} />
        {name(1, () => inputs()[1].blur())}
      </div>
      <p class="about">{L('不写也行。写了名字，棋谱里就记着各人的输赢。', 'You can leave them empty. With names, the game book keeps score for each of you.')}</p>
    </Group>
  );
}

export function SetupPage() {
  useView('game');
  const c = choice.value;
  const rule = presetById(c.ruleId)?.engine ?? c.own;
  // Before the page can be pressed, or it would throw away the game that was just started.
  useLayoutEffect(() => {
    listing.value = false;
    // A game with a friend lies there until there is another one, and the clock goes on.
    if (friend.value?.playing && match.value?.far === friend.value) return;
    leaveMatch();
    table.hands.value = 'none';
  }, []);
  useEffect(() => {
    if (match.value) return;
    lay(rule, 1.1);
    table.open(rule, { seconds: 0.5 });
  }, [rule]);
  useEscape(() => (listing.value = false), listing.value);
  // The list opens below the edge of a small screen. When it closes the page is much shorter, and what was chosen would be left above.
  const rules = useRef<HTMLElement>(null);
  const opened = useRef(false);
  useLayoutEffect(() => {
    if (listing.value) rules.current!.scrollIntoView({ block: 'start', behavior: still() ? 'auto' : 'smooth' });
    else if (opened.current) rules.current!.scrollIntoView({ block: 'nearest' });
    opened.current = listing.value;
  }, [listing.value]);
  // Without the list the page is so much shorter that what was chosen would lie half above its upper edge.
  const wasListing = useRef(false);
  useLayoutEffect(() => {
    if (wasListing.current && !listing.value) rules.current!.scrollIntoView({ block: 'nearest' });
    wasListing.current = listing.value;
  }, [listing.value]);
  const won = tally.value[`${c.ruleId}.${c.level}`];
  const far = c.opponent === 'friend';
  const here = far && friend.value?.here.value && friend.value;
  const outdated = here && !here.canPlay(rule);
  const minutes = spelled(brisk(rule));
  return (
    <Panel
      title={L('开局', 'New game')}
      class="fork"
      onClose={back}
      data-inset="right"
      foot={
        <>
          <Seal
            disabled={outdated}
            onClick={() => {
              if (far) return challenge();
              startMatch(setupFrom());
              go('game', undefined, true);
            }}
          >
            {!far ? (c.opponent === 'watch' ? L('看吧', 'Watch') : L('下吧', 'Start')) : here ? L('跟{who}下', 'Play {who}', { who: here.who }) : L('请人', 'Invite')}
          </Seal>
          {far && !here && <Cell onClick={() => go('online', 'take')}>{L('有人请我', 'I was invited')}</Cell>}
        </>
      }
    >
      <Newcomer />
      <Group title={L('跟谁下', 'Opponent')}>
        <Pick
          label={L('跟谁下', 'Opponent')}
          cols={2}
          value={c.opponent}
          onPick={(opponent) => set({ opponent })}
          options={[
            { value: 'ai', label: L('跟机器', 'Computer') },
            { value: 'human', label: L('两个人', 'Two players') },
            { value: 'friend', label: L('远处的人', 'A friend far away') },
            { value: 'watch', label: L('看棋', 'Watch') },
          ]}
        />
      </Group>
      {c.opponent === 'ai' && (
        <Group title={L('本事', 'Strength')}>
          <Levels label={L('本事', 'Strength')} value={c.level} onPick={(level) => set({ level })} />
          <p class="about">
            {tr(LEVELS[c.level].about)}
              {won && <em> {L('你赢过 {won} 盘，输过 {lost} 盘。', 'You have won {won} and lost {lost}.', { won: won[0], lost: won[1] })}</em>}
          </p>
        </Group>
      )}
      {c.opponent === 'human' && <Names />}
      {c.opponent === 'watch' && (
        <>
          <Group title={L('先手的本事', 'First player')}>
            <Levels label={L('先手的本事', 'First player')} value={c.watch[0]} onPick={(level) => set({ watch: [level, c.watch[1]] })} />
          </Group>
          <Group title={L('后手的本事', 'Second player')}>
            <Levels label={L('后手的本事', 'Second player')} value={c.watch[1]} onPick={(level) => set({ watch: [c.watch[0], level] })} />
          </Group>
          <Group title={L('快慢', 'Pace')}>
            <Pick label={L('快慢', 'Pace')} value={c.speed} onPick={(speed) => set({ speed })} options={(Object.keys(SPEEDS) as Speed[]).map((s) => ({ value: s, label: tr(SPEEDS[s]) }))} />
          </Group>
        </>
      )}
      <Group title={L('规矩', 'Rules')} box={rules}>
        <Item
          image={<MiniBoard rule={rule} />}
          title={ruleName(c.ruleId)}
          sub={presetById(c.ruleId) ? presetText(presetById(c.ruleId)!, 'tag') : size(rule)}
          end={listing.value ? L('收起', 'Close') : L('换一套', 'Change')}
          aria-expanded={listing.value}
          onClick={() => (listing.value = !listing.value)}
        />
        {listing.value && (
          <RuleList
            now={c.ruleId}
            onPick={(ruleId) => {
              set({ ruleId });
              listing.value = false;
            }}
          />
        )}
        {outdated && <p class="about">{L('{who}那边的丢方是旧版，没有这么大的盘。那边更新了，你再重新请。', '{Who} has an older Diufang without boards of this size. Invite {who} again once it is updated.', { who: here.who })}</p>}
      </Group>
      {(c.opponent === 'ai' || c.opponent === 'friend') && (
        <Group title={L('谁先丢', 'Who begins')}>
          <Pick
            label={L('谁先丢', 'Who begins')}
            value={c.first}
            onPick={(first) => set({ first })}
            options={[
              { value: 'me', label: L('我先', 'Me') },
              { value: 'them', label: L('他先', 'Them') },
              { value: 'lot', label: L('猜先', 'Random') },
            ]}
          />
        </Group>
      )}
      {c.opponent !== 'watch' && (
        <Group title={L('计时', 'Clock')}>
          <Pick
            label={L('计时', 'Clock')}
            value={c.clock}
            onPick={(clock) => set({ clock })}
            options={[
              { value: 'none', label: L('不计时', 'None') },
              { value: 'quick', label: L('{n}分钟', '{n} minutes', { n: { ...minutes, en: String(minutes.n) } }) },
              { value: 'match', label: L('千阳赛制', 'Tournament') },
            ]}
          />
          {c.clock === 'quick' && <p class="about">{L('一人{n}分钟，下完一盘。谁的先用完，谁输。', '{N} minutes a side for the whole game. Whoever runs out first loses.', { n: minutes })}</p>}
          {c.clock === 'match' && <p class="about">{L('一人三十分钟，用完了数子，剩子多的赢。一步一分钟；超了算输，这一条是我们添的。', 'As at the tournaments of Qianyang: thirty minutes a side, and when they are up, whoever has more stones left wins. One minute a move. That a move over the minute loses is our own addition.')}</p>}
        </Group>
      )}
      <Scenery />
    </Panel>
  );
}
