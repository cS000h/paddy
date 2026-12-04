import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createPlaylog, MAX_PLAYLOG_EVENTS, PLAYLOG_KEY } from '../../src/platform/playlog.js';
import { playtestLog } from '../../src/app/playlog.js';
import { summarizeFolder } from '../../tools/playlog-sum.mjs';
const fake = () => {
  const store = new Map();
  const access = () => ({
    getItem: k => store.get(k),
    setItem: (k, v) => store.set(k, v),
    removeItem: k => store.delete(k),
  });
  return { create: () => createPlaylog({ access }), store };
};
test('事件白名单只记统计，不保留玩家文字和真实时间；后台不计时，写不进去仍可导出', () => {
  const log = createPlaylog({
    access: () => ({
      getItem: () => null,
      setItem() {
        throw Error('space');
      },
      removeItem() {},
    }),
  });
  log.start(1);
  for (let i = 0; i < 16; i++) log.active(0.25);
  log.leave(1);
  log.active(40);
  log.record('cooked', 2, {
    method: 'fry',
    quality: 'good',
    newDish: true,
    freshRice: false,
    note: '不能保存',
    startedAt: '2026-12-04',
  });
  const data = JSON.parse(log.exportJson());
  assert.deepEqual(data.events.at(-1), {
    t: 4,
    day: 2,
    what: 'cooked',
    method: 'fry',
    quality: 'good',
    newDish: true,
    freshRice: false,
  });
  assert.equal(data.summary.durationSec, 4);
  assert.equal(log.clear(), true);
  assert.equal(log.exportJson(), null);
});
test('隐去与重开页面分别记录看得见的时长，关页补记仍在看的面板', () => {
  const game = { ask: () => ({ day: 2 }) };
  const log = playtestLog(game, fake().create());
  log.visible();
  log.panels(['journal']);
  for (let i = 0; i < 8; i++) log.active(0.25);
  log.hidden();
  log.active(20);
  log.visible();
  for (let i = 0; i < 4; i++) log.active(0.25);
  log.hidden(true);
  const record = JSON.parse(log.exportJson());
  assert.equal(record.summary.durationSec, 3);
  assert.deepEqual(
    record.events.filter(e => e.what === 'leave').map(e => e.activeSec),
    [2, 1],
  );
  assert.deepEqual(record.events.at(-2), {
    t: 3,
    day: 2,
    what: 'panel',
    panel: 'journal',
    seconds: 3,
  });
});
test('保留最后三千条，但汇总不丢；清空后存档键不受影响', () => {
  const { create, store } = fake();
  const a = create();
  for (let i = 0; i < MAX_PLAYLOG_EVENTS + 2; i++) a.record('cooked', i + 1, { newDish: false });
  const b = create(),
    summary = JSON.parse(b.exportJson());
  assert.equal(b.size(), 3000);
  assert.equal(summary.events[0].day, 3);
  assert.equal(summary.summary.cooked, 3002);
  b.clear();
  assert.equal(store.has(PLAYLOG_KEY), false);
});
test('只采集主角的规则事实；面板时长；导出和汇总和手算一致', async t => {
  let listener;
  const game = {
    ask: q => (q === 'hero' ? { id: 'hero' } : { day: 2 }),
    onCommit: f => {
      listener = f;
    },
  };
  const log = playtestLog(game, fake().create());
  log.connect();
  log.record('stoveHint', 2, { direction: 'grain' });
  listener([
    { type: 'meal.cooked', data: { who: 'shi', newDish: true } },
    { type: 'unknown', data: { who: 'hero', text: 'private' } },
    { type: 'day.started', data: {} },
    { type: 'person.travelled', data: { who: 'hero', to: 'yard' } },
    { type: 'meal.cooked', data: { who: 'hero', method: 'fry', quality: 'good', newDish: true } },
    { type: 'meal.cooked', data: { who: 'hero', method: 'fry', quality: 'good', newDish: false } },
  ]);
  log.panels(['chronicle']);
  for (let i = 0; i < 12; i++) log.active(0.25);
  log.panels([]);
  const sample = JSON.parse(log.exportJson());
  assert.equal(sample.events.at(-1).seconds, 3);
  assert.deepEqual(sample.summary, {
    durationSec: 3,
    day: 2,
    cooked: 2,
    newDishes: 1,
    feast: false,
    chronicle: 1,
    afterHint: 1,
    newAfterHint: 1,
  });
  const dir = await mkdtemp(path.join(os.tmpdir(), 'paddy-playlog-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(path.join(dir, '试玩.json'), JSON.stringify(sample));
  await writeFile(path.join(dir, '其他.json'), '{}');
  const result = await summarizeFolder(dir);
  assert.equal(result.rows.length, 1);
  assert.match(result.table, /试玩\.json\s+0.05\s+2\s+2\s+1\s+否\s+1\s+100\.0%/);
});

test('成功端上秋社长桌只记菜数，兼容以前的本地统计', () => {
  let data, committed;
  const create = () =>
    createPlaylog({
      access: () => ({
        getItem: () => data,
        setItem: (_, s) => {
          data = s;
        },
      }),
    });
  const game = {
    ask: q => (q === 'hero' ? { id: 'hero' } : { day: 38 }),
    onCommit: f => {
      committed = f;
    },
  };
  const log = playtestLog(game, create());
  log.record('feastPut', 38, { dishes: 1 });
  log.connect();
  committed([
    { type: 'feast.put', data: { who: 'shi', dishes: 1 } },
    { type: 'feast.put', data: { who: 'hero', dishes: 2, name: '糍团' } },
  ]);
  const out = JSON.parse(create().exportJson());
  assert.equal(out.summary.feast, true);
  assert.deepEqual(
    out.events.filter(e => e.what.startsWith('feast')),
    [
      { t: 0, day: 38, what: 'feastPut', dishes: 1 },
      { t: 0, day: 38, what: 'feastDishServed', dishes: 2 },
    ],
  );
});
