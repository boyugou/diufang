import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect } from 'preact/hooks';
import { canVibrate } from '../android';
import { audio } from '../audio';
import { IN_ENGLISH, lettersOf, NOTICES, PRIVACY, SOURCE, version } from '../content/credits';
import type { Effort } from '../engine/ai';
import { friend } from '../game/friend';
import { change, forget, settings } from '../game/store';
import { ai, furnish, setVolume, stage, still, table } from '../game/world';
import { chinese, joint, L, lang, tr, type Text } from '../i18n';
import { isSource, languageOf } from '../languages';
import { byHand, forgetful, install } from '../pwa';
import type { Rate, Sharp } from '../scene/pace';
import type { Quality } from '../scene/types';
import { OFFERED } from '../speak';
import { wechat } from '../wechat';
import { useView } from './app';
import { Icon } from './icons';
import { Cell, Group, Item, Panel, Pick, Slider, Sure, Switch, type Option } from './kit';
import { toHome } from './moving';
import { back, go } from './route';
import { Scenery } from './scenery';
import { Tell, wrong } from './tell';
import { TonguePick } from './tongues';

const desktop = matchMedia('(hover: hover) and (pointer: fine)').matches;

const TIERS: Record<Quality, Text> = {
  low: { zh: '流畅', en: 'Fast' },
  mid: { zh: '均衡', en: 'Balanced' },
  high: { zh: '精细', en: 'Fine' },
};

/** Several values of which one holds, with a line that explains the one that was picked. */
function Setting<T extends string | number>({ label, value, options, about, onPick }: { label: string; value: T; options: Option<T>[]; about: ComponentChildren; onPick: (v: T) => void }) {
  return (
    <div class="setting">
      <span>{label}</span>
      <Pick label={label} value={value} options={options} onPick={onPick} />
      <p class="about">{about}</p>
    </div>
  );
}

function aboutQuality() {
  const { tier, load } = stage.picture.value;
  if (settings.value.quality === null) return L('看机器的力气自己定，这会儿是“{tier}”。', 'Fits itself to this machine. Right now: {tier}.', { tier: { ...TIERS[tier], en: TIERS[tier].en.toLowerCase(), other: TIERS[tier] } });
  if (load > 1) return L('这台机器画这一档有些吃力，低一档会顺些。', 'This is a lot for this machine. One step lower will run more smoothly.');
  return {
    low: L('影子和纹理从简，老机器也跑得动。', 'Plainer shadows and textures, for older machines.'),
    mid: L('好看，也不太费力。', 'Good to look at without much effort.'),
    high: L('土粒、叶影全画出来，最费力。', 'Every grain and leaf shadow. The hardest on the machine.'),
  }[settings.value.quality];
}

const credits = signal(false);
/** seconds until a new loudness holds, which what is heard as a sample has to wait for */
const SETTLED = 0.12;

export function SettingsPage() {
  useView('game');
  useEffect(furnish, []);
  useEffect(() => () => void (credits.value = false), []);
  const s = settings.value;
  const fonts = lettersOf(OFFERED);
  return (
    <Panel title={L('设置', 'Settings')} onClose={back} data-inset="right">
      <Group title={L('语言', 'Language')}>
        <TonguePick />
        {!isSource(lang.value) && !languageOf(lang.value).read && (
          <Tell class="about" to={wrong()}>
            {L('这是机器译的，说这种话的人还没看过。哪句听着别扭？', 'A computer translated this, and nobody who grew up with the language has read it yet. Does a sentence sound odd?')}
          </Tell>
        )}
      </Group>
      <Group title={L('声音', 'Sound')}>
        <Slider label={L('落子', 'Stones')} value={s.mute ? 0 : s.effects} onChange={(effects) => setVolume({ effects, mute: false })} onDone={() => audio.play('place', { side: 0, delay: SETTLED })} />
        <Slider label={L('周围', 'Surroundings')} value={s.mute ? 0 : s.ambience} onChange={(ambience) => setVolume({ ambience, mute: false })} />
        {canVibrate && <Switch label={L('震动', 'Vibration')} hint={L('落子、成方时手上有感觉', 'You feel a stone land and a square close')} value={s.haptics} onChange={(haptics) => change({ haptics })} />}
      </Group>
      <Group title={L('下棋', 'Play')}>
        <Switch
          label={L('落点', 'Landing point')}
          hint={L('手里的子会落在哪搭，地上亮一圈', 'A ring of light where the stone in your hand will come down')}
          value={s.aim}
          onChange={(aim) => {
            change({ aim });
            table.aim.value = aim;
            table.refresh();
          }}
        />
        <Switch
          label={L('指点', 'Show what is possible')}
          hint={L('圈出能掐的子，点出能走的地方', 'Marks stones you can take and points you can reach')}
          value={s.help}
          onChange={(help) => {
            change({ help });
            table.help.value = help;
            table.refresh();
          }}
        />
        <Switch
          label={L('局势', 'Who is ahead')}
          hint={L('下棋时也牵一根红线，线上的结偏向谁，谁就占上风。跟远处的人下时没有', 'Shows the red thread while you play. The knot moves towards whoever is winning. Not against a friend far away')}
          value={s.balance}
          onChange={(balance) => change({ balance })}
        />
        <Switch
          label={L('坐标', 'Coordinates')}
          hint={L('线头上划着 a b c、1 2 3，记谱、说棋时好对', 'Letters and numbers at the edge of the board, for writing a game down or talking about it')}
          value={s.names}
          onChange={(names) => change({ names })}
        />
        {desktop && <p class="about">{L('键盘也能下：方向键挑点，回车落子，U 悔棋，H 支招，M 静音。Esc 退回去，下棋时打开菜单。', 'The keyboard works, too: arrows choose a point and Enter plays there. U takes back, H gives a hint, M mutes. Esc leads back, and opens the menu in a game.')}</p>}
      </Group>
      <Scenery />
      <Group title={L('画面与省电', 'Picture and battery')}>
        <Setting
          label={L('画质', 'Detail')}
          value={s.quality ?? 'auto'}
          onPick={(q) => {
            const quality = q === 'auto' ? null : (q as Quality);
            change({ quality });
            void stage.setPicture({ quality });
          }}
          options={[{ value: 'auto', label: L('自动', 'Auto') }, ...(['low', 'mid', 'high'] as const).map((q) => ({ value: q as string, label: tr(TIERS[q]) }))]}
          about={aboutQuality()}
        />
        <Setting<Sharp>
          label={L('清晰度', 'Sharpness')}
          value={s.sharp}
          onPick={(sharp) => {
            change({ sharp });
            void stage.setPicture({ sharp });
          }}
          options={[
            { value: 'soft', label: L('柔和', 'Soft') },
            { value: 'auto', label: L('自动', 'Auto') },
            { value: 'full', label: L('最清', 'Full') },
          ]}
          about={
            {
              soft: L('少画些点子，软一点，快得多。', 'Fewer pixels: a little softer, much faster.'),
              auto: L('跟着画质走。', 'Goes with the level of detail.'),
              full: L('屏幕有多细，就画多细。', 'Every pixel the screen has.'),
            }[s.sharp]
          }
        />
        <Setting<Rate>
          label={L('一秒几帧', 'Frames per second')}
          value={s.rate}
          onPick={(rate) => {
            change({ rate });
            void stage.setPicture({ rate });
          }}
          options={[
            { value: 30, label: '30' },
            { value: 60, label: '60' },
            { value: 'full', label: L('不限', 'No limit') },
          ]}
          about={{ 30: L('省电，手机不烫。', 'Saves battery and keeps a phone cool.'), 60: L('顺当，也不费电。', 'Smooth, and easy on the battery.'), full: L('屏幕刷多快就画多快，费电。', 'As fast as the screen can show, at the cost of the battery.') }[s.rate]}
        />
        <Setting<Effort>
          label={L('机器用多大劲', 'How hard the computer thinks')}
          value={s.effort}
          onPick={(effort) => {
            change({ effort });
            ai.setEffort(effort);
          }}
          options={[
            { value: 'light', label: L('省着', 'Light') },
            { value: 'normal', label: L('平常', 'Normal') },
            { value: 'full', label: L('全使上', 'Full') },
          ]}
          about={
            {
              light: L('方王一步想一秒多，只用一小点力气。', 'The King takes a second or so for a move and uses little of the machine.'),
              normal: L('方王一步想三秒，用一半的力气。', 'The King takes three seconds for a move and uses half of the machine.'),
              full: L('方王一步想四秒，只给画面留一点力气。', 'The King takes four seconds for a move and leaves only a little of the machine for the picture.'),
            }[s.effort] +
            joint('', ' ') +
            L('支招和复盘也照这个来，别的对手不受影响。', 'Hints and reviews follow suit; the other opponents do not change.')
          }
        />
        <Switch
          label={L('少些动静', 'Less motion')}
          hint={L('树影不晃，镜头不摇', 'Leaf shadows and camera stay still')}
          value={still()}
          onChange={(v) => {
            change({ still: v });
            void stage.setPicture({ still: v });
          }}
        />
      </Group>
      <Group title={L('其他', 'Other')}>
        {install.value && (
          <>
            <Cell class="wide" onClick={install.value}>
              {L('装到这台机器上', 'Install on this device')}
            </Cell>
            <p class="about">{L('以后从自己的图标打开，没有网也能下。', 'From then on it opens from its own icon, also without a connection.')}</p>
          </>
        )}
        {toHome ? (
          <>
            <Cell class="wide" onClick={() => go('moving', 'home')}>
              {L('放到主屏幕上', 'To the home screen')}
            </Cell>
            <p class="about">{L('在 Safari 里下，隔得久了没来，它会把你的棋和设置都清掉。放到主屏幕上就不清，先头下过的棋也跟着过去。头一回从那搭打开要连着网，往后没有网也能下。', 'Safari erases your games and settings when you have been away for a while. On the home screen they stay, and those you have played come along. The first time you open it from there takes a connection; after that it plays without one.')}</p>
          </>
        ) : byHand ? (
          <p class="about">
            {forgetful
              ? L(
                  '在 Safari 里下，隔得久了没来，它会把你的棋和设置都清掉。放到程序坞上就不清：在菜单“文件”里点“添加到程序坞”，没有的话，换个浏览器下。头一回从那搭打开要连着网，往后没有网也能下。在这搭下过的棋，拿“搬家”带过去。',
                  'Safari erases your games and settings when you have been away for a while. In the Dock they stay: choose Add to Dock in the File menu, or if it is not there, play in another browser. The first time you open it from there takes a connection; after that it plays without one. To take along the games you have played here, use Move to another device.',
                )
              : L(
                  '想把丢方放到主屏幕上：在 Safari 里打开，挨个点“…”“共享”“查看更多”“添加到主屏幕”，哪个没有就跳过去。“共享”也许只是个图：方框里一个朝上的箭头。头一回从那搭打开要连着网，往后没有网也能下。在这搭下过的棋，拿“搬家”带过去。',
                  'To put Diufang on your home screen, open it in Safari and tap …, Share, View More and Add to Home Screen in turn; skip what is not there. Share may be just a box with an arrow pointing up. The first time you open it from there takes a connection; after that it plays without one. To take along the games you have played here, use Move to another device.',
                )}
          </p>
        ) : null}
        {wechat && <p class="about">{L('微信退出账号，这里下过的棋和设置就没了。想留住，点右上角的“···”，在浏览器里打开，往后在那边下；先头下过的，拿“搬家”带过去。', 'Your games and settings here are gone once you log out of WeChat. To keep them, tap ··· at the top right, open Diufang in your browser, and play there. To take along the games you have played here, use Move to another device.')}</p>}
        <Item title={L('搬家', 'Move to another device')} sub={L('把棋谱、战绩和设置带到别的设备上', 'With your games, results and settings')} end={<Icon name="forward" size={20} />} onClick={() => go('moving')} />
        <Sure
          class="wide"
          ask={L('战绩、棋谱、设置全清掉？再按一下', 'Erase results, records and settings? Press again')}
          onSure={() => {
            friend.value?.leave();
            forget();
            location.hash = '#/';
            location.reload();
          }}
        >
          {L('全部从头来', 'Start over from nothing')}
        </Sure>
      </Group>
      <Group title={L('关于', 'About')}>
        <p class="about">
          {forgetful
            ? L('丢方不要钱，没有广告，也不收集任何东西。下过的棋只存在这台机器上，隔得久了没来，Safari 会把它们清掉。', 'Diufang is free, has no advertising and collects nothing. Your games stay on this device, but Safari erases them after a while away.')
            : L('丢方不要钱，没有广告，也不收集任何东西。下过的棋只存在这台机器上。', 'Diufang is free, has no advertising and collects nothing. Your games stay on this device.')}
          {joint('', ' ')}
          <a href={PRIVACY + (chinese() ? '' : IN_ENGLISH)} target="_blank" rel="noopener">
            {L('隐私，细说在这里', 'More about privacy')}
          </a>
        </p>
        <p class="about">
          {L('这是 {version} 版。做它的代码是公开的，谁都能拿去看、拿去改：', 'This is version {version}. Its source is open to everybody, to read and to change:', { version })}
          {joint('', ' ')}
          <a href={SOURCE} target="_blank" rel="noopener">
            {SOURCE.slice(8)}
          </a>
        </p>
        <a class="cell wide" href={wrong()} target="_blank" rel="noopener">
          {L('哪里不对，跟我们说', 'Something is wrong? Tell us')}
        </a>
        <p class="about">
          {L(
            '打开的是 GitHub 上的一张表，要有账号才交得上去。版本、浏览器替你填好了，写上去的谁都看得见。没有账号，就跟发游戏给你的人说一声，请人家代写。',
            'This opens a form on GitHub, and handing it in takes an account. Version and browser are filled in for you, and what you write there everybody can read. Without an account, ask whoever gave you the game to write it for you.',
          )}
        </p>
        <Cell class="wide" aria-expanded={credits.value} onClick={() => (credits.value = !credits.value)}>
          {L('用了谁的东西', 'Credits and licences')}
        </Cell>
        {credits.value && (
          <>
            <p class="about">
              {L(
                '画面靠 three.js，界面靠 Preact。字是站酷小薇体、思源黑体、马善政楷书的子集，按 SIL Open Font License 1.1 使用。',
                'The picture is drawn with three.js, the interface with Preact. The letters are subsets of ZCOOL XiaoWei, Noto Sans SC and Ma Shan Zheng, used under the SIL Open Font License 1.1.',
              )}
              {fonts.length > 0 && joint('', ' ') + L('别的语言用的是 {fonts} 的子集，许可一样。', 'Other languages are written in subsets of {fonts, and}, under the same licence.', { fonts })}
            </p>
            <pre class="notices" lang="en">
              {NOTICES}
            </pre>
          </>
        )}
      </Group>
    </Panel>
  );
}
