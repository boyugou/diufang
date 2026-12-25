import { LANGUAGES, whoAsks } from '../languages';
import { Common, Home, Tongues } from '../parts';
import { Photo, file, page, spoken, styles, to } from '../site';

/** Without a program the page speaks these two. */
const ALWAYS = ['zh', 'en'];

/**
 * What stands at an address where there is nothing. A server has only one such page, for all languages. Before anything
 * is to be seen it becomes that of one of them: the one whose folder is in the address, or the first that the browser
 * asks for. So nobody fetches the fonts of another.
 */
export function Lost() {
  const { site } = page();
  const all = Object.fromEntries(LANGUAGES.map((l) => [l.path.slice(0, -1) || l.id, { ...spoken(l), sheet: file(styles(l)), home: to('', l), title: l.texts.lost.title }]));
  const become = `(function(d,all,asked,l){
l=all[location.pathname.slice(${site.base.length}).split('/')[0]];
(navigator.languages||[]).forEach(function(x){try{x=new Intl.Locale(x).maximize();l=l||all[asked[x.language+' '+x.script]]}catch(e){}});
d.write('<link rel="stylesheet" href="'+(l?l.sheet:${JSON.stringify(file('site.css'))})+'">');
if(!l)return;
d.title=l.title;
['lang','dir','data-lang','data-words','data-script'].forEach(function(x){l[x]?d.documentElement.setAttribute(x,l[x]):d.documentElement.removeAttribute(x)});
window.found=l;
})(document,${JSON.stringify(all)},${JSON.stringify(whoAsks((l) => l.path.slice(0, -1) || l.id))})`;
  const show = `window.found&&(document.querySelectorAll('.lost [data-in]').forEach(function(x){x.hidden=x.dataset.in!==found['data-lang']}),document.querySelector('.home').href=found.home)`;
  const [first, second] = ALWAYS.map((id) => LANGUAGES.find((l) => l.id === id)!);
  return (
    <html {...spoken(first)} data-lost>
      <head>
        <Common />
        <title>{`${first.texts.lost.title} · ${second.texts.lost.title}`}</title>
        <meta name="robots" content="noindex" />
        <meta name="theme-color" content="#b9bfc6" />
        <script dangerouslySetInnerHTML={{ __html: become.replace(/</g, '\\u003c').replace(/\n/g, '') }} />
        <noscript>
          <link rel="stylesheet" href={file('site.css')} />
        </noscript>
      </head>
      <body>
        <header class="top open">
          <Home />
          <div class="plaque strip">
            <Tongues />
          </div>
        </header>
        <main id="text" tabindex={-1}>
          <section class="night lost">
            <Photo name="snow-wide" tall="snow-tall" alt="" sizes="100vw" soon />
            <div class="plaque ask">
              {LANGUAGES.map((l) => {
                const { title, text, link } = l.texts.lost;
                return (
                  <div lang={l.tag} dir={l.rtl && 'rtl'} data-in={l.id} data-script={l.script} hidden={!ALWAYS.includes(l.id)}>
                    <h1>{title}</h1>
                    <p>{text}</p>
                    <a class="cell d" href={to('', l)}>
                      {link}
                    </a>
                  </div>
                );
              })}
            </div>
          </section>
        </main>
        <script dangerouslySetInnerHTML={{ __html: show }} />
      </body>
    </html>
  );
}
