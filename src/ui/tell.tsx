import { SITE, SOURCE, version } from '../content/credits';
import { joint, L, lang } from '../i18n';

/** The page of the website that asks how the game is played elsewhere, one thing after another. */
export const yours = () => `${SITE}${lang.value === 'zh' ? '' : 'en/'}yours/`;

export const Tell = ({ children }: { children: string }) => (
  <p class="tell">
    {children}
    {joint('', ' ')}
    <a href={yours()} target="_blank" rel="noopener">
      {L('给我们说一声', 'Tell us')}
    </a>
  </p>
);

/** The form for whatever is wrong, with what the person would otherwise have to look up filled in. */
export const wrong = () =>
  `${SOURCE}/issues/new?${new URLSearchParams({ template: 'wrong.yml', version, device: `${navigator.userAgent}, ${innerWidth} × ${innerHeight}` })}`;
