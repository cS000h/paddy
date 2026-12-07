import assert from 'node:assert/strict';
import test from 'node:test';
import { HARVEST_CLOSE, HARVEST_STEPS } from '../../src/content/harvest-steps.js';
import { CALENDAR } from '../../src/content/calendar.js';
import { harvestStep } from '../../src/shell/harvest-steps.js';

const state = {
  today: 'qiushe',
  minute: 720,
  paddy: { strips: [{ canReap: false }], sheaves: { japonica: 0, glutinous: 0 }, poundItem: null },
  pack: { grain: 0, stickyGrain: 0, newRice: 0, stickyRice: 0 },
  table: { hands: [], dishes: [] },
  dishes: [],
  banquet: { open: true },
};
const cases = [
  ['news', { today: null, yesterday: 'qiushe', minute: CALENDAR.dayStart }],
  ['sleep', { banquet: { result: {} }, table: { hands: [{}], dishes: [] } }],
  ['wait', { table: { hands: [{}], dishes: [] }, banquet: { open: false } }],
  ['serve', { table: { hands: [{}], dishes: [] } }],
  ['carry', { dishes: [{}] }],
  ['carry', { table: { hands: [], dishes: [{}] } }],
  ['cook', { pack: { newRice: 1 } }],
  ['cook', { pack: { stickyRice: 1 } }],
  ['mill', { pack: { grain: 3 } }],
  ['mill', { pack: { stickyGrain: 3 } }],
  ['thresh', { paddy: { ...state.paddy, sheaves: { japonica: 1, glutinous: 0 } } }],
  ['reap', { paddy: { ...state.paddy, strips: [{ canReap: true, cutBy: null }] } }],
  ['sit', {}],
];

test('秋社步骤按实际收成、灶台和入席状态给出 content 原文', () => {
  for (const [id, patch] of cases) {
    const result = harvestStep({ ...state, ...patch });
    assert.deepEqual(result, { id: 'harvest.' + id, ...HARVEST_STEPS[id] });
    assert.ok(result.text && result.hint);
  }
  assert.equal(harvestStep({ ...state, today: 'zhongqiu' }), null);
  assert.equal(
    harvestStep({
      ...state,
      today: null,
      yesterday: 'qiushe',
      minute: CALENDAR.morningEnd,
    }),
    null,
  );
});

test('过了收桌前两小时才切到空手入席提醒', () => {
  for (const [id, patch] of cases.filter(([id]) =>
    ['carry', 'cook', 'mill', 'thresh', 'reap'].includes(id),
  )) {
    const own = { ...state, ...patch };
    assert.equal(harvestStep({ ...own, minute: HARVEST_CLOSE - 120 }).id, 'harvest.' + id);
    assert.equal(harvestStep({ ...own, minute: HARVEST_CLOSE - 119 }).id, 'harvest.late');
    assert.equal(harvestStep({ ...own, minute: HARVEST_CLOSE - 1 }).id, 'harvest.late');
  }
});

for (const [label, hands] of [
  ['有菜', [{}]],
  ['没菜', []],
]) {
  test('收桌时手上' + label + '，都提示回家休息', () => {
    const result = harvestStep({
      ...state,
      minute: HARVEST_CLOSE,
      table: { ...state.table, hands },
      banquet: { open: false },
    });
    assert.deepEqual(result, { id: 'harvest.closed', ...HARVEST_STEPS.closed });
  });
}
