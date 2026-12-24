import { describeRule, type Section } from '../../src/content/rules';
import { tr } from '../../src/i18n';
import { closeUp } from '../../src/ui/board';
import { Drawing, around, pebble } from '../board';
import { Onward, Opening, Printed, Seal, Shell } from '../parts';
import { SMALL } from '../sheet';
import { Photo, play, say, t, to, type ShotName } from '../site';

/** The photographs of each part of the rules, taken in the courtyard. */
const SHOTS: Partial<Record<Section['id'], (keyof ReturnType<typeof t>['how']['shots'])[]>> = {
  place: ['place', 'dead'],
  form: ['double'],
  take: ['loose'],
  press: ['press'],
  move: ['move', 'open'],
  end: ['end', 'stuck'],
};

export function How() {
  const { how, pages, play: start, resume } = t();
  const [goal, ...parts] = describeRule(SMALL.engine);
  return (
    <Shell title={how.title} about={how.about} open>
      <Opening name="brick" alt={how.picture} title={pages.how}>
        <p class="d">{tr(goal.lines[0])}</p>
        <p>{how.lead}</p>
      </Opening>
      <div class="chapters wrap">
        <section class="chapter">
          <Shot name="board" picture={how.kit.picture} title={how.kit.title} />
          <div class="text">
            {how.kit.lines.map((l, i) => (
              <p class={i ? undefined : 'd'}>{say(l)}</p>
            ))}
          </div>
        </section>
        {parts.map((s) => {
          const [first, second] = SHOTS[s.id] ?? [];
          return (
            <section class="chapter" id={s.id}>
              {first && <Shot name={first} {...how.shots[first]} title={tr(s.title)} />}
              <div class="text">
                <p class="d">{tr(s.lines[0])}</p>
                {s.shapes && <Shapes section={s} />}
                {s.lines.slice(1).map((l) => (
                  <p>{tr(l)}</p>
                ))}
              </div>
              {second && <Shot name={second} {...how.shots[second]} />}
            </section>
          );
        })}
      </div>
      <Printed name="board" words={how.sheet} />
      <section class="now wrap">
        <div>
          <h2>{how.learn.title}</h2>
          <p>{how.learn.text}</p>
          <p class="more">
            <Onward href={play('learn')}>{how.learn.link}</Onward>
          </p>
        </div>
        <Seal href={play()} data-play data-resume={resume}>
          {start}
        </Seal>
        <div>
          <p>{how.other}</p>
          <p class="more">
            <Onward href={to('rules/')}>{pages.rules}</Onward>
          </p>
        </div>
      </section>
    </Shell>
  );
}

function Shot({ name, picture, text, title }: { name: string; picture: string; text?: string; title?: string }) {
  return (
    <figure class={title ? 'shot first' : 'shot'}>
      <Photo name={`yard-${name}` as ShotName} alt={picture} sizes="(min-width: 900px) min(52vw, 900px), 100vw" />
      {title && (
        <h2 class="slip">
          <span>{title}</span>
        </h2>
      )}
      {text && <figcaption>{text}</figcaption>}
    </figure>
  );
}

/** The shapes that count, each on a rubbing of its own. */
export function Shapes({ section, rule = SMALL.engine }: { section: Section; rule?: typeof SMALL.engine }) {
  return (
    <ul class="shapes">
      {section.shapes!.map(({ name, how, cells, last, gain }) => {
        const { rule: part, at, cut } = closeUp(rule, cells);
        return (
          <li>
            <span class="plaque">
              <Drawing rule={part} cut={cut}>
                <path class="tie" d={around(cells.map(at), part.cols)} />
                {cells.map((p) => (
                  <path class={p === last ? 'last' : undefined} d={pebble(at(p) % part.cols, Math.floor(at(p) / part.cols), p)} />
                ))}
              </Drawing>
            </span>
            <b class="d">{tr(name)}</b>
            <span class="worth">{t().how.worth[gain - 1]}</span>
            <small>{tr(how)}</small>
          </li>
        );
      })}
    </ul>
  );
}
