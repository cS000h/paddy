// 动作：村民（以后也是玩家）能对谁做的事，和做了以后留下的见闻。只有数据；能不能做、多想做、
// 做了改什么在 sim/deeds.js，谁什么时候打分在 sim/plugins/ 的 deeds.js、quiet-deeds.js、debts.js。
// 照执行方案 M8 第 8、9 步。头三样是日常的：闲聊、送点吃的、躲清静（#77）；后四样是借、帮、传、拿：
// 借钱给人、接济、传闲话、顺手拿（#88）。还钱、赖账照旧写死在 sim/plugins/debts.js。
import { LEDGER_DOINGS } from './debts.js';

/**
 * 多想做 = base + 打分值 × ai 里的权重（八个打分值见 content/traits.js 的 AI_KEYS，各人三个性情加起来）
 *        + 处境 × at 里的权重（有哪几样处境见 sim/deeds.js 的 SITUATION：opinion 对对方的好感，
 *          stress 自己的心烦，coins 自家几文，short 自家还缺几文，needy 对方那户还缺几文，
 *          secrets 知道几件对方不知道的秘密）
 *        + 顺不顺性子 × strain（照自己的性情，tags 这几样做法会让心烦涨几分，顺着的是负数）
 *        + 一点起伏（±DEED_ROLL.jitter）。权重是 0 的不写：日常三样还没写 strain，就是 0，第 7 步再看。
 * 过了 DEED_ROLL.threshold 才做；几样都过就挑分最高的那件。
 * 次序别挪：动作的序号进了起伏的随机编号（sim/deed-rolls.js），挪了全村的起伏都会换。新动作往后加。
 * tags 做法标签（顺着、违着性情，心烦跟着涨落）；target 'other' 要对着一个人，'self' 自己做；
 * coins 要从自家家底里拿出几文（拿不出就不做）；line 见闻里的说法（{a} 做的人，{b} 对着的人，{place} 在哪儿）。
 * keep 手里至少留几文才肯花；daily 一天最多做几回；again 对同一个人（自己做的就是自己）隔几天才再做一回，
 * 从见闻里查，所以不能长过 fade；fade 见闻记几天；secret 当事人不想让人知道（以后只靠传闲话传开）。
 * 只有日常三样有 daily：每段时辰在原地打的那一轮只挑它们。后四样什么时候打分、对谁打见各自的插件，
 * 见闻照旧记成 content/debts.js 的 LEDGER_DOINGS 那几条（接济 relief、顺手拿 take、借钱 borrow；传闲话不留）。
 */
// prettier-ignore
export const DEEDS = Object.freeze({
  chat:     { name: '闲聊', tags: ['chat'], target: 'other', base: 0, ai: { social: 0.5 }, at: { opinion: 0.4 },
              line: '{a}和{b}在{place}闲聊了几句', daily: 2, again: 1, fade: 3, secret: false },
  treat:    { name: '送点吃的', tags: ['gift'], target: 'other', base: -18, ai: { greed: -0.4, social: 0.2, honor: 0.1 }, at: { opinion: 0.6 },
              coins: 2, keep: 10, line: '{a}给{b}捎了点吃的', daily: 1, again: 6, fade: 10, secret: false },
  withdraw: { name: '躲清静', tags: ['alone'], target: 'self', base: -10, ai: { social: -0.5 }, at: { stress: 0.5 },
              line: '{a}一个人在{place}待了半天，谁也没理', daily: 1, again: 2, fade: 3, secret: false },
  // 后四样的数照 #88 之前的硬门槛折算，先不调（调数是 #71 第 7 步）：挑够条件的村民里最靠边的那位，
  // 处境取在门槛上，起伏取中间时正好 25 分。性情打分值一分折半分，好感、心烦一分折一分，钱四文折一分，
  // 一件秘密折一分，顺不顺性子心烦涨一分扣一分。借钱照搬原来的肯借度。
  // 接济：清早全村挑分最高的一对。阿满（贪 −10，是够条件的三位里最靠边的；接济顺他的性子，心烦降 6）
  //   自家 30 文、对那户好感 8：−1.5 + 5 + 6 + 7.5 + 8 = 25
  relief:   { name: '接济', tags: ['help', 'gift'], target: 'other', base: -1.5, ai: { greed: -0.5 },
              at: { opinion: 1, coins: 0.25, needy: 0.25 }, strain: -1, secret: false },
  // 顺手拿：在铺子里、旁边没人时打。小乔（守规矩 −40，原来只有她够）心烦 25：−20 + 20 + 25 = 25
  take:     { name: '顺手拿', tags: ['cheat'], target: 'self', base: -20, ai: { honor: -0.5 },
              at: { stress: 1, short: 0.25 }, strain: -1, secret: true },
  // 传闲话：茶摊上闲聊以后打。桂嫂（爱来往 60、守规矩 10，原来够的两位里离「守规矩 30」近的那位）
  //   知道一件：−1 + 30 − 5 + 1 = 25。不留见闻，line 只给事实 deed.done 用（补）
  gossip:   { name: '传闲话', tags: ['gossip'], target: 'other', base: -1, ai: { social: 0.5, honor: -0.5 },
              at: { secrets: 1 }, strain: -1, line: '{a}在{place}跟{b}说了几句别人的闲话', secret: true },
  // 借钱给人：原来的肯借度 ＝ 好感 − 贪/4 ＋ 守规矩/10 ＋ 信人/10，过 0 借一半、过 12 借足；
  //   照搬，基础分 25：肯借度 0 正好 25 分借一半，再高出 full 分借足。起伏 week 天换一回，不分时辰
  lend:     { name: '借钱给人', tags: ['help'], target: 'other', base: 25, ai: { greed: -0.25, honor: 0.1, trust: 0.1 },
              at: { opinion: 1 }, strain: -1, full: 12, week: 7, secret: true },
});

export const DEED_ROLL = Object.freeze({ threshold: 25, jitter: 12 });

/** 不是动作、但也留见闻的事：玩家昧下东西被看见、谁憋不住了、谁用毛病解闷。 */
const SCENE_DOINGS = {
  'door.ferry': '{a}在{place}拿了个主意，把挪货筐的事收了尾',
  'year.flood': '{a}在{place}拿了个主意，应付那场积水',
  'year.drought': '{a}在{place}拿了个主意，井边的争执散了',
  'year.pest': '{a}在{place}拿了个主意，应付那阵虫',
  'year.good': '{a}在{place}拿了个主意，分余菜的事有了下文',
  'sheshu.dish': '{a}在{place}说了春社那两盘菜的事',
  'sheshu.toast': '{a}在{place}应了春社举碗的话头',
  'duanwu.drum': '{a}在{place}拿了个主意，定了划桨的节拍',
  'duanwu.zongzi': '{a}在{place}把让粽子的事说开了',
  'zhongqiu.riddle': '{a}在{place}接了中秋灯谜的话头',
  'qiushe.bowl': '{a}在{place}拿了个主意，大家分着吃新米',
  'qiushe.first': '{a}在{place}拿了个主意，圆桌开了席',
  'dongzhi.cake': '{a}在{place}说了分冬至糕的事',
  'dongzhi.tale': '{a}在{place}接了冬至河湾旧事的话头',
  'chuxi.couplet': '{a}在{place}拿了个主意，写对子的事有了下文',
  'chuxi.table': '{a}在{place}张罗了除夕守岁的事',
  'scene.missed.door': '门边那件事没人接话，就这么过去了',
  'scene.missed.year': '乡邻各忙各的，{place}那件事没人接手',
  'scene.missed.feast': '席散了，{place}那件事也没人再提',
};

// prettier-ignore
export const OTHER_DOINGS = Object.freeze({
  ...LEDGER_DOINGS,
  ...Object.fromEntries(Object.entries(SCENE_DOINGS).map(([id, line]) =>
    [id, { line, fade: 7, secret: false }])),
  cheat: { line: '{a}昧下了人家的东西', fade: 30, secret: true },
  snap:  { line: '{a}心里憋不住了', fade: 10, secret: false },
  cope:  { line: '{a}{coping}', fade: 6, secret: true },
  match: { line: '{a}在渡口跟外乡钓客比了一场鱼', fade: 10, secret: false },
  aroma: { line: '{a}院里飘出饭菜香，院门口围了人', fade: 8, secret: false },
  fix:   { line: '{a}动手拾掇了院子', fade: 12, secret: false },
  tendPaddy: { line: '{a}帮石伯把水口拨得正好', fade: 12, secret: false },
  reap: { line: '{a}帮石伯割了稻', fade: 12, secret: false },
  feastDish:   { line: '{b}夸{a}端上长桌的{dish}，{favorite}吃得最香', fade: 14, secret: false },
  feastTasted: { line: '{b}尝了{a}端上长桌的{dish}，{favorite}吃得最香', fade: 14, secret: false },
  feastLeft:   { line: '{a}端上长桌的{dish}，没什么人动', fade: 14, secret: false },
  feastEmpty:  { line: '{a}空着手在长桌上吃了一顿', fade: 14, secret: false },
  feastMissed: { line: '秋社长桌上少了{a}，没尝到这家的菜', fade: 14, secret: false },
  favorHelp: { line: '{a}给{b}搭了把手', fade: 3, secret: false },
  hopeDone: { line: '{a}{brief}了', fade: 10, secret: false },
  hopeFailed: { line: '{a}想{brief}，这回没成', fade: 10, secret: false },
});

/** 用毛病解闷时，见闻里的说法。 */
// prettier-ignore
export const COPE_WORDS = Object.freeze({
  drink: '喝了顿闷酒', gluttony: '闷头吃了一大顿', recluse: '关起门来谁也不见', grumble: '拉着人倒了半天苦水',
  spree: '乱买了一堆小玩意', outburst: '无端发了一通火',
});

/** 见闻里各种「在哪儿」的叫法（作息表里的去处）。 */
// prettier-ignore
export const PLACE_WORDS = Object.freeze({
  field: '田里', yard: '院子边', tea: '樟树茶摊', market: '杂货铺', creek: '溪边', river: '渡口', hill: '后山',
});

/** 存档里最多留几条见闻；满了先丢最早的。 */
export const WITNESS_KEEP = 120;
