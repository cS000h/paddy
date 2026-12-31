import test from 'node:test';
import assert from 'node:assert/strict';
import { BANQUET, BANQUET_AFTER } from '../../src/content/banquet.js';
import { BANQUET_STAGE } from '../../src/content/feast-stage.js';
import {
  FEAST_PHASES,
  FEAST_PHASE_ORDER,
  feastAllows,
  feastNext,
  feastOpen,
  feastPhase,
  feastUi,
} from '../../src/content/feast-flow.js';

test('宴席阶段表列全六种玩法阶段和未开席，字段齐全', () => {
  assert.deepEqual(FEAST_PHASE_ORDER, [
    'closed',
    'before',
    'pick',
    'film',
    'meal',
    'after',
    'leave',
  ]);
  assert.deepEqual(Object.keys(FEAST_PHASES).sort(), [...FEAST_PHASE_ORDER].sort());
  assert.deepEqual(
    FEAST_PHASE_ORDER.slice(1).map(key => FEAST_PHASES[key].label),
    ['入席前', '落座挑菜', '开席放映', '席间', '饭后闲聊', '散席'],
  );
  for (const key of FEAST_PHASE_ORDER) {
    const row = FEAST_PHASES[key];
    assert.ok(row.label, key + ' 要有名字');
    assert.equal(typeof row.enter, 'string', key + ' 要写入席条件');
    assert.ok(Array.isArray(row.inputs), key + ' 要列允许的输入');
    assert.ok(Array.isArray(row.leaving), key + ' 要列离开条件');
    assert.ok(row.ui && typeof row.ui === 'object', key + ' 要列界面开关');
    assert.equal(typeof row.away, 'string', key + ' 要写玩家走开时怎么办');
    assert.equal(typeof row.open, 'boolean', key + ' 要写是否摆着席');
  }
  assert.equal(feastOpen('closed'), false);
  for (const key of FEAST_PHASE_ORDER.slice(1)) assert.equal(feastOpen(key), true);
});

test('按画面状态归相，结果和小结卡片、申时散席分得清', () => {
  assert.equal(feastPhase(), 'closed');
  assert.equal(feastPhase({ open: false, picker: true, staging: true }), 'closed');
  assert.equal(feastPhase({ open: true }), 'before');
  assert.equal(feastPhase({ open: true, picker: true }), 'pick');
  assert.equal(feastPhase({ open: true, staging: true }), 'film');
  assert.equal(feastPhase({ open: true, staging: true, result: true }), 'film');
  assert.equal(feastPhase({ open: true, result: true, modal: 'feastResult' }), 'meal');
  assert.equal(
    feastPhase({ open: true, result: true, modal: 'feastAfter', minute: 14 * 60 }),
    'after',
  );
  assert.equal(
    feastPhase({ open: true, result: true, minute: BANQUET_AFTER.leaveAt - 1 }),
    'after',
  );
  assert.equal(feastPhase({ open: true, result: true, minute: BANQUET_AFTER.leaveAt }), 'leave');
  assert.equal(feastPhase({ open: true, result: true, minute: BANQUET.close }), 'leave');
  assert.equal(feastPhase({ open: true, picker: true, result: true }), 'pick');
});

test('每相允许的输入按表说了算，未知相和未知输入都不放行', () => {
  assert.deepEqual(FEAST_PHASES.before.inputs, ['use', 'move']);
  assert.equal(feastAllows('before', 'use'), true);
  assert.equal(feastAllows('before', 'move'), true);
  assert.equal(feastAllows('before', 'skip'), false);
  assert.equal(feastAllows('pick', 'confirm'), true);
  assert.equal(feastAllows('pick', 'cancel'), true);
  assert.equal(feastAllows('pick', 'move'), false);
  assert.equal(feastAllows('film', 'skip'), true);
  assert.equal(feastAllows('film', 'nudge'), true);
  assert.equal(feastAllows('film', 'move'), false);
  assert.equal(feastAllows('meal', 'close'), true);
  assert.equal(feastAllows('meal', 'linger'), false);
  assert.equal(feastAllows('after', 'linger'), true);
  assert.equal(feastAllows('after', 'afterDialog'), false);
  assert.equal(feastAllows('leave', 'linger'), false);
  assert.equal(feastAllows('leave', 'use'), true);
  assert.equal(feastAllows('closed', 'use'), false);
  assert.equal(feastAllows('nope', 'use'), false);
  assert.equal(feastNext('nope', 'use'), null);
});

test('界面开关跟阶段走：挑菜、放映、小结、饭后、散席不会同时开', () => {
  const expected = {
    closed: {
      picker: false,
      stage: false,
      skip: false,
      resultCard: false,
      afterDialog: false,
      linger: false,
      chatter: false,
      hush: false,
    },
    before: {
      picker: false,
      stage: false,
      skip: false,
      resultCard: false,
      afterDialog: false,
      linger: false,
      chatter: false,
      hush: false,
    },
    pick: {
      picker: true,
      stage: false,
      skip: false,
      resultCard: false,
      afterDialog: false,
      linger: false,
      chatter: false,
      hush: true,
    },
    film: {
      picker: false,
      stage: true,
      skip: true,
      resultCard: false,
      afterDialog: false,
      linger: false,
      chatter: false,
      hush: true,
    },
    meal: {
      picker: false,
      stage: false,
      skip: false,
      resultCard: true,
      afterDialog: false,
      linger: false,
      chatter: true,
      hush: false,
    },
    after: {
      picker: false,
      stage: false,
      skip: false,
      resultCard: false,
      afterDialog: true,
      linger: true,
      chatter: true,
      hush: false,
    },
    leave: {
      picker: false,
      stage: false,
      skip: false,
      resultCard: false,
      afterDialog: true,
      linger: false,
      chatter: true,
      hush: false,
    },
  };
  for (const key of FEAST_PHASE_ORDER) {
    for (const flag of Object.keys(expected[key])) {
      assert.equal(feastUi(key, flag), expected[key][flag], key + '.' + flag);
    }
    assert.equal(feastUi(key, 'unknown'), false);
  }
  assert.equal(feastUi('nope', 'stage'), false);
});

test('每一相都有出口，最终都走得到收桌；放映等主角有 6 秒兜底', () => {
  for (const key of FEAST_PHASE_ORDER) {
    for (const exit of FEAST_PHASES[key].leaving) {
      assert.ok(FEAST_PHASES[exit.to], key + ' 离开后到了不存在的相 ' + exit.to);
    }
  }
  assert.deepEqual(FEAST_PHASES.closed.leaving, [], '收桌后不再自己转相');
  for (const key of FEAST_PHASE_ORDER.slice(1)) {
    assert.ok(FEAST_PHASES[key].leaving.length > 0, key + ' 没有出口');
    const seen = new Set();
    const queue = [key];
    let reachesClosed = false;
    while (queue.length) {
      const phase = queue.shift();
      if (seen.has(phase)) continue;
      seen.add(phase);
      if (phase === 'closed') reachesClosed = true;
      for (const exit of FEAST_PHASES[phase].leaving) queue.push(exit.to);
    }
    assert.equal(reachesClosed, true, key + ' 找不到走到收桌的路');
  }

  assert.equal(feastNext('before', 'use'), 'pick');
  assert.equal(feastNext('pick', 'confirm'), 'film');
  assert.equal(feastNext('pick', 'cancel'), 'before');
  assert.equal(feastNext('film', 'film.finish'), 'meal');
  assert.equal(feastNext('meal', 'close'), 'after');
  assert.equal(feastNext('after', 'leaveAt'), 'leave');
  assert.equal(feastNext('leave', 'banquet.close'), 'closed');

  assert.equal(FEAST_PHASES.film.timeout.wait, BANQUET_STAGE.heroWait);
  assert.equal(FEAST_PHASES.film.timeout.on, 'nudge');
  assert.equal(feastAllows('film', FEAST_PHASES.film.timeout.on), true);
  assert.equal(FEAST_PHASES.before.timeout.clock, BANQUET.close);
  assert.equal(FEAST_PHASES.pick.timeout.clock, BANQUET.close);
  assert.equal(FEAST_PHASES.after.timeout.clock, BANQUET_AFTER.leaveAt);
  assert.equal(FEAST_PHASES.leave.timeout.clock, BANQUET.close);
  assert.equal(FEAST_PHASES.meal.timeout, null);
  assert.equal(FEAST_PHASES.closed.timeout, null);
  assert.deepEqual(FEAST_PHASES.meal.inputs, ['close']);
});
