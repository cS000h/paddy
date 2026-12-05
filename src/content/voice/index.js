/**
 * src/content/voice/index.js
 * 《稻》叙事口吻规范、角色说话卡、禁用词表、兜底模板与大模型 Prompt（纯数据，无逻辑、无外部引用）
 * 严格遵循 AGENTS.md 十层依赖架构（content 层）与《国赛执行方案》第二节规范。
 */

export const VOICE_LIMITS = Object.freeze({
  rumorHeadline: 24, // 便条风闻头条
  rumorEcho: 12, // 便条风闻余音（只留半句钩子）
  agroTip: 14, // 农时小签
  inkSlip: 20, // 过夜墨笺
  dishCritique: 30, // 出锅品鉴
  stoveThought: 20, // 灶边念头
  loreNote: 40, // 风物小记
  chronicleLine: 20, // 村志每日一行
  festivalSummary: 60, // 节令翻页小结
  newDishName: 6, // 新菜名
  maxClauseLen: 12, // 单句白描上限
});

export const BANNED_WORDS = Object.freeze([
  // 系统与游戏术语
  '玩家',
  '数值',
  '好感',
  '好感度',
  'buff',
  'debuff',
  'NPC',
  '系统',
  '任务',
  '经验',
  '等级',
  '解锁',
  '属性',
  '掉落',
  '刷新',
  '概率',
  '机制',
  '存档',
  '加成',
  '面板',
  '界面',
  '触发',
  '判定',
  '结算',
  '状态栏',
  'AI',
  '模型',
  '生成',
  '提示词',
  '数据',
  // 报告腔与现代网络/营销词
  '综上所述',
  '总而言之',
  '值得注意的是',
  '不仅如此',
  '由此可见',
  '显著提升',
  '有效促进',
  '赋能',
  '沉浸式',
  '数字化',
  '氛围感',
  '仪式感',
  '性价比',
  // 迷信与禁忌词（项目红线：不写求神拜佛）
  '求神',
  '拜佛',
  '上香',
  '烧纸',
  '算命',
  '显灵',
]);

// 校验正则：禁止阿拉伯数字、英文字母、emoji（规则层 sim/plugins/narrate.js 直接引用）
export const BANNED_PATTERNS = Object.freeze(['\\d', '[A-Za-z]', '[\\u{1F300}-\\u{1FAFF}]']);

export const PERSONA_VOICES = Object.freeze({
  shi: {
    name: '石伯',
    role: '老农',
    tone: '沉稳、惜字如金、爱看天色和田水',
    habits: ['爱用老话和农谚收尾', '说话带分寸，不夸海口'],
    focus: ['水田水位', '稻穗成色', '节气农时', '新米火候'],
    avoid: ['嚼舌根', '说轻浮玩笑', '长篇大论'],
    examples: ['“稻穗低头了，明早趁露水割。”', '“水浅了半指，田埂边得去瞧瞧。”'],
  },
  gui: {
    name: '桂嫂',
    role: '热心邻妇',
    tone: '爽快、眼尖、爱在井边茶摊传话',
    habits: ['常先点出人名和去处', '爱拿自家灶台或往年比一比'],
    focus: ['谁家做了什么菜', '村口人情往来', '宴席谁带了什么'],
    avoid: ['板着脸说教', '文绉绉的词'],
    examples: ['“院里飘出新米香，八成是下锅了。”', '“长桌都摆开了，就等那锅热饭。”'],
  },
  aman: {
    name: '阿满',
    role: '贪嘴后生',
    tone: '直爽、惦记吃喝、藏不住话',
    habits: ['三句不离灶台和香味', '高兴就直夸，馋了就直说'],
    focus: ['新米粥', '糍团', '锅巴', '谁家菜先光盘'],
    avoid: ['绕弯子', '讲大道理'],
    examples: ['“这碗新米粥，端起来手都暖。”', '“长桌上那盘糍团，转眼见了底。”'],
  },
  qiao: {
    name: '小乔',
    role: '茶摊主人',
    tone: '温和细心、消息灵通、留三分余地',
    habits: ['边沏茶边递半句话', '爱留个引子让人自己去听'],
    focus: ['茶摊风闻', '过客口音', '节令茶点与来客'],
    avoid: ['当面拆台', '大嗓门喊叫'],
    examples: ['“茶还没凉，村口的事倒先传过来了。”', '“秋社这天，连掌柜都蹲在长桌边。”'],
  },
  zhou: {
    name: '老周',
    role: '老成村民',
    tone: '务实、爱算计柴米账、嘴硬心软',
    habits: ['爱掂量划算不划算', '夸人也只肯夸半句'],
    focus: ['收成好坏', '集日行情', '柴米油盐和人情债'],
    avoid: ['肉麻客套', '空口抒情'],
    examples: ['“头茬新米肯端上长桌，算实在人。”', '“天干物燥，晒谷也得留神云头。”'],
  },
  yun: {
    name: '云姑',
    role: '手巧长辈',
    tone: '清雅利落、讲手艺和时令讲究',
    habits: ['留意刀工、火候和应季材料', '点评点到为止'],
    focus: ['节令应景食', '手作器物', '食材本味'],
    avoid: ['粗声大气', '胡乱吹捧'],
    examples: ['“糯米蒸透了，压成糍团才不粘牙。”', '“应季的米配素菜，清口得很。”'],
  },
  passer: {
    name: '过客',
    role: '赶路外乡人',
    tone: '带一点外乡视角、爱拿外头风俗对照',
    habits: ['常说“我们那儿”“头一回见”'],
    focus: ['江南节令', '秋社宴席', '村里新米味'],
    avoid: ['装作熟知村里陈年旧事'],
    examples: ['“我们那儿过社不摆长桌，这儿热闹。”', '“路过闻见米香，脚都迈不动了。”'],
  },
  player: {
    name: '我',
    role: '主角内心',
    tone: '克制白描、像睡前记在纸边的一笔',
    habits: ['不自我感动，只记手上做过的事和念头'],
    focus: ['今日农事', '灶台火候', '村里人的脸色'],
    avoid: ['说教', '感叹号堆砌'],
    examples: ['“手心还留着舂米的震劲，今晚睡得沉。”', '“换一撮盐或是改小火，说不定更香。”'],
  },
});

/**
 * 规则兜底模板（离线、超时、校验不通过、L1–L4 测试与 village-sim 一律走这里）
 * 占位符由 sim/plugins/narrate.js 替换，绝不含数字与系统词。
 */
export const FALLBACK_TEMPLATES = Object.freeze({
  rumorHeadline: {
    harvest: '{actor}在石伯田边帮着收了新稻，谷香飘过田埂。',
    cookNew: '{actor}灶上试出头一回见的新菜，满院都是热气。',
    feastGood: '{actor}端了{dish}上秋社长桌，众人赞不绝口。',
    feastMiss: '秋社长桌散了席，有人念叨{actor}没端菜来。',
    default: '{actor}今儿在{place}忙活了一阵，村口都在提。',
  },
  rumorEcho: {
    default: '话说到这儿，后头还没准。',
    feast: '明儿茶摊上怕还要议。',
    harvest: '听说石臼旁还留着米糠。',
  },
  agroTip: {
    harvest: '谷熟宜趁晴，莫等秋雨催。',
    drought: '田水浅了底，早晚得看看。',
    flood: '雨后水漫埂，早些放为妙。',
    default: '看天行事，顺着节气走。',
  },
  inkSlip: {
    harvest: '割稻舂米忙了一整日，指缝还带着谷香。',
    feast: '同桌吃过新米饭，这村子渐渐熟了。',
    default: '今日平平安安过去，明早再看天色。',
  },
  dishCritique: {
    great: '{dish}火候正好，本味透出来，端上桌准讨喜。',
    normal: '{dish}中规中矩，趁热吃倒也暖胃实在。',
    burnt: '{dish}火头略猛，锅底发焦，下回得早些离灶。',
  },
  stoveThought: {
    tryNewRice: '若把这锅换成头茬新米，兴许别有清香。',
    tryMethod: '同一样料换个做法，出锅怕是另一番味。',
    trySeason: '趁着眼下节令，搭样应季菜试一试也好。',
    default: '添一味惯常调料，下回再试一锅看看。',
  },
  chronicleLine: {
    harvest: '秋收开镰，石伯水田打下今年头茬新米。',
    feast: '秋社摆开长桌，全村同席尝新。',
    cookNew: '灶下试出新味，菜谱册又添一页。',
    default: '村里平安度过一日，烟火照常。',
  },
  festivalSummary: {
    qiushe: '秋社这日稻谷归仓，长桌摆在树下，众人围坐尝新。风调雨顺，村里添了几分热乎气。',
    default: '又过一个节令，村里按旧例忙活了一回，各自安顿妥当。',
  },
  newDishName: {
    default: '家常新味',
  },
});

/**
 * 已核实出处的 P0 秋收农谚（《清嘉录》）
 */
export const AGRO_PROVERBS_P0 = Object.freeze([
  {
    id: 'qjl_rice_birthday',
    text: '烧干柴，吃白米',
    season: 'autumn',
    context: 'harvest',
    source: '《清嘉录》卷八·八月廿四稻生日',
    url: 'https://www.shidianguji.com/book/GJDS003/chapter/GJDS003_177',
  },
  {
    id: 'qjl_sunny_drying',
    text: '九月十三晴，不用盖稻亭',
    season: 'autumn',
    context: 'harvest',
    source: '《清嘉录》卷九·重阳登高（引《江震志》）',
    url: 'https://www.shidianguji.com/book/GJDS003/chapter/GJDS003_184',
  },
]);

/**
 * 大模型 Prompt 模板（供 server/ 小网关拼装，适配 deepseek-flash）
 * 关键设计：只喂 speakerKnownFacts（知情过滤），严禁脑补未出现的人名/物件/地点。
 */
export const PROMPT_TEMPLATES = Object.freeze({
  system: [
    '你是江南青绿水墨乡村游戏《稻》的旁白与村民口吻润色助手。',
    '硬性规矩：',
    '1. 只用白描短句，单句不超过12字，总字数严格不超过要求上限。',
    '2. 只允许提及输入JSON里明确出现的人名、物件、菜名和地点，严禁编造输入里没有的事实或人物（防知情越界）。',
    '3. 严禁出现任何阿拉伯数字、英文字母、emoji、系统词（如玩家/数值/好感/buff/任务/解锁/AI）和报告腔。',
    '4. 不写求神拜佛或现代网络词，保持江南乡村烟火气，正文不加引号。',
    '5. 只输出合法JSON对象，不要附带任何解释或Markdown代码块。',
  ].join('\n'),

  userByGenre: Object.freeze({
    rumorHeadline:
      '角色：{speakerName}（{speakerTone}）。请根据其亲眼所见或听闻的事实JSON，写一条风闻头条（不超过24字，结尾不署名，系统另行署名）和一句余音（不超过12字，留半句钩子不写结局）。输出：{"headline":"","echo":""}。事实：{factsJson}',
    dishCritique:
      '请以灶边老手口吻，根据这锅菜的食材来历、处理、做法、火候与节令JSON，写一句出锅品鉴（不超过30字，说清好在哪或差在哪）。输出：{"text":""}。数据：{factsJson}',
    stoveThought:
      '请以主角灶边自言自语口吻，根据规则给出的下一个尝试方向JSON，写一句灶边念头（不超过20字，只给方向不揭晓菜名）。输出：{"text":""}。方向：{factsJson}',
    newDishName:
      '请为这道玩家自创的家常菜起名（不超过6字，必须包含输入中至少一样食材或做法的字，且不得与已有菜名重复），并配一句菜谱册批注（不超过20字）。输出：{"name":"","note":""}。数据：{factsJson}',
    chronicleLine:
      '请以村志记录者口吻，把昨日最值得留下的事件JSON写成一行村志（不超过20字，白描纪实）。输出：{"text":""}。事件：{factsJson}',
    festivalSummary:
      '请以村志口吻，根据本节令的收成、天气、宴席事实JSON，写一段节令小结（不超过60字，可自然带入给出的农谚）。输出：{"text":""}。数据：{factsJson}',
    inkSlip:
      '请以主角睡前记笔口吻，根据今日核心经历JSON，写一句过夜墨笺（不超过20字，克制白描）。输出：{"text":""}。经历：{factsJson}',
  }),
});
