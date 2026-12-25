import { Shell } from '../parts';
import { LANGUAGES, Photo, t, to } from '../site';

/** What stands at an address where there is nothing. There is only one such page, so it speaks every language. */
export function Lost() {
  return (
    <Shell title={t().lost.title} about={t().lost.text} open>
      <section class="night lost">
        <Photo name="snow-wide" tall="snow-tall" alt="" sizes="100vw" soon />
        <div class="plaque ask">
          {LANGUAGES.map((l, i) => {
            const { title, text, link } = l.texts.lost;
            return (
              <div lang={l.tag} data-script={l.script}>
                {i ? <h2>{title}</h2> : <h1>{title}</h1>}
                <p>{text}</p>
                <a class="cell d" href={to('', l)}>
                  {link}
                </a>
              </div>
            );
          })}
        </div>
      </section>
    </Shell>
  );
}
