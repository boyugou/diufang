import { BEGIN, CALLED, DIG, EVENING, LEAD, MISSING, recorded, VOICES } from '../../src/content/tradition';
import { lang, tr } from '../../src/i18n';
import { Shaanxi } from '../map';
import { Now, Onward, Opening, Quote, Seal, Shell, Slip } from '../parts';
import { Photo, play, say, t, to } from '../site';

/**
 * The figures of a year stand out, whatever a language writes around them; a dash from one year to the next is one of
 * them. Being so large they may need two lines, and not every browser ends one at a dash by itself, or before a long word.
 */
const large = (when: string) => when.split(/(\d+(?:–\d+)?)/).map((part, i) => (i % 2 ? <b class="year">{part.replace('–', '–\u200b')}</b> : part.replace(/^-\u2060?(?=\p{L}{4})/u, '-\u200b')));

/** What is written about the game, down through the years, what those say who play it, and what nobody has found yet. */
export function Story() {
  const { story, pages } = t();
  const { voices, evening, missing, now } = story;
  return (
    <Shell title={story.title} about={story.about} open>
      <Opening name="snow" alt={story.picture} title={pages.story}>
        <p class="d loud">{tr(BEGIN)}</p>
        <p>{tr(LEAD)}</p>
      </Opening>
      <section class="dig wrap">
        <div class="lead">
          <h2 class="big">{tr(DIG.title)}</h2>
          <div>
            <p>{tr(DIG.lead)}</p>
            <Onward href={play('story')}>{story.ground}</Onward>
          </div>
        </div>
        <div>
          <ol class="years">
            {DIG.layers.map(({ when, where, text, from }, i) => (
              <li>
                <h3>
                  <span style={{ opacity: +(1 - i * 0.06).toFixed(2) }}>{large(tr(when))}</span> <span>{tr(where)}</span>
                </h3>
                <div>
                  <p>{say(tr(text))}</p>
                  <small>{say(tr(from))}</small>
                </div>
              </li>
            ))}
          </ol>
          <h3 class="then">{tr(DIG.then)}</h3>
          <ol class="legends">
            {DIG.legends.map(({ when, where, text, from }) => (
              <li>
                <h4>
                  <span>{tr(when)}</span> <span>{tr(where)}</span>
                </h4>
                <p>{say(tr(text))}</p>
                <small>{say(tr(from))}</small>
              </li>
            ))}
          </ol>
          <p>{say(tr(DIG.rest))}</p>
          <p class="d bottom">{tr(DIG.end)}</p>
        </div>
      </section>
      <section class="lands wrap">
        <div class="lead">
          <h2 class="big">{tr(CALLED.title)}</h2>
          <div>
            <p>{tr(CALLED.lead)}</p>
            <p>{tr(CALLED.reach)}</p>
          </div>
        </div>
        <figure>
          <div class="plaque">
            <Shaanxi />
          </div>
          <figcaption>{tr(CALLED.map)}</figcaption>
        </figure>
        <div class="called">
          {CALLED.lands.map(({ land, names }) => (
            <section>
              <h3>{tr(land)}</h3>
              <ul>
                {names.map(({ name, sound, where }) => {
                  const [written, tag] = recorded(name);
                  return (
                    <li>
                      <b class="d" lang={tag}>
                        {written}
                      </b>
                      <span>
                        {lang.value !== 'zh' && <i>{sound}</i>} {tr(where)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </section>
      <section class="black voices">
        <div class="wrap">
          <div class="lead">
            <h2 class="big">{voices.title}</h2>
            <p>{voices.lead}</p>
          </div>
          <div class="quotes">
            {VOICES.map(({ title, quotes }) => [title, quotes.filter((q) => !q.more).map((q) => <Quote text={tr(q.text)} from={tr(q.from)} />)] as const).map(([title, [first, ...others]]) => (
              <section>
                <div>
                  <Slip>{tr(title)}</Slip>
                  {first}
                </div>
                {others}
              </section>
            ))}
          </div>
        </div>
      </section>
      <section class="evening">
        <Photo name="evening-wide" tall="evening-tall" alt={evening.picture} sizes="100vw" />
        <div class="plaque quotes">
          <Quote text={tr(EVENING.text)} from={tr(EVENING.from)} />
        </div>
      </section>
      <section class="points wrap">
        <div class="lead">
          <h2 class="big">{missing.title}</h2>
          <p>{missing.lead}</p>
        </div>
        <ul class="ledger">
          {MISSING.map(({ what, text }) => (
            <li>
              <h3>{tr(what)}</h3>
              <p>{say(tr(text))}</p>
            </li>
          ))}
        </ul>
        <p class="note">{say(missing.all)}</p>
      </section>
      <Now seal={now.link} title={now.title}>
        <div>
          <h2>{now.title}</h2>
          <p>{now.text}</p>
        </div>
        <Seal href={to('yours/')}>{now.link}</Seal>
        <div>
          <p class="more">
            <Onward href={to('rules/')}>{now.rules}</Onward>
          </p>
        </div>
      </Now>
    </Shell>
  );
}
