// Everything the site says in Chinese, apart from the rules, their stories and the glossary, which it takes from
// src/content. The other languages have the same keys. [words](where) is a link: to a page of the site, to a place on
// it (#where), into the game (play/where), or to one of the places that site.tsx knows by name.
export default {
  name: '丢方',
  skip: '跳到正文',
  menu: '目录',
  play: '开局',
  resume: '接着下',
  pages: { how: '咋下', rules: '各地的下法', story: '来历', yours: '你们那搭咋下', take: '带回家' },

  front: {
    title: '丢方：小时候在地头下的那种棋',
    about: '关中的地头棋。地上划几道线，你捡石子，我折树枝，四颗子围住一格就叫方。点开就能下，不用装，不要钱。',
    picture: '树荫底下的黄土地上，用树枝划出五横五竖的棋盘，旁边刻着“丢方”两个字，还放着搪瓷缸子和粗瓷碗。四颗石子围住一格，拉着一道红线；边上一截树枝圈了起来，要叫人掐掉。',
    lines: ['关中的地头棋', '地上划几道线', '你捡石子', '我折树枝', '蹲下来就能下'],
    see: '咋下',

    how: {
      title: '咋下',
      lead: '一盘几分钟，规矩就这五条。头一回下，先用五横五竖的小盘。',
      place: { title: '丢子', text: '一家拾石子，一家折树枝，一人一子，轮着往点上丢。线跟线交叉的地方叫点；子不进格子。丢下去就不动了，丢满为止。', picture: '棋盘上丢了三颗石子、两截树枝，又一颗石子正往点上落。' },
      form: {
        title: '成方 掐子',
        text: '自己的四颗子占住一格的四个角，就成了一方。成一方，掐对家一子，掐哪颗由你挑。',
        picture: '四颗石子占住一格的四个角，拉着一道红线；对家的三截树枝都圈了起来，由你挑一截掐掉。',
        corner: '把石子丢在空着的角上',
        twig: '掐掉这一截树枝',
        first: '三个角都有了，还空着一个。点一下，把石子丢上去。',
        then: '成了一方。圈起来的三截树枝，你挑一截掐掉。',
        done: '这一截就归你了。下丢方，来来回回就为这个。',
        again: '再来一回',
      },
      exchange: { title: '逼子', text: '丢满了，谁也没处走。两家各掐对方一子，腾出路来。', picture: '二十五个点都丢满了，圈出一颗石子、一截树枝，要拿掉。' },
      move: { title: '走子', text: '一人一步，顺着线走，前头没子挡着，走几格都行。走成了方，照样掐。', picture: '一颗石子圈了起来，往上、往右能走到的点都做了记号。再往上走两格，就成一方。' },
      end: { title: '输赢', text: '谁剩下不够四子，再也凑不成一方，谁就输。', picture: '棋盘上剩七颗石子，树枝只剩三截。' },
      more: '从头到尾细说一遍，还有一张能印出来铺在桌上的棋盘',
    },

    story: {
      title: '来历',
      lead: '丢方是谁想出来的，有多少年了，没人说得清。县志里写它的就几行，别的都在会下的人嘴里。找得到的，我们都抄了下来，写明出自哪里。',
      quotes: [
        { text: '两人圪蹴下来就开战', from: '乾县。徐应社，2026年' },
        { text: '没事了，找上几个老哥们儿“丢方”', from: '礼泉。卢跃刚《大国寡民》' },
        { text: '直杀得天昏地暗，战得忘了自己要做的活计', from: '宝鸡。《宝鸡日报》，2021年' },
      ],
      more: '书上咋写的，老人咋说的，哪些还没人知道',
    },

    rules: {
      title: '各地',
      lead: '换个县，名字就变了，规矩也跟着变。你们村叫它啥？',
      more: '十套规矩，一套一页：跟别处哪里不一样，哪些有记载，哪些是我们补的',
    },

    take: {
      title: '带回家',
      lead: '不要钱，没广告，不用注册，也不记你是谁。',
      web: { title: '网页', text: '点开就下。开过一回，没有网也打得开。', link: '开局' },
      file: { title: '电脑', text: '整副棋就一个文件，{size} MB。双击，浏览器一打开就能下。存在 U 盘里、发给别人，都行。', link: '下载 丢方.html' },
      apk: { title: '安卓手机、平板', text: '下载，点开，照着提示装上，{size} MB。除了跟人联机，它不连网。', link: '下载 diufang.apk' },
      android: { title: '安卓手机、平板', text: '用 Chrome 打开[网页版](play/)，点右上角的“⋮”，再点“添加到主屏幕”。往后点图标就开，没有网也能下。' },
      apple: { title: '苹果手机、平板', text: '用 Safari 打开[网页版](play/)，点“分享”（要是没有，先点“…”），再点“添加到主屏幕”。先放好再下，棋才留得住：只在 Safari 里下，隔得久了没来，下过的就给清掉了。' },
      mac: { title: 'Mac', text: '用 Safari 打开[网页版](play/)，点菜单“文件”里的“添加到程序坞”。也要先放好再下，道理一样。' },
      wechat: '在微信里打开的，先点右上角的“…”，再点带“浏览器”或者“Safari”的那一条。',
      paper: { title: '一张纸', text: '把棋盘印出来，铺在桌上，抓两把豆子就能下。规矩也印在上头。', link: '打印棋盘' },
    },

    yours: {
      title: '你们那搭咋下？',
      text: '连满一溜掐几子？一步也走不动了，算谁输？你们村叫它啥？这些事，书上大多没写。你下过，你就知道。说一句也行。',
      link: '说给我们听',
      picture: '夜里，一盏油灯照着地上的棋盘，边上散着花生壳。',
    },
  },

  footer: {
    line: '丢方是大家的，随便下，随便传。',
    source: '[源代码](source)按 [Apache-2.0](licence) 许可公开。字体是 ZCOOL XiaoWei、Ma Shan Zheng 和 Noto Sans SC，都是 SIL Open Font License。',
    pictures: '照片是在游戏自己的场景里拍的。这个网站不用 Cookie，也不统计谁来过。',
    tell: '哪里写错了，[告诉我们](issues)。',
  },

  lost: { title: '这里啥也没有', text: '要找的这一页不在了，也可能从来没有过。', link: '回首页' },

  /** What the game is called, and where. All of these are in docs/rules-research.md. */
  names: [
    ['丢方', '礼泉'],
    ['丁方', '宝鸡、渭城'],
    ['顶方', '周至、户县'],
    ['填方', '宝鸡'],
    ['搭方', '周至、户县'],
    ['掐方', '华县、青海'],
    ['蹴方', '蓝田'],
    ['栽方', '丹凤'],
    ['搁方', '延安'],
    ['滴方', '延安'],
    ['结方', '延安'],
    ['下方', '千阳、宁夏、新疆'],
    ['插方', '淮南、阜南'],
  ],
};
