// What the old player across the board says and shows. He is "I" and plays the second side;
// in the last lesson of the small board he calls a child over and sits down beside you.
import type { Card, Line, Plan, Probe, Task } from '../game/lesson';
import { T as t } from '../i18n';

type Words = [big: string, small?: string];
// A small line of one sentence goes without its full stop. An English one does not break after a lonely "I".
const say = (zh: Words, en: Words): Line => {
  const small = t(zh[1] ?? '', en[1] ?? '');
  return { big: t(zh[0], en[0]), small: { zh: small.zh, en: small.en.replace(/\bI /g, 'I\u00a0'), other: small } };
};

/** Said while he makes a move that speaks for itself, and while an opening is laid out. */
export const MY_TURN = say(['该我了'], ['My turn']);
export const MEANWHILE = say(['两家先丢几子'], ['A few stones later']);

// ---- the first lesson, where the first stone may go anywhere ----

const parts = (point: string) => [point.charCodeAt(0) - 97, +point[1] - 1];
const apart = (a: string, b: string) => Math.max(...parts(a).map((v, i) => Math.abs(v - parts(b)[i])));

/** The box beside the first stone, on the side towards the middle. */
function box([first]: string[]) {
  const [x, y] = parts(first).map((v) => (v < 2 ? v : v - 1));
  return [0, 1, 2, 3].map((i) => 'abcde'[x + (i % 2)] + (y + 1 + (i >> 1)));
}
const corners = ({ played }: Probe) =>
  box(played)
    .filter((p) => !played.includes(p))
    .join('|');
/** Somewhere that disturbs nobody, not even himself. */
const elsewhere = ({ played }: Probe) =>
  'e5 a1 e1 a5 c1 c5 e3 a3 c3 d2 d4 b2 b4'
    .split(' ')
    .filter((p) => [...box(played), ...played].every((q) => apart(p, q) > 1))
    .join('|');

// ---- lines that come back ----

const more = (left: 1 | 2): Task => (left === 2 ? say(['还有两子'], ['Two more']) : say(['还有一子'], ['One more']));
const close = say(['先把方合上', '刚才挪出来的那个子，让它回去'], ['Close the square first', 'Send the stone you moved back to its corner']);
const tooFar = say(['挪远了', '走得越远，半路上越容易叫我挡住。挪一格就够。'], ['Too far', 'The longer the way back, the easier it is to block. One step is enough.']);

/** Whatever stone was taken from him, one of the others can now slide into a square, and one of yours can stop it. */
const LUNGES: Record<string, string> = { xd5: 'e4-e3', xd4: 'e4-e3', xe4: 'e2-e5', xd2: 'e4-e5', xe2: 'e4-e5', xe1: 'e4-e5' };

/** The game with the child is not laid out in tasks. */
export const LESSONS: (Card | Plan)[] = [
  {
    id: 'square',
    rule: 'wufang',
    title: t('成方', 'Making a square'),
    about: t('四子围一格，掐一子', 'Four around a box take a stone'),
    picture: '....b/...../.aa../.aa../b....',
    ties: ['b3 c3 b2 c2'],
    tasks: [
      {
        lay: '',
        ...say(['头一子，你先丢', '丢在线跟线交叉的点上，哪搭都行。你的子在右手边。'], ['You place the first stone', 'Anywhere two lines cross. Your pile is at your right hand.']),
        why: { missed: say(['丢在点上，不丢在格子里', '线跟线交叉的地方，就是点'], ['On a crossing, not in a box', 'Stones stand where two lines meet']) },
      },
      {
        first: elsewhere,
        want: corners,
        show: true,
        ...say(['四子围一格，就成方', '你占了一个角，那三个我给你点出来了。先占哪个都行。'], ['Four stones make a square', 'One at each corner of a box. You have one, and I have marked the other three.']),
        not: say(['先围这个格', '点出来的三个角，挨个占上'], ['Stay with this box', 'Take the three corners I have marked, one after the other']),
      },
      {
        first: elsewhere,
        want: corners,
        show: true,
        ...say(['再占一个', '我丢我的，先不拦你。真下起来可没这么客气。'], ['And another', 'I am staying out of your way. In a real game I would not be so kind.']),
        not: say(['先围这个格', '还空着两个角'], ['Stay with this box', 'Two of its corners are still open']),
      },
      {
        first: elsewhere,
        want: corners,
        show: true,
        ...say(['就差一个角了', '丢下去，看它咋样'], ['One corner to go', 'Put it down and see']),
        not: say(['就差那一个角', '丢进去，就围住了'], ['Just that one corner', 'Your stone there closes the box']),
      },
      say(['成了一方，掐我一子', '吃子叫“掐”。一个方掐一子，掐哪个由你挑。'], ['A square. Take a stone', 'Here we say pinch. One square, one stone, and you choose which.']),
    ],
    done: say(
      ['四子围一格，掐一子', '掐了的子先躺在那搭，占着点。等盘上丢满了，死子一块儿拿走。'],
      ['A square takes a stone', 'It lies dead where it was, and nobody can play there until the board is full'],
    ),
  },
  {
    id: 'block',
    rule: 'wufang',
    title: t('堵口', 'Closing the gap'),
    about: t('他差一子，堵不堵', 'When I need only one more'),
    picture: '...../.bb../.baa./..a../...a.',
    ties: [],
    tasks: [
      {
        lay: 'd3 b4 c2 c4 d1 b3',
        want: 'c3',
        ...say(['我差一子就成方了', '我那三子围着一个格，空着一个角。你丢进去，把它堵上。'], ['I need one more stone', 'My three stand around a box with one corner open. Put your stone there.']),
        not: say(['那搭挡不住我', '看我三子围的那个格，哪个角还空着'], ['That does not stop me', 'Look at the box my three stand around. Which corner is open?']),
      },
      {
        first: 'c5',
        want: 'd2',
        ...say(['我又差一子了', '这回先不忙堵。看看你自己，也有三子围着一个格。'], ['And again I need one', 'Do not block yet. You have three around a box yourself.']),
        not: say(['先成你自己的方', '你那三子围着一个格，还空着一个角'], ['Your own square first', 'Three of yours stand around a box. One corner is open.']),
      },
      {
        want: 'xc5|xb4|xc4',
        ...say(['掐哪个？想好了再掐', '我有三子就差一个角。掐掉里头一个，那个方就散了。'], ['Now choose with care', 'Three of mine need one more. Take any of them, and that square falls apart.']),
        not: say(['这个掐了不碍事', '我差一个角的那三子，还好好地在那搭'], ['That one I can spare', 'The three that need one more are still standing']),
      },
    ],
    done: say(['堵不如掐', '死子占着那个点，我补不上，你也就不用堵了'], ['Taking beats blocking', 'The dead stone holds its point. I cannot fill it, and you need not block it.']),
  },
  {
    id: 'loose',
    rule: 'wufang',
    title: t('散子', 'Loose stones'),
    about: t('落单的先挨掐', 'The ones that go first'),
    picture: '...bb/...bb/..b../aa.../aa.a.',
    ties: ['a2 b2 a1 b1', 'd5 e5 d4 e4'],
    tasks: [
      {
        lay: 'a2 d5 b2 e5 a1 d4 b4 c3 d1',
        first: 'e4 xb4',
        aside: say(['我成一方，掐你一子'], ['My square, so I take one']),
        want: 'b1',
        ...say(['该你还手了', '你也有三子围着一个格，把它合上'], ['Now you answer', 'You have three around a box as well. Close it.']),
        not: say(['先把你的方合上', '三子围着一格，还空着一个角'], ['Close your square first', 'Three of your stones stand around a box. One corner is open.']),
      },
      {
        tie: 'd5 e5 d4 e4',
        ...say(['这回掐哪个？', '我那四子成了方，互相护着，先掐不得。不信点一个试试。'], ['Which one this time?', 'My four stand in a square and guard each other. Touch one and see.']),
        why: {
          formed: say(['掐不得', '盘上还有散子，方里头的就不能动。落单的那个就是散子。'], ['Not those', 'While I have a loose stone, the square is safe. Loose means on its own.']),
        },
      },
    ],
    done: say(
      ['先掐散子', '只要还有散子，方就拆不得。你的子也一样，早些成方才稳当。'],
      ['Loose stones go first', 'As long as there is one, squares are safe. So get yours made early.'],
    ),
  },
  {
    id: 'double',
    rule: 'wufang',
    title: t('双方', 'Two at once'),
    about: t('一子成两个方', 'One stone, two squares'),
    picture: 'b...b/.aaa./.aaa./b...b/..b..',
    ties: ['b4 c4 b3 c3', 'c4 d4 c3 d3'],
    tasks: [
      {
        lay: 'b4 e5 c4 a2 d4 e2 b3 c1 d3 a5',
        aside: say(['丢着丢着，机会来了'], ['And then a chance']),
        want: 'c3',
        ...say(['有一子，能成两个方', '看你这五子。有个空点，两边的格都差它。'], ['One stone, two squares', 'Look at your five stones. Two boxes are waiting for the same point.']),
        not: say(['还有更好的', '找那个点：左边的格差它，右边的格也差它'], ['There is a better one', 'Find the point that the box on the left needs, and the box on the right too']),
      },
      say(['成了个双方，掐两子', '一个方一子。先掐头一个。'], ['A double square. Take two', 'One for each square. Here goes the first.']),
      say(['再掐一个', '六子并排两个方，周至人叫它“塔”'], ['And the second', 'Six stones, two squares side by side. In Zhouzhi they call it a tower.']),
    ],
    done: say(
      ['这样的点最值钱', '你能成双方，赶紧丢。看见对家要成，抢先占了它。'],
      ['A point worth two', 'Take it at once when it is yours. When it is the other side’s, get there first.'],
    ),
  },
  {
    id: 'exchange',
    rule: 'wufang',
    title: t('逼子', 'The exchange'),
    about: t('丢满了，各掐一子', 'When the board is full'),
    picture: 'baaaa/bba.a/ba.bb/aabba/aabbb',
    ties: [],
    tasks: [
      {
        lay: 'b5 a5 d5 a4 e5 d4 e4 a3 b3 d3 c3 b4 c5 d2 b2 e3 e2 c2 a1 d1 a2 c1 xc3 b1 xd4 e1',
        aside: say(['丢着丢着，盘就满了'], ['And so the board fills up']),
        ...say(['最后一子归你', '盘上就剩一个空点，丢进去吧'], ['The last stone is yours', 'One point is left. Go on.']),
      },
      {
        first: 'xc4',
        aside: say(['死子拿走，我先掐'], ['The dead go, and I take one']),
        ...say(['该你掐我一个', '走子以前各掐一子，腾出路来，叫逼子。方里头的还掐不得。'], ['Now you take one', 'One from each side before anything moves, to make room. That is the exchange.']),
      },
    ],
    done: say(['逼完就走子', '丢子是你在先，走子就归我先。这才公道。'], ['And now the moving', 'You began the placing, so I begin the moving. That is only fair.']),
  },
  {
    id: 'move',
    rule: 'wufang',
    title: t('走子', 'Moving'),
    about: t('顺着线滑，再成方', 'Slide into a square'),
    picture: '..ab./...bb/a..../.a.bb/.aa.b',
    ties: [],
    way: 'c5-c2',
    tasks: [
      {
        lay: '..ab./...bb/a..../.a.bb/.aa.b',
        want: 'c5-c2',
        ...say(['走一子，成一方', '子顺着线走，几格都行。你三子围着一格，有个远的赶得过来。'], ['Move one, make a square', 'Stones slide along a line, any distance. Three are waiting for a fourth.']),
        not: say(['走得，可成不了方', '再看看，哪个子一步能滑到那个角上'], ['Allowed, but no square', 'Which stone can slide to that open corner in one move?']),
      },
      say(['又成了，掐一子', '走子的时候，掐了当场拿走，点也空出来了'], ['A square again. Take one', 'From now on a taken stone leaves the board at once']),
      {
        first: ({ played }) => LUNGES[played.at(-1)!],
        want: (p) => p.parries(),
        ...say(['我也要滑进来了', '看清是哪个子、走哪道线，拿你的子挡在半路。子不能跳。'], ['Now I can slide in too', 'See which stone, and along which line. Then stand in its way. Nothing jumps.']),
        not: say(['没挡住', '我三子围着一格，外头那个一滑就到'], ['That does not stop me', 'Three stand around a box, and the fourth still has a clear way']),
      },
    ],
    done: say(['轮到你，就得走', '顺着线，几格都行。不拐弯，不跳子。'], ['One move each, no passing', 'As far as you like along a line. No turning and no jumping.']),
  },
  {
    id: 'reopen',
    rule: 'wufang',
    title: t('开方', 'Open and close'),
    about: t('一个方，用了又用', 'One square, many stones'),
    picture: 'b..b./b..../..abb/.a.../.aa.b',
    ties: [],
    way: 'c3-c2',
    tasks: [
      {
        lay: 'b..b./b..../...bb/.aa../.aa.b',
        tie: 'b2 c2 b1 c1',
        want: (p) => p.sure(),
        ...say(['你的方，还能再用', '挪一个子出来，一格就够。下一步挪回去，又成一方。'], ['Use your square again', 'Move one stone out by a step. Next turn you move it back, and it counts again.']),
        not: tooFar,
      },
      {
        first: 'd5-e5',
        want: (p) => p.gains(),
        ...say(['现在挪回去', '四子又围住了，就又是一方'], ['Now move it back', 'Four around the box again, and it is a square again']),
        not: close,
      },
      say(['又掐一子', '一开一合，两步掐一子'], ['Another one', 'Open and close: two moves, one stone']),
      {
        first: 'a4-a2|a5-a2',
        want: (p) => p.sure(),
        ...say(['再开一回，当心', '我有个子贴着你的方。那个角一空，它就钻进来了。'], ['Again, but look out', 'One of mine stands next to your square. Leave that corner, and it slips in.']),
        not: (move) => (move.startsWith('b2') ? say(['这个角不能动', '你前脚走，我后脚就占了。换一个角。'], ['Not that corner', 'You step out, I step in. Open another one.']) : tooFar),
      },
      {
        first: 'e3-e4|d3-d4',
        want: (p) => p.gains(),
        ...say(['合上它', '我这一步，没够着你'], ['Close it', 'My move did nothing to stop you']),
        not: close,
      },
      say(['再掐一子', '掐了它，我就剩四子了'], ['And another', 'That leaves me with four']),
    ],
    done: say(
      ['一开一合，掐一子', '宁夏、新疆管这叫倒头方，不算数。咱这搭算。'],
      ['Open, close, take', 'In Ningxia and Xinjiang the same square does not count twice running. Here it does.'],
    ),
  },
  {
    id: 'win',
    rule: 'wufang',
    title: t('输赢', 'How it ends'),
    about: t('剩下三子，就输了', 'Down to three stones'),
    picture: 'b..b./...../.aa../.aaa./b....',
    ties: ['b3 c3 b2 c2'],
    tasks: [
      {
        lay: '...bb/...bb/...../aa.../a...a',
        want: 'e1-b1',
        ...say(['我只剩四子了', '你再成一方，看我还下得成不'], ['I have four stones left', 'Make one more square, and see what becomes of me']),
        not: say(['先成方', '你三子围着一格，还有一子够得着'], ['Make the square', 'Three are waiting, and the fourth can reach them']),
      },
      say(['没有散子，方也拆得', '我四子都在方里头。没别的可掐，就掐得方里的了。'], ['No loose stones left', 'All four are in the square. When nothing is loose, even a square can be broken.']),
      {
        lay: 'bba../bba../a..a./...../a...a',
        aside: say(['不够四子，我输了', '三子围不成方，没法下了。这盘归你。'], ['Three left, and I have lost', 'Three stones can never make a square. The game is yours.']),
        want: 'd3-b3',
        ...say(['我要是走不动了呢', '我四子挤在角上，就剩一个口子能出来。你把它堵死。'], ['What if I cannot move?', 'My four are stuck in a corner with one way out. Shut it.']),
        not: say(['我还走得动', '再看看，角上这四子从哪搭出得来'], ['I can still move', 'Look again. Where do my four in the corner get out?']),
      },
      {
        first: 'xb3',
        aside: say(['走不动了，再逼子', '两家再各掐一子。我先掐，掐完还归我走。'], ['Blocked, so we exchange again', 'Each side takes one more. I go first, and then I move.']),
        ...say(['你也掐我一子', '走不动不算输。可我就剩四子了，掐哪个都行。'], ['Now you take one', 'Being blocked does not lose the game. But I have only four. Take any of them.']),
      },
    ],
    done: say(
      ['不够四子，就输了', '走不动不算输，再逼一回子。各走二十步都没成方，就比谁掐得多。'],
      ['Fewer than four loses', 'If blocked, we exchange again. Twenty quiet moves each, and the most stones taken wins.'],
    ),
  },
  {
    id: 'game',
    rule: 'wufang',
    title: t('试手', 'Your first game'),
    about: t('跟碎娃下一盘', 'Against the Kid'),
    picture: 'b.aa./.baab/.bb.a/a.b../.....',
    ties: ['c5 d5 c4 d4'],
  },
  {
    id: 'line',
    rule: 'qifang',
    title: t('成溜', 'A full line'),
    about: t('占满一道线，掐三子', 'Edge to edge takes three'),
    picture: '......./..bbb../......./aaaaaaa/......./.bb..b./.......',
    ties: ['a4 b4 c4 d4 e4 f4 g4'],
    tasks: [
      {
        lay: '',
        ...say(['头一子，丢正当中', '盘大了，老规矩也来了：先手占中'], ['First stone in the centre', 'A bigger board, and an old custom: whoever begins takes the middle']),
      },
      {
        first: 'c6 c4 d6 f4 b2 b4 c2 g4 f2',
        aside: say(['两家接着丢'], ['We go on placing']),
        want: 'a4|e4',
        ...say(['你这道线，差两子', '从这边到那边，一道线全占上，叫一溜'], ['Two short of a full line', 'When every point from edge to edge is yours, that is a line']),
        not: say(['看正中那道横线', '七个点，还空着两个'], ['Look along the middle row', 'Seven points, and two of them are open']),
      },
      {
        first: 'e6',
        want: 'a4|e4',
        ...say(['还差一子', '我光顾着摆自己的，没看你'], ['One more', 'I was busy with my own stones and never looked']),
        not: say(['看正中那道横线', '七个点，就空着一个了'], ['Look along the middle row', 'Seven points, and only one is open']),
      },
      say(['成了一溜，掐三子', '一溜顶三个方。先掐头一个。'], ['A line. Take three', 'It is worth three squares. Here goes the first.']),
      more(2),
      more(1),
    ],
    done: say(['一溜掐三子', '横着竖着都算，斜着不算。这盘上走不动就输，末了数的是剩下的子。'], ['A line takes three', 'Across or down, never on a slant. Here a blocked side loses, and we count what is left.']),
  },
  {
    id: 'weigh',
    rule: 'qifang',
    title: t('先堵哪头', 'Which to stop'),
    about: t('一头是方，一头是溜', 'A square here, a line there'),
    picture: '..aa.../abba.b./.b.a.../.a.a.../.....a./bbbabbb/...a.a.',
    ties: [],
    tasks: [
      {
        lay: 'd4 c6 d6 b6 c7 b5 a6 b2 b4 c2 d5 e2 f3 f2 d1 a2 d7 g2 f1 f6',
        aside: say(['丢到半中间'], ['Halfway through']),
        want: 'd2',
        ...say(['我两头都差一子', '一头是方，一头是溜。你只能堵一头，堵哪头？'], ['I need one in two places', 'Here a square, there a line. You can stop only one. Which?']),
        not: say(['先堵溜', '方掐你一子，溜要掐你三子'], ['Stop the line first', 'A square costs you one stone. A line costs you three.']),
      },
      {
        first: 'c5 xb4',
        aside: say(['我成方，掐你一子'], ['Then I take my square']),
        want: 'd3',
        ...say(['看看你堵的那一子', '它正好在你自己的线上。竖着数一数。'], ['Look at your blocking stone', 'It stands on a line of your own. Count down the column.']),
        not: say(['竖着看，正中那道线', '七个点，就空着一个'], ['Look down the middle', 'Seven points, and only one is open']),
      },
      say(['竖着也是溜，掐三子', '一堵，倒给你自己堵出一溜来'], ['Down counts too. Take three', 'You blocked my line and built your own']),
      more(2),
      more(1),
    ],
    done: say(['先看溜，再看方', '堵的时候也替自己瞅一眼，一子能顶两子用'], ['Lines first, then squares', 'And when you block, look for a point that helps you as well']),
  },
  {
    id: 'shuttle',
    rule: 'qifang',
    title: t('来回掐', 'To and fro'),
    about: t('一子来回，步步都掐', 'One stone, taking every move'),
    picture: '.b...b./b...b../......b/aaa.aaa/......./..aa.../b.aa.bb',
    ties: [],
    way: 'd2-d4',
    tasks: [
      {
        lay: '.b...b./b...b../......b/aaaaaaa/......./..a..../b.aa.bb',
        tie: 'a4 b4 c4 d4 e4 f4 g4',
        want: 'd4-d2',
        ...say(['你这一溜，还有用处', '正当中那个子，往下滑两格，看它碰上了谁'], ['Your line can work again', 'Slide the middle stone down two points, and see what it joins']),
        not: say(['动正当中那个子', '顺着竖线，往下走两格'], ['The one in the middle', 'Two points down along its column']),
      },
      say(['出了溜，进了方', '掐一子'], ['From line to square', 'Take one']),
      {
        first: 'e6-d6|f7-d7',
        want: 'd2-d4',
        ...say(['我去堵，晚了一步', '让它回去，溜就又合上了'], ['I come a step too late', 'Send it back, and the line is whole again']),
        not: say(['让它原路回去', '回到正当中'], ['Back the way it came', 'Up to the centre again']),
      },
      say(['回来掐三子', '去也掐，回也掐。先掐头一个。'], ['And three on the way back', 'It takes going and coming. Here goes the first.']),
      more(2),
      more(1),
      {
        first: 'f1-f2|g1-g2|a1-a2|g5-g6|b7-c7',
        want: 'd4-d2',
        ...say(['再走一趟', '我就剩四子了'], ['Once more', 'I have four left']),
        not: say(['还是那个子', '往下走两格'], ['The same stone', 'Two points down']),
      },
      say(['最后一子', '掐了它，我就不够四子了'], ['The last one', 'Without it I am below four']),
    ],
    done: say(
      ['去也掐，回也掐', '山东人管这叫来回悠，像荡秋千，是最得意的局面'],
      ['It takes both ways', 'In Shandong they say it is like a child on a swing, and nothing beats it'],
    ),
  },
];

export const isPlan = (l: Card | Plan): l is Plan => 'tasks' in l;

/** What he says beside you while you play the child. */
export const REMARKS = {
  begin: say(['碎娃来了，你先丢', '我坐你边上，该说的时候说一句'], ['Here is the Kid. You begin', 'I will sit beside you, and speak up when it matters']),
  chance: say(['你能成方了', '看你那三子，哪个角还空着'], ['You can make a square', 'Look at your three stones. Which corner is open?']),
  slide: say(['走一步就能成方', '看哪个子滑得过去'], ['A square is one move away', 'See which stone can slide into place']),
  square: say(['头一个方，好', '掐谁呢？看他哪三子快成方了，掐里头一个最好。'], ['Your first square. Good', 'Whom to take? Best is one of three that are about to close.']),
  first: say(['头一个方，好', '这会儿掐谁都行。拣个夹在你子中间的，省得它碍事。'], ['Your first square. Good', 'Any of them will do. One that stands among your stones is a good choice.']),
  slip: say(['慢着，他就差一子了', '看他这几子。你这一步，悔不悔？'], ['Wait a moment', 'These stones need only one more. Do you want your move back?']),
  again: say(['想好了再来', '挡住他。要是自己能成方，那更好。'], ['Take your time', 'Stop the Kid. If you can make a square yourself, better still.']),
  lucky: say(['算你运气好', '那个方碎娃没看见。可不能回回指望这个。'], ['You were lucky', 'The Kid never saw that square. Do not count on it.']),
  his: say(['碎娃成了一方', '掐你一子，不打紧。早些成你自己的方，子就护住了。'], ['The Kid made a square', 'One stone gone, no harm done. Make your own soon, and yours are safe.']),
  press: say(['丢满了，该逼子', '他先掐了你一个。你也掐他一个，拣挨着你子的，才腾得出路来。'], ['The board is full', 'Take one of the Kid’s beside your own stones, so that they have room to move']),
  blocked: say(['走不动了，再逼子', '两家再各掐一子。拣挨着自己子的掐，把路腾宽些。'], ['Blocked. Exchange again', 'Each side takes one more. Take one beside your own stones, and make yourself some room.']),
  move: say(['该走子了', '一人一步，顺着线滑。看哪个子能滑成一个方。'], ['Now you move', 'One move each, sliding along a line. Which stone can reach a square?']),
  open: say(['你有个方，拿来用', '挪一个子出来，下一步再合上，又掐一子'], ['You have a square. Use it', 'Move a stone out, and back again next turn. That takes one more.']),
  few: say(['碎娃就剩四子了', '再成一方，这盘就是你的'], ['The Kid has four left', 'One more square, and the game is yours']),
  // These follow the sentence that tells how the game ended.
  won: say(['你赢了', '下成这样，能自己开局了。'], ['You won', 'You are ready to set up a game of your own.']),
  lost: say(['这盘归碎娃了', '不打紧，谁都是输着学会的。'], ['This one goes to the Kid', 'Never mind. Losing is how everybody learned.']),
  drawn: say(['和了', '谁也没赢谁。再下一盘，见个高低。'], ['A draw', 'Nobody won. Play another and settle it.']),
} satisfies Record<string, Line>;

export type Remark = keyof typeof REMARKS;
