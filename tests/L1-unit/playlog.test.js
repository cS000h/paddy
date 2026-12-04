import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlaylog, MAX_PLAYLOG_EVENTS, PLAYLOG_KEY } from '../../src/platform/playlog.js';

function fixture() {
  const storage = new Map();
  const store = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key),
  };
  let ids = 0;
  const log = () =>
    createPlaylog({
      access: () => store,
      now: () => '2026-12-04T12:00:00.000Z',
      makeId: () => (++ids).toString(16).padStart(32, '0'),
    });
  return { storage, log };
}

test('试玩只记汇总与允许的事件；存档独立，刷新可接着统计', () => {
  const { storage, log } = fixture();
  const first = log();
  assert.equal(first.exportJson(), null);
  first.active(20); // 后台停顿不算游玩时间
  for (let i = 0; i < 8; i++) first.active(0.25);
  first.startMode('qiushe');
  first.festival(38);
  first.festival(38);
  first.feast(38);
  first.stoveHint(38);
  first.cooked(38, false);
  first.cooked(38, true); // 上一锅消耗掉提示，不能算这锅
  first.stoveHint(38);
  first.cooked(38, true);
  first.open('journal', 38);
  first.open('chronicle', 39);
  first.flush();
  assert.deepEqual([...storage.keys()], [PLAYLOG_KEY]);
  const saved = JSON.parse(log().exportJson());
  assert.deepEqual(saved, {
    sessionId: '00000000000000000000000000000001',
    startedAt: '2026-12-04T12:00:00.000Z',
    startMode: 'qiushe',
    durationSec: 2,
    cookedTotal: 3,
    cookedNew: 2,
    stoveHintShown: 2,
    stoveHintFollowedNew: 1,
    festivalExperienced: true,
    feastDishServed: true,
    journalOpened: 1,
    chronicleOpened: 1,
    events: [
      'festivalExperienced',
      'feastDishServed',
      'stoveHintShown',
      'cookedTotal',
      'cookedTotal',
      'cookedNew',
      'stoveHintShown',
      'cookedTotal',
      'cookedNew',
      'stoveHintFollowedNew',
      'journalOpened',
      'chronicleOpened',
    ].map(type => ({ tSec: 2, day: type === 'chronicleOpened' ? 39 : 38, type })),
  });
});

test('事件有容量上限，清空后不动其他储存键且重开是新的匿名记录', () => {
  const { storage, log } = fixture();
  const current = log();
  storage.set('dao.save.v1', 'unchanged');
  for (let i = 1; i <= MAX_PLAYLOG_EVENTS + 10; i++) current.open('journal', i);
  const before = JSON.parse(current.exportJson());
  assert.equal(before.journalOpened, MAX_PLAYLOG_EVENTS + 10);
  assert.equal(before.events.length, MAX_PLAYLOG_EVENTS);
  assert.equal(before.events[0].day, 11);
  assert.ok(current.clear());
  current.flush();
  assert.equal(current.exportJson(), null);
  assert.equal(log().exportJson(), null);
  assert.deepEqual([...storage], [['dao.save.v1', 'unchanged']]);
  current.cooked(2, false);
  const after = JSON.parse(current.exportJson());
  assert.notEqual(after.sessionId, before.sessionId);
  assert.equal(after.journalOpened, 0);
  assert.equal(after.cookedTotal, 1);
});

test('导出忽略原有记录中的任意附加字段；没有浏览器时安全停用', () => {
  const { storage, log } = fixture();
  const current = log();
  current.open('journal', 1);
  const raw = JSON.parse(storage.get(PLAYLOG_KEY));
  raw.user = 'test user';
  raw.events[0].user = 'not exported';
  raw.events.push({ tSec: 0, day: 1, type: 'unexpected' });
  storage.set(PLAYLOG_KEY, JSON.stringify(raw));
  const clean = JSON.parse(log().exportJson());
  assert.equal(clean.user, undefined);
  assert.deepEqual(clean.events, [{ tSec: 0, day: 1, type: 'journalOpened' }]);

  for (const disabled of [
    createPlaylog(),
    createPlaylog({
      access: () => {
        throw Error('blocked');
      },
    }),
  ]) {
    disabled.active(0.25);
    disabled.cooked(1, true);
    disabled.flush();
    assert.equal(disabled.exportJson(), null);
    assert.equal(disabled.clear(), false);
  }
});
