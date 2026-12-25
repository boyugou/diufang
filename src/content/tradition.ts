// The history of the game, for the page in the app and the one on the website: what is written about it, what
// those say who play it, what it is called where, and what nobody has found yet.
//
// Only what is on record stands here, and every piece says where it is from. A link is written as [words](@name),
// with the short names from the end of docs/rules-research.md. SOURCES has the addresses of those used here.
import { joint, lang, T, tr, type Text } from '../i18n';

/** Something that was written down: when and where it was, what is said of it, and who says so. */
export interface Trace {
  /** what the app knows it by, to show it on the ground */
  id: string;
  when: Text;
  where: Text;
  text: Text;
  from: Text;
}

/** What it is called somewhere, how that is read, and where they say so. */
export interface Name {
  name: string;
  sound: string;
  where: Text;
}

export const BEGIN = T('没人说得清。', 'Nobody can say.');
export const LEAD = T(
  '是谁想出来的，有多少年了，我们找到的书都拿不出凭据。陕西各市各县的志书翻了一百六十二本，六十三本写到它，一本也就几行，剩下的都在会下的人嘴里。能抄的都抄在这里，点出处就能看见原文。',
  'Who thought of it, and how long ago? None of the books we have found has any proof. We went through the gazetteers of Shaanxi’s cities and counties, 162 volumes, and 63 of them mention the game, each in a few lines; the rest lives with the people who play. What could be copied out is here, and every source is a link. Most of them are in Chinese.',
);

/** From today backwards. What a source leaves open stays open. */
export const DIG = {
  title: T('往下挖', 'Digging down'),
  lead: T('一层一层往回追。越往下，字越淡：凭据越来越少了。', 'Layer by layer, back in time. The deeper it goes, the fainter the ink, for there is less and less to go by.'),
  layers: [
    {
      id: 'qianyang',
      when: T('2024年', '2024'),
      where: T('千阳', 'Qianyang'),
      text: T(
        '县体育馆里比丁方，来了三十多个人，有各镇选来的农民，也有县城里的人。一盘三十分钟，到了时候数子，剩得多的赢。',
        'More than thirty people meet for a tournament in the county gymnasium, farmers sent by their townships and people from the county seat. A game lasts thirty minutes. Then the stones are counted, and whoever has more has won.',
      ),
      from: T('[《宝鸡日报》](@baoji2024)，2024年', '[Baoji Daily](@baoji2024), 2024'),
    },
    {
      id: 'xian',
      when: T('2011年', '2011'),
      where: T('西安', 'Xi’an'),
      text: T(
        '文昌门外的环城公园，两位老人蹲着丢方，地上拿粉笔画的盘，一家小木棍，一家石子。一位是户县人。一位从哈萨克斯坦的“陕西村”来，他说祖先们离开陕西一百五十年了，村里的娃现在还会耍。“哈哈，真个是国际游戏。”',
        'In the park outside Wenchang Gate, two old men squat over a board in chalk, sticks against pebbles. One is from Huxian. The other has come from the “Shaanxi village” in Kazakhstan. His forefathers left Shaanxi a hundred and fifty years ago, he says, and the children there still know the game. “Haha, now this really is an international game.”',
      ),
      from: T('[《三秦都市报》](@sanqin)，2011年', '[Sanqin Metropolis Daily](@sanqin), 2011'),
    },
    {
      id: 'dabancheng',
      when: T('1992年', '1992'),
      where: T('新疆达坂城', 'Dabancheng, Xinjiang'),
      text: T(
        '两个年轻工人在地上下棋，一家碎陶片，一家石子，一盘十五分钟。边上看的是日本的棋史学者增川宏一，他从没见过这种棋，回去查了许多讲棋的书，中国的、欧洲的、美国的，都没写到。过了五年，他才打听到这叫“方”。',
        'Two young workers are playing on the ground, broken pottery against pebbles, a quarter of an hour to a game. Watching them is Kōichi Masukawa, a Japanese historian of board games, who has never seen the like. At home he goes through Chinese, European and American books and finds nothing. Five years later he learns that it is called fang.',
      ),
      from: T('[Board Game Studies](@longmen)，2002年', '[Board Game Studies](@longmen), 2002'),
    },
    {
      id: 'ningxia',
      when: T('1984年', '1984'),
      where: T('宁夏', 'Ningxia'),
      text: T(
        '一个县一个下法。宁夏体育局从这一年起，把各县的规矩归拢成一套，在固原办了头一回比赛。1986年，方棋进了全区的少数民族运动会。',
        'Every county plays by its own rules. The sports bureau of Ningxia begins to gather them into one set, and a first tournament is held in Guyuan. In 1986 the game joins the minority games of the region.',
      ),
      from: T('[国际在线](@cri)，2010年', '[China Radio International](@cri), 2010'),
    },
    {
      id: 'tongguan',
      when: T('1978年以后', 'After 1978'),
      where: T('潼关', 'Tongguan'),
      text: T(
        '县志写栽方咋下，末了一句是：“1978年后，此类活动被扑克，跳棋等代替。”',
        'The county gazetteer tells how the game is played, and ends: “After 1978 cards, Chinese checkers and the like took its place.”',
      ),
      from: T('[《潼关县志》](@tongguan)，1992年', '[Tongguan county gazetteer](@tongguan), 1992'),
    },
    {
      id: 'frunze',
      when: T('1971年', '1971'),
      where: T('中亚', 'Central Asia'),
      text: T(
        '苏尚洛用俄文写《东干人》，里头有它。盘是七道、九道的，先丢的多一子；丢满了，后丢的先拿掉他两子，再互相往下掐。五个子占两个方，叫“腰两方”；占四个方，叫“五角子”。有这么一盘：石子有个五角子，苇秆有个腰两方，苇秆先动手，打散那个五角子，就能赢。为啥能赢，没说。',
        'It has a place in Sushanlo’s Russian book on the Dungans. The board has seven lines or nine, and whoever begins has one piece more. Once the board is full, the other side first takes two of them away, and then they take from each other. Five pieces in two squares are called “two squares with a waist”, five in four squares “five corners”. In one position the pebbles have the five corners and the reeds the waist. If the reeds are first and break up the five corners, they can win. Why, it does not say.',
      ),
      from: T('[萨尔米](@salmi)转述，2006年', 'As told by [Olli Salmi](@salmi), 2006'),
    },
    {
      id: 'longmen',
      when: T('1936年以前', 'Before 1936'),
      where: T('洛阳龙门石窟', 'Longmen\u00a0Caves, Luoyang'),
      text: T(
        '万佛洞的石头地上，刻着一副横竖各十一道线的棋盘。1941年出的一本调查报告里有张照片，隐约看得见它，所以知道它刻在1936年以前。两位日本学者起先看不懂是什么棋，到陕西问了许多人，才认定是“方”。谁刻的，不知道。',
        'A board of eleven lines by eleven is scratched into the stone floor of the Wanfo Cave. It can just be made out in a photograph in a survey published in 1941, which is how we know that it is older than 1936. Two Japanese scholars could not tell what game it was for until they had asked around in Shaanxi. Who made it, nobody knows.',
      ),
      from: T('[Board Game Studies](@longmen)，2002年', '[Board Game Studies](@longmen), 2002'),
    },
    {
      id: 'baqiao',
      when: T('1909年以前', 'Before 1909'),
      where: T('西安灞桥', 'Baqiao, Xi’an'),
      text: T(
        '马渡王村的王之杰中了进士，在北京的刑部当官。他先后两回回乡守孝，一共六年，教书之余，常在树下跟乡邻丢方、下棋、讲故事，“毫无官老爷的架子”。这是将近一百年以后修志的人写的，没说从哪里听来。',
        'Wang Zhijie, from the village of Maduwang, has passed the highest examination and serves at the Ministry of Justice in Beijing. Twice he comes home in mourning, six years in all. When he is not teaching he sits under a tree with his neighbours, playing diufang and chess and telling stories, “with none of the airs of an official”. That was written down nearly a hundred years later, and the book does not say who remembered it.',
      ),
      from: T('[《灞桥区志》](@baqiao)，2003年', '[Baqiao district gazetteer](@baqiao), 2003'),
    },
    {
      id: 'dungans',
      when: T('1877到1882年', '1877 to 1882'),
      where: T('中亚', 'Central Asia'),
      text: T(
        '东干人的祖上逃到俄国。照芬兰学者萨尔米的说法，他们把这种棋也带了去。那边还叫它丢方，写作 дю\u00a0фон。盘是叉开手指在地上划的，[跟礼泉一个样](@lu37)；子是苇秆、石子、羊粪蛋。',
        'The forefathers of the Dungans flee to Russia and, as the Finnish scholar Olli Salmi has it, take the game with them. There it is called diufang to this day, and written дю\u00a0фон. The board is drawn on the ground with spread fingers, [as it is in Liquan](@lu37), and the stones are bits of reed, pebbles or sheep droppings.',
      ),
      from: T('[萨尔米](@salmi)，2006年', '[Olli Salmi](@salmi), 2006'),
    },
  ] satisfies Trace[] as Trace[],
  then: T('再往下，就只有传说了。', 'Below that, there are only legends.'),
  legends: [
    {
      id: 'huainan',
      when: T('明朝末年', 'The end of the Ming'),
      where: T('淮南', 'Huainan'),
      text: T('一家姓蔡的渔民想出来的，渔网当盘，贝壳当子。', 'A family of fishermen called Cai thought of it, with a net for a board and shells for stones.'),
      from: T('[中安在线](@huainan)，2022年', '[Anhui News](@huainan), 2022'),
    },
    {
      id: 'songyuan',
      when: T('金朝', 'The Jin dynasty'),
      where: T('松原', 'Songyuan'),
      text: T('完颜阿骨打和完颜希尹，在围棋的基础上想出来的。', 'Wanyan Aguda and Wanyan Xiyin made it out of Go.'),
      from: T('[松原文化网](@songyuan)，2011年', '[Songyuan culture website](@songyuan), 2011'),
    },
    {
      id: 'qianxian',
      when: T('汉朝', 'The Han dynasty'),
      where: T('乾县', 'Qianxian'),
      text: T('韩信排兵布阵，演练出来的。', 'General Han Xin was working out where to place his troops.'),
      from: T('[徐应社](@qianxian)，2026年', '[Xu Yingshe](@qianxian), 2026'),
    },
  ] as Trace[],
  rest: T(
    '还有不少人说它“[发源于宁夏](@cnr)”，细一点的说是[泾源](@yinchuan)。这几样说法，哪样都没拿出凭据。《宝鸡县志》说得最老实：“[起于何时，无法考稽](@baojixian)。”',
    'Many also say that it “[began in Ningxia](@cnr)”, or more exactly [in Jingyuan](@yinchuan). None of these stories comes with any proof. The Baoji county gazetteer is the most honest: “[When it began, there is no finding out](@baojixian).”',
  ),
  end: T('挖到这里，就挖不动了。', 'This is as deep as we can dig.'),
};

/** The characters in these names that look different in Traditional Chinese. scripts/fonts.py reads them here. */
const SIMPLIFIED = '丢压搁摆点结顶';
const TRADITIONAL = '丟壓擱擺點結頂';
/** How one of these names is written, and in which language: as the books have it, except for those who read traditional characters. */
export const recorded = (name: string): [name: string, tag: string] =>
  lang.value === 'hant' ? [name.replace(/./gu, (c) => TRADITIONAL[SIMPLIFIED.indexOf(c)] ?? c), 'zh-Hant'] : [name, 'zh-CN'];

/** What the game is called, and where: on the plain, north and south of it, and further away. All of these are in docs/rules-research.md. */
export const CALLED = {
  title: T('叫法', 'Names'),
  lead: T('棋是一样的棋，一个县一个叫法。查得到凭据的，都在这里。', 'One game, and a name of its own in every county. These are the ones on record.'),
  reach: T(
    '关中五十三个区县，有三十六个的志书写到它。往北一直到府谷，榆林一带多叫下方。翻过秦岭到陕南，十处地方就有七个叫法。',
    'Of the 53 counties and districts of Guanzhong, 36 have the game in their gazetteers. To the north it goes as far as Fugu, and around Yulin it is mostly called xiafang. South of the Qinling Mountains ten places have seven names for it.',
  ),
  /** Below the map on the website (site/map.tsx). */
  map: T(
    '一格一百里，一颗子一个区县。实心的，那搭有人下，有据可查；空心的，还没查到，不等于没人下。',
    'A box is 50 km wide, and every stone is a county or a district. Solid: the game is on record there. Hollow: we have found nothing yet, which does not mean that nobody plays.',
  ),
  lands: [
    {
      land: T('关中', 'Guanzhong'),
      names: [
        { name: '丢方', sound: 'diūfāng', where: T('周至、礼泉、乾县、武功、扶风、长武、耀县、长安、灞桥、未央、雁塔', 'Zhouzhi, Liquan, Qianxian, Wugong, Fufeng, Changwu, Yaoxian, Chang’an, Baqiao, Weiyang, Yanta') },
        { name: '丁方', sound: 'dīngfāng', where: T('宝鸡、渭城、淳化', 'Baoji, Weicheng, Chunhua') },
        { name: '盯方', sound: 'dīngfāng', where: T('咸阳、泾阳、礼泉、蒲城', 'Xianyang, Jingyang, Liquan, Pucheng') },
        { name: '顶方', sound: 'dǐngfāng', where: T('白水、富平、阎良、旬邑、户县、周至', 'Baishui, Fuping, Yanliang, Xunyi, Huxian, Zhouzhi') },
        { name: '填方', sound: 'tiánfāng', where: T('宝鸡、陇县、秦都', 'Baoji, Longxian, Qindu') },
        { name: '添方', sound: 'tiānfāng', where: T('凤翔', 'Fengxiang') },
        { name: '搭方', sound: 'dāfāng', where: T('户县、周至、彬县', 'Huxian, Zhouzhi, Binxian') },
        { name: '搁方', sound: 'gēfāng', where: T('长安、灞桥、旬邑', 'Chang’an, Baqiao, Xunyi') },
        { name: '下方', sound: 'xiàfāng', where: T('华县、华阴、千阳', 'Huaxian, Huayin, Qianyang') },
        { name: '栽方', sound: 'zāifāng', where: T('潼关、华阴、韩城', 'Tongguan, Huayin, Hancheng') },
        { name: '掐方', sound: 'qiāfāng', where: T('华县', 'Huaxian') },
        { name: '蹴方', sound: 'cùfāng', where: T('蓝田', 'Lantian') },
        { name: '揪方', sound: 'jiūfāng', where: T('眉县', 'Meixian') },
        { name: '摆方', sound: 'bǎifāng', where: T('凤县', 'Fengxian') },
        { name: '点方', sound: 'diǎnfāng', where: T('兴平', 'Xingping') },
      ],
    },
    {
      land: T('陕北', 'Northern Shaanxi'),
      names: [
        { name: '下方', sound: 'xiàfāng', where: T('榆林、神木、靖边、子洲、宜川', 'Yulin, Shenmu, Jingbian, Zizhou, Yichuan') },
        { name: '接方', sound: 'jiēfāng', where: T('洛川、黄陵', 'Luochuan, Huangling') },
        { name: '搁方', sound: 'gēfāng', where: T('延安、宜川', 'Yan’an, Yichuan') },
        { name: '丢方', sound: 'diūfāng', where: T('延安', 'Yan’an') },
        { name: '滴方', sound: 'dīfāng', where: T('延安', 'Yan’an') },
        { name: '结方', sound: 'jiéfāng', where: T('延安', 'Yan’an') },
        { name: '成方', sound: 'chéngfāng', where: T('延安', 'Yan’an') },
        { name: '顶方', sound: 'dǐngfāng', where: T('府谷', 'Fugu') },
        { name: '放六', sound: 'fàngliù', where: T('清涧', 'Qingjian') },
      ],
    },
    {
      land: T('陕南', 'Southern Shaanxi'),
      names: [
        { name: '栽方', sound: 'zāifāng', where: T('商州、洛南、丹凤', 'Shangzhou, Luonan, Danfeng') },
        { name: '丢方', sound: 'diūfāng', where: T('安康、镇安', 'Ankang, Zhen’an') },
        { name: '行方', sound: 'xíngfāng', where: T('柞水', 'Zhashui') },
        { name: '成方', sound: 'chéngfāng', where: T('山阳', 'Shanyang') },
        { name: '掐方', sound: 'qiāfāng', where: T('旬阳', 'Xunyang') },
        { name: '扎方', sound: 'zhāfāng', where: T('汉中', 'Hanzhong') },
        { name: '压方', sound: 'yāfāng', where: T('城固', 'Chenggu') },
      ],
    },
    {
      land: T('陕西以外', 'Elsewhere'),
      names: [
        { name: '下方', sound: 'xiàfāng', where: T('宁夏、新疆', 'Ningxia, Xinjiang') },
        { name: '掐方', sound: 'qiāfāng', where: T('青海', 'Qinghai') },
        { name: '插方', sound: 'chāfāng', where: T('淮南、阜南', 'Huainan, Funan') },
        { name: '丢方', sound: 'diūfāng', where: T('中亚', 'Central Asia') },
      ],
    },
  ] satisfies { land: Text; names: Name[] }[],
};

/** Every name once, with all the places that have it, and the most widespread first: that is how the front page of the website shows them. */
export const NAMES = /* @__PURE__ */ gathered(CALLED.lands);
function gathered(lands: { names: Name[] }[]): Name[] {
  const all = lands.flatMap((l) => l.names);
  const places = ({ where }: Name) => where.zh.split('、').length;
  return all
    .filter(({ name }, i) => all.findIndex((n) => n.name === name) === i)
    .map((first) => {
      const where = all.filter((n) => n.name === first.name).map((n) => n.where);
      return { ...first, where: { zh: where.map((w) => w.zh).join('、'), en: where.map((w) => w.en).join(', '), other: () => where.map(tr).join(joint('、', ', ')) } };
    })
    .sort((a, b) => places(b) - places(a));
}

/** Word for word, and in our translation. */
export interface Saying {
  text: Text;
  from: Text;
  /** The website has no room for it. */
  more?: true;
}
export const VOICES: { title: Text; quotes: Saying[] }[] = [
  {
    title: T('哪搭都能下', 'Anywhere will do'),
    quotes: [
      { text: T('田间地头，随便一“蹲”，“八百里秦川”任你玩', 'At the edge of a field you just squat down, and the eight hundred li of the Qin plain are yours to play on'), from: T('关中。[康老三](@kang)，2006年', 'Guanzhong. [Kang Laosan](@kang), 2006') },
      { text: T('村庄的拐角啊，特别是冬天，都到一块就下方了', 'At the corners of the village, in winter above all, we would get together and play'), from: T('海原，一位农民。[国际在线](@cri)，2010年', 'Haiyuan, a farmer. [China Radio International](@cri), 2010') },
      { text: T('饭后茶余，|村口树下，房檐园边，|三五成群进行丢方活动', 'After the meal and the tea, small groups get together to play diufang, under the trees where the village begins, under the eaves and by the gardens'), from: T('安康。[《安康县志》](@ankangxian)，1989年，699页', 'Ankang. [Ankang county gazetteer](@ankangxian), 1989, p. 699') },
      { text: T('县城街巷亦常有多摊|聚群下方取乐，|多为年老者', 'In the lanes of the county town, too, there are often several groups enjoying the game, most of them old people'), from: T('宜川。[《宜川县志》](@yichuan)，2000年，851页', 'Yichuan. [Yichuan county gazetteer](@yichuan), 2000, p. 851') },
      { text: T('夏天，在家门口的树荫下，|冬日，在向阳的墙根下', 'In summer under the tree by the door, in winter at the foot of a sunny wall'), from: T('乾县。[徐应社](@qianxian)，2026年', 'Qianxian. [Xu Yingshe](@qianxian), 2026') },
      { text: T('村村无不有，小伙无不会', 'Not a village without it, not a young man who could not play'), from: T('白水，民国到建国初。[《白水县志》](@baishui)，1989年', 'Baishui, up to the 1950s. [Baishui county gazetteer](@baishui), 1989') },
      { text: T('夏日黄昏、|雨后农闲，|瓦舍屋檐之下，|青年簇聚顶方', 'On summer evenings, and when rain has stopped the work, the young crowd together under the eaves to play'), from: T('还是白水。[《白水县志》](@baishui)', 'Baishui again. [Baishui county gazetteer](@baishui)'), more: true },
      { text: T('从初一至十六，|中、老年人“丢方”、|下象棋、打麻将', 'From the first to the sixteenth of the new year the older men play diufang, chess and mahjong'), from: T('扶风，过年的时候。[《扶风县志》](@fufeng)，1993年', 'Fufeng, at New Year. [Fufeng county gazetteer](@fufeng), 1993'), more: true },
    ],
  },
  {
    title: T('拿啥都能下', 'Anything will do'),
    quotes: [
      { text: T('随便用手指头一画，找两种不同颜色的石块也行，啥东西都行，方便', 'You draw with a finger and find stones of two colours, or whatever there is. It’s easy'), from: T('海原，一位农民。[国际在线](@cri)，2010年', 'Haiyuan, a farmer. [China Radio International](@cri), 2010') },
      { text: T('甚至羊粪蛋|都可以用来作棋子', 'Even sheep droppings can be used as pieces'), from: T('新疆。[天山网](@tianshan)，2005年', 'Xinjiang. [Tianshan Net](@tianshan), 2005') },
    ],
  },
  {
    title: T('下开啥都忘了', 'Everything else is forgotten'),
    quotes: [
      { text: T('这丁方好似指挥千军万马，直杀得天昏地暗，战得忘了自己要做的活计', 'It is like commanding a great army. They fight until the sky goes dark, and forget the work they came to do'), from: T('宝鸡。[《宝鸡日报》](@baoji2021)，2021年', 'Baoji. [Baoji Daily](@baoji2021), 2021') },
      { text: T('爱好者就地划盘对垒，|兴趣浓厚者，|常忘了吃饭或干活', 'Those who like it draw a board where they are and take each other on, and the keenest often forget to eat or to work'), from: T('洛川的接方、狼吃娃这几样。[《洛川县志》](@luochuan)，1994年，554页', 'Luochuan, of this game and a few others. [Luochuan county gazetteer](@luochuan), 1994, p. 554') },
      { text: T('叉开手，就地划“方”，杀个难解难分，尘土飞扬', 'Spread your fingers, draw the board where you are, and fight it out until the dust flies'), from: T('礼泉。[《大国寡民》](@lu45)', 'Liquan. [Daguo guamin](@lu45)') },
      { text: T('一旦下开方|就把那些东西都忘了', 'Once you are playing, you forget all of that'), from: T('泾源，一位高手说烦心事。[国际在线](@cri)，2010年', 'Jingyuan, a strong player, about his worries. [China Radio International](@cri), 2010') },
      { text: T('往往日落西山、夜幕降临|还不休战', 'Often the sun is down and night has come, and still there is no truce'), from: T('户县。[《户县志》](@huxian)，1987年', 'Huxian. [Huxian county gazetteer](@huxian), 1987'), more: true },
    ],
  },
  {
    title: T('看的比下的急', 'Watching is harder'),
    quotes: [
      { text: T('看者比丁方者|更费力', 'Those who watch work harder than those who play'), from: T('宝鸡。[《宝鸡日报》](@baoji2021)，2021年', 'Baoji. [Baoji Daily](@baoji2021), 2021') },
      { text: T('你下我给你参谋，就说吊方', 'You play and I give you advice: we call that diaofang'), from: T('海原，一位农民。[国际在线](@cri)，2010年', 'Haiyuan, a farmer. [China Radio International](@cri), 2010') },
      { text: T('对常胜者不服的，便自告奋勇上场，众人多为弱者参谋', 'If one man keeps winning, somebody who will not stand for it steps up, and most of the crowd advises the weaker side'), from: T('户县。[《户县志》](@huxian)，1987年', 'Huxian. [Huxian county gazetteer](@huxian), 1987'), more: true },
      { text: T('奏得窝样走', 'That’s how you play it'), from: T('走得好，边上的高手就这么夸。[康老三](@kang)', 'What a strong player says of a good move. [Kang Laosan](@kang)') },
      { text: T('咋能窝样走', 'How could you play it like that'), from: T('走得臭，就这么说。[康老三](@kang)', 'And of a bad one. [Kang Laosan](@kang)') },
    ],
  },
  {
    title: T('老话', 'Sayings'),
    quotes: [
      { text: T('中不中，占当中', 'Good or not, take the middle'), from: T('周口。[《周口晚报》](@zhoukou)，2010年', 'Zhoukou. [Zhoukou Evening News](@zhoukou), 2010') },
      { text: T('漫一段花儿下一盘方，解一解阿哥的心慌', 'Sing a verse and play a game of fang, to ease a young man’s heavy heart'), from: T('宁夏南部的花儿。[国际在线](@cri)，2010年', 'A song from the south of Ningxia. [China Radio International](@cri), 2010') },
      { text: T('一块地、几枚石，天大地大皆在棋盘中', 'A patch of ground, a few stones: all of heaven and earth is on the board'), from: T('丹凤，一位老人的口头禅。[《商洛日报》](@danfeng)，2025年', 'Danfeng, a favourite saying of an old player. [Shangluo Daily](@danfeng), 2025') },
    ],
  },
];
/** Upright writing begins a new column after every comma, or, if there is a | in the text, only there. A Japanese comma is 、, which in Chinese stands between the things of a list. */
export const columns = (said: string): string[] => (said.includes('|') ? said.split('|') : said.match(said.includes('，') ? /[^，]+，?/g : /[^、]+、?/g)!);

/** How such an evening ends. */
export const EVENING: Saying = {
  text: T('太阳落山，回家吃饭，端上一大碗油泼辣子面，稀里呼噜地吃进去，何等畅快！', 'The sun goes down, you go home to eat, and there is a big bowl of noodles with chilli oil to be slurped down. What could be better!'),
  from: T('礼泉。卢跃刚[《大国寡民》](@lu45)', 'Liquan. Lu Yuegang, [Daguo guamin](@lu45)'),
};

/** What nobody has found yet. */
export const MISSING: { id: string; what: Text; text: Text }[] = [
  {
    id: 'weifang',
    what: T('围方，咋个围法', 'How surrounding works'),
    text: T(
      '《周至县志》就七个字：“[围方用围棋规则](@zhouzhi)”。方里的子围死了提不提，丢子的时候能不能围，都没写。',
      'The Zhouzhi gazetteer has only this to say: “[Surrounding follows the rules of Go](@zhouzhi).” Whether stones in a square can be lifted, and whether one may surround while still placing, it does not say.',
    ),
  },
  {
    id: 'slant',
    what: T('带斜，带的啥', 'What the diagonals are for'),
    text: T(
      '子能顺着斜线走，还是斜着连起来也算一溜？县志只说“[带斜多用于5花](@zhouzhi)”。',
      'May stones move along a slanting line, or do stones in a slanting row count as a line? The gazetteer only says that diagonals are “[mostly used on the board of five](@zhouzhi)”.',
    ),
  },
  {
    id: 'dragon',
    what: T('一条龙，掐几子', 'What a dragon is worth'),
    text: T(
      '周至管连满一道线叫龙，“[吃对方2码或3码](@zhouzhi)”。啥时候两码，啥时候三码？别处倒干脆，[陇县](@longxian)一码，[潼关](@tongguan)两码。',
      'In Zhouzhi a full line is a dragon and “[takes 2 or 3 stones](@zhouzhi)”. When is it two, and when three? Others are plain about it: one in [Longxian](@longxian), two in [Tongguan](@tongguan).',
    ),
  },
  {
    id: 'fifteen',
    what: T('十五道的盘', 'The board of fifteen lines'),
    text: T(
      '会下的乡党说，他们那搭丢的就是这么大。一百六十二本志书，没有一本写到它：书上最大的是十三道，[乾县](@qianxianzhi)、[礼泉](@lu37)都有。十五道的都在哪搭下，规矩跟小盘一样不？',
      'People who play it tell us that where they come from the board is that large. Not one of the 162 gazetteers has it: the largest in the books has thirteen lines, in [Qianxian](@qianxianzhi) and in [Liquan](@lu37). Where else is it played on fifteen, and are the rules the same?',
    ),
  },
  {
    id: 'chapter',
    what: T('旬邑漏印的一节', 'What Xunyi left out'),
    text: T(
      '《旬邑县志》说，搁方的“[游戏方法见《文化艺术志》第八章第一节](@xunyi)”。可书里的文化艺术志只有五章。底稿还在不在？',
      'For the way to play, the Xunyi gazetteer sends its readers to “[chapter eight, section one, of Culture and Arts](@xunyi)”. That part of the book has only five chapters. Is there still a manuscript?',
    ),
  },
  {
    id: 'article',
    what: T('故城村那篇文章', 'The article from Gucheng'),
    text: T(
      '李吉超2009年写过《故城村民间一奇葩——掐方》，登在华县的网站上，如今打不开了。谁还存着？',
      'In 2009 Li Jichao wrote about the game in his village, Gucheng, on a website of Huaxian. It can no longer be opened. Does anybody still have it?',
    ),
  },
  {
    id: 'paper',
    what: T('宜川的那篇论文', 'The paper from Yichuan'),
    text: T(
      '《宜川县志》说，宜川中学的体育教师赵建立写过《民间搁方活动》，[登在国家体委的《体育文史》上](@yichuan)，没说是哪一年。陕北咋下，志书上没写几句，这一篇里兴许有。谁手里有这本杂志？',
      'The Yichuan gazetteer says that Zhao Jianli, who taught sport at the Yichuan Middle School, wrote a paper about the game, which came out [in the journal Tiyu wenshi](@yichuan). It does not say when. The gazetteers hardly tell how northern Shaanxi plays, and this paper may. Does anybody have it?',
    ),
  },
  {
    id: 'book',
    what: T('东干人咋下', 'How the Dungans play'),
    text: T(
      '苏尚洛的书，1971年在伏龙芝出的，我们没见着，只知道[萨尔米](@salmi)转述的几句：咋丢，写了；一方掐几子，子咋走，咋算赢，都没有。那边还分两样下法，“长方”和“生死打断”。差在哪搭？',
      'We have not seen Sushanlo’s book, printed in Frunze in 1971, only what [Olli Salmi](@salmi) tells of it: how the pieces are set, but not how many a square takes, how they move or who has won. And there are two ways to play it, one called “the long game”, the other “to the death”. What sets them apart?',
    ),
  },
];

const SHELF = 'https://dfz.shaanxi.gov.cn/zslm/fzzlk/xbsxsxz/#:~:text=';
/** Where the texts above lead. These are the addresses in docs/rules-research.md; a test compares the two. */
export const SOURCES: Record<string, string> = {
  ankangxian: `${SHELF}安康县志`,
  baishui: `${SHELF}白水县志`,
  baoji2021: 'https://bjrb.joyhua.cn/bjrb/20210827/html/content_20210827007002.htm',
  baoji2024: 'https://bjrb.joyhua.cn/bjrb/20240305/html/content_20240305004007.htm',
  baojixian: `${SHELF}宝鸡县志`,
  baqiao: `${SHELF}灞桥区志`,
  cnr: 'http://nx.cnr.cn/xwdd/20190517/t20190517_524615793.shtml',
  cri: 'https://web.archive.org/web/20160304135236/http://gb.cri.cn/1321/2010/06/11/1427s2883239.htm',
  danfeng: 'https://eslrb.slrbs.com/slrb/20250617/html/content_20250617006004.htm',
  fufeng: `${SHELF}扶风县志`,
  huainan: 'http://ah.anhuinews.com/hn/wh/202203/t20220308_5858540.html',
  huxian: `${SHELF}户县志`,
  kang: 'https://blog.wenxuecity.com/myblog/82033/202501/8673.html',
  longmen: 'https://web.archive.org/web/20200709213342/http://bgsj.ludus-opuscula.org/PDF_Files/BGS5-complete.pdf',
  longxian: `${SHELF}陇县志`,
  luochuan: `${SHELF}洛川县志`,
  lu37: 'https://web.archive.org/web/20030810215456/http://www.bookhome.net/jishi/other1/dggm/037.html',
  lu45: 'https://web.archive.org/web/20030810215600/http://www.bookhome.net/jishi/other1/dggm/045.html',
  qianxian: 'https://sports.sina.cn/others/qipai/2026-07-15/detail-inihvytp7997381.d.html?vt=4',
  qianxianzhi: `${SHELF}乾县志`,
  salmi: 'https://tsalo.fi/dungan/Diu%20fang.html',
  sanqin: 'https://web.archive.org/web/20150402140256/http://ent.163.com/11/0813/09/7BB1TI4400032DGD.html',
  songyuan: 'https://web.archive.org/web/20150924112641/http://www.sywhw.org.cn/cjsywhc/mmwh/informations/20110307/26143.shtml',
  tianshan: 'https://web.archive.org/web/20140306043246/http://www.ts.cn/GB/channel3/19/200512/29/213573.html',
  tongguan: `${SHELF}潼关县志`,
  xunyi: `${SHELF}旬邑县志`,
  yichuan: `${SHELF}宜川县志`,
  yinchuan: 'https://www.ycen.com.cn/asyc/assytj/202303/t20230302_178700.html',
  zhoukou: 'https://web.archive.org/web/20141210163442/http://www.zhld.com/zkwb/html/2010-01/26/content_52562.htm',
  zhouzhi: `${SHELF}周至县志`,
};
