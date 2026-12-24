import { Onward, Opening, Quote, Seal, Shell } from '../parts';
import { Photo, lead, say, t, there, to } from '../site';

/** The figures of a year stand out, whatever a language writes around them. */
const large = (when: string) => when.split(/(\d+)/).map((part, i) => (i % 2 ? <b>{part}</b> : part));

/** What is written about the game, down through the years, what those say who play it, and what nobody has found yet. */
export function Story() {
  const { story, pages } = t();
  const { dig, voices, evening, missing, now } = story;
  return (
    <Shell title={story.title} about={story.about} open>
      <Opening name="snow" alt={story.picture} title={pages.story}>
        <p class="d loud">{story.begin}</p>
        <p>{story.lead}</p>
      </Opening>
      <section class="dig wrap">
        <div class="lead">
          <h2 class="big">{dig.title}</h2>
          <p>{dig.lead}</p>
        </div>
        <div>
          <ol class="years">
            {dig.layers.map(({ when, where, text, from }, i) => (
              <li>
                <h3>
                  <span style={{ opacity: +(1 - i * 0.1).toFixed(2) }}>{large(when)}</span> <span>{where}</span>
                </h3>
                <div>
                  <p>{say(text)}</p>
                  <small>{say(from)}</small>
                </div>
              </li>
            ))}
          </ol>
          <h3 class="then">{dig.then}</h3>
          <ol class="legends">
            {dig.legends.map(({ when, where, text, from }) => (
              <li>
                <h4>
                  <span>{when}</span> <span>{where}</span>
                </h4>
                <p>{say(text)}</p>
                <small>{say(from)}</small>
              </li>
            ))}
          </ol>
          <p>{say(dig.rest)}</p>
          <p class="d bottom">{dig.end}</p>
        </div>
      </section>
      <section class="black voices">
        <div class="wrap">
          <div class="lead">
            <h2 class="big">{voices.title}</h2>
            <p>{voices.lead}</p>
          </div>
          <div class="quotes">
            {voices.groups.map(({ title, quotes: [first, ...others] }) => (
              <section>
                <div>
                  <h3 class="slip">
                    <span>{title}</span>
                  </h3>
                  <Quote {...first} />
                </div>
                {others.map((q) => (
                  <Quote {...q} />
                ))}
              </section>
            ))}
          </div>
        </div>
      </section>
      <section class="evening">
        <Photo name="evening-wide" tall="evening-tall" alt={evening.picture} sizes="100vw" />
        <div class="plaque quotes">
          <Quote {...evening} />
        </div>
      </section>
      <section class="missing wrap">
        <div class="lead">
          <h2 class="big">{missing.title}</h2>
          <p>{missing.lead}</p>
        </div>
        <ul class="ledger">
          {missing.items.map(({ what, text }) => (
            <li>
              <h3>{what}</h3>
              <p>{say(text)}</p>
            </li>
          ))}
        </ul>
        <p class="note">{say(missing.all)}</p>
      </section>
      <section class="now wrap">
        <div>
          <h2>{now.title}</h2>
          <p>{now.text}</p>
        </div>
        <Seal href={there('yours/') ? to('yours/') : lead('tell')}>{now.link}</Seal>
        <div>
          <p class="more">
            <Onward href={to('rules/')}>{now.rules}</Onward>
          </p>
        </div>
      </section>
    </Shell>
  );
}
