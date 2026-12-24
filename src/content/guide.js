// 手记里头几天的小目标（头五条照 G-38 迎门以后的顺序）。on 是听到哪件事算做到；hint 是还没做到时，手记里那一行底下的小字，
// 手记合上时也显示在左上角的“下一步”里。{do} 由画面换成这台设备的说法（按空格，或点右下印章）。
export const GOALS = Object.freeze([
  {
    id: 'till',
    on: 'plot.tilled',
    text: '去南边菜地锄松一格地',
    hint: '出院门往南，过石板路就是菜地。对着地，{do}',
  },
  {
    id: 'sow',
    on: 'plot.sown',
    text: '润土，撒下一把菜种',
    hint: '先给松好的土浇水，再面朝润过的地，{do}；水壶空了去井边打水',
  },
  {
    id: 'cook',
    on: 'meal.cooked',
    text: '回院在东檐灶台做一顿热饭',
    hint: '仓里有米有蛋有柴，走到灶前{do}，做好端进屋里坐着吃',
  },
  {
    id: 'furnish',
    on: ['yard.fixed', 'home.worked'],
    where: { 'yard.fixed': { ok: true }, 'home.worked': { id: 'buildCoop' } },
    text: '给空院添上头一件家什',
    hint: '捡些枯枝、砍根原木，到桃树下那块打了桩的空地，{do}，立起木墩或长凳',
  },
  {
    id: 'meet',
    on: 'person.talked',
    text: '去村里走走，认认街坊',
    hint: '隔壁是桂嫂，樟树下常有石伯，往东是杂货铺和渡口，走到跟前{do}',
  },
  {
    id: 'water',
    on: 'plot.watered',
    text: '润一格土',
    hint: '面朝干土{do}，水壶空了去井边打水',
  },
  {
    id: 'forage',
    on: 'search.found',
    text: '路边翻出一样野货',
    hint: '叶子一晃、草里一闪的地方今天有动静，走到跟前{do}',
  },
  { id: 'drink', on: 'water.drunk', text: '渴了喝口水', hint: '水井、水缸、溪边都能喝' },
  { id: 'eat', on: 'meal.eaten', text: '饿了吃点东西', hint: '打开行囊，米糕拿起来就能吃' },
  {
    id: 'harvest',
    on: 'crop.harvested',
    text: '收第一茬菜',
    hint: '每天浇水，三个早晨之后就能收',
  },
  {
    id: 'manure',
    on: 'plot.cared',
    where: { 'plot.cared': { kind: 'manure' } },
    text: '给菜地施一回肥',
    hint: '家里备有堆肥、水草团或灶膛草木灰时，面朝菜地打开「看地」施肥',
  },
  {
    id: 'drain',
    on: 'plot.cared',
    where: { 'plot.cared': { kind: 'drain' } },
    text: '给菜地开一回排水沟',
    hint: '大雨天没开沟的地会积水，面朝菜地打开「看地」挖一回管到底',
  },
  { id: 'gift', on: 'gift.given', text: '送一把自己种的菜', hint: '手里有菜的时候找人说话' },
  {
    id: 'sell',
    on: ['market.sold', 'neighbor.sold'],
    text: '卖一回东西',
    hint: '把菜拿到村口杂货铺，或者卖给想要的乡邻',
  },
]);
