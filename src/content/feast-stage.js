// 秋社席前暖场与开席放映的节拍、站位半径与口白内容（纯数据，不碰规则和存档）。

export const BANQUET_STAGE = Object.freeze({
  // 按圆桌横半径（feastTableSize.rx = 56）及 TEA_FEAST_SEATS 凳心至 feastPlates 盘心实测：
  // 同侧近盘与多数席位到公锅在 17–55px，对桌远盘在 60–100px，取 56px 区分自夹与递菜。
  reach: 56,
  raise: 2500,
  biteMin: 1000,
  biteMax: 1800,
  bitesTotal: 22000,
  passExtra: 300,
  empty: 1400,
  close: 2600,
  warmupGap: 8000,
  heroWait: 6000,
});

export const STAGE_TEXT = Object.freeze({
  open: '开席了。',
  skip: '跳过本段',
  // 出处：《东京梦华录·秋社》记秋社以社糕、社酒相馈，切诸般熟味铺于饭上成“社饭”请客供养（只引习俗，不编原话）。
  toast: '“秋社吃社饭、社糕原是老例，今儿各家凑在一桌，先敬大伙儿一杯！”',
  firstEmpty: '{dish}最先见了底',
  yourTurn: '轮到你了：点{dish}夹一筷',
});

export const STAGE_PASS = Object.freeze({
  shi: '那头隔得远，我替你递一筷过去。',
  gui: '够不着吧？来，我给你盛一筷！',
  aman: '接着，这盘我先替你挑一筷过来！',
  qiao: '你那边远些，这口我给你递过去。',
  zhou: '我手长，顺手给你捎一筷过去。',
  yun: '莫急，我从这边替你夹一筷过来。',
});

export const STAGE_URGE = Object.freeze({
  shi: '尝尝我家的手艺，趁热吃才香。',
  gui: '尝尝我家烧的，可合你的胃口？',
  aman: '快尝尝我家这盘，刚出锅端来的！',
  qiao: '你尝尝我家做的，看看味儿怎样？',
  zhou: '来，尝尝我家端来的，别客气！',
  yun: '尝尝我家带来的吧，山里采的鲜货。',
});

export const STAGE_HERO_GIVEN = Object.freeze([
  '多谢，正想尝尝那一盘呢！',
  '劳烦捎这一筷，看着就香！',
]);

export const REASON_MARKS = Object.freeze({
  bad: 'sweat',
  favorite: 'heart',
  fresh: 'star',
  fits: 'flower',
  praise: 'heart',
  plain: null,
});

// 每句不超过 8 个字，适配角色头顶短气泡；first 用于第一筷尝鲜。
export const HERO_BITE = Object.freeze({
  first: ['头一筷先尝个鲜', '先尝口热乎的'],
  bad: ['这火候差了些', '略带点糊味儿'],
  fresh: ['新米嚼着真甜', '这新粮好香啊'],
  fits: ['正衬今儿秋社', '真有过节的味'],
  praise: ['火候正好真香', '这盘做得地道'],
  plain: ['家常菜挺熨帖', '配饭吃着刚好'],
});

// 过客演出按秒计时；等候长短由玩家决定，手里有饭后才开始吃。
export const PASSER_STAGE = Object.freeze({
  arrive: 0.2,
  thanks: 1.5,
  eat: 5.5,
  biteCycle: 1.1,
  bite: 0.37,
  watch: 4.5,
  gone: 0.15,
});
