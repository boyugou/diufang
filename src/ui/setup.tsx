import { signal } from '@preact/signals';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { presetById } from '../engine/rules';
import { challenge, friend } from '../game/friend';
import { change, choice, settings, tally, type Choice } from '../game/store';
import { follow, lay, leaveMatch, match, setupFrom, stage, startMatch, still, table } from '../game/world';
import { L, tr } from '../i18n';
import type { PieceId, SceneId } from '../scene/types';
import { useView } from './app';
import { MiniBoard } from './board';
import { useEscape } from './keys';
import { Cell, Group, Item, Panel, Pick, Seal, Switch } from './kit';
import { Newcomer } from './newcomer';
import { RuleList } from './own';
import { portrait } from './portrait';
import { back, go } from './route';
import { LEVELS, levelOptions, PIECES, ruleName, SCENES, size } from './words';

const set = (c: Partial<Choice>) => (choice.value = { ...choice.value, ...c });
const listing = signal(false);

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
  // The list opens below the edge of a small screen.
  const rules = useRef<HTMLElement>(null);
  useEffect(() => {
    if (listing.value) rules.current!.scrollIntoView({ block: 'start', behavior: still() ? 'auto' : 'smooth' });
  }, [listing.value]);
  const won = tally.value[`${c.ruleId}.${c.level}`];
  const far = c.opponent === 'friend';
  const here = far && friend.value?.here.value && friend.value.called;
  return (
    <Panel
      title={L('开局', 'New game')}
      class="fork"
      onClose={back}
      data-inset="right"
      foot={
        <>
          <Seal
            onClick={() => {
              if (far) return challenge();
              startMatch(setupFrom());
              go('game', undefined, true);
            }}
          >
            {!far ? (c.opponent === 'watch' ? L('看吧', 'Watch') : L('下吧', 'Start')) : here ? L(`跟${here}下`, `Play ${here}`) : L('请人', 'Invite')}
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
      {(c.opponent === 'ai' || c.opponent === 'watch') && (
        <Group title={L('本事', 'Strength')}>
          <Pick label={L('本事', 'Strength')} cols={3} value={c.level} onPick={(level) => set({ level })} options={levelOptions.map((l) => ({ value: l, label: tr(LEVELS[l].name) }))} />
          <p class="about">
            {tr(LEVELS[c.level].about)}
            {won && c.opponent === 'ai' && <em> {L(`你赢过 ${won[0]} 盘，输过 ${won[1]} 盘。`, `You have won ${won[0]} and lost ${won[1]}.`)}</em>}
          </p>
        </Group>
      )}
      <Group title={L('规矩', 'Rules')} box={rules}>
        <Item
          image={<MiniBoard rule={rule} />}
          title={ruleName(c.ruleId)}
          sub={presetById(c.ruleId) ? tr({ zh: presetById(c.ruleId)!.zh.tag, en: presetById(c.ruleId)!.en.tag }) : size(rule)}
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
              { value: 'quick', label: L('五分钟', '5 minutes') },
              { value: 'match', label: L('千阳赛制', 'Tournament') },
            ]}
          />
          {c.clock === 'quick' && <p class="about">{L('一人五分钟，下完一盘。谁的先用完，谁输。', 'Five minutes a side for the whole game. Whoever runs out first loses.')}</p>}
          {c.clock === 'match' && <p class="about">{L('一人三十分钟，用完了数子，剩子多的赢。一步一分钟；超了算输，这一条是我们添的。', 'As at the tournaments of Qianyang: thirty minutes a side, and when they are up, whoever has more stones left wins. One minute a move. That a move over the minute loses is our own addition.')}</p>}
        </Group>
      )}
      <Group title={L('在哪搭下', 'Where')}>
        <Pick
          label={L('在哪搭下', 'Where')}
          cols={5}
          class="tight"
          value={settings.value.scene}
          onPick={(scene) => {
            change({ scene, season: false });
            stage.setScene(scene);
          }}
          options={(Object.keys(SCENES) as SceneId[]).map((s) => ({ value: s, label: tr(SCENES[s]) }))}
        />
        <Switch
          label={L('跟着时令换', 'Follow the season')}
          hint={L('冬天在雪地，天黑了点灯', 'Snow in winter, a lamp after dark')}
          value={settings.value.season}
          onChange={(season) => {
            change({ season });
            follow();
          }}
        />
      </Group>
      <Group title={L('拿啥当子', 'Pieces')}>
        <Pick
          label={L('拿啥当子', 'Pieces')}
          cols={4}
          class="pieces"
          value={settings.value.pieces}
          onPick={(pieces) => {
            change({ pieces });
            stage.setPieces(pieces);
          }}
          options={(Object.keys(PIECES) as PieceId[]).map((p) => ({
            value: p,
            name: PIECES[p].map(tr).join(L('对', ' and ')),
            label: (
              <span class="pair">
                <img src={portrait(p, 0)} alt="" />
                <img src={portrait(p, 1)} alt="" />
              </span>
            ),
          }))}
        />
      </Group>
    </Panel>
  );
}
