// 玩家插手揭晓日的四件局面。物件与节事的说法单独填，不增加盼头种类。
const attempt = (attr, near, good, little, reply) => ({
  attr,
  near,
  ok: { hope: good, mood: 2, like: [['a', 'backed']], reply },
  bad: { hope: little, like: [['a', 'helped']], reply: '“能搭这么一把就好了，剩下的我来。”' },
});

const prep = [
  {
    key: 'work',
    label: '搭把手',
    energy: true,
    tags: ['help'],
    check: attempt(
      'chijia',
      '手上的活有点生，再熟练些就好了。',
      12,
      3,
      '“这下顺手多了。我再接着拾掇。”',
    ),
  },
  { key: 'gift', label: '匀点东西', tags: ['help', 'gift'], gift: true },
  {
    key: 'advice',
    label: '出个主意',
    tags: ['help'],
    check: attempt(
      'yueli',
      '想法不差，得再看看这事怎么办才合适。',
      8,
      2,
      '“这个法子不错，我来试试。”',
    ),
  },
  { key: 'leave', label: '这回帮不上', reply: '“不妨事，你忙你的，我慢慢理。”' },
];

const show = [
  {
    key: 'watch',
    label: '捧个场',
    hope: 4,
    mood: 1,
    like: [['a', 'warm']],
    reply: '“你肯过来，我就没那么慌了。”',
  },
  {
    key: 'call',
    label: '帮着吆喝',
    tags: ['chat', 'help'],
    check: attempt(
      'renqing',
      '只招呼来一两个人，再熟络些就好了。',
      12,
      3,
      '“哎，大伙儿都过来了。多亏你肯开这个口！”',
    ),
  },
  {
    key: 'arrange',
    label: '帮着张罗',
    hope: 6,
    tags: ['help'],
    like: [['a', 'helped']],
    reply: '“有人接把手，这边就顺当多了。”',
  },
  { key: 'leave', label: '不凑热闹', reply: '“好，你先忙去吧。”' },
];

export const HOPE_SCENES = Object.freeze({
  'hope.fame.prep': { kind: 'hope', hopeKind: 'fame', phase: 'prep', opts: prep },
  'hope.fame.day': { kind: 'hope', hopeKind: 'fame', phase: 'day', opts: show },
  'hope.feastPrep.prep': { kind: 'hope', hopeKind: 'feastPrep', phase: 'prep', opts: prep },
  'hope.feastPrep.day': { kind: 'hope', hopeKind: 'feastPrep', phase: 'day', opts: show },
});

// 张罗的人不一定平常来这张图；借已有的站位，不凭空造地图坐标。
export const HOPE_SHOW_SPOTS = Object.freeze({
  field: ['shi.field', 'aman.field', 'shi.paddy'],
  yard: ['gui.yard', 'shi.yard', 'gate.0', 'gate.1'],
  creek: ['qiao.creek', 'yun.creek', 'south', 'west'],
  tea: ['shi.tea', 'gui.tea', 'qiao.tea', 'aman.tea', 'yun.tea', 'zhou.tea'],
  market: ['qiao.market', 'gui.market', 'aman.market', 'yun.stall0', 'yun.stall1'],
  river: ['crowd.3', 'crowd.0', 'crowd.1', 'crowd.2', 'zhou.river', 'east', 'north'],
  hill: ['yun.hill', 'south', 'west'],
});

export const HOPE_SCENE_RULE = Object.freeze({
  ahead: 3,
  fairSlots: [1, 2],
  giftPoints: 8,
});

/**
 * [备办旁白、开口两版、出力标签、检定、出主意标签、检定、当天旁白、开口两版、捧场、张罗]
 * 同类只替换名词；不能把尝、看、拎、挂混着用。
 */
// prettier-ignore
export const HOPE_SCENE_THINGS = Object.freeze({
  food: [
    '{人名}把{物件}分在两只碟里，尝完左边，又尝右边。',
    ['“{日子}去{地点}。你先尝尝，哪碟味道更合适？”', '“想请大伙儿尝{物件}，我还没拿准怎么摆。”'],
    '帮着分小碟', 'chijia', '说说怎么搭着吃', 'yueli',
    '{日子}，{人名}在{地点}摆上{物件}，把第一只碟推到桌边。',
    ['“来尝一点，别光看着。”', '“筷子搁这儿了。合不合口，你实说。”'],
    '先尝一口', '替着分小碟',
  ],
  tea: [
    '{人名}冲了两盏{物件}，低头看看汤色，又提壶添了水。',
    ['“{日子}去{地点}，这茶还得试一回水。”', '“头一道太浓，淡一点会不会更好？”'],
    '帮着试水温', 'chijia', '说说泡茶火候', 'yueli',
    '{日子}，{人名}在{地点}捧出{物件}，茶香刚散开。',
    ['“趁热品一口，香气还没散。”', '“我倒半盏，你看看这回泡得如何。”'],
    '先品半盏', '替着递茶盏',
  ],
  craft: [
    '{人名}把{物件}移到亮处，退了两步，又挪近细瞧。',
    ['“{日子}去{地点}，这样摆，远处看得清么？”', '“还得再练一回。你瞧这笔，歪不歪？”'],
    '帮着磨墨铺纸', 'chijia', '说说笔画疏密', 'xuewen',
    '{日子}，{人名}在{地点}亮出{物件}，朝旁边让了半步。',
    ['“先来看看。我想听句实在话。”', '“别隔着瞧，近些能看清笔法。”'],
    '走近端详', '替着摆得端正',
  ],
  weave: [
    '{人名}把{物件}翻过来，捻了捻边上没收好的几道。',
    ['“{日子}去{地点}，想叫人瞧瞧这手编活。”', '“收口还欠点劲，你给看看这边。”'],
    '帮着理顺编条', 'chijia', '说说怎样收口', 'yueli',
    '{日子}，{人名}在{地点}摊开{物件}，露出仔细编的边角。',
    ['“你翻开瞧瞧，边上能不能收得再紧些？”', '“费功夫的是这圈收口，近些看。”'],
    '看一眼收口', '替着摊开给人看',
  ],
  tool: [
    '{人名}把{物件}试了又试，蹲下来仔细看接缝。',
    ['“{日子}去{地点}，我想请大伙试试这件东西。”', '“倒是做出来了，趁不趁手还难说。”'],
    '帮着搭手试用', 'tige', '看看哪里要加固', 'yueli',
    '{日子}，{人名}在{地点}搬出{物件}，留出一块地方请人试手。',
    ['“你来试试，有哪里不顺手就说。”', '“别客气，这东西要使过才知好不好。”'],
    '上前试试', '替着腾出地方',
  ],
  fish: [
    '{人名}给木桶灌满水，桶底慢慢洇出一圈湿印。',
    ['“{日子}想拎几尾{物件}去{地点}，这桶得先箍紧。”', '“鱼倒有几尾好的，就怕半路把水洒光。”'],
    '帮着箍紧木桶', 'tige', '指个养鱼活水湾', 'yueli',
    '{日子}，{人名}在{地点}挑出几尾{物件}，鱼尾一甩，溅起半袖子水。',
    ['“嘿，劲头够不够？你来瞧！”', '“看这尾，刚提起来就扑腾。”'],
    '凑近瞧鱼', '替着扶稳木桶',
  ],
});

export const HOPE_SCENE_FEAST = Object.freeze({
  prep: [
    '{人名}把手边的东西又数了一遍，嘴里念叨着{节令}去{地点}{节事}。',
    [
      '“{节令}一到就要去{地点}{节事}。你帮我看看，还缺哪样？”',
      '“我得赶在{节令}前备妥，好去{地点}{节事}。”',
    ],
    '搭手整理家伙',
    'chijia',
    '一起盘算盘算',
    'xuewen',
  ],
  day: [
    '{节令}，{人名}在{地点}忙着{节事}，见你走近才直了直腰。',
    [
      '“正忙着{节事}呢。来了就坐会儿，别急着走。”',
      '“今儿{节令}，我在这儿{节事}。能来照应一下吗？”',
    ],
    '留下来捧场',
    '替着照应场面',
  ],
});

// 这些碰上就能认出来的活，仍用同一套四个普通选项。
export const HOPE_SCENE_FEAST_BITS = Object.freeze({
  qiushe: {
    prep: [
      '{人名}把米斗抹了又抹，拿指头在桌上排起座次来。',
      ['“{节令}得去{地点}{节事}。那几桌，得下几锅呀？”', '“米斗在这儿，来帮我算算长桌要几锅。”'],
    ],
    day: [
      '{节令}，{地点}的饭锅一揭盖，{人名}的脸就藏进了白汽里。',
      ['“新米饭好了，谁来接头一碗？”', '“先接稳这一碗。我得赶着添下一桌。”'],
    ],
    work: '帮着量米',
    advice: '按桌算米量',
    watch: '接过头一碗',
    arrange: '替着挨桌添饭',
  },
  qixi: {
    prep: [
      '{人名}把针线一一理顺，又数了数少几只小碟盛针。',
      [
        '“{节令}要去{地点}{节事}。针够了，线还没分匀呢。”',
        '“得先把线分好，不然到时候一扯就乱团。”',
      ],
    ],
    day: [
      '{节令}，{人名}在{地点}铺开彩线，桌边的人都举着还没穿好的针。',
      ['“凑近点看，哪根线能穿过去？”', '“这根线散了，谁再帮捻一回？”'],
    ],
    work: '帮着分针线',
    advice: '说说怎么摆桌',
    watch: '凑近看穿针',
    arrange: '替着补针线',
  },
});
