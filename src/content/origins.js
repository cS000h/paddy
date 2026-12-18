// 落脚来历定出身、旧识、旧物和随身钱物；文字是独立的定稿。
// coins 是落脚后的铜钱数，items 在原有家当上添。followUp 留给后续，不接规则。
import { ORIGIN_STORIES } from './origin-stories.js';

export const CRAFTS = Object.freeze({
  fishing: { name: '钓鱼', teacher: 'zhou', place: 'river', hint: '老周会，常在渡口' },
  herbs: { name: '认药', teacher: 'yun', place: 'hill', hint: '云姑会，常在山上' },
  singing: { name: '会唱几段', teacher: 'yun', place: 'hill', hint: '云姑会，常在山上' },
  pickling: { name: '腌菜', teacher: 'gui', place: 'tea', hint: '桂嫂会，常在茶摊' },
  readMood: { name: '看人脸色', teacher: 'gui', place: 'tea', hint: '桂嫂会，常在茶摊' },
  woodcutting: { name: '砍柴伐木', teacher: 'aman', place: 'field', hint: '阿满会，常在田里' },
  foraging: { name: '认山货', teacher: 'aman', place: 'field', hint: '阿满会，常在田里' },
  repairs: { name: '修补', teacher: 'aman', place: 'field', hint: '阿满会，常在田里' },
  weather: { name: '看云识雨', teacher: 'shi', place: 'field', hint: '石伯会，常在田里' },
  haggle: { name: '议价', teacher: 'qiao', place: 'market', hint: '小乔会，常在集市' },
  appraisal: { name: '鉴货', teacher: 'qiao', place: 'market', hint: '小乔会，常在集市' },
});
export const ORIGIN_CRAFTS = Object.freeze(
  Object.fromEntries(Object.entries(CRAFTS).map(([id, c]) => [id, c.name])),
);

const entries = {
  'inn-cook': {
    lineOfOrigin: 'cook',
    keepsake: 'spatula',
    coins: 20,
    items: {
      radish: 2,
      salt: 1,
    },
    craft: ['pickling'],
    followUp: '节前桂嫂人手不够，请你掌一回勺',
  },
  'uncle-field': {
    lineOfOrigin: 'farmer',
    keepsake: 'sickle',
    coins: 24,
    items: {
      rice: 2,
    },
    craft: ['weather'],
    followUp: '石伯领你翻地，挖出舅舅埋下的一坛老稻种',
  },
  'flood-boat': {
    lineOfOrigin: 'boatman',
    keepsake: 'float',
    coins: 12,
    items: {},
    craft: ['fishing'],
    followUp: '渡船缺人，老周请你撑一回篙',
  },
  'retired-herbal': {
    lineOfOrigin: 'herbalist',
    keepsake: 'grinder',
    coins: 18,
    items: {
      herb: 2,
    },
    craft: ['herbs'],
    followUp: '云姑上山前托你认一株她拿不准的草',
  },
  'tired-peddler': {
    lineOfOrigin: 'peddler',
    keepsake: 'bell',
    coins: 32,
    items: {
      tea: 1,
    },
    craft: ['haggle'],
    followUp: '小乔进了一批货，请你帮着估价',
  },
  'former-broker': {
    lineOfOrigin: 'broker',
    keepsake: 'abacus',
    coins: 30,
    items: {},
    craft: ['appraisal'],
    followUp: '阿满想换旧板车，请你掌眼',
  },
  'resting-scholar': {
    lineOfOrigin: 'scholar',
    keepsake: 'poems',
    coins: 24,
    items: {
      herb: 1,
    },
    craft: ['weather'],
    followUp: '石伯请你帮着誊一页农谚',
  },
  'former-server': {
    lineOfOrigin: 'teahouse',
    keepsake: 'towel',
    coins: 20,
    items: {
      tea: 2,
    },
    craft: ['readMood'],
    followUp: '云姑茶摊忙不过来，请你帮一个晌午',
  },
  'mountain-forager': {
    lineOfOrigin: 'hunter',
    keepsake: 'basket',
    coins: 18,
    items: {
      wood: 3,
      herb: 1,
    },
    craft: ['woodcutting', 'foraging'],
    followUp: '阿满喊你进山扛一棵倒树',
  },
  'old-friends': {
    lineOfOrigin: 'neighbor',
    keepsake: 'giftbox',
    coins: 24,
    items: {
      cake: 2,
    },
    craft: [],
    followUp: '阿满和小乔各请你搭一回手',
  },
  'former-performer': {
    lineOfOrigin: 'performer',
    keepsake: 'clappers',
    coins: 16,
    items: {
      tea: 1,
    },
    craft: ['singing'],
    followUp: '节前有人起哄请你在长桌边唱一段',
  },
  'former-escort': {
    lineOfOrigin: 'escort',
    keepsake: 'escortRope',
    coins: 28,
    items: {
      wood: 2,
    },
    craft: ['woodcutting'],
    followUp: '渡口夜里到了一船货，老周请你帮着守一夜',
  },
  'former-tiler': {
    lineOfOrigin: 'tiler',
    keepsake: 'tileKnife',
    coins: 22,
    items: {
      strip: 2,
    },
    craft: ['repairs'],
    followUp: '秋雨前石伯屋顶漏了，阿满拉你去补',
  },
};

export const ORIGINS = Object.freeze(
  Object.fromEntries(
    Object.entries(entries).map(([id, data]) => [id, { ...ORIGIN_STORIES[id], ...data }]),
  ),
);
