import { effect } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import { handheld } from '../device';
import { amount, here, LONGEST, merge, open, pack, type Archive, type Came, type Trouble } from '../game/archive';
import { records } from '../game/store';
import { adopt, furnish } from '../game/world';
import { L, locale, tr, type Text } from '../i18n';
import { byHand, forgetful } from '../pwa';
import { canFile, canPaste, canShare } from '../wechat';
import { useView } from './app';
import { copy } from './copy';
import { Icon, type IconName } from './icons';
import { Cell, Field, Item, Panel, Pick, Seal } from './kit';
import './moving.css';
import { Words } from './records';
import { bySheet, fileName, saveFile, textFile } from './review';
import { back, go, on, passable } from './route';
import { luggage } from './words';

/** Whether the way to the home screen can take everything along: only Safari on an iPhone or iPad puts the address of the page into the icon. */
export const toHome = byHand === 'home' && forgetful;

/** Everything that lies here, packed. A page may only copy or send what is ready when the finger comes down. */
function usePacked(): string {
  const [code, setCode] = useState('');
  useEffect(() => effect(() => void pack().then(setCode)), []);
  return code;
}

export function MovingPage({ id }: { id?: string }) {
  return id === 'home' && toHome ? <HomeScreen /> : <Moving given={id} />;
}

// ---- to another device ----

type Got = { archive: Archive } | { came: Came; strange: number } | { trouble: Trouble };

/** An archive that was opened somewhere else in the game. */
let brought = '';
export function bring(text: string) {
  brought = text;
  go('moving');
}

const look = (text: string): Got => {
  const a = open(text);
  return typeof a === 'string' ? { trouble: a } : { archive: a };
};
const take = (a: Archive): Got => {
  const came = merge(a);
  adopt();
  return came === 'full' ? { trouble: came } : { came, strange: a.strange };
};

/** `given`: an archive in the address of the page. */
function Moving({ given }: { given?: string }) {
  useView('game');
  useEffect(furnish, []);
  const [got, setGot] = useState<Got | null>(null);
  const all = here();
  const [leaf, setLeaf] = useState<'out' | 'in'>(all.games || all.puzzles ? 'out' : 'in');
  useEffect(() => {
    const text = given ?? brought;
    brought = '';
    if (!text) return;
    setLeaf('in');
    // Whoever follows a link has not said yes to anything.
    setGot(look(text));
  }, [given]);

  const begin = (text: string) => {
    setLeaf('in');
    const a = look(text);
    setGot('archive' in a ? take(a.archive) : a);
  };
  // As in the game book, a file may be dropped anywhere on the page, and a text pasted.
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      if (!(e.target as Element).closest?.('textarea')) begin(e.clipboardData?.getData('text/plain') ?? '');
    };
    const over = (e: DragEvent) => e.preventDefault();
    const drop = (e: DragEvent) => {
      e.preventDefault();
      const [file] = e.dataTransfer?.files ?? [];
      if (file) void file.slice(0, LONGEST).text().then(begin);
      else begin(e.dataTransfer?.getData('text/plain') ?? '');
    };
    window.addEventListener('paste', paste);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('paste', paste);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, []);

  const archive = got && 'archive' in got ? got.archive : null;
  const came = got && 'came' in got ? got : null;
  return (
    <Panel
      title={L('搬家', 'Move to another device')}
      back
      onClose={back}
      data-inset="right"
      class="moving"
      foot={
        leaf === 'out' || !got || 'trouble' in got ? undefined : archive ? (
          <Seal
            onClick={() => {
              setGot(take(archive));
              // A page that is loaded again would ask again.
              go('moving', undefined, true);
            }}
          >
            {L('搬进来', 'Bring it in')}
          </Seal>
        ) : records.value.length ? (
          <Seal onClick={() => go('records')}>{L('翻开棋谱', 'See your games')}</Seal>
        ) : (
          <Seal onClick={back}>{L('好', 'Done')}</Seal>
        )
      }
    >
      <Pick
        class="leaves"
        label={L('搬家', 'Move to another device')}
        value={leaf}
        onPick={setLeaf}
        options={[
          { value: 'out', label: L('带走', 'Take along') },
          { value: 'in', label: L('搬来', 'Bring in') },
        ]}
      />
      {leaf === 'out' ? <Out /> : archive ? <Inside archive={archive} /> : came ? <Arrived {...came} onUndo={() => setGot(null)} /> : <In trouble={got && 'trouble' in got ? got.trouble : null} onText={begin} />}
    </Panel>
  );
}

const day = (ms: number) => new Date(ms).toLocaleDateString(locale(), { year: 'numeric', month: 'long', day: 'numeric' });
const Way = ({ icon, ...rest }: { icon: IconName; title: string; sub: string; disabled?: boolean; onClick: () => void }) => <Item class="load" image={<Icon name={icon} />} {...rest} />;

function Out() {
  const code = usePacked();
  const all = here();
  if (!all.any)
    return <Words big={L('还没啥可带的', 'Nothing to take along yet')}>{L('先下两盘再说。要把别处的搬过来，点“搬来”。', 'Play a game or two first. If you have games elsewhere, choose Bring in.')}</Words>;

  const text = () =>
    `${L(
      '丢方存档，{date}。在另一台设备上打开丢方，到“设置”里点“搬家”，再点“搬来”，然后打开这个文件，或者把这里的字全粘上。',
      'A Diufang archive of {date}. On the other device open Diufang, go to Settings, Move to another device, Bring in, and open this file or paste all of this text.',
      { date: day(Date.now()) },
    )}\n\n${code}\n`;
  const file = () => textFile(text(), fileName({ date: Date.now() }, L('丢方存档', 'diufang-archive')));
  const canSend = canShare() && handheld() && !bySheet && !!navigator.canShare?.({ files: [textFile('', 'x')] });
  return (
    <>
      <Words big={luggage(all)}>{all.games || all.puzzles ? L('连战绩、课、自家的规矩和设置，都装在一起带走。', 'They go together with your results, lessons, own rules and settings.') : L('还没下过棋，先把这些带走也行。', 'No games yet, but these can go along, too.')}</Words>
      <div class="carry">
        {toHome && <Way icon="plus" title={L('放到主屏幕上', 'To the home screen')} sub={L('就在这台机器上，棋都跟着过去', 'On this device, with all your games')} onClick={() => go('moving', 'home')} />}
        {canSend && <Way icon="share" disabled={!code} title={L('发过去', 'Send it')} sub={L('发给自己：微信、邮件，咋方便咋来', 'To yourself, by chat or mail')} onClick={() => void navigator.share({ files: [file()] }).catch(() => {})} />}
        {canFile &&
          (bySheet ? (
            <Way icon="share" disabled={!code} title={L('存下，或者发走', 'Save it or send it')} sub={L('存到这台机器上，或者发给自己', 'On this device, or to yourself')} onClick={() => saveFile(file())} />
          ) : (
            <Way icon="save" disabled={!code} title={L('存成文件', 'Save a file')} sub={L('拿线、拿网盘带过去都行', 'To carry over by cable or cloud')} onClick={() => saveFile(file())} />
          ))}
        <Way
          icon="copy"
          disabled={!code}
          title={L('拷成文字', 'Copy as text')}
          sub={L('换个浏览器，这样最快', 'Quickest for another browser')}
          onClick={() => void copy(text(), L('拷好了，到那边粘上', 'Copied. Paste it on the other side'))}
        />
      </div>
      <p class="about">{L('在那边打开丢方，到“设置”里点“搬家”，再点“搬来”。', 'On the other side open Diufang, go to Settings, Move to another device, and choose Bring in.')}</p>
    </>
  );
}

const WRONG: Record<Trouble, Text> = {
  foreign: { zh: '这里头没有丢方的存档。在那边点“带走”，把存下的文件或者拷下的字弄过来。', en: 'There is no Diufang archive in this. On the other side choose Take along, and bring the file or the text over.' },
  cut: { zh: '后头少了一截。在那边再拷一回，要全选；拿文件带更稳当。', en: 'The end is missing. Copy it again on the other side, all of it, or use a file, which is safer.' },
  damaged: { zh: '这份存档坏了，打不开。在那边再带一回。', en: 'This archive is damaged. Take it along from the other side once more.' },
  newer: { zh: '这是新一版丢方装的。先把这边的丢方换成新的，再来搬。', en: 'A newer version of Diufang has packed this. Update this one first, then bring it in.' },
  full: { zh: '这搭存不下，啥都没动。', en: 'There is no room for it here, so nothing has been changed.' },
};

function In({ trouble, onText }: { trouble: Trouble | null; onText: (text: string) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [denied, setDenied] = useState(!canPaste());
  const paste = () => void navigator.clipboard.readText().then(onText, () => setDenied(true));
  return (
    <>
      <div role="status">
        {trouble ? (
          <Words big={L('没搬成', 'Nothing came in')}>{tr(WRONG[trouble])}</Words>
        ) : (
          <Words big={L('从别处搬过来', 'From somewhere else')}>{L('在那边打开丢方，到这一页，点“带走”。这边有的，一样也不会少。', 'On the other side open Diufang, come to this page and choose Take along. Nothing goes away that is here.')}</Words>
        )}
      </div>
      <div class="carry">
        {canFile && <Way icon="answer" title={L('打开文件', 'Open a file')} sub={L('在那边存下的“丢方存档”', 'The archive that was saved there')} onClick={() => file.current!.click()} />}
        {!denied && <Way icon="copy" title={L('粘上来', 'Paste')} sub={L('在那边拷下的字', 'The text that was copied there')} onClick={paste} />}
      </div>
      {denied && <Field label={L('把那边拷下的字，粘到这搭', 'Paste the text that was copied there')} lines={3} value="" onChange={onText} />}
      <input ref={file} type="file" accept=".txt,text/plain" hidden onChange={(e) => void e.currentTarget.files?.[0]?.slice(0, LONGEST).text().then(onText)} />
    </>
  );
}

/** What an archive holds that came with a link. */
const Inside = ({ archive: { book, at } }: { archive: Archive }) => (
  <Words big={luggage(amount(book))}>{L('这是一份丢方的存档，{date}装的。搬进来，这边有的一样也不会少。', 'A Diufang archive, packed on {date}. If you bring it in, nothing goes away that is here.', { date: day(at) })}</Words>
);

function Arrived({ came, strange, onUndo }: { came: Came; strange: number; onUndo: () => void }) {
  const undo = () => {
    came.undo();
    adopt();
    onUndo();
  };
  return (
    <>
      <div role="status">
        {came.any ? (
          <Words big={came.games || came.puzzles ? luggage(came) : L('搬来了', 'It is here')}>
            {came.stays
              ? L('都搬来了，战绩和课也在里头。这边自家的规矩、自己挑过的设置，没有动。', 'All of it is here now, with your results and lessons. The rules and settings that you have made here yourself stay as they are.')
              : L('都搬来了，连战绩、课、自家的规矩和设置。', 'All of it is here now, with your results, lessons, own rules and settings.')}
          </Words>
        ) : (
          <Words big={L('没有新的', 'Nothing new')}>{L('那里头的，这边本来都有。', 'Everything in it is here already.')}</Words>
        )}
      </div>
      {strange > 0 && (
        <p class="about">
          {L(
            '还有 {n} 盘，这一版看不懂。等丢方换了新的，再搬一回。',
            '{n, plural, one {There is one more game in it that this version does not understand. Bring it in again after an update.} other {There are # more games in it that this version does not understand. Bring them in again after an update.}}',
            { n: strange },
          )}
        </p>
      )}
      {came.any && (
        <Cell class="wide" onClick={undo}>
          {L('不要了，退回去', 'Undo')}
        </Cell>
      )}
    </>
  );
}

// ---- to the home screen ----

/**
 * On an iPhone the icon on the home screen opens the address of the page it was made on, and has a store of its
 * own, which is empty. So this page has everything in its address, and the game takes it out of there.
 */
function HomeScreen() {
  useView('game');
  useEffect(furnish, []);
  const code = usePacked();
  useEffect(() => {
    if (!code) return;
    const carry = () => void (on('moving', 'home') && passable(`moving/${code}`));
    carry();
    // A link to this page that is opened once more only brings back its plain address.
    window.addEventListener('hashchange', carry);
    return () => window.removeEventListener('hashchange', carry);
  }, [code]);
  const all = here();
  const taps: [IconName, string, string?][] = [
    ['more', L('网址旁边的三个点', 'The dots by the address')],
    ['share', L('共享', 'Share'), L('也许光是个图，没有字', 'perhaps only the sign')],
    ['down', L('查看更多', 'View More')],
    ['plus', L('添加到主屏幕', 'Add to Home Screen')],
    ['check', L('添加', 'Add')],
  ];
  return (
    <Panel title={L('放到主屏幕上', 'To the home screen')} back onClose={back} data-inset="right" class="moving">
      <Words big={all.any ? L('棋都跟着过去', 'Your games come along') : L('往后的棋都留得住', 'Your games will stay')}>{L('挨个点这几样，哪个没有就跳过去。', 'Tap these one after the other, and skip what is not there.')}</Words>
      <ol class="taps">
        {taps.map(([icon, name, note]) => (
          <li key={icon}>
            <Icon name={icon} />
            <b>{name}</b>
            {note && <small>{note}</small>}
          </li>
        ))}
      </ol>
      <p class="about">{L('往后就从那个图标打开。头一回要连着网，再往后没有网也能下。放在主屏幕上的，隔多久没来也不清。在这边再下的，不会自己跟过去。', 'From then on open the game from its icon. The first time takes a connection; after that it plays without one. Your games there stay however long you are away. What you play here after that does not follow by itself.')}</p>
    </Panel>
  );
}
