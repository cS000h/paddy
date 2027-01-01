import assert from 'node:assert/strict';
import test from 'node:test';
import { encounterView } from '../../src/panels/encounter.js';

const render = (rows, extra = {}) =>
  encounterView(
    { kind: 'talk', who: 'zhou', line: '……', open: true, ...extra },
    { ask: name => (name === 'interaction.options' ? rows : []) },
    {},
  );
const buttons = html => html.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) || [];
const classesOf = button =>
  (button.match(/class="([^"]*)"/)?.[1] || '').split(/\s+/).filter(Boolean);
const byGroup = (html, group) => buttons(html).find(b => b.includes(`data-group="${group}"`));
const byKey = (html, key) => buttons(html).find(b => b.includes(`data-key="${key}"`));

const rows = [
  { key: 'scene.lift', group: '眼前的事', category: 'situation', label: '上前帮着抬' },
  { key: 'scene.call', group: '眼前的事', category: 'situation', label: '喊街坊来帮' },
  { key: 'topic.news', group: '聊聊', category: 'chat', label: '问问近况' },
  { key: 'gift.rice', group: '递东西', category: 'gift', label: '米 ×1' },
  { key: 'wants.zhou', category: 'situation', label: '今天要些什么？' },
  { key: 'invite.zhou', category: 'meet', label: '约明天午前茶摊坐坐' },
];

test('置顶的情境项在菜单里有自己的样子，别的情境项不抢这个记号', () => {
  const html = render(rows);
  const pinned = byGroup(html, '眼前的事');
  assert.ok(pinned, '置顶入口还在');
  assert.ok(classesOf(pinned).includes('situation'));
  assert.ok(classesOf(pinned).includes('expandable'));
  assert.ok(html.indexOf('data-group="眼前的事"') < html.indexOf('data-group="聊聊"'));
  assert.ok(!classesOf(byGroup(html, '聊聊')).includes('situation'));
  assert.ok(!classesOf(byGroup(html, '递东西')).includes('situation'));
  assert.ok(!classesOf(byKey(html, 'wants.zhou')).includes('situation'));
});

test('没有分组的情境项置顶时，按钮本身换样式', () => {
  const html = render([
    { key: 'meet.1', category: 'situation', label: '坐下赴约' },
    { key: 'topic.news', group: '聊聊', category: 'chat', label: '问问近况' },
    { key: 'gift.rice', group: '递东西', category: 'gift', label: '米 ×1' },
  ]);
  const pinned = byKey(html, 'meet.1');
  assert.ok(pinned);
  assert.ok(classesOf(pinned).includes('situation'));
  assert.ok(!classesOf(pinned).includes('expandable'));
  assert.ok(!classesOf(byGroup(html, '聊聊')).includes('situation'));
});

test('多件可送的东西收成一个能展开的入口，点开后才是单件', () => {
  const gifts = [
    { key: 'gift.rice', group: '递东西', category: 'gift', label: '米 ×1' },
    { key: 'gift.cake', group: '递东西', category: 'gift', label: '米糕 ×2' },
    { key: 'dish.soup', group: '递东西', category: 'gift', label: '青菜汤' },
  ];
  const top = render([
    { key: 'topic.news', group: '聊聊', category: 'chat', label: '问问近况' },
    ...gifts,
  ]);
  const entries = buttons(top).filter(b => b.includes('data-group="递东西"'));
  assert.equal(entries.length, 1);
  assert.ok(classesOf(entries[0]).includes('expandable'));
  assert.match(entries[0], />递东西<\/button>$/u);
  for (const gift of gifts) assert.ok(!top.includes(gift.label), gift.label + ' 不应铺在最外层');
  const opened = render(
    [{ key: 'topic.news', group: '聊聊', category: 'chat', label: '问问近况' }, ...gifts],
    { group: '递东西' },
  );
  for (const gift of gifts) {
    const pick = byKey(opened, gift.key);
    assert.ok(pick, gift.label);
    assert.ok(!classesOf(pick).includes('expandable'));
  }
  assert.ok(!opened.includes('问问近况'));
});

test('界面不自行挑情境项：规则没把情境项排在最前时，不加记号', () => {
  const html = render([
    { key: 'topic.news', group: '聊聊', category: 'chat', label: '问问近况' },
    { key: 'gift.rice', group: '递东西', category: 'gift', label: '米 ×1' },
  ]);
  assert.ok(!html.includes('situation'));
  assert.ok(classesOf(byGroup(html, '聊聊')).includes('expandable'));
  assert.ok(classesOf(byGroup(html, '递东西')).includes('expandable'));
});
