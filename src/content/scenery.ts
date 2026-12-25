import { T, type Text } from '../i18n';
import type { PieceId, SceneId } from '../scene/types';

/** What there is to tell about a place, below its picture. */
export const ABOUT_PLACES: Record<SceneId, Text> = {
  loess: T('夏天歇晌，人都蹴在树底下。地上划几道线，折根树枝就能下。', 'At noon in summer everybody squats in the shade of a tree. A few lines in the earth, a twig broken up, and the game is on.'),
  wheat: T('六月里割麦碾场，晌午人困马乏，场边上蹴着下一盘。', 'June, and the wheat is being threshed. At noon, when everybody is worn out, two squat at the edge of the floor and play.'),
  slate: T('石桌上的盘是凿下的，谁来了谁坐下。洛阳龙门石窟的地上，也刻着这样的盘。', 'This board is cut into the stone, and whoever comes by sits down. There are boards like it in the floor of the Longmen Caves in Luoyang.'),
  brick: T('后晌的院子，日头斜着照。青砖上树枝划不动，拿粉笔画。', 'Late afternoon in the yard, and the sun is low. A twig leaves no line on grey brick, so somebody has brought chalk.'),
  shore: T('渭河滩上的沙又湿又细，拿指头一抹就是一道线。', 'The sand by the Wei River is damp and fine. Draw a finger across it, and there is a line.'),
  rain: T('秋里雨下个没完，地里去不成，坐在房檐底下下方。', 'The autumn rain goes on and on, and nobody can work in the fields. So people sit under the eaves and play.'),
  snow: T('头场雪下了，碎娃在雪地里划个盘，手冻得通红也不进屋。', 'The first snow is down, and the children have drawn a board in it. Their hands are red with cold, and nobody goes in.'),
  kang: T('数九天，热炕上支个炕桌，日头透过窗花照进来。', 'In the depth of winter one sits on the kang, a bed of brick that is heated from below, at its low table. The sun comes in through paper cuts.'),
  lamp: T('天黑了，把油灯端出来，还能再来一盘。', 'It is dark. Somebody brings out the oil lamp, for one more game.'),
  lantern: T('过年到正月十五，院里挂着红灯笼，炮皮落了一地。', 'From the New Year to the Lantern Festival red lanterns hang in the yard, and scraps of firecrackers cover the ground.'),
};

/** And about two kinds of pieces: which of them are on record, and which are our own idea. */
export const ABOUT_PIECES: Record<PieceId, Text> = {
  stone: T('《西安市志》里写的就是石子、土块、树枝，随手捡来就下。', 'The city history of Xi’an names pebbles, clods and twigs: whatever lies about.'),
  pit: T('麦黄杏吃完，核留着当子，对家拿碎瓦片。《榆林市志》里写的棋子，就有杏核。', 'Once the apricots are eaten, their stones play against bits of roof tile. The city history of Yulin has apricot stones among the pieces, too.'),
  reed: T('不是说笑：《靖边县志》写着，拿羊粪珠当子。中亚的东干人也使羊粪蛋，还有苇秆。', 'No joke: the county history of Jingbian says that people play with sheep droppings. The Dungans of Central Asia do, too, and with bits of reed.'),
  corn: T('秋里收下的，抓两把就是一副，下完还能喂鸡。这是我们添的。', 'From the autumn harvest: two handfuls make a set, and afterwards the hens get it. This one is our own idea.'),
  date: T('红枣是陕北的，白果是秦岭的。这一副是我们配的。', 'Red dates from the north of Shaanxi, ginkgo nuts from the Qinling Mountains. This pair is our own idea.'),
  cap: T('汽水瓶盖，碎娃攒了一抽屉。一家正着放，一家反着放。这是我们添的。', 'Soda caps, a drawer full of them. One side lays them face up, the other face down. Our own idea, too.'),
  coin: T('开元通宝，长安城里花过的钱；青花瓷片，犁地翻出来的。这一副也是我们配的。', 'Kaiyuan coins, as people spent them in Tang dynasty Chang’an, and shards of blue and white that the plough turned up. Our own idea as well.'),
  yunzi: T('围棋子，光溜、分明，眼花了也看得清。', 'The stones of Go: smooth, and easy to tell apart even for tired eyes.'),
  jade: T('关中是周人的老家。《周礼》里，圆璧敬天，方琮敬地。真拿玉在地上下的，怕是没有。', 'Guanzhong was the home of the Zhou. In the Rites of Zhou a round disc of jade honours heaven, and a square tube of it the earth. Hardly anybody will ever have played with jade on bare ground.'),
};
