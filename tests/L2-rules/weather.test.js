import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  newGame,
  must,
  refused,
  FIELD,
  HOME,
  wait,
  stocked,
  STOVE,
  plant,
  settle,
} from '../helpers.js';
import { createGame } from '../../src/port/game.js';
import { CROPS } from '../../src/content/items.js';

test('看天每天一次：提高预报把握、增长看天本事，不能重复刷经验', () => {
  const g = newGame();
  const old = g.ask('weather').forecast.acc;
  must(g, 'sky.look', { at: HOME });
  assert.ok(g.ask('weather').forecast.acc >= old + 20);
  assert.ok(g.ask('growth').skills.find(s => s.id === 'sky').xp > 0);
  assert.equal(refused(g, 'sky.look'), '今天仔细看过天了');
  must(g, 'sleep');
  assert.equal(g.ask('weather').looked, false);
  must(g, 'sky.look');
});

test('原本第三天不下雨的新档，第二天预告补雨，第三天读档后也会下小雨', () => {
  const g = newGame(2);
  settle(g);
  const advance = () => {
    for (let i = 0; i < 8; i++) must(g, 'clock.advance', { minutes: 120 });
    must(g, 'sleep');
  };
  advance();
  assert.equal(g.save().state.world.weather.tomorrow, 'sunny');
  assert.equal(g.ask('weather').forecast.name, '小雨');
  must(g, 'sky.look', { at: HOME });
  assert.equal(g.ask('weather').forecast.name, '小雨');
  const loaded = createGame({ saved: g.save(), debug: process.env.DAO_STRICT === '1' });
  must(g, 'sleep');
  must(loaded, 'sleep');
  assert.deepEqual(loaded.ask('weather'), g.ask('weather'));
  assert.equal(g.ask('clock').day, 3);
  assert.equal(g.ask('weather').code, 'drizzle');
});

test('前两天已下过雨，第三天沿用原天气', () => {
  const g = newGame();
  must(g, 'sleep');
  const saved = structuredClone(g.save());
  // 普通开局第二天固定多云；用存档布置已经下过雨的第二天。
  Object.assign(saved.state.world.weather, {
    history: ['sunny', 'drizzle'],
    now: 'drizzle',
    today: 'drizzle',
    tomorrow: 'sunny',
  });
  const loaded = createGame({ saved, debug: process.env.DAO_STRICT === '1' });
  must(loaded, 'sleep');
  assert.equal(loaded.ask('weather').code, 'sunny');
});

test('第三天补小雨时，第四天的连晴仍从原本的晴天推算', () => {
  const g = newGame();
  must(g, 'sleep');
  const saved = structuredClone(g.save());
  // 固定原本的第三天晴，以及下一次持续判定会沿用当天的抽签状态。
  saved.state.world.weather.tomorrow = 'sunny';
  saved.state.world.meta.seed = 8;
  const loaded = createGame({ saved, debug: process.env.DAO_STRICT === '1' });
  must(loaded, 'sleep');
  assert.equal(loaded.ask('weather').code, 'drizzle');
  assert.equal(loaded.save().state.world.weather.tomorrow, 'sunny');
  must(loaded, 'sleep');
  assert.equal(loaded.ask('weather').code, 'sunny');
});

test('七种作物按时令下种，十四天换季', () => {
  for (const c of Object.values(CROPS)) {
    const g = stocked(newGame(7), { [c.seed]: 1 });
    must(g, 'pack.put', { item: c.seed, at: HOME });
    must(g, 'sleep');
    must(g, 'farm.till', FIELD);
    if (!c.seasons.includes(0))
      assert.match(refused(g, 'farm.sow', { ...FIELD, seed: c.seed }), /才能种，还有\d+天入/);
    while (!c.seasons.includes(g.ask('clock').season)) must(g, 'sleep');
    must(g, 'farm.sow', { ...FIELD, seed: c.seed });
    assert.equal(g.ask('farm.detail', 6, 19).crop, c.id);
  }
  const g = newGame();
  for (let i = 1; i < 15; i++) must(g, 'sleep');
  assert.deepEqual([g.ask('clock').season, g.ask('clock').dayOfSeason], [1, 1]);
});

test('浇地与排水各有用处；施肥取灶灰，重复操作不扣资源', () => {
  const g = newGame();
  plant(g);
  must(g, 'farm.care', { ...FIELD, kind: 'drain' });
  assert.equal(g.ask('farm.detail', 6, 19).drained, true);
  const saved = JSON.stringify(g.save());
  assert.equal(refused(g, 'farm.care', { ...FIELD, kind: 'drain' }), '已经挖过沟了');
  assert.equal(JSON.stringify(g.save()), saved);
  assert.equal(refused(g, 'farm.care', { ...FIELD, kind: 'weed' }), '没有杂草');
  assert.equal(refused(g, 'farm.care', { ...FIELD, kind: 'bugs' }), '没有菜虫');
  assert.match(refused(g, 'farm.care', { ...FIELD, kind: 'manure' }), /灰/);
  for (let i = 0; i < 3; i++)
    must(g, 'cook', {
      items: ['rice'],
      method: 'stew',
      at: { x: STOVE.x + 1, y: STOVE.y, dir: 'up' },
    });
  must(g, 'farm.care', { ...FIELD, kind: 'manure' });
  assert.equal(g.ask('farm.detail', 6, 19).fert, 8);
  assert.equal(refused(g, 'farm.care', { ...FIELD, kind: 'manure' }), '今天施过肥了');
});

test('天气预报与体感逐日变化，冬季的冷会进花体力的解释', () => {
  const g = newGame(3);
  let rain = false,
    shifted = false;
  g.on('weather.changed', f => {
    if (f.data.cause === 'shift') shifted = true;
  });
  for (let day = 1; day < 44; day++) {
    if (g.ask('weather').tags.includes('wet')) rain = true;
    wait(g, 720);
    must(g, 'sleep');
  }
  assert.ok(rain);
  assert.ok(shifted);
  assert.ok(g.ask('comfort').value < 15);
  assert.ok(g.ask('action.cost', 'hoe').parts.some(p => p.id === 'body.comfort'));
});
