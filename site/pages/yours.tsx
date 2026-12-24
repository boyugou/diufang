import { SOURCE } from '../../src/content/credits';
import { Arrow, Onward, Opening, Printed, Seal, Shell } from '../parts';
import { say, t, to } from '../site';

/**
 * What is asked, in the order of .github/ISSUE_TEMPLATE/local.yml, whose fields have the same names. The number says how
 * many of the answers, counted from the first, rule each other out; the others go with any of them.
 */
export const ASKED = {
  first: { where: 0, name: 0, board: 4, stones: 0 },
  squares: { placed: 4, inside: 3, line: 4, slant: 2, again: 3 },
  moves: { step: 2, stuck: 3, end: 2, surround: 2 },
  last: { by: 0, more: 0 },
};
type Group = keyof typeof ASKED;
/** Answers that make a list, such as names and things to play with. */
const LISTS = ['name', 'stones'];

/** How it was played elsewhere: the questions, what has been said so far, and how to hand it on. */
export function Yours() {
  const { yours, pages, front } = t();
  const { questions, groups, said, old, now } = yours;
  const asked = questions as Record<string, { ask: string; hint: string; answers: string[] }>;
  return (
    <Shell title={yours.title} about={yours.about} open>
      <Opening name="lamp" alt={front.yours.picture} title={pages.yours}>
        <p class="d keep">{yours.begin}</p>
        <p>{yours.lead}</p>
        <p>{yours.stays}</p>
      </Opening>
      {/* Without a program this is a plain form, which GitHub opens with the answers filled in. */}
      <form class="asks wrap" action={`${SOURCE}/issues/new`} autocomplete="off">
        <input type="hidden" name="template" value="local.yml" />
        <input type="hidden" name="title" value={said.issue.replace('{where}', said.nowhere)} data-title={said.issue} />
        <div>
          {(Object.keys(ASKED) as Group[]).map((group) => (
            <section>
              <h2 class="slip">
                <span>{groups[group]}</span>
              </h2>
              <div>
                {Object.entries(ASKED[group]).map(([id, one]) => {
                  const { ask, hint, answers } = asked[id];
                  return (
                    <div class="asked">
                      <h3>
                        <label for={id}>{ask}</label>
                      </h3>
                      {hint && <small id={`${id}-hint`}>{hint}</small>}
                      {answers.length > 0 && (
                        <div class="picks" role="group" aria-label={ask} data-one={one} data-and={LISTS.includes(id) ? said.and : said.comma}>
                          {answers.map((a) => (
                            <button class="pick d" type="button" aria-pressed="false">
                              {a}
                            </button>
                          ))}
                        </div>
                      )}
                      <textarea id={id} name={id} rows={1} placeholder={yours.own} aria-describedby={hint ? `${id}-hint` : undefined} enterkeyhint={id === 'more' ? undefined : 'next'} />
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
        <div class="said" data-head={said.head} data-foot={said.foot} data-copied={said.copied} data-hand={said.hand} data-long={said.long}>
          <div class="plaque only">
            <h2>{said.title}</h2>
            <p class="none">{said.none}</p>
            <dl />
          </div>
          <div class="only">
            <button class="seal d copy" type="button">
              <span>{said.copy}</span>
            </button>
            <p class="told" role="status">
              {said.how}
            </p>
          </div>
          <textarea class="whole" readonly hidden aria-label={said.title} />
          <p>
            <button class="onward d" type="submit">
              <span>{said.form}</span>
              <Arrow />
            </button>
          </p>
          <small>{say(said.open)}</small>
          <p class="only">
            <button class="wipe" type="button" data-sure={said.sure} hidden>
              {said.wipe}
            </button>
          </p>
        </div>
      </form>
      <section class="points wrap">
        <div class="lead">
          <h2 class="big">{old.title}</h2>
          <p>{old.lead}</p>
        </div>
        <ul class="ledger">
          {old.items.map(({ what, text }) => (
            <li>
              <h3>{what}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ul>
      </section>
      <Printed name="ask" words={yours.sheet} />
      <section class="now wrap">
        <div>
          <h2>{now.title}</h2>
          <p>{now.text}</p>
        </div>
        <Seal href={to('rules/#key')}>{now.link}</Seal>
        <div>
          <p class="more">
            <Onward href={to('rules/')}>{now.rules}</Onward>
          </p>
        </div>
      </section>
    </Shell>
  );
}
