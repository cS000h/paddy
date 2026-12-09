// 世界的提示条和面板都要说的几句话，写在这一处，两边说法才一样。
import { signed } from '../content/text.js';

export const RAIN_STARTED = '下起雨来了';

export const WECHAT_HINT = {
  text: '点微信标题栏最右边的 ···，选在浏览器打开，进度才存得住',
  close: '关闭',
  dismiss: '不再提醒',
};

/** 体力价钱里的每一条加减：“饿着+1、清早−1”。没有就是空字符串。 */
export const partsText = parts => parts.map(p => p.label + signed(p.delta)).join('、');

/** 做一件事要花的体力：“体力 4（饿着+1）”。cost 来自规则的 action.cost 之类的查询。 */
export function costText(cost) {
  const parts = partsText(cost.parts);
  return `体力 ${cost.value}${parts ? `（${parts}）` : ''}`;
}

/** 按这台设备的说法讲“怎么做”：键鼠是按空格，触屏是点“做”。 */
export const doWord = touch => (touch ? '点右下印章' : '按空格');

export const captionDuration = (text, atHead = false) =>
  atHead ? 2600 : Math.max(3400, text.length * 150);

/** 一格地要不要照料，一句话；不用照料（或还没锄）是空字符串。detail 来自 farm.detail 查询。 */
export function careNote(detail) {
  if (!detail) return '';
  if (detail.weeds && detail.bugs) return '长了草，也生了虫';
  if (detail.weeds) return '长了草';
  return detail.bugs ? '叶上有虫' : '';
}

/** 标签留给两眼能看清的农情，更多缘由放在看地小窗里。 */
export function plotWords(p) {
  if (!p.crop) return p.soil === 'dry' ? '锄好的地 · 先浇水' : '锄好的地 · 能播种';
  let note;
  if (p.ripe) note = '能收了';
  else if (p.paused) note = '过季停着';
  else if (p.soil === 'soggy') note = p.name.length > 4 ? '积水，停长' : '积水，泡着不长';
  else if (p.soil === 'dry') note = '干了，不长';
  else if (p.soil === 'thirsty') note = '该浇了';
  else if (p.weeds) note = '长了草';
  else if (p.bugs) note = '有虫';
  else note = `再长 ${p.daysLeft} 日`;
  return p.name.length + 3 + note.length <= 12 ? `${p.name} · ${note}` : `${p.name}·${note}`;
}

export const FIELD_OVERVIEW = Object.freeze({
  label: '地里',
  items: Object.freeze([
    ['ripe', '能收'],
    ['soggy', '积水'],
    ['paused', '停长'],
    ['thirsty', '该浇'],
    ['dry', '干'],
  ]),
});

/** 左上角「地里」那一行：只拼不是 0 的，按能收 > 积水 > 停长 > 该浇 > 干排序；全 0 给空字符串。 */
export function fieldOverviewText(overview, withLabel = false) {
  if (!overview) return '';
  const parts = FIELD_OVERVIEW.items
    .filter(([k]) => overview[k] > 0)
    .map(([k, label]) => `${label} ${overview[k]}`);
  if (!parts.length) return '';
  const body = parts.join(' · ');
  return withLabel ? `${FIELD_OVERVIEW.label}：${body}` : body;
}
