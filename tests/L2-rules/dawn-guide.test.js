import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { createGame } from '../../src/port/game.js';
import { SOIL } from '../../src/content/items.js';
import { DAWN_FIELD } from '../../src/content/dawn-news.js';
import { newGame, must, refused, FIELD, STOVE, stocked } from '../helpers.js';

const yardNotes = g =>
  g
    .ask('notes')
    .filter(n => n.title === '院里院外')
    .map(n => n.text)
    .join('');

const editSave = (g, mutate) => {
  const saved = structuredClone(g.save());
  mutate(saved.state.world);
  return createGame({ saved, debug: process.env.DAO_STRICT === '1' });
};

test('清早便条：下雨免浇、不下雨报该浇、积水未开沟提醒开沟、换季停长报何时再长，全零不提', () => {
  // 1. 今天下雨：有雨天提示，不报该浇；全是 0 的项不出现
  let g = newGame(2);
  must(g, 'farm.till', FIELD);
  must(g, 'farm.sow', FIELD);
  g = editSave(g, w => {
    w.weather.tomorrow = 'rain';
  });
  must(g, 'sleep');
  let text = yardNotes(g);
  assert.ok(text.includes(DAWN_FIELD.rainToday));
  assert.doesNotMatch(text, /该浇/);
  assert.doesNotMatch(text, /积了水/);
  assert.doesNotMatch(text, /过了时令/);

  // 2. 昨夜下过雨、今天转晴：报昨夜下过雨不用浇
  g = editSave(g, w => {
    w.weather.history = ['drizzle'];
    w.weather.tomorrow = 'sunny';
  });
  must(g, 'sleep');
  text = yardNotes(g);
  assert.ok(text.includes(DAWN_FIELD.rainNight));
  assert.doesNotMatch(text, /该浇/);

  // 3. 不下雨时：统计该浇的与积水未开沟的；已开沟积水不计入
  g = newGame(2);
  const p1 = { x: 6, y: 19, at: { x: 6, y: 18, dir: 'down' } };
  const p2 = { x: 7, y: 19, at: { x: 7, y: 18, dir: 'down' } };
  const p3 = { x: 8, y: 19, at: { x: 8, y: 18, dir: 'down' } };
  const p4 = { x: 9, y: 19, at: { x: 9, y: 18, dir: 'down' } };
  for (const p of [p1, p2, p3, p4]) {
    must(g, 'farm.till', p);
    must(g, 'farm.water', p);
    must(g, 'farm.sow', p);
  }
  g = editSave(g, w => {
    w.weather.history = ['sunny'];
    w.weather.tomorrow = 'sunny';
    const plots = w.land.yard.plots;
    plots['6,19'].water = 12; // 雾天不减水，12 - 6 < 8 -> needsWater = true
    plots['7,19'].water = 12;
    plots['8,19'].water = SOIL.waterMax; // 晴天 -6 后 24？改为先高水不降或用阴天/雨天？下面用 overcast (-2) -> 30-2=28，先直接设水 30 且天气阴? wait: 30-2=28 not >28; rain? rain adds!
    // 用大雨使 8,19、9,19 积水，再让 8,19 未开沟、9,19 已开沟；等一下，下雨就会走 rainToday！
    // 要同一天不下雨又积水，只可能前天刚淹（water=30）且今天阴天（-2）还 <=28？不，阴天 -2 会变 28 <= 28。
    // 看 weather.js：fog 的 water = 0！晴转雾（fog）时水不掉，30 仍 > 28！
    w.weather.tomorrow = 'fog';
    plots['8,19'].water = SOIL.waterMax;
    plots['8,19'].drained = false;
    plots['9,19'].water = SOIL.waterMax;
    plots['9,19'].drained = true;
  });
  must(g, 'sleep');
  text = yardNotes(g);
  assert.ok(text.includes(DAWN_FIELD.thirsty(2)), `期望 2 畦该浇，实际：${text}`);
  assert.ok(text.includes(DAWN_FIELD.soggy(1)), `期望 1 畦积水未开沟，实际：${text}`);

  // 4. 换季第一天（第 14 日睡到第 15 日入夏）：青菜过季停长，带上 resumes
  let s = newGame(2);
  must(s, 'farm.till', FIELD);
  must(s, 'farm.water', FIELD);
  must(s, 'farm.sow', FIELD);
  s = editSave(s, w => {
    w.clock.day = 14;
    w.weather.history = ['sunny'];
    w.weather.tomorrow = 'sunny';
    w.land.yard.plots['6,19'].water = 24;
  });
  must(s, 'sleep');
  text = yardNotes(s);
  assert.match(text, /入夏了，1畦菜过了时令停着不长，入秋接着长。/);

  // 5. 还没锄地（0 畦）或只锄了没种的空地（无论干、积水、下雨）：便条不提、地里不报数
  let empty = newGame(2);
  empty = editSave(empty, w => {
    w.weather.tomorrow = 'rain';
  });
  must(empty, 'sleep');
  assert.equal(yardNotes(empty).includes(DAWN_FIELD.rainToday), false);

  let bare = newGame(2);
  must(bare, 'farm.till', p1);
  must(bare, 'farm.till', p2);
  bare = editSave(bare, w => {
    w.weather.history = ['sunny'];
    w.weather.tomorrow = 'fog';
    w.land.yard.plots['6,19'].water = 2; // 干空地
    w.land.yard.plots['7,19'].water = SOIL.waterMax; // 积水未开沟空地
  });
  assert.deepEqual(bare.ask('farm.overview'), {
    ripe: 0,
    thirsty: 0,
    soggy: 0,
    dry: 0,
    paused: 0,
  });
  must(bare, 'sleep');
  const bareText = yardNotes(bare);
  assert.doesNotMatch(bareText, /该浇|积了水|不用浇/);
});

test('手记目标：施肥与开沟做成后勾选，被拒时不勾选；旧档兼容新目标', () => {
  const g = newGame();
  must(g, 'farm.till', FIELD);
  must(g, 'farm.water', FIELD);
  must(g, 'farm.sow', FIELD);

  const hasDone = (game, id) => game.ask('guide').find(q => q.id === id)?.done;
  assert.equal(hasDone(g, 'manure'), false);
  assert.equal(hasDone(g, 'drain'), false);

  // 家里没有肥时施肥被拒绝，不勾选
  assert.match(refused(g, 'farm.care', { ...FIELD, kind: 'manure' }), /灰/);
  assert.equal(hasDone(g, 'manure'), false);

  // 备有堆肥时施肥成功并勾选
  const withCompost = stocked(g, { compost: 1 });
  must(withCompost, 'farm.care', { ...FIELD, kind: 'manure' });
  assert.equal(hasDone(withCompost, 'manure'), true);

  // 也可以烧三锅饭攒灶灰施肥
  for (let i = 0; i < 3; i++)
    must(g, 'cook', {
      items: ['rice'],
      method: 'stew',
      at: { x: STOVE.x + 1, y: STOVE.y, dir: 'up' },
    });
  must(g, 'farm.care', { ...FIELD, kind: 'manure' });
  assert.equal(hasDone(g, 'manure'), true);

  // 开沟成功勾选，再次开沟被拒不重触发
  must(g, 'farm.care', { ...FIELD, kind: 'drain' });
  assert.equal(hasDone(g, 'drain'), true);
  assert.equal(refused(g, 'farm.care', { ...FIELD, kind: 'drain' }), '已经挖过沟了');

  // 最新旧档读入后，新加的两件目标为未做
  const fixturesDir = path.resolve(process.cwd(), 'tests', 'fixtures');
  const latest = readdirSync(fixturesDir)
    .filter(f => /^save-v\d+\.json$/.test(f))
    .sort((a, b) => Number(b.match(/\d+/)[0]) - Number(a.match(/\d+/)[0]))[0];
  const saved = JSON.parse(readFileSync(path.join(fixturesDir, latest), 'utf8'));
  const old = createGame({ saved, debug: process.env.DAO_STRICT === '1' });
  assert.equal(hasDone(old, 'manure'), false);
  assert.equal(hasDone(old, 'drain'), false);
});

test('farm.overview 只数自家院里，空地不算，有菜一畦按 能收 > 积水 > 停长 > 该浇 > 干 归类', () => {
  let g = newGame();
  assert.deepEqual(g.ask('farm.overview'), { ripe: 0, thirsty: 0, soggy: 0, dry: 0, paused: 0 });

  g = editSave(g, w => {
    w.clock.day = 15; // 夏季，qingcai 过季停长、cucumber 当季
    const base = {
      wet: true,
      crop: 'cucumber',
      age: 0,
      water: 20,
      drained: false,
      fert: 6,
      weeds: false,
      bugs: false,
      fed: 0,
      last: null,
    };
    w.land.yard.plots = {
      // 1. 既熟又积水：能收优先 -> ripe
      '6,19': { ...base, crop: 'qingcai', age: 3, water: SOIL.waterMax },
      // 2. 既积水又过季停长：积水优先 -> soggy
      '7,19': { ...base, crop: 'qingcai', age: 1, water: SOIL.waterMax },
      // 3. 过季的菜、土是干的：停长优先于干与该浇 -> paused
      '8,19': { ...base, crop: 'qingcai', age: 1, water: 2 },
      // 4. 当季润着但明天不够长（cucumber need=12，14-6=8 < 12）：该浇 -> thirsty
      '9,19': { ...base, crop: 'cucumber', age: 1, water: 14 },
      // 5. 当季干土（water=2 < 12）：干 -> dry
      '10,19': { ...base, crop: 'cucumber', age: 1, water: 2 },
      // 6. 当季润着正常长：不计入以上五类
      '11,19': { ...base, crop: 'cucumber', age: 1, water: 20 },
      // 7. 锄过没种的空地（干土与积水都不算进地里提示）
      '12,19': { ...base, crop: null, water: 0 },
      '13,19': { ...base, crop: null, water: SOIL.waterMax },
    };
  });
  assert.deepEqual(g.ask('farm.overview'), {
    ripe: 1,
    soggy: 1,
    paused: 1,
    thirsty: 1,
    dry: 1,
  });
});
