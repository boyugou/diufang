import type { Text } from '../i18n';

/** A word of the game with its one fixed translation, in the form it takes inside a sentence. */
export interface Term extends Text {
  /** Standard Mandarin reading; the local accents differ. */
  pinyin: string;
  gloss: Text;
}

/** In reading order: the kit, the three phases, the shapes, the stones, the turns of play, the people. */
export const TERMS = {
  diufang: {
    zh: '丢方',
    en: 'Diufang',
    pinyin: 'diū fāng',
    gloss: {
      zh: '“丢”是把子放下去，“方”是四子占住一格。关中各县叫法不一，填方、丁方、顶方、搭方、搁方、栽方、掐方，说的都是它。',
      en: '丢 is to put a stone down, 方 is a square. Other counties say tianfang, dingfang, dafang, gefang, zaifang or qiafang.',
    },
  },
  point: {
    zh: '点',
    en: 'point',
    pinyin: 'diǎn',
    gloss: {
      zh: '两道线交叉的地方，子就落在这里。山东叫“花”；周至把七道线、五道线的棋盘叫“七花”“五花”。',
      en: 'Where two lines cross. Stones stand on the points, not in the boxes. In Shandong a point is called a flower.',
    },
  },
  stone: {
    zh: '子',
    en: 'stone',
    pinyin: 'zǐ',
    gloss: {
      zh: '土块、石子、杏核、树枝，两家分得清就行。周至叫“码”，宁夏、新疆叫“马”。',
      en: 'A playing piece. Clods, pebbles, apricot stones and twigs all serve, as long as the two sides can be told apart.',
    },
  },
  first: {
    zh: '先手',
    en: 'first player',
    pinyin: 'xiān shǒu',
    gloss: { zh: '先丢子的一家。', en: 'The side that places the first stone.' },
  },
  second: {
    zh: '后手',
    en: 'second player',
    pinyin: 'hòu shǒu',
    gloss: { zh: '后丢子的一家。', en: 'The side that places second.' },
  },

  place: {
    zh: '丢子',
    en: 'place',
    pinyin: 'diū zǐ',
    gloss: {
      zh: '头一步：一人一子，轮着往点上放。放下的子这时候不动。',
      en: 'The first phase. Players take turns putting a stone on an empty point. Nothing moves yet.',
    },
  },
  exchange: {
    zh: '逼子',
    en: 'exchange',
    pinyin: 'bī zǐ',
    gloss: {
      zh: '丢完以后、走子以前，两家掐掉对方几子，腾出走路的地方。这个名字是山东五虎棋的叫法，周至管这叫留“活路”。',
      en: 'The step between placing and moving. Stones are pinched on both sides, which makes room to move. The name comes from Shandong.',
    },
  },
  move: {
    zh: '走子',
    en: 'move',
    pinyin: 'zǒu zǐ',
    gloss: {
      zh: '最后一步：一人一步，沿着线走自己的子。',
      en: 'The last phase. Players take turns moving one of their own stones along the lines.',
    },
  },
  pinch: {
    zh: '掐',
    en: 'pinch',
    pinyin: 'qiā',
    gloss: {
      zh: '吃掉对家的子，凑成了形才能掐。别处也叫提、打、摘、卡。',
      en: 'To take an enemy stone, the reward for completing a shape.',
    },
  },

  square: {
    zh: '方',
    en: 'square',
    pinyin: 'fāng',
    gloss: { zh: '自己的四子占住一个小格的四角。', en: 'Four stones of one side on the corners of one box.' },
  },
  double: {
    zh: '双方',
    en: 'double square',
    pinyin: 'shuāng fāng',
    gloss: {
      zh: '两个方并排，六子。周至叫“塔”，新疆叫“塔子”。',
      en: 'Two squares side by side, six stones in all. Zhouzhi and Xinjiang call it a tower.',
    },
  },
  line: {
    zh: '溜',
    en: 'line',
    pinyin: 'liù',
    gloss: {
      zh: '自己的子把一道线从头到尾连满。周至叫“龙”，山东叫“大棍”，东北叫“大边”。',
      en: 'One line of the board filled from border to border. Zhouzhi calls it a dragon, Shandong a big stick.',
    },
  },
  edgeLine: {
    zh: '边溜',
    en: 'edge line',
    pinyin: 'biān liù',
    gloss: { zh: '贴着棋盘边的溜。', en: 'A line along the border of the board.' },
  },
  innerLine: {
    zh: '中溜',
    en: 'inner line',
    pinyin: 'zhōng liù',
    gloss: { zh: '不贴边的溜。', en: 'Any line that is not on the border.' },
  },
  diagonal: {
    zh: '斜',
    en: 'diagonal',
    pinyin: 'xié',
    gloss: {
      zh: '斜着连成一串，两头都顶到边。三子叫三斜，四子叫四斜。',
      en: 'Stones on a slant that touch the border at both ends, named by their number.',
    },
  },
  fullDiagonal: {
    zh: '通天',
    en: 'full diagonal',
    pinyin: 'tōng tiān',
    gloss: {
      zh: '从一个角斜到对面的角。',
      en: 'A diagonal from one corner to the opposite corner. The name means reaching the sky.',
    },
  },
  bigClaw: {
    zh: '大老虎爪',
    en: 'big tiger claw',
    pinyin: 'dà lǎo hǔ zhuǎ',
    gloss: { zh: '正中一子，四个角各一子。', en: 'One stone on the centre and one on each corner of the board.' },
  },
  smallClaw: {
    zh: '小老虎爪',
    en: 'small tiger claw',
    pinyin: 'xiǎo lǎo hǔ zhuǎ',
    gloss: {
      zh: '正中一子，斜着挨它的四个点各一子。',
      en: 'One stone on the centre and one on each of the four points diagonal to it.',
    },
  },
  palace: {
    zh: '九宫',
    en: 'palace',
    pinyin: 'jiǔ gōng',
    gloss: {
      zh: '棋盘正中三道乘三道的一块，里头画着斜线，跟象棋的九宫一样。',
      en: 'The three by three block at the centre with its diagonals drawn in, as in Chinese chess.',
    },
  },

  loose: {
    zh: '散子',
    en: 'loose stone',
    pinyin: 'sǎn zǐ',
    gloss: { zh: '没有凑进任何一个形里的子。', en: 'A stone that is part of no shape.' },
  },
  dead: {
    zh: '死子',
    en: 'dead stone',
    pinyin: 'sǐ zǐ',
    gloss: {
      zh: '丢子时叫人掐了、还没拿走的子。它凑不了方，却占着那个点，谁也丢不进去。',
      en: 'A stone pinched during placing and left where it was. It counts for nobody, but its point stays blocked until placing is over.',
    },
  },

  reopen: {
    zh: '开方',
    en: 'open a square',
    pinyin: 'kāi fāng',
    gloss: {
      zh: '把自己的方挪开一子，下一步再走回来合上，又算一方。',
      en: 'To move a stone out of your own square and back again on the next turn, so that the square scores once more.',
    },
  },
  repeat: {
    zh: '倒头方',
    en: 'repeat square',
    pinyin: 'dào tóu fāng',
    gloss: {
      zh: '刚凑成的方，拆开又合上。宁夏、新疆的规则里不算数。',
      en: 'A square that has just been made, then opened and closed again. It earns nothing in Ningxia and Xinjiang.',
    },
  },
  surround: {
    zh: '围',
    en: 'surround',
    pinyin: 'wéi',
    gloss: {
      zh: '把对家连着的一片子围得四面没有空点，整片提走。只有“围方”这么下。',
      en: 'To leave a group of enemy stones with no empty point beside it, which lifts the whole group.',
    },
  },
  longLegs: {
    zh: '长腿',
    en: 'long legs',
    pinyin: 'cháng tuǐ',
    gloss: {
      zh: '子能顺着线一步走到底。周至、蓝田的说法。',
      en: 'The rule that a stone may travel as far along a line as the way is clear.',
    },
  },
  shortLegs: {
    zh: '短腿',
    en: 'short legs',
    pinyin: 'duǎn tuǐ',
    gloss: { zh: '子一步只走一格。', en: 'The rule that a stone moves one point at a time.' },
  },
  blocked: {
    zh: '撑死',
    en: 'blocked',
    pinyin: 'chēng sǐ',
    gloss: { zh: '轮到自己，却一步也走不动。', en: 'Having nowhere to move when your turn comes.' },
  },
  draw: {
    zh: '和棋',
    en: 'draw',
    pinyin: 'hé qí',
    gloss: { zh: '谁也没赢谁。', en: 'A game that nobody wins.' },
  },

  master: {
    zh: '高方',
    en: 'master',
    pinyin: 'gāo fāng',
    gloss: {
      zh: '方下得好的人，宁夏、新疆这么叫。在新疆，他来得再晚，大家也给他让个好位置。',
      en: 'A strong player, in Ningxia and Xinjiang. In Xinjiang such a player gets a good place at the board even when late.',
    },
  },
  kibitz: {
    zh: '吊方',
    en: 'kibitz',
    pinyin: 'diào fāng',
    gloss: {
      zh: '“你下我给你参谋”，站在边上给人出主意。宁夏海原的说法。',
      en: 'To give advice from the side. Heard in Haiyuan, Ningxia.',
    },
  },
  merciless: {
    zh: '臭方',
    en: 'stinker',
    pinyin: 'chòu fāng',
    gloss: { zh: '下棋不给人留情面的人。新疆的说法。', en: 'A player who shows no mercy. Heard in Xinjiang.' },
  },
  sweep: {
    zh: '一梭',
    en: 'three straight',
    pinyin: 'yì suō',
    gloss: {
      zh: '连赢三盘。在新疆，这样才算真赢。',
      en: 'Three wins in a row, which is what it takes to win a match in Xinjiang.',
    },
  },
  halfStep: {
    zh: '半步子',
    en: 'half-stepper',
    pinyin: 'bàn bù zi',
    gloss: {
      zh: '连输三盘的人，对手这么打趣他。新疆的说法。',
      en: 'What the winner calls you, kindly enough, when you have lost three in a row. Heard in Xinjiang.',
    },
  },
} satisfies Record<string, Term>;

export type TermId = keyof typeof TERMS;
