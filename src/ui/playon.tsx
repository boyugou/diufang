import { useState } from 'preact/hooks';
import type { Level } from '../engine/ai';
import type { Side } from '../engine/engine';
import { settings, type Seat, type Setup } from '../game/store';
import { L, tr } from '../i18n';
import { Pick, Pop, Seal } from './kit';
import './playon.css';
import { portrait } from './portrait';
import { LEVELS, levelOptions } from './words';

/** Asks who plays which side, before a game goes on from what lies on the board. 2 is for two people. */
export function PlayOn({ title, note, names, onStart, onAway, ...usual }: { title: string; note?: string | null; names: [string, string]; me: Side | 2; level: Level; onStart: (seats: Setup['seats'], level: Level) => void; onAway: () => void }) {
  const [me, setMe] = useState(usual.me);
  const [level, setLevel] = useState(usual.level);
  const seat = (s: Side) => ({
    value: s,
    label: (
      <span class="seat">
        <img src={portrait(settings.value.pieces, s)} alt="" />
        <span>{names[s]}</span>
      </span>
    ),
  });
  const seats = [0, 1].map((s): Seat => (me === 2 || me === s ? { kind: 'human' } : { kind: 'ai', level })) as Setup['seats'];
  return (
    <Pop class="form play-on" onAway={onAway}>
      <p>
        <b>{title}</b>
        {note && <small>{note}</small>}
      </p>
      <Pick
        class="sides"
        label={L('你下哪家', 'Your side')}
        value={me}
        onPick={setMe}
        options={[seat(0), seat(1), { value: 2, label: L('两个人', 'Two players') }]}
      />
      {me !== 2 && <Pick label={L('本事', 'Strength')} cols={3} value={level} onPick={setLevel} options={levelOptions.map((l) => ({ value: l, label: tr(LEVELS[l].name) }))} />}
      <Seal onClick={() => onStart(seats, level)}>{L('下吧', 'Start')}</Seal>
    </Pop>
  );
}
