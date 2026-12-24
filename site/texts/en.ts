import type { Texts } from '../languages';

const en: Texts = {
  name: 'Diufang',
  skip: 'Skip to the text',
  menu: 'Contents',
  play: 'Play',
  resume: 'Play on',
  pages: { how: 'How to play', rules: 'Local rules', story: 'Origins', yours: 'Tell us', take: 'Take it home' },

  front: {
    title: 'Diufang: a board game from the fields of Guanzhong',
    about: 'A folk board game from northwest China. Scratch a few lines into the ground, pick up pebbles, break some twigs: four stones around one box make a square. Free, nothing to install.',
    picture: 'In the shade of a tree, a board of five lines by five scratched into the yellow earth, the name 丢方 carved beside it, an enamel mug and a rough bowl. A red thread runs around four pebbles that hold the corners of one box; a twig next to them is ringed, about to be taken.',
    lines: ['A board game from the fields of Guanzhong, the plain around Xi’an in China.', 'Scratch a few lines into the ground. You pick up pebbles, I break some twigs, and we begin.'],
    see: 'How it goes',

    how: {
      title: 'How it goes',
      lead: 'A game takes a few minutes, and these five steps are all there is. Begin on the small board, five lines by five.',
      place: { title: 'Placing', text: 'One side gathers pebbles, the other breaks twigs. Take turns to put one on a point, where two lines cross, never inside a box. What lies there stays there, until every point is taken.', picture: 'Three pebbles and two twigs on the board, and another pebble coming down on a point.' },
      form: {
        title: 'A square, and a pinch',
        text: 'Four stones of yours on the corners of one box make a square, a fang. A square lets you pinch one stone off the other side, whichever you like.',
        picture: 'Four pebbles on the corners of one box with a red thread around them. The three twigs of the other side are ringed: one of them may be pinched.',
        corner: 'Put the pebble on the empty corner',
        twig: 'Pinch this twig',
        first: 'Three corners are yours and one is empty. Tap it to put a pebble there.',
        then: 'A square. Three twigs are ringed: pinch whichever you like.',
        done: 'That one is yours. The whole game turns on this.',
        again: 'Once more',
      },
      exchange: { title: 'The exchange', text: 'The board is full and nobody can move. Each side pinches one stone of the other, which makes room.', picture: 'All twenty-five points are taken. One pebble and one twig are ringed, to be lifted off.' },
      move: { title: 'Moving', text: 'One move each, along a line, as far as the way is clear. A square made by moving earns a pinch as well.', picture: 'A pebble is ringed, and so are the points it can reach upwards and to the right. Two steps up it would complete a square.' },
      end: { title: 'The end', text: 'Whoever is left with fewer than four stones can make no more squares, and has lost.', picture: 'Seven pebbles are left on the board, and only three twigs.' },
      more: 'All of it in detail, with a board to print and lay on the table',
    },

    story: {
      title: 'Where it comes from',
      lead: 'Nobody can say who thought of it, or how long ago. The county gazetteers give it a few lines; the rest lives with the people who play. We have copied out what we could find, and say where each piece comes from.',
      quotes: [
        { text: 'The two squat down, and it is war', from: 'Qianxian. Xu Yingshe, 2026' },
        { text: 'With nothing to do, you find a few old friends and play Diufang', from: 'Liquan. Lu Yuegang, Daguo guamin' },
        { text: 'They fight until the sky goes dark, and forget the work they came to do', from: 'Baoji. Baoji Daily, 2021' },
      ],
      more: 'What is written, what the old players say, and what nobody has found out yet',
    },

    rules: {
      title: 'From place to place',
      lead: 'In the next county it has another name, and the rules change with it.',
      more: 'Ten sets of rules, a page for each: what is different, what is recorded, and what we had to add',
    },

    take: {
      title: 'Take it home',
      lead: 'It costs nothing, has no advertisements, asks for no account and does not keep track of you.',
      web: { title: 'On the web', text: 'Open it and play. Once it has been open, it works without a connection too.', link: 'Play' },
      file: { title: 'On a computer', text: 'The whole game is one file of {size} MB. Double-click it, and it opens in your browser, ready to play. Keep it on a stick, or send it on.', link: 'Download diufang.html' },
      apk: { title: 'Android phone or tablet', text: 'Download it, tap it and follow the steps. It is {size} MB, and goes online only when you play somebody elsewhere.', link: 'Download diufang.apk' },
      android: { title: 'Android phone or tablet', text: 'Open the [web version](play/) in Chrome, tap ⋮ at the top right, then “Add to Home screen”. After that it opens from its icon, without a connection too.' },
      apple: { title: 'iPhone or iPad', text: 'Open the [web version](play/) in Safari, tap Share (if it is not there, tap … first), then “Add to Home Screen”. Do it before your first game: Safari itself throws away what you have played when you have been away for a while.' },
      mac: { title: 'Mac', text: 'Open the [web version](play/) in Safari and choose “Add to Dock” from the File menu. Here, too, do it before your first game.' },
      wechat: 'If you are reading this inside WeChat, tap … at the top right first, then the line that names a browser or Safari.',
      paper: { title: 'On paper', text: 'Print the board, lay it on the table, and take a handful of beans each. The rules are printed on it too.', link: 'Print the board' },
    },

    yours: {
      title: 'How did you play it?',
      text: 'Does a full line take a stone, or three? Who loses when nobody can move? What was it called in your village? Most of this was never written down. If you have played it, you know. One sentence is enough.',
      link: 'Tell us',
      picture: 'At night, an oil lamp lights the board on the ground. Peanut shells lie beside it.',
    },
  },

  footer: {
    line: 'The game belongs to everybody. Play it, and pass it on.',
    source: 'The [source](source) is open under the [Apache-2.0](licence) licence. The typefaces are ZCOOL XiaoWei, Ma Shan Zheng and Noto Sans SC, all under the SIL Open Font License.',
    pictures: 'The photographs were taken in the game’s own scenes. This site sets no cookies and does not count its visitors.',
    tell: 'Found a mistake? [Tell us](issues).',
  },

  lost: { title: 'Nothing here', text: 'The page you were looking for is gone, or was never there.', link: 'To the front page' },

  names: [
    ['丢方', 'Liquan', 'diūfāng'],
    ['丁方', 'Baoji, Weicheng', 'dīngfāng'],
    ['顶方', 'Zhouzhi, Huxian', 'dǐngfāng'],
    ['填方', 'Baoji', 'tiánfāng'],
    ['搭方', 'Zhouzhi, Huxian', 'dāfāng'],
    ['掐方', 'Huaxian, Qinghai', 'qiāfāng'],
    ['蹴方', 'Lantian', 'cùfāng'],
    ['栽方', 'Danfeng', 'zāifāng'],
    ['搁方', 'Yan’an', 'gēfāng'],
    ['滴方', 'Yan’an', 'dīfāng'],
    ['结方', 'Yan’an', 'jiéfāng'],
    ['下方', 'Qianyang, Ningxia, Xinjiang', 'xiàfāng'],
    ['插方', 'Huainan, Funan', 'chāfāng'],
  ],
};
export default en;
