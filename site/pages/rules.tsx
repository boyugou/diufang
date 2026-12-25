import type { ComponentChildren } from 'preact';
import { LORE } from '../../src/content/lore';
import { describeRule } from '../../src/content/rules';
import type { RuleSet } from '../../src/engine/rules';
import { tr } from '../../src/i18n';
import { least, Now, Onward, Opening, Seal, Shell, Slip, unbroken } from '../parts';
import { Photo, page, play, say, t, to, type ShotName } from '../site';
import { QUESTIONS, WAYS, questions, sorted, told, type WayId } from '../ways';
import { Shapes } from './how';

const link = (p: RuleSet) => to(`rules/${p.id}/`);

/** A photograph with the name on it, which leads to the page of the set. */
function Leaf({ way, sizes, children }: { way: RuleSet; sizes: string; children?: ComponentChildren }) {
  return (
    <a class="turn" href={link(way)} aria-labelledby={`to-${way.id}`}>
      <div class="shot">
        <Photo name={`set-${way.id}` as ShotName} alt={t().rules.pictures[way.id as WayId]} sizes={sizes} />
        <Slip on="b" id={`to-${way.id}`}>
          {told(way).name}
        </Slip>
      </div>
      {children}
    </a>
  );
}

/** All the ways of playing, one photograph each, and the questions that tell them apart. */
export function Rules() {
  const { rules, pages } = t();
  const { key, tell } = rules;
  // The last four are the smallest, a quarter of the row. Where words are long this has to wait for a window with room for them.
  const roomy = WAYS.slice(7).some((p) => least(told(p).name) > 6.1 || unbroken(told(p).tag) > 8.3);
  /** Four are shown large. In windows of no great width two of the others stand in a row, and then three. */
  const width = (i: number) => (i < 4 ? '(min-width: 900px) min(56vw, 840px)' : `(min-width: ${roomy ? 1321 : 1161}px) min(${i < 7 ? '32vw, 480px' : '24vw, 350px'}), (min-width: 900px) ${i < 8 ? '46vw' : '30vw'}`);
  return (
    <Shell title={rules.title} about={rules.about} open>
      <Opening name="slate" alt={rules.picture} title={pages.rules}>
        <p class="d">{rules.begin}</p>
        <p>{say(rules.lead)}</p>
      </Opening>
      <ul class={roomy ? 'ways roomy wrap' : 'ways wrap'}>
        {WAYS.map((p, i) => (
          <li>
            <Leaf way={p} sizes={`${width(i)}, (min-width: 600px) ${i ? '46vw' : '94vw'}, 100vw`}>
              <p class="tag">
                <b class="d">{told(p).tag}</b>
                <small>{rules.where[p.id as WayId]}</small>
              </p>
              <p>{told(p).brief}</p>
            </Leaf>
          </li>
        ))}
      </ul>
      <section class="black key" id="key">
        <div class="wrap">
          <div class="lead">
            <h2 class="big">{key.title}</h2>
            <p>{key.lead}</p>
          </div>
          <div class="questions">
            {questions.map((q) => (
              <section>
                <h3>{key.questions[q].ask}</h3>
                <dl>
                  {sorted(q).map(({ words, ways }) => (
                    <div>
                      <dt>{words}</dt>
                      <dd>
                        {ways.map((p) => (
                          <a href={link(p)}>{told(p).name}</a>
                        ))}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
            <section class="none">
              <h3>{key.none}</h3>
              <p>{tell.text}</p>
              <p class="more">
                <Onward href={to('yours/')}>{tell.link}</Onward>
              </p>
            </section>
          </div>
        </div>
      </section>
    </Shell>
  );
}

/** One way of playing: its board, what sets it apart, its story, every rule, and what is on record of it. */
export function Way({ id }: { id: WayId }) {
  const at = WAYS.findIndex((p) => p.id === id);
  const p = WAYS[at];
  const next = WAYS[(at + 1) % WAYS.length];
  const { name, tag, brief } = told(p);
  const { rules } = t();
  const { set, key, tell } = rules;
  const [goal, ...parts] = describeRule(p.engine);
  const { story, notes, sources } = LORE[id]!;
  const list = (recorded: boolean) => (
    <ul>
      {notes
        .filter((n) => n.recorded === recorded)
        .map((n) => (
          <li>{tr(n.text)}</li>
        ))}
    </ul>
  );
  const seal = <Seal href={play(`game/${id}`)}>{set.play}</Seal>;
  return (
    <Shell title={set.title.replace('{name}', name)} about={brief} open>
      <section class="black leaf">
        <div class="wrap">
          <figure>
            <Photo name={`set-${id}`} alt={rules.pictures[id]} sizes="(min-width: 900px) min(56vw, 900px), 100vw" soon />
          </figure>
          <h1>{name}</h1>
          <div>
            <p class="tag">
              <b class="d">{tag}</b>
              {!page().language.tag.startsWith('zh') && (
                <b class="d" lang="zh-CN">
                  {p.zh.name}
                </b>
              )}
            </p>
            <p>{brief}</p>
            <p class="where">{rules.where[id]}</p>
            {seal}
          </div>
        </div>
      </section>
      <section class="origin wrap">
        <div class="lead">
          <h2 class="big">{set.story}</h2>
          <div>
            {story.map((s) => (
              <p>{tr(s)}</p>
            ))}
          </div>
        </div>
        <div class="facts">
          <dl>
            {questions.map((q) => (
              <div>
                <dt>{key.questions[q].ask}</dt>
                <dd class="d">{QUESTIONS[q](p.engine)[1]}</dd>
              </div>
            ))}
          </dl>
          <p>
            <a href={to('rules/#key')}>{set.compare}</a>
          </p>
        </div>
      </section>
      <section class="book wrap">
        <div class="lead">
          <h2 class="big">{set.rules}</h2>
          <p class="d">{tr(goal.lines[0])}</p>
        </div>
        {parts.map((s) => (
          <section class={s.shapes && s.shapes.length > 2 ? 'wide' : undefined}>
            <Slip>{tr(s.title)}</Slip>
            <div>
              <p>{tr(s.lines[0])}</p>
              {s.shapes && <Shapes section={s} rule={p.engine} />}
              {s.lines.slice(1).map((l) => (
                <p>{tr(l)}</p>
              ))}
            </div>
          </section>
        ))}
      </section>
      <section class="record wrap">
        <p class="mind">{set.mind}</p>
        <div class="plaque">
          <h2>{set.recorded}</h2>
          {list(true)}
          <h3>{set.sources}</h3>
          <ul class="sources">
            {sources.map((s) => (
              <li>
                <a href={s.url}>{tr(s.title)}</a>
              </li>
            ))}
          </ul>
          <small>{say(set.words)}</small>
        </div>
        <div class="ours">
          <h2>{set.ours}</h2>
          {list(false)}
        </div>
      </section>
      <Now seal={set.play} title={tell.title}>
        <div>
          <h2>{tell.title}</h2>
          <p>{tell.text}</p>
          <p class="more">
            <Onward href={to('yours/')}>{tell.link}</Onward>
          </p>
        </div>
        {seal}
        <div>
          <Leaf way={next} sizes="(min-width: 900px) min(36vw, 560px), 100vw">
            <p class="tag">
              <b class="d">{set.next}</b>
              <small>{told(next).tag}</small>
            </p>
          </Leaf>
          <p class="more">
            <Onward href={to('rules/')}>{set.all}</Onward>
          </p>
        </div>
      </Now>
    </Shell>
  );
}
