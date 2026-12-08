// 集市开着摊位的非居民摊主外观配置（肉摊老张、菜苗摊孙婶、货郎老陈、鱼摊钱嫂）：
// 各自保留符合人设的发式，衣裳按季节（春夏/秋冬）和日期确定性轮换。
// 全部取自 content/wardrobe.js 的 COATS 与 HAIR。

export const STALL_OWNER_STYLE = Object.freeze({
  meat: Object.freeze({
    hair: 'short',
    warm: Object.freeze(['cook', 'field', 'ink', 'denim']),
    cool: Object.freeze(['winter', 'harvest', 'dungarees', 'plum']),
    offset: 0,
  }),
  veg: Object.freeze({
    hair: 'bun',
    warm: Object.freeze(['field', 'tea', 'lotus', 'cook']),
    cool: Object.freeze(['harvest', 'winter', 'feast', 'bamboo']),
    offset: 1,
  }),
  peddler: Object.freeze({
    hair: 'cap',
    warm: Object.freeze(['bamboo', 'cloud', 'stripe', 'field']),
    cool: Object.freeze(['dungarees', 'harvest', 'ink', 'winter']),
    offset: 2,
  }),
  fish: Object.freeze({
    hair: 'sidebun',
    warm: Object.freeze(['ink', 'denim', 'stripe', 'cook']),
    cool: Object.freeze(['rain', 'winter', 'plum', 'hoodie']),
    offset: 3,
  }),
});
