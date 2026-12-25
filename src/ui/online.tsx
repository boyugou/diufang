import { signal } from '@preact/signals';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import { handheld } from '../device';
import { agree, distant, friend, invite, open, refused, takeBack, type Friend } from '../game/friend';
import { myName } from '../game/store';
import { furnish } from '../game/world';
import { joint, L, named, tr } from '../i18n';
import { findCode, kindOf } from '../net/code';
import { qr } from '../net/qr';
import { BLIND, canScan, readPhoto, scan, whyBlind, type Blind } from '../net/scan';
import { linkFor, linkTo, reachable } from '../net/share';
import { TROUBLES, type Trouble } from '../net/trouble';
import { canPaste, canShare, closes } from '../wechat';
import { useView } from './app';
import { MiniBoard } from './board';
import { useCard } from './card';
import { copy } from './copy';
import { termsText } from './far';
import { Cell, Field, Group, Panel, Pick, Seal } from './kit';
import { Newcomer } from './newcomer';
import './online.css';
import { back, go } from './route';
import { toast } from './toast';
import { FRIEND } from './words';

/** Whether codes can travel as links. Where they cannot, they are pasted or scanned inside the game. */
const linked = linkFor('') !== null;
/** Whether a reply that is opened as a link comes back to this page. It never finds a file or one of our apps. */
const returns = linked && reachable();

/** what was pasted or typed, and what is wrong with it */
const received = signal('');
const wrong = signal<Trouble | null>(null);
const camera = signal<'none' | 'off' | 'on' | Blind>('none');

/** Where two people meet: one step at a time, with the board already drawn behind it. `take` is for a player who holds an invitation that is not a link. */
export function OnlinePage({ id }: { id?: string }) {
  useView('game');
  const invited = id === 'take';
  useEffect(() => void (invited || open(id)), [id]);
  useEffect(() => {
    received.value = '';
    wrong.value = null;
    void canScan().then((can) => (camera.value = can ? 'off' : 'none'));
  }, []);
  const f = friend.value;
  const why = refused.value;
  // An invitation brings its board along. Without one, any board will do.
  useEffect(() => void ((invited || why) && furnish()), [invited, why]);
  // What the other one scans, and what somebody in WeChat has to know, is to be seen without scrolling.
  const coded = !why && !invited && !!f && (f.note.value ? !f.link.stun || closes : !f.sent.value && !distant.value);
  const host = !why && !invited && !!f && !f.note.value;
  // Whatever way this page is passed on, the friend gets the invitation, unless it cannot be sent from here.
  const sends = host && !(closes && distant.value);
  useCard('online', id, id || sends ? L('来跟我下一盘丢方', 'Come and play Diufang with me') : null, sends ? f.code.value && `online/${f.code.value}` : host ? 'online' : null);
  // Once the line is there the game begins, unless the two apps cannot make anything of each other.
  const joined = !!f && /connecting|open/.test(f.link.state.value);
  const [body, foot] = invited ? taking(null) : why ? refusal(why, id) : !f ? [] : joined ? connecting(f) : f.note.value ? guest(f) : f.sent.value ? taking(f) : hosting(f);
  return (
    <Panel title={L('隔空对下', 'Play with a friend')} class={coded ? 'fork meet coded' : 'fork meet'} onClose={back} data-inset="right" foot={foot}>
      {body}
    </Panel>
  );
}

type View = [body: preact.ComponentChildren, foot?: preact.ComponentChildren];

// ---- the one who invites ----

/** Whether the friend is close by, and what that asks of the two. */
const Where = ({ about }: { about: string }) => (
  <Group title={L('他在哪搭', 'Where are they')}>
    <Pick
      label={L('他在哪搭', 'Where are they')}
      value={+distant.value}
      onPick={(v) => {
        if (!!v === distant.value) return;
        distant.value = !!v;
        void invite();
      }}
      options={[
        { value: 0, label: L('在跟前', 'Close by') },
        { value: 1, label: L('在别处', 'Elsewhere') },
      ]}
    />
    <p class="about">{about}</p>
  </Group>
);

/** Where this page would be closed before the friend can answer, it has to be opened in a browser. The menu does that, or one takes the address there. */
const Elsewhere = ({ page }: { page: string }) => (
  <Seal onClick={() => void copy(linkTo(page)!, L('拷好了，到浏览器里粘上，打开', 'Copied. Paste it into your browser and open it'))}>{L('拷网址', 'Copy the address')}</Seal>
);

/** Between two networks a page that comes back is found by nobody who has its earlier code. */
const again = () => L('页面断过，先头发的那张不算数了。把这张发给他。', 'This page was closed or interrupted, so what you sent before no longer counts. Send this one.');

const hosting = (f: Friend): View =>
  distant.value && closes
    ? [
        <Where
          about={L(
            '点右上角的“···”，在浏览器里打开，到那边再请：微信里一退回聊天，这一页就关了，他来了也寻不见你。',
            'Tap ··· at the top right, open the page in your browser, and invite them from there: in WeChat it closes as soon as you go back to your chats, and they would not find you.',
          )}
        />,
        <Elsewhere page="online" />,
      ]
    : [
        <>
          <Where
            about={
              distant.value
                ? L('先问小米和 Cloudflare 的公共服务器，你在网上的地址是啥。它们看得见地址，看不见棋。', 'Public servers run by Xiaomi and Cloudflare are asked for your address on the internet. They see that address, and nothing of the game.')
                : closes
                  ? L('连同一个 Wi-Fi，叫他拿微信扫这个。', 'Join the same Wi-Fi, and let them scan this with WeChat.')
                  : linked
                    ? L('连同一个 Wi-Fi，叫他拿手机扫这个，或者把请帖发给他。', 'Join the same Wi-Fi. Let them scan this with a phone, or send it to them.')
                    : L('连同一个 Wi-Fi。叫他在丢方里点“有人请我”，扫这个，或者粘上你发的请帖。', 'Join the same Wi-Fi. In their game they choose “I was invited”, and scan this or paste what you send.')
            }
          />
          {distant.value ? (
            <ol class="way">
              <li>{f.link.lapsed.value ? again() : L('把请帖发给他。', 'Send your friend the invitation.')}</li>
              <li>{linked ? L('他打开，会出来一张回帖，发回给你。', 'When they open it, they get a reply to send back.') : L('他在丢方里点“有人请我”，粘上，会出来一张回帖，发回给你。', 'In their game they choose “I was invited” and paste it. They get a reply to send back.')}</li>
              <li>{returns ? L('你点开回帖，就开局。', 'Open the reply, and the game begins.') : L('你粘上回帖，就开局。', 'Paste the reply, and the game begins.')}</li>
            </ol>
          ) : (
            <Code f={f} />
          )}
          <Name />
          <p class="about fine">
            {direct(distant.value)}
            {joint('', ' ')}
            {L('两个人都得开着这一页。公司、酒店的网，还有手机流量，有时候不让这么连。', 'Both of you have to keep the page open. Some networks, in offices, hotels or on mobile data, do not allow it.')}
          </p>
        </>,
        closes ? (
          <Seal onClick={() => f.handedOver()}>{L('收回帖', 'Get the reply')}</Seal>
        ) : (
          <>
            <Send f={f} />
            <Cell onClick={() => f.handedOver()}>{L('收回帖', 'Get the reply')}</Cell>
          </>
        ),
      ];

/** Takes what comes from the other side: the reply that `f` waits for, or an invitation. */
const taking = (f: Friend | null): View => {
  const take = (text: string) => {
    received.value = text;
    const code = findCode(text);
    if (!code) return void (wrong.value = text.trim() ? 'damaged' : null);
    if (!f || kindOf(code) === 'invite') return go('online', code, true);
    void f.complete(code).then((trouble) => (wrong.value = trouble));
  };
  const paste = async () => {
    const text = await navigator.clipboard.readText().catch(() => '');
    if (text) take(text);
    else toast(L('没拿到，在上头那格里粘', 'Nothing came. Paste it into the line above'));
  };
  // Somebody far away sends words, not a picture.
  const near = !(f && distant.value);
  const scans = near && camera.value !== 'none' && camera.value !== 'missing';
  const blind = BLIND[camera.value as Blind];
  const ways = [
    scans && { run: () => void (camera.value = 'on'), off: camera.value === 'on', short: L('扫上来', 'Scan'), long: f ? L('扫回帖', 'Scan the reply') : L('扫请帖', 'Scan the invitation') },
    canPaste() && { run: () => void paste(), off: false, short: L('粘上来', 'Paste'), long: f ? L('粘回帖', 'Paste the reply') : L('粘请帖', 'Paste the invitation') },
  ].filter((w) => !!w);
  // A phone has its camera on the back. At a desk the reply comes in a message.
  if (!handheld()) ways.reverse();
  const [first, second] = ways;
  // The reply was to an earlier invitation. Then the next thing to do is to send the new one.
  const [Take, See] = wrong.value === 'stale' ? [Cell, Seal] : [Seal, Cell];
  const see = () => {
    f!.showCode();
    received.value = '';
    wrong.value = null;
  };
  return [
    <>
      <h2>{f ? L('等他回帖', 'Waiting for their reply') : L('他请你下', 'You were invited')}</h2>
      <p>
        {!f
          ? scans
            ? L('扫他屏上的码，或者把他发来的请帖粘在这搭。', 'Scan the code on their screen, or paste the invitation they sent you.')
            : L('把他发来的请帖粘在这搭。', 'Paste the invitation they sent you.')
          : scans && handheld()
            ? L('他那边会出来一张回帖，扫一下就开局。', 'A reply appears on their screen. Scan it to begin.')
            : closes
              ? L('他那边会出来一张回帖。拿相机拍下来，再点“选照片”选它，就开局。', 'A reply appears on their screen. Take a picture of it, then tap “Photo” and choose the picture to begin.')
              : returns
                ? L('他打开请帖，会给你回一张。点开它，或者粘在这搭。', 'When they open the invitation, they get a reply for you. Open it, or paste it here.')
                : L('他收了请帖，会给你回一张，粘在这搭。', 'When they take the invitation, they get a reply for you. Paste it here.')}
      </p>
      {camera.value === 'on' && <Camera onCode={take} />}
      <Slot onText={take}>
        {second && (
          <Cell disabled={second.off} onClick={second.run}>
            {second.short}
          </Cell>
        )}
        {near && <Photo onCode={take} />}
      </Slot>
      <Remark>{wrong.value ? tr(TROUBLES[wrong.value]) : blind && tr(blind)}</Remark>
    </>,
    <>
      {first && (
        <Take disabled={first.off} onClick={first.run}>
          {first.long}
        </Take>
      )}
      {f && <See onClick={see}>{L('看请帖', 'Invitation')}</See>}
    </>,
  ];
};

/** Says why nothing comes of what was pasted. A low window shows it only when it is moved there. */
function Remark({ children }: { children: preact.ComponentChildren }) {
  const line = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => void (wrong.value && line.current!.scrollIntoView({ block: 'nearest' })), [wrong.value]);
  return (
    <p class={wrong.value ? 'about loud' : 'about'} role="status" ref={line}>
      {children}
    </p>
  );
}

function Slot({ onText, children }: { onText: (text: string) => void; children: preact.ComponentChildren }) {
  const box = useRef<HTMLDivElement>(null);
  // At a desk, one key press is enough from here. On a phone this would bring up the keyboard.
  useEffect(() => void (handheld() || box.current!.querySelector('input')!.focus()), []);
  return (
    <div class="paste" ref={box}>
      <Field label={L('他发来的帖子', 'What they sent')} value={received.value} onChange={onText} />
      {children}
    </div>
  );
}

function Camera({ onCode }: { onCode: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    video.current!.scrollIntoView({ block: 'nearest' });
    const end = new AbortController();
    scan(video.current!, end.signal)
      .then(onCode)
      .then(() => (camera.value = 'off'))
      .catch((e) => (camera.value = end.signal.aborted ? 'off' : whyBlind(e)));
    return () => end.abort();
  }, []);
  return <video ref={video} class="camera" aria-label={L('相机', 'Camera')} />;
}

/** For a page that gets no camera, and for a code that came as a picture. */
function Photo({ onCode }: { onCode: (code: string) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const look = async (photo: File) => {
    const code = await readPhoto(photo);
    if (code) onCode(code);
    else toast(L('这张照片上没看见码，照大些再试', 'No code in this photo. Take a closer one'));
  };
  return (
    <>
      <Cell onClick={() => file.current!.click()}>{L('选照片', 'Photo')}</Cell>
      <input
        ref={file}
        type="file"
        accept="image/*"
        hidden
        onChange={({ currentTarget: input }) => {
          if (input.files?.[0]) void look(input.files[0]);
          // so that the same one can be chosen again
          input.value = '';
        }}
      />
    </>
  );
}

// ---- the one who was invited ----

const guest = (f: Friend): View => {
  const { name, terms } = f.note.value!;
  const who = name ? named(name) : { ...FRIEND, zh: '有人' };
  const offered = f.offer.value !== null;
  // The reply would go out, and the page that has to wait for them would be gone.
  const outside = offered && closes;
  const now = f.sent.value
    ? L('等他打开回帖，就开局。别关这一页。', 'The game begins when they open your reply. Keep this page open.')
    : offered
      ? outside
        ? L(
            '他不在跟前。点右上角的“···”，在浏览器里打开，到那边再应：微信里一退回聊天，这一页就关了。',
            'They are somewhere else. Tap ··· at the top right, open the page in your browser, and accept there: in WeChat it closes as soon as you go back to your chats.',
          )
        : L('你应下来，就写张回帖发给他。写回帖要先问小米和 Cloudflare 的公共服务器，你在网上的地址是啥。它们看得见地址，看不见棋。', 'If you accept, you get a reply to send back. For that, public servers run by Xiaomi and Cloudflare are asked for your address on the internet. They see that address, and nothing of the game.')
      : f.link.lapsed.value
        ? again()
        : f.link.stun
          ? L('把回帖发给他，他打开就开局。', 'Send them your reply. The game begins when they open it.')
          : closes
            ? L('叫他点“收回帖”，扫这个，就开局。别关这一页。', 'Let them choose “Get the reply” and scan this, and the game begins. Keep this page open.')
            : L('叫他点“收回帖”，扫这个，就开局。或者把回帖发给他。', 'They choose “Get the reply” and scan this, and the game begins. Or send it to them.');
  return [
    <>
      <div class="invited">
        <MiniBoard rule={terms.rule} size={78} />
        <div>
          {/* Short, or the code below does not fit on a phone. */}
          <h2>{f.isBack ? L('{who}请你接着下', '{Who} wants to go on', { who }) : name ? L('{who}请你下棋', '{Who} invites you', { who }) : L('有人请你下棋', 'You are invited')}</h2>
          {termsText(terms).map((t) => (
            <p key={t}>{t}</p>
          ))}
        </div>
      </div>
      {f.link.stun && !outside && <Newcomer />}
      <p class={f.sent.value || f.link.lapsed.value ? 'about loud' : 'about'} role="status">
        {now}
      </p>
      {/* Whoever sits beside the friend has the code to show first, and somebody to ask. */}
      {!f.link.stun && [<Code key="code" f={f} />, <Newcomer key="new" />]}
      {!outside && <Name />}
      <p class="about fine">{direct(f.link.stun)}</p>
    </>,
    outside ? <Elsewhere page={`online/${f.offer.value}`} /> : offered ? <Seal onClick={() => void agree(f)}>{L('应下来', 'Accept')}</Seal> : closes ? null : <Send f={f} />,
  ];
};

// ---- both ----

/** Who hears of the game. `asked` if a public server was asked for the address. */
const direct = (asked: boolean) =>
  asked
    ? L('棋不经过服务器：两台机器直接连，棋和话只在你俩中间走。', 'The game goes through no server. The two devices talk directly to each other.')
    : L('没有服务器：两台机器直接连，棋和话只在你俩中间走。', 'There is no server. The two devices talk directly to each other, and nothing is sent anywhere else.');

const connecting = (f: Friend): View => [
  <>
    <h2>{f.trouble.value ? L('没接上', 'That did not work') : L('正在接线', 'Connecting')}</h2>
    <p role="status">{f.trouble.value ? tr(TROUBLES[f.trouble.value]) : L('两台机器在互相找，一会儿就好。', 'The two devices are looking for each other. This takes a moment.')}</p>
  </>,
  f.trouble.value && <Seal onClick={() => void invite()}>{L('重新请', 'Invite again')}</Seal>,
];

/** Leaves what the address says, and writes an invitation instead. */
function startOver(id?: string) {
  refused.value = null;
  if (id) go('online', undefined, true);
  else void invite();
}

const refusal = (why: Trouble | 'done', id?: string): View => {
  if (why === 'done')
    return [
      <>
        <h2>{L('接上了', 'Connected')}</h2>
        <p>{L('棋在写请帖的那一页上开了，回那边下。这一页可以关了。', 'The game has begun on the page with your invitation. Go on there. This page can be closed.')}</p>
      </>,
    ];
  const again = <Seal onClick={() => void (id ? open(id) : invite())}>{L('再试', 'Try again')}</Seal>;
  // Whoever invites may have the friend at their side after all.
  if (why === 'hidden' && !id) return [<Where about={tr(TROUBLES.hidden)} />, again];
  const reply = why === 'elsewhere' ? id : undefined;
  const title =
    why === 'moved'
      ? L('棋挪走了', 'The game has moved')
      : why === 'there'
        ? L('在另一页上开着', 'Open on another page')
        : why === 'busy'
          ? L('这盘还没下完', 'Your game is not over')
          : why === 'used'
            ? L('用过了', 'Already used')
            : reply
              ? L('走错门了', 'One more step')
              : L('没接上', 'That did not work');
  return [
    <>
      <h2>{title}</h2>
      <p role="status">{tr(TROUBLES[why])}</p>
    </>,
    reply ? (
      <Seal onClick={() => void copy(reply, L('拷好了，到写请帖的那一页上粘', 'Copied. Paste it on the page with your invitation'))}>{L('拷回帖', 'Copy the reply')}</Seal>
    ) : why === 'moved' || why === 'there' ? (
      <Seal onClick={() => void takeBack()}>{L('在这搭接着下', 'Go on here')}</Seal>
    ) : why === 'busy' ? (
      <Seal onClick={() => (friend.value ? friend.value.show() : startOver(id))}>{L('接着下', 'Back to the game')}</Seal>
    ) : why === 'offline' || why === 'hidden' ? (
      again
    ) : (
      why !== 'unsupported' && <Seal onClick={() => startOver(id)}>{why === 'stale' ? L('看请帖', 'Invitation') : L('写张请帖', 'Write an invitation')}</Seal>
    ),
  ];
};

const Name = () => <Field label={L('他看见的名字', 'The name they will see')} placeholder={L('不写也行', 'Optional')} maxLength={16} value={myName.value} onChange={(v) => (myName.value = v)} />;

/** Passes on the invitation, or the reply to one. */
function Send({ f }: { f: Friend }) {
  const code = f.code.value;
  const reply = !!f.note.value;
  // Phones have a share sheet with everyone in it. Elsewhere the clipboard is the shorter way.
  const byPhone = canShare() && handheld();
  const send = async () => {
    const link = linkFor(code!);
    const text = reply
      ? link
        ? L('我的回帖。点开，或者粘到你那一页上，就开局：', 'My reply. Open it, or paste it on your page, and we can play:')
        : L('我的回帖，粘上就开局：', 'My reply. Paste it and we can play:')
      : (f.met.value ? L('咱那盘丢方，接着下。', 'Let us go on with our game of Diufang.') : L('来跟我下一盘丢方。', 'Come and play Diufang with me.')) +
        joint('', ' ') +
        (link ? L('点开这个：', 'Open this:') : L('打开丢方，点“开局”“远处的人”“有人请我”，把这个粘进去：', 'In the game, choose “Play”, “A friend far away” and “I was invited”, and paste this:'));
    if (!byPhone) await copy(`${text}\n${link ?? code}`);
    else
      try {
        await navigator.share(link ? { text, url: link } : { text: `${text}\n${code}` });
      } catch {
        // They closed the sheet again, so nothing was sent.
        return;
      }
    f.handedOver();
  };
  return (
    <Seal disabled={!code} onClick={() => void send()}>
      {byPhone ? (reply ? L('发回帖', 'Send reply') : L('发请帖', 'Send invitation')) : reply ? L('拷回帖', 'Copy reply') : L('拷请帖', 'Copy invitation')}
    </Seal>
  );
}

/** The code of this step for a camera, printed in black on paper. */
function Code({ f }: { f: Friend }) {
  const code = f.code.value;
  const [size, path] = useMemo(() => {
    if (!code) return [57, ''];
    const rows = qr(linkFor(code) ?? code);
    const runs = rows.flatMap((row, y) => row.map((on, x) => (on && !row[x - 1] ? `M${x} ${y}h${(row.indexOf(false, x) < 0 ? row.length : row.indexOf(false, x)) - x}v1H${x}z` : '')));
    return [rows.length, runs.join('')];
  }, [code]);
  return (
    <svg class="code" viewBox={`-3 -3 ${size + 6} ${size + 6}`} role="img" aria-label={L('二维码', 'QR code')} shape-rendering="crispEdges">
      <path d={path} />
    </svg>
  );
}
