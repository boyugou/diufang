import { SITE, SOURCE, version } from '../content/credits';
import { joint, L, lang } from '../i18n';

/** The page of the website that asks how the game is played elsewhere, one thing after another. It is there in every language of the game, see tests/site.test.ts. */
export const yours = () => `${SITE}${lang.value === 'zh' ? '' : `${lang.value}/`}yours/`;

/** Something that asks for an answer, and the way to give it: by default what the website asks about the rules. */
export const Tell = ({ to = yours(), class: name = 'tell leads', children }: { to?: string; class?: string; children: string }) => (
  <p class={name}>
    {children}
    {joint('', ' ')}
    <a href={to} target="_blank" rel="noopener">
      {L('给我们说一声', 'Tell us')}
    </a>
  </p>
);

/** The form for whatever is wrong, with what the person would otherwise have to look up filled in. */
export const wrong = () =>
  `${SOURCE}/issues/new?${new URLSearchParams({ template: 'wrong.yml', version: `${version}, ${lang.value}`, device: `${navigator.userAgent}, ${innerWidth} × ${innerHeight}` })}`;
