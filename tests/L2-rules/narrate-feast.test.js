import assert from 'node:assert/strict';
import test from 'node:test';
import { createGame } from '../../src/port/game.js';
import { narrationStamp } from '../../src/sim/narration.js';
import { greetLine } from '../../src/content/banter-items.js';
import { ON_MAP } from '../../src/content/people.js';
import { newGame, settle, must } from '../helpers.js';

const feastRows = g =>
  g.ask('narrate.requests').filter(r => ['greet', 'passer', 'banter'].includes(r.genre));
function before(day) {
  const g = newGame(42);
  settle(g);
  while (g.ask('clock').day < day) must(g, 'sleep');
  return g;
}
function verify(g, rows, kinds) {
  assert.ok(rows.length > 0 && rows.length <= 48);
  assert.deepEqual([...new Set(rows.map(row => row.genre))], kinds);
  const rounds = rows.filter(r => r.genre === 'banter').map(r => Number(r.key.split('.').at(-1)));
  assert.deepEqual(
    rounds,
    [...rounds].sort((a, b) => a - b),
  );
  const revision = g.revision();
  for (const item of rows) {
    const copy = feastRows(g).find(r => r.key === item.key);
    assert.equal(narrationStamp(copy), narrationStamp(item));
    // narrate.check 先比对 find 取回的指纹，再校验文字。
    assert.deepEqual(g.ask('narrate.check', item, '来坐一坐。'), { ok: true });
  }
  assert.equal(g.revision(), revision);
}

test('过夜前一天和秋社当天只请拿得到事实的台词，前一天没有菜话题', () => {
  const g = before(36);
  assert.deepEqual(feastRows(g), []);
  must(g, 'sleep');
  assert.equal(g.ask('clock').minute, 360);
  assert.deepEqual(g.ask('banquet').menu, []);
  const eve = feastRows(g);
  verify(g, eve, ['greet', 'banter']);
  const greetings = (rows, topic) =>
    rows.filter(row => row.genre === 'greet' && row.facts.topic === topic);
  const speakers = rows => rows.map(row => row.speaker).sort();
  assert.deepEqual(speakers(greetings(eve, 'dish')), [...ON_MAP].sort());
  assert.equal(greetings(eve, 'road').length, 0);
  assert.equal(eve.filter(row => row.genre === 'greet').length, 18);
  const eveBanter = eve.filter(row => row.genre === 'banter');
  assert.equal(eveBanter.length, 30);
  assert.ok(eveBanter.every(row => row.facts.topic !== 'dish'));
  must(g, 'sleep');
  assert.equal(g.ask('clock').minute, 360);
  const menu = g.ask('banquet').menu;
  assert.equal(menu.length, 6);
  const day = feastRows(g);
  verify(g, day, ['greet', 'banter']);
  assert.deepEqual(speakers(greetings(day, 'dish')), [...ON_MAP].sort());
  assert.deepEqual(speakers(greetings(day, 'road')), menu.map(d => d.by).sort());
  assert.equal(day.filter(row => row.genre === 'greet').length, 24);
  assert.equal(day.filter(row => row.genre === 'banter').length, 24);
  const road = day.find(row => row.facts.topic === 'road');
  assert.deepEqual(
    road,
    greetLine(
      38,
      road.speaker,
      'road',
      menu.find(d => d.by === road.speaker),
    ),
  );
  assert.equal(g.ask('banquet').open, false);
});

test('手工指定在场过客，迎客在前、过客两句在闲聊之前；改菜单则旧句过期', () => {
  const save = structuredClone(before(38).save());
  const visitor = save.state.world.passers.today[0];
  assert.ok(visitor);
  save.state.world.clock.minute = 480;
  save.state.world.passers.today = [visitor];
  const g = createGame({ saved: save, debug: process.env.DAO_STRICT === '1' });
  const rows = feastRows(g);
  verify(g, rows, ['greet', 'passer', 'banter']);
  assert.equal(rows.filter(row => row.genre === 'banter').length, 22);
  assert.deepEqual(
    rows.filter(r => r.genre === 'passer').map(r => r.key.split('.').at(-1)),
    ['arrive', 'thanks'],
  );
  const road = rows.find(row => row.facts.topic === 'road');
  const changed = structuredClone(g.save());
  const dish = changed.state.world.banquet.dishes.find(d => d.by === road.speaker);
  dish.name = '新米饭';
  const next = createGame({ saved: changed });
  assert.equal(next.ask('narrate.check', road, '来坐一坐。').reason, 'stale');
});
