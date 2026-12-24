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
      apple: { title: 'iPhone or iPad', text: 'Open the [web version](play/) in Safari, tap …, Share, View More and Add to Home Screen in turn, and skip what is not there. Do it before your first game: Safari itself throws away what you have played when you have been away for a while.' },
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

  how: {
    title: 'How to play Diufang: some level ground and a few lines',
    about: 'The small board, five lines by five, with thirteen stones against twelve. Placing, squares, pinching, the exchange and moving, explained from beginning to end, with a board to print and lay on the table.',
    picture: 'On the grey bricks of a courtyard, a board of five lines by five in chalk. One side plays with apricot stones, the other with bits of broken tile. A palm-leaf fan lies beside it.',
    lead: 'This is the small board, five lines by five. Once you know these few things you can play wherever there is a patch of level ground, without a phone.',
    kit: {
      title: 'What you need',
      picture: 'The chalk board is still empty. Twelve bits of tile wait on the left, thirteen apricot stones on the right.',
      lines: [
        'Draw five lines across and five lines down.',
        'How large is a box? One man from Shaanxi remembers it as “[four fingers spread](@kang)”.',
        'One side has thirteen stones and the other twelve. Anything will do, as long as you can tell the two apart. In Liquan they used “[clods of earth, pebbles, apricot stones, peach stones, stalks, twigs, leaves](@lu37)”. Here it is apricot stones against broken tile.',
      ],
    },
    shots: {
      place: { picture: 'Two apricot stones and two bits of tile on the board, and another apricot stone coming down on a point.', text: 'Stones go where two lines cross.' },
      dead: { picture: 'Four apricot stones hold the corners of one box, with a red thread around them. A bit of tile beside them is crossed out.', text: 'The apricot stones have made a square and pinched one tile. Crossed out, it still holds its point until the board is full.' },
      double: { picture: 'Six apricot stones in two rows with a red thread around all of them. Two bits of tile are ringed.', text: 'Two squares side by side. The last stone came down in the middle and takes two at once.' },
      loose: { picture: 'Four bits of tile form a square at the top right, and two others are ringed. At the bottom left, four apricot stones have just closed a square.', text: 'The four tiles at the top right form a square and cannot be touched. The two that are ringed are loose: pinch either.' },
      press: { picture: 'The board is full. One apricot stone and one bit of tile are ringed.', text: 'The board is full. The tiles pinch first, then the apricot stones, one each.' },
      move: { picture: 'An apricot stone is ringed, and the five points it can reach are dabbed with chalk.', text: 'The ringed stone can go wherever there is a dab of chalk. Two steps up it completes a square.' },
      open: { picture: 'Three apricot stones around a box. The fourth has stepped out by one and is ringed; the corner it left is dabbed with chalk.', text: 'One step out, and back again on the next turn: another square, and another tile.' },
      end: { picture: 'Six apricot stones are left on the board, and only three bits of tile.', text: 'Three tiles can never make a square. The apricot stones have won.' },
      stuck: { picture: 'Four bits of tile are crowded into a corner, and apricot stones stand on every way out.', text: 'Shut into the corner, the four tiles cannot make a single move.' },
    },
    worth: ['takes one', 'takes two', 'takes three', 'takes four', 'takes five'],
    learn: { title: 'Rather learn by doing?', text: 'In the lessons of the game the board is laid out for you, and somebody beside you speaks up when it matters. Each takes a minute or two.', link: 'Learn' },
    sheet: {
      title: 'Print one',
      lead: 'A sheet of A4 with a board large enough for bottle caps and beans, and the rules printed under it. Lay it on the table, for old and young.',
      save: 'On a phone you can also touch and hold the picture to save it, and send it to a copy shop.',
      link: 'Download the PDF',
      file: 'Diufang board',
      picture: 'A sheet of A4: at the top a board of five lines by five, below it the rules.',
      line: 'A board game from the fields of Guanzhong',
      one: 'One square takes one',
      two: 'Two squares take two',
      kit: 'For two, thirteen stones against twelve: pebbles, beans, bottle caps, whatever you can tell apart.',
      rules: [
        ['Placing', 'Thirteen begins. Take turns to put one stone where two lines cross, until the board is full.'],
        ['A square', 'Four of your stones on the corners of one box take one stone of the other side, whichever you like.'],
        ['Dead stones', 'What is taken while placing stays on its point, marked, and counts for nothing. When the board is full, it comes off.'],
        ['Loose stones', 'Stones in no square have to be taken first. Only when there are none may you break a square.'],
        ['The exchange', 'With the dead off, each side takes one stone of the other. Twelve takes first.'],
        ['Moving', 'Twelve begins. One move each, straight along a line, as far as the way is clear. A new square takes a stone, too. Move a stone out of your square and, on your next turn, back again: that counts as well.'],
        ['The end', 'With fewer than four stones you have lost. If you cannot move, hold another exchange, taking first, and go on. After twenty moves each without a square, whoever has taken more wins.'],
      ],
      yours: 'Do you know it differently?',
      scan: 'Every county plays it in its own way. Scan this to see how, to play against the computer, or to tell us yours.',
    },
    other: 'When the small board feels small, there is one of seven lines by seven, where a full line takes three. And the next county has rules of its own.',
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
