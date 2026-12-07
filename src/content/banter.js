// 每天同一对人最多三轮 key，接话时交换说话人和听话人，合计最多六个 key。
export const BANTER_ROUNDS = Object.freeze([0, 2, 4]);

// 同一天同一段对话的许可事实和兜底句留给后续润色。
export const BANTER_KEYS = Object.freeze({
  banter: (day, a, b, n) => ['banter', day, a, b, n].join('.'),
  greet: (day, id, kind) => ['greet', day, id, kind].join('.'),
  passer: (day, pid, step) => ['passer', day, pid, step].join('.'),
});

export const FEAST_GREET = Object.freeze({
  road: ['我端{dish}先过去。', '{dish}刚装好，桌边见。'],
  early: ['来得巧，坐这边。', '长桌刚摆开，过来坐。'],
  late: ['来啦，桌边还留着位。', '挪挪凳子，一起坐。'],
  dish: ['你也带了菜，来搁桌上。', '把菜端过来，腾得出地方。'],
});

export const PASSER_LINES = Object.freeze({
  arrive: ['好香！这儿正过秋社？', '循着饭香来的，是办秋社吧？'],
  thanks: ['多谢，我到旁边把饭吃了。', '谢谢这碗饭，我到旁边坐会儿。'],
});
