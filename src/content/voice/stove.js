export const CRITIQUE_LINES = {
  burnt: ['火头过了，焦气压住了滋味', '赶上节令，可惜这锅焦气重'],
  raw: ['火还没到，里头欠熟', '吃得应时，只是里头欠熟'],
  under: ['火候略欠，滋味还没透', '是应节的一锅，滋味还欠些'],
  over: ['火走得久了，入口有些软', '这一锅应节，就是火走久了'],
  plain: ['火候平稳，滋味也家常', '火候平实，吃着正应时'],
  good: ['火候合宜，吃着有滋有味', '火候把得好，又合这个节令'],
  great: ['火候恰好，滋味全出来了', '火候恰好，这一口正合节令'],
};

export const FLAVOR_WORDS = { 1: '滋味一般', 2: '滋味不错', 3: '滋味很好' };

// 只挡常见的火候矛盾，先让模型拿到实际火候。
export const CRITIQUE_CONFLICTS = {
  scorched: { words: ['焦', '糊', '苦', '黑'], allow: ['over', 'burnt'] },
  raw: {
    words: ['生', '没熟', '欠熟', '不熟'],
    allow: ['under', 'raw'],
    except: ['生火', '生香', '生姜'],
  },
  praise: { words: ['恰好', '拿手', '到位'], allow: ['great', 'good'] },
  unmodeled: { words: ['不新鲜', '削皮', '馊', '变味', '发霉'], allow: [] },
};

// 建议用词跟着规则给出的方向走。
export const THOUGHT_CUES = {
  swap: ['换'],
  add: ['添', '加', '放', '搁'],
  spice: ['加', '放', '添', '搁'],
  method: ['改', '换', '试'],
};

// 添料和加调料不能说成换料。
export const THOUGHT_AVOID = { swap: [], add: ['换'], spice: ['换'], method: [] };

export const THOUGHT_LINES = {
  swap: ['要不换成{word}试试', '换一样{word}进去呢'],
  add: ['要是添点{word}呢', '添一样{word}也可试试'],
  method: ['下回改成{word}如何', '要不试试{word}这一手'],
  spice: ['要是加点{word}呢', '下回放点{word}试试'],
};

export const METHOD_WORDS = { fry: '炒', stew: '炖', roast: '烤', mix: '拌' };
export const STOVE_ACTIONS = '炒炖烤拌煮蒸煎炸焖烧熬卤煨汆爆烩煲烙烘焯烫煸炝';
export const ALIAS_MARKS = { open: '（', close: '）' };
