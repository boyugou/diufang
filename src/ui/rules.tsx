import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { familiar, isOwn } from '../content/own';
import { LORE } from '../content/lore';
import { describeRule, type Section } from '../content/rules';
import { capital } from '../content/say';
import { presetById, readRule, type RuleSpec } from '../engine/rules';
import { choice, saved, type Setup } from '../game/store';
import { match, stage, takeBoard } from '../game/world';
import { joint, L, tr } from '../i18n';
import { useView } from './app';
import { ShapeBoard } from './board';
import { Chapter, Chapters, useReading } from './book';
import { useEscape } from './keys';
import { Cell, IconCell, Item, Scroll, Seal, together } from './kit';
import { adopt, edit, Editor, equal, RuleList } from './own';
import { about, back, go, later, up } from './route';
import './rules.css';
import { hush, show, showing } from './show';
import { Tell } from './tell';
import { presetText, ruleName, size } from './words';

type Part = Section['id'] | 'story';

/** The page that was here before stays for a moment, and may still want the board. */
const ARRIVE = 330;

/** Opens the rules that a game goes by. House rules come along: they need not be those of the player. */
export function consult({ ruleId, rule }: Pick<Setup, 'ruleId' | 'rule'>) {
  go('rules', ruleId ?? 'own', false, ruleId ? undefined : rule);
}

export function RulesPage({ id }: { id?: string }) {
  const [before] = useState(match.value);
  const [theirs] = useState(() => readRule(about()) ?? null);
  const [board, setBoard] = useState<'wait' | 'ours' | 'theirs'>('wait');
  const claim = () => {
    if (board !== 'wait') return board === 'ours';
    const ours = takeBoard();
    if (ours) stage.loud = 0.55;
    setBoard(ours ? 'ours' : 'theirs');
    return ours;
  };
  useEffect(() => {
    // A game that is over stays on the ground until something is asked to be shown there.
    const over = before && !before.idle && before.result.value;
    const stay = over ? null : later('rules', claim, ARRIVE);
    return () => {
      stay?.();
      hush();
    };
  }, []);

  const [ownThen] = useState(choice.value.own);
  // An address may name a set that this copy does not know, or the player's own when there is none.
  const none = !!id && id !== 'edit' && !presetById(id) && (id !== 'own' || (!theirs && !isOwn(choice.value.own)));
  useEffect(() => void (none && go('rules', undefined, true)), [none]);
  const which = (none ? null : id) ?? choice.value.ruleId;
  const preset = presetById(which);
  if (id === 'edit') return <Editor ours={board === 'ours'} />;
  // The house rules of a game, unless the player has set down others since.
  const rule = preset?.engine ?? ((choice.value.own === ownThen && theirs) || choice.value.own);
  // The game that waits for its next move, if there is one.
  const waiting = before && !before.idle && !before.result.value ? before.setup : saved.value?.actions.length || saved.value?.start ? saved.value.setup : null;
  return (
    <Reader
      key={which}
      id={preset ? preset.id : 'own'}
      rule={rule}
      playing={!!waiting && equal(waiting.rule, rule)}
      ours={board === 'ours'}
      claim={board === 'theirs' ? null : claim}
    />
  );
}

function Reader({ id, rule, playing, ours, claim }: { id: string; rule: RuleSpec; playing: boolean; ours: boolean; claim: (() => boolean) | null }) {
  useView('game');
  const [listing, setListing] = useState(false);
  useEscape(back);
  useEscape(() => setListing(false), listing);
  const mine = equal(rule, choice.value.own);
  const { at, jump, page } = useReading<Part>('goal');
  const sections = useMemo(() => describeRule(rule), [rule]);
  const preset = presetById(id);

  // Whatever is being read is acted out, once the eye has come to rest on it.
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current || !ours || listing || at === 'story') return void (asked.current = false);
    return later('rules', () => void show(rule, at), 380);
  }, [ours, listing, at, rule]);
  const play =
    claim &&
    ((chapter: Section['id'], one?: number) => {
      // Asking is also what gets the board after a game; the tour must not follow on its heels.
      asked.current = !ours;
      if (claim()) void show(rule, chapter, one);
    });

  const parts: [Part, string][] = [
    ['place', L('丢子', 'Place')],
    ['form', L('成形', 'Shapes')],
    ['take', L('掐子', 'Pinch')],
    ['press', L('逼子', 'Exchange')],
    ['move', L('走子', 'Move')],
    ['end', L('输赢', 'End')],
    ['story', L('来历', 'Story')],
  ];
  return (
    <section class="panel plaque rules read" aria-label={L('规矩', 'Rules')} data-inset="right">
      <header>
        <h1>
          <Item
            title={ruleName(id)}
            sub={preset ? presetText(preset, 'tag') : size(rule)}
            end={listing ? L('收起', 'Close') : L('换一套', 'Change')}
            aria-expanded={listing}
            onClick={() => setListing(!listing)}
          />
        </h1>
        <IconCell icon="close" label={L('关上', 'Close')} onClick={back} />
      </header>
      {listing ? (
        <div class="scroll" key="list" ref={(box) => box?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'center' })}>
          <RuleList now={id} onPick={(next) => (next === id ? setListing(false) : go('rules', next, true))} />
        </div>
      ) : (
        <>
          <Chapters parts={parts} at={at} onJump={jump} />
          <Scroll class="book" key="text" {...page} tabIndex={0} role="region" aria-label={ruleName(id)}>
            <div class="lead" data-part="goal">
              <p>{tr(sections[0].lines[0])}</p>
              <small>{preset ? presetText(preset, 'brief') : mine ? L('这一套是你自己定的。', 'You made this set yourself.') : L('那一盘照这套规矩下。', 'That game goes by these rules.')}</small>
            </div>
            {sections.slice(1).map((s) => (
              <Chapter
                key={s.id}
                part={s.id}
                title={tr(s.title)}
                aside={play && <IconCell class="replay" icon="play" size={16} label={L('在地上演一遍', 'Show it on the ground')} onClick={() => play(s.id)} />}
              >
                <p>{tr(s.lines[0])}</p>
                {s.shapes && <Shapes rule={rule} section={s} onPlay={play && ((i) => play('form', i))} />}
                {s.lines.slice(1).map((l) => (
                  <p key={l.en}>{tr(l)}</p>
                ))}
              </Chapter>
            ))}
            <Story id={id} rule={rule} mine={mine} />
          </Scroll>
          <footer>
            {playing ? (
              <Seal onClick={() => up('game')}>{L('接着下', 'Back to the game')}</Seal>
            ) : (
              <Seal
                onClick={() => {
                  if (preset || mine) choice.value = { ...choice.value, ruleId: id };
                  else adopt(rule);
                  go('setup');
                }}
              >
                {L('就下这一套', 'Play this set')}
              </Seal>
            )}
            <Cell onClick={() => edit(rule)}>{id === 'own' && mine ? L('接着改', 'Change it') : L('改一改', 'Make it your own')}</Cell>
          </footer>
        </>
      )}
    </section>
  );
}

/** Every shape that scores. The one on the board is the one the ink left white. */
function Shapes({ rule, section, onPlay }: { rule: RuleSpec; section: Section; onPlay?: ((i: number) => void) | null }) {
  const shapes = section.shapes!;
  const [asked, setAsked] = useState(0);
  const live = showing.value?.chapter === 'form' ? showing.value.i : null;
  useEffect(() => {
    if (live !== null) setAsked(live);
  }, [live]);
  const n = shapes.length;
  const cols = n <= 4 ? n : n % 4 && n % 4 < 3 && n < 10 ? 3 : 4;
  return (
    <div class="shapes">
      <div class="pick" data-tight={cols > 3 || undefined} style={{ '--cols': cols, '--long': together(shapes.map((s) => tr(s.name))) }}>
        {shapes.map((s, i) => (
          <Cell
            key={i}
            aria-pressed={i === asked}
            onClick={() => {
              setAsked(i);
              onPlay?.(i);
            }}
          >
            <ShapeBoard rule={rule} size={58} points={s.cells} />
            <b>{capital(tr(s.name))}</b>
            <small>{L('掐{n}子', 'takes {n}', { n: s.gain })}</small>
          </Cell>
        ))}
      </div>
      <p class="about">{tr(shapes[Math.min(asked, n - 1)].how)}</p>
    </div>
  );
}

/** Where a set comes from, and which of its details are on record. */
function Story({ id, rule, mine }: { id: string; rule: RuleSpec; mine: boolean }) {
  const lore = LORE[id];
  if (!lore)
    return (
      <Chapter part="story" title={L('来历', 'Where it comes from')}>
        <p>{mine ? L('这套规矩是你自己定的，书上查不着。', 'These rules are your own. You will not find them in any book.') : L('这是下那一盘的人自己定的，书上查不着。', 'Whoever played that game made these rules. You will not find them in any book.')}</p>
        <p>{tr(familiar(rule))}</p>
        {mine && <Tell>{L('你们那搭就是这么下的？', 'Is this how it is played where you come from?')}</Tell>}
      </Chapter>
    );
  const notes = (recorded: boolean) => lore.notes.filter((n) => n.recorded === recorded);
  const list = (title: string, recorded: boolean) =>
    notes(recorded).length > 0 && (
      <div class="notes" data-recorded={recorded || undefined}>
        <h3>{title}</h3>
        <ul>
          {notes(recorded).map((n) => (
            <li key={n.text.en}>{tr(n.text)}</li>
          ))}
        </ul>
      </div>
    );
  return (
    <Chapter part="story" title={L('来历', 'Where it comes from')}>
      {lore.story.map((s) => (
        <p key={s.en}>{tr(s)}</p>
      ))}
      {list(L('有记载的', 'On record'), true)}
      {list(L('我们定的', 'Our own choices'), false)}
      <div class="notes sources">
        <h3>{L('出处', 'Sources')}</h3>
        <ul>
          {lore.sources.map((s) => (
            <li key={s.url}>
              <a href={s.url} target="_blank" rel="noopener noreferrer">
                {tr(s.title)}
              </a>
            </li>
          ))}
        </ul>
      </div>
      <Tell>{L('你们那搭下得不一样？', 'Is it played differently where you come from?')}</Tell>
      <p class="leads">
        {L('这棋是谁想出来的，有多少年了？', 'Who thought of the game, and how long ago?')}
        {joint('', ' ')}
        <a
          href="#/story"
          onClick={(e) => {
            e.preventDefault();
            go('story');
          }}
        >
          {L('往下挖', 'Digging down')}
        </a>
      </p>
    </Chapter>
  );
}
