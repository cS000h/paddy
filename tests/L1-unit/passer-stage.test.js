import assert from 'node:assert/strict';
import test from 'node:test';
import { PASSER_STAGE } from '../../src/content/feast-stage.js';
import { PASSER_LINES } from '../../src/content/banter.js';
import { OTHER_LOOK, PASSERS } from '../../src/content/passers.js';
import {
  tea,
  TEA_FEAST_SEATS,
  TEA_PASSER_SEATS,
  TEA_PASSER_WATCH,
} from '../../src/content/maps/village.js';
import { walkable } from '../../src/content/maps/index.js';
import { feastSeated } from '../../src/art/feast-seated.js';
import { lineText, passerLine } from '../../src/world/banter.js';
import { feastSurface } from '../../src/world/feast-pick.js';
import { passerStage } from '../../src/world/passer-stage.js';

test('入场、等候、接碗、吃饭、看席、走出画面都按阶段推进', () => {
  const start = passerStage(null);
  assert.equal(start.phase, 'arrive');
  assert.equal(passerStage(start, { delta: PASSER_STAGE.arrive, atGoal: false }).phase, 'arrive');
  const wait = passerStage(start, { delta: PASSER_STAGE.arrive, atGoal: true });
  assert.deepEqual([wait.phase, wait.cue], ['wait', 'arrive']);
  assert.equal(passerStage(wait, { delta: 60 }).phase, 'wait');
  const eat = passerStage(wait, { done: true });
  assert.deepEqual([eat.phase, eat.cue], ['eat', 'thanks']);
  const travelling = passerStage(eat, { delta: PASSER_STAGE.eat + PASSER_STAGE.thanks });
  assert.equal(travelling.elapsed, PASSER_STAGE.thanks);
  const almost = passerStage(travelling, { atGoal: true, delta: PASSER_STAGE.eat - 0.01 });
  assert.equal(almost.phase, 'eat');
  assert.equal(almost.cue, null);
  const watch = passerStage(travelling, { delta: PASSER_STAGE.eat, atGoal: true });
  assert.equal(watch.phase, 'watch');
  const ready = passerStage(watch, { atGoal: true });
  assert.equal(ready.cue, 'watch');
  assert.equal(
    passerStage(ready, { atGoal: true, delta: PASSER_STAGE.watch - 0.01 }).leaving,
    undefined,
  );
  const leaving = passerStage(ready, { atGoal: true, delta: PASSER_STAGE.watch });
  assert.ok(leaving.leaving);
  assert.equal(passerStage(leaving, { delta: PASSER_STAGE.gone, atGoal: false }).phase, 'watch');
  const gone = passerStage(leaving, { delta: PASSER_STAGE.gone, atGoal: true });
  assert.equal(gone.phase, 'gone');
  assert.equal(passerStage(gone, { delta: 100, done: false }).phase, 'gone');
});

test('读档时办完事的已经离开，其余和回来再见到的在原处等候', () => {
  assert.equal(passerStage(null, { restored: true, done: true }).phase, 'gone');
  assert.equal(passerStage(null, { restored: true, done: false }).phase, 'wait');
  assert.equal(passerStage(null, { visited: true, done: false }).phase, 'wait');
});

test('台词 key 使用过客类型，实际说话人和 passers 查询用同一个 id', () => {
  const visitor = { id: 'passer.gourmet', pid: 'gourmet', title: '挑嘴老食客' };
  for (const step of ['arrive', 'thanks']) {
    const result = passerLine(38, visitor, step);
    assert.deepEqual(result, passerLine(38, visitor, step));
    assert.equal(result.key, 'passer.38.gourmet.' + step);
    assert.equal(result.speaker, visitor.id);
    assert.deepEqual(result.facts, { festival: '秋社', title: visitor.title });
    const offline = lineText(null, result);
    assert.ok(PASSER_LINES[step].includes(offline.text));
    assert.equal(offline.text, result.fallback);
    assert.equal(offline.ai, false);
  }
});

test('全部过客外观支持四向坐姿，空凳和看席点都在桌面与宴席座位之外', () => {
  for (const look of [...Object.values(PASSERS).map(p => p.look), OTHER_LOOK]) {
    for (const dir of ['up', 'down', 'left', 'right']) {
      const rest = feastSeated(look, dir, 'rest');
      const bite = feastSeated(look, dir, 'bite');
      assert.ok(
        rest.data.some((c, i) => c !== bite.data[i]),
        look + ': ' + dir,
      );
    }
  }
  const spots = [...TEA_PASSER_SEATS, ...TEA_PASSER_WATCH];
  assert.equal(new Set(spots.map(s => s.x + ':' + s.y)).size, spots.length);
  for (const { x, y } of spots) {
    assert.ok(walkable(tea, x, y));
    assert.ok(!feastSurface(x * 16 + 8, y * 16 + 13));
    assert.ok(!TEA_FEAST_SEATS.some(seat => seat.x === x && seat.y === y));
  }
});
