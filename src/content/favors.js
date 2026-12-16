import { WORK_LINES } from './people.js';
import { STALLS } from './stalls.js';

// 按实际活动认活计。同一处看雨、挑货、看热闹的人不在表里。
export const JOBS = [
  { doing: [WORK_LINES.crop], slots: [0], reasons: ['field'] },
  { doing: [WORK_LINES.soil], slots: [0, 1], reasons: ['field'] },
  { doing: [WORK_LINES.check], slots: [2], reasons: ['shop'] },
  { doing: [WORK_LINES.shop], slots: [0, 1, 2], reasons: ['shop'] },
  {
    doing: [
      WORK_LINES.stall,
      ...Object.values(STALLS)
        .filter(s => 'resident' in s && s.resident)
        .map(s => '在路南摆' + s.name),
    ],
    slots: [0, 1, 2, 3],
    reasons: ['stall'],
  },
  { doing: [WORK_LINES.net], slots: [0, 1, 2], reasons: ['ferry', 'net'] },
  { doing: [WORK_LINES.tea], slots: [0, 1, 2, 3], reasons: ['tea'] },
  { doing: [WORK_LINES.wash, WORK_LINES.veg], slots: [0, 2], reasons: ['home'] },
  { doing: [WORK_LINES.basket], slots: [3], reasons: ['basket'] },
];
export const REQUESTS = {
  field: [
    'beforeRain',
    '明儿怕要下雨，帮我把田沟清一清？',
    '明儿怕下雨，手头紧请不起人，能帮着清清田沟吗？',
  ],
  shop: ['fair', '赶集的人多，帮我对对账？', '赶集的账多，手头又紧，帮我核一遍，别算漏了。'],
  stall: ['fair', '集上忙不过来了，帮我照看会儿摊子？', '手头正紧，趁赶集多卖些，帮我看会儿摊子？'],
  ferry: ['fair', '赶集的船多，帮我把网收上来？', '手头紧，趁赶集多跑两趟，帮我收下网？'],
  net: ['afterRain', '雨停了，帮我把湿网摊开晾晾？', '雨停了，手头紧换不起网，帮我摊开晾晾？'],
  tea: [
    'heavyAhead',
    '明儿怕下雨，帮我赶着采完这垄茶？',
    '手头紧，指着这茬茶呢，帮我赶在雨前采完？',
  ],
  home: [
    'eve',
    '明儿过节，屋里还没收拾好，能搭把手吗？',
    '手头紧，明儿过节的东西得自己备，能搭把手吗？',
  ],
  basket: ['eve', '明儿过节要用筐，帮我理理竹篾？', '手头紧，明儿过节的筐得自己编，帮我理理竹篾？'],
};
export const favorNote = name => '昨天多亏你搭把手，这点东西收下吧。——' + name;
export const mention = name => '听说你给' + name + '搭了把手。';
export const ANSWERS = {
  'door.ferry': ['挪货筐那事，我拿了个主意。'],
  'year.flood': ['积水那回，我也帮着想了办法。'],
  'year.drought': ['井边争水那回，我也说了句话。'],
  'year.pest': ['那阵虫来了，我也帮着想了办法。'],
  'year.good': ['怎么分余菜，我也出了主意。'],
  'sheshu.dish': ['春社那两盘菜，我也说了几句。'],
  'sheshu.toast': ['春社举碗那会儿，我接了话。'],
  'duanwu.drum': ['划桨那个拍子，是我帮着定的。'],
  'duanwu.zongzi': ['那回让粽子的事，我说开了。'],
  'zhongqiu.riddle': ['中秋那道灯谜，我也接了话。'],
  'qiushe.bowl': ['那碗新米，大伙儿一起吃的。'],
  'qiushe.first': ['那桌饭，是我招呼着开席的。'],
  'dongzhi.cake': ['冬至糕怎么分，我也说了几句。'],
  'dongzhi.tale': ['河湾那段旧事，我也接了话。'],
  'chuxi.couplet': ['除夕那副对子，我也帮着拿了主意。'],
  'chuxi.table': ['那桌年夜饭，我也跟着张罗了。'],
  'scene.missed.door': ['门边那件事，我没接上话。'],
  'scene.missed.year': ['那天各忙各的，我也没顾上。'],
  'scene.missed.feast': ['席散了，那事我就没再提。'],
  chat: ['我跟人说了几句家常。', '那回我也在，聊了几句。'],
  treat: ['我捎了点吃的过去。', '那点吃的，我收到了。'],
  withdraw: ['那会儿我就想一个人待着。'],
  borrow: ['是我开的口，借了些钱。', '钱是从我这儿借的。'],
  repay: ['欠的那笔钱，我还了。', '那笔钱我收回来了。'],
  welsh: ['那笔钱，我还欠着。', '那笔钱我还没收到。'],
  relief: ['我送了一篮东西过去。', '那篮东西是送到我这儿的。'],
  reliefQuiet: ['这事我不想声张。', '门口那篮东西，我瞧见了。'],
  take: ['这事我不想多说。'],
  cheat: ['这事我不想多说。'],
  snap: ['那会儿我实在憋不住了。'],
  cope: ['我那会儿只想散散心。'],
  favorHelp: ['那回我搭了把手。', '上回你帮我的事，我记着呢。'],
  feastDish: ['那盘菜是我带的。', '那盘菜我吃着合口。'],
  feastTasted: ['那盘菜是我带的。', '那盘菜我尝过了。'],
  feastLeft: ['那盘菜确实没什么人动。'],
  feastEmpty: ['我那天空着手去的。'],
  feastMissed: ['那桌饭我没赶上。'],
  match: ['那场鱼是我比的。'],
  aroma: ['饭香是从我院里飘出去的。'],
  fix: ['院子是我收拾的。'],
  tendPaddy: ['我帮着拨了水口。'],
  reap: ['我帮着割了稻。'],
  hopeDone: ['那件事总算如愿办成了。'],
  hopeFailed: ['那件事这回没成，往后再说吧。'],
};
