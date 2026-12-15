import { SCENES } from '../src/content/scenes.js';
import { WHY } from '../src/content/opinion.js';
import { ITEMS } from '../src/content/items.js';
import { ATTRS, TEMPERS, TAGS } from '../src/content/traits.js';
import { PLACE_WORDS } from '../src/content/deeds.js';
import { FEASTS } from '../src/content/almanac.js';
import { ON_MAP, PEOPLE } from '../src/content/people.js';
import { budget } from './scene-trial-check.mjs';

export const examples = ['door.ferry', 'year.flood', 'hope.zhou'].map(k => SCENES[k]);
const table = (t, f) =>
  Object.entries(t)
    .map(([k, v]) => k + '=' + f(v))
    .join(' ');
const guide = [
  '你为《稻》写乡村局面。只输出一件局面的 JSON 对象，不能套壳、写解释、自创字段或照抄样例。',
  '题材是一起做成一件事、稀罕际遇与盼头转机。有摩擦只写两难、较劲、小误会。禁写借钱、赖账、催债、垫钱。',
  '按 content/scenes.js。kind 选 door、year、hope、feast。feast 类另填 almanac.js 大节编号 ' +
    Object.keys(FEASTS).filter(k => FEASTS[k].big),
  'a 必填、b 可选，限在村常住人，过客只能入文。people.js ' +
    ON_MAP.map(k => k + '=' + PEOPLE[k].name),
  'place 按 deeds.js ' +
    JSON.stringify(PLACE_WORDS) +
    '，填了就配 slots（people.js 作息序号数组，0到3）。spot 仅院门 yard 的 gate.0，可省。',
  'playerOnly、help 是布尔值。doing 是正在干什么。say 开口、story 旁白均为句子数组，至少填一个。bsay 为 b 插的一句。',
  'echo 为[人,次日一句]。话里可用 {a}、{b}。opts 至少两项，每项 key 唯一短编号，label 中文不超十字。alone 是无人接时的旁白，可用 {by}。',
  '选项 reply 回话、story 旁白都用单句字符串。temper 攒的性情和 tags 做法数组取 traits.js ' +
    Object.keys(TEMPERS) +
    '；' +
    JSON.stringify(TAGS),
  'cost 是物品编号到正整数的对象，gain 是[物品编号,正整数]。items.js ' + table(ITEMS, x => x.name),
  'coins 文钱、mood 心情、hope 对 a 的盼头增量为整数，负数表示扣减。energy 布尔值表示搭把手。',
  'like 是[[人,来由]]，人可用 a、b、常住人编号，like 另许 all。opinion.js WHY ' +
    table(WHY, x => x.label + x.n),
  'seen 是[人,心里话]。news 布尔值捎见闻。gossip 选项开关需配局面 gossip 句子数组。',
  'check 是含 attr、near、ok、bad 的对象。attr 按 traits.js ' +
    JSON.stringify(ATTRS) +
    '。near 是差一点的提示，ok、bad 为成败覆盖的后果对象，energy 仅写在选项顶层，不能再嵌套检定。',
  '各分支上限' + budget,
  '参考三件手写局面',
  JSON.stringify(examples),
].join('\n');
const messages = (task, input) => [
  { role: 'system', content: guide + '\n' + task },
  { role: 'user', content: JSON.stringify(input) },
];
export const firstPrompt = pack =>
  messages(
    '第一幕主角必须是' +
      pack.lead.name +
      '（a 填 ' +
      pack.lead.id +
      '）。只写两到三个不同选项。' +
      '从主角的' +
      pack.lead.topic +
      '长出这件事，引用本村具体事实，给后续留下悬念。' +
      (pack.lead.topic === '盼头'
        ? '写主角自己的盼头，不借用别人的盼头。'
        : '本篇禁止围绕盼头写，不用 hope。近日见闻可写主角对村中新事的反应。'),
    {
      ...pack,
      hopes: pack.hopes.filter(h => pack.lead.topic === '盼头' && h.who === pack.lead.id),
    },
  );
export const secondPrompt = input =>
  messages(
    '写第二幕。紧扣 chosen.option 与 chosen.outcome，让这次选择带出独有的后果。让已选行动的实际成败和中途新事一起引出意外，按第三天在村情况和盼头写，离村者不得出场。',
    input,
  );
