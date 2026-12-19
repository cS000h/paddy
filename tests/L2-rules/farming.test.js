// L2 规则：种田。一律通过端口发命令。
import { createGame } from '../../src/port/game.js';
import { ENERGY_LINES } from '../../src/content/body.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  newGame,
  must,
  refused,
  plant,
  growOne,
  plotAt,
  carried,
  stored,
  stocked,
  HOME,
  FIELD,
} from '../helpers.js';

test('锄地、播种、浇水，各扣各的体力和物料', () => {
  const g = newGame();
  // 锄地有时翻出蚯蚓（看这一格、这一刻），那条事实不算在这里
  assert.deepEqual(
    must(g, 'farm.till', FIELD).filter(t => t !== 'worm.found'),
    ['action.performed', 'plot.tilled', 'achievement.earned', 'guide.done'],
  );
  must(g, 'farm.sow', FIELD);
  must(g, 'farm.water', FIELD);
  assert.equal(g.ask('hero').energy, 100 - 4 - 1 - 2);
  assert.equal(carried(g, 'seed.qingcai'), 11, '菜种是从身上拿的');
  assert.equal(g.ask('home').can, 9);
  assert.deepEqual(plotAt(g, FIELD.x, FIELD.y), {
    x: 6,
    y: 19,
    wet: true,
    soil: 'moist',
    daysLeft: 3,
    name: '青菜',
    paused: null,
    resumes: null,
    needsWater: false,
    crop: 'qingcai',
    stage: 0,
    ripe: false,
    weeds: false,
    bugs: false,
  });
});

test('顺序不对、够不着、不是菜地，都会被拒绝并说明原因', () => {
  const g = newGame();
  assert.equal(refused(g, 'farm.sow', FIELD), '先用锄头把地锄松');
  assert.equal(refused(g, 'farm.till', { ...FIELD, x: 9 }), '够不着，走近一点');
  assert.equal(refused(g, 'farm.till', { x: 6, y: 17, at: FIELD.at }), '这儿不是菜地');
  must(g, 'farm.till', FIELD);
  assert.equal(refused(g, 'farm.till', FIELD), '这一格已经锄过了');
  assert.equal(refused(g, 'farm.harvest', FIELD), '这一格还没种东西');
  must(g, 'farm.sow', FIELD);
  assert.equal(refused(g, 'farm.sow', FIELD), '这一格已经种上了');
  must(g, 'farm.water', FIELD);
  assert.equal(refused(g, 'farm.water', FIELD), '土还润着，不必再浇');
  assert.equal(refused(g, 'farm.harvest', FIELD), '青菜还没长成');
});

test('画面问“为什么不行”和命令拒绝的原因是同一句话', () => {
  const g = newGame();
  assert.equal(
    g.ask('farm.why', 'seed', FIELD.x, FIELD.y, FIELD.at),
    refused(g, 'farm.sow', FIELD),
  );
  assert.equal(g.ask('farm.why', 'hoe', FIELD.x, FIELD.y, FIELD.at), null);
});

test('土里的水会保留，雨水补湿，足够湿润的青菜能生长', () => {
  const g = newGame();
  plant(g);
  assert.equal(g.ask('farm.detail', 6, 19).water, 18);
  assert.ok(must(g, 'sleep').includes('crop.grew'));
  assert.equal(plotAt(g, 6, 19).stage, 1);
  assert.equal(plotAt(g, 6, 19).wet, true);
  assert.equal(g.ask('farm.detail', 6, 19).water, 14);
  assert.equal(refused(g, 'farm.water', FIELD), '土还润着，不必再浇');
  must(g, 'sleep');
  assert.ok(g.ask('farm.detail', 6, 19).age >= 1);
});

for (const seedItem of ['seed.qingcai', 'seedCuke']) {
  test(seedItem + ' 连晴两天：首日照长并提示该浇，次日缺水停长', () => {
    const summer = seedItem === 'seedCuke';
    let g = newGame(summer ? 13 : 8);
    // 春季的晴天对照从第三天下过小雨后开始。
    for (let day = 0; day < (summer ? 14 : 2); day++) must(g, 'sleep');
    if (summer) {
      // 夏初的对照局只备一包黄瓜种，锄、种、浇和过夜仍走真实命令。
      const saved = structuredClone(g.save());
      const w = saved.state.world;
      w.packs[w.player.controls].items.seedCuke = 1;
      g = createGame({ saved, debug: process.env.DAO_STRICT === '1' });
    }
    must(g, 'farm.till', FIELD);
    must(g, 'farm.sow', { ...FIELD, seed: seedItem });
    must(g, 'farm.water', FIELD);
    const detail = () => g.ask('farm.detail', FIELD.x, FIELD.y);
    assert.equal(detail().water, 18);
    assert.equal(detail().needsWater, false);
    assert.equal(refused(g, 'farm.water', FIELD), '土还润着，不必再浇');
    assert.ok(must(g, 'sleep').includes('crop.grew'));
    assert.equal(g.ask('weather').code, 'sunny');
    assert.equal(detail().water, 12);
    assert.equal(detail().soil, 'thirsty');
    assert.equal(detail().daysLeft, summer ? 3 : 2);
    assert.equal(detail().needsWater, true);
    assert.equal(plotAt(g, FIELD.x, FIELD.y).needsWater, true);
    must(g, 'sleep');
    assert.equal(g.ask('weather').code, 'sunny');
    assert.equal(detail().age, 1);
    assert.equal(detail().soil, 'dry');
    must(g, 'farm.water', FIELD);
    assert.equal(detail().water, 18);
  });
}

test('开过沟的菜地连下两场大雨仍然生长，两天都不用浇', () => {
  let g = newGame(57);
  must(g, 'sleep');
  must(g, 'sleep');
  must(g, 'farm.till', FIELD);
  must(g, 'farm.sow', FIELD);
  must(g, 'farm.care', { ...FIELD, kind: 'drain' });
  must(g, 'farm.water', FIELD);
  for (let morning = 1; morning <= 2; morning++) {
    // 用待下大雨的存档布置场景，土壤仍由真实过夜命令推进。
    const saved = structuredClone(g.save());
    saved.state.world.weather.tomorrow = 'rain';
    g = createGame({ saved, debug: process.env.DAO_STRICT === '1' });
    must(g, 'sleep');
    assert.equal(g.ask('weather').code, 'rain');
    const plot = g.ask('farm.detail', FIELD.x, FIELD.y);
    assert.equal(plot.water, 24);
    assert.equal(plot.age, morning);
    assert.equal(plot.needsWater, false);
    assert.equal(refused(g, 'farm.water', FIELD), '土还润着，不必再浇');
  }
});

test('采收：菜进了行囊，这一格还是锄过的地', () => {
  const g = newGame();
  growOne(g);
  assert.equal(g.ask('farm.detail', FIELD.x, FIELD.y).needsWater, false);
  assert.equal(refused(g, 'farm.water', FIELD), '已经能收了。');
  assert.ok(must(g, 'farm.harvest', FIELD).includes('crop.harvested'));
  assert.equal(carried(g, 'veg.qingcai'), 1);
  assert.deepEqual(plotAt(g, 6, 19), {
    x: 6,
    y: 19,
    soil: g.ask('farm.detail', 6, 19).soil,
    daysLeft: null,
    wet: plotAt(g, 6, 19).wet,
    paused: null,
    resumes: null,
    needsWater: plotAt(g, 6, 19).needsWater,
    crop: null,
    stage: -1,
    ripe: false,
    weeds: false,
    bugs: false,
  });
});

test('水壶会空，挨着水缸、水井、水沟或溪水才能打满', () => {
  const g = newGame();
  for (let i = 0; i < 10; i++) {
    const spot = { x: 6 + i, y: 19, at: { x: 6 + i, y: 18, dir: 'down' } };
    must(g, 'farm.till', spot);
    must(g, 'farm.water', spot);
  }
  const eleventh = { x: 16, y: 19, at: { x: 16, y: 18, dir: 'down' } };
  must(g, 'farm.till', eleventh);
  assert.equal(refused(g, 'farm.water', eleventh), '水壶空了，去水缸、水井或溪边打水');
  assert.equal(refused(g, 'farm.refill', { x: 16, y: 18, at: eleventh.at }), '这儿没有水');
  must(g, 'farm.refill', { x: 18, y: 18, at: { x: 17, y: 18, dir: 'right' } }); // 水井
  assert.equal(g.ask('home').can, 10);
  assert.equal(
    refused(g, 'farm.refill', { x: 18, y: 18, at: { x: 17, y: 18, dir: 'right' } }),
    '水壶已经满了',
  );
});

test('体力用完就干不动了，睡一觉恢复；睡得太晚回不满', () => {
  const g = newGame();
  let n = 0;
  const cost = () => g.ask('action.cost', 'hoe').value;
  for (let y = 19; y <= 25 && g.ask('hero').energy >= cost(); y++)
    for (let x = 6; x <= 17 && g.ask('hero').energy >= cost(); x++, n++)
      must(g, 'farm.till', { x, y, at: { x, y, dir: 'down' } });
  assert.ok(g.ask('hero').energy < cost());
  assert.equal(
    refused(g, 'farm.till', { x: 17, y: 25, at: { x: 17, y: 25, dir: 'down' } }),
    ENERGY_LINES.tired,
  );
  must(g, 'sleep');
  assert.equal(g.ask('hero').energy, 100);
  for (let i = 0; i < 9; i++) must(g, 'clock.advance', { minutes: 120 });
  assert.equal(g.ask('clock').late, true);
  must(g, 'sleep');
  assert.equal(g.ask('hero').energy, 80);
});

test('收过第一茬以后地里会长草：画地的答案里看得见，拔掉就没了', () => {
  const g = newGame(3);
  growOne(g);
  must(g, 'farm.harvest', FIELD);
  must(g, 'farm.sow', FIELD);
  let plot = plotAt(g, FIELD.x, FIELD.y);
  for (let day = 0; day < 30 && !plot.weeds; day++) {
    if (plot.needsWater) must(g, 'farm.water', FIELD);
    must(g, 'sleep');
    plot = plotAt(g, FIELD.x, FIELD.y);
  }
  assert.equal(plot.weeds, true, '一个月里总该长一回草');
  const detail = () => g.ask('farm.detail', FIELD.x, FIELD.y);
  assert.equal(plot.weeds, detail().weeds);
  assert.match(detail().effects.find(e => e.id === 'pests').text, /有草：隔天才长/);
  must(g, 'farm.care', { ...FIELD, kind: 'weed' });
  assert.equal(plotAt(g, FIELD.x, FIELD.y).weeds, false);
});

test('春末青菜能播，过夏停长且不催浇水，入秋恢复；南瓜能跨季长', () => {
  const g = newGame();
  while (g.ask('clock').day < 14) must(g, 'sleep');
  const seeds = g.ask('farm.seeds', FIELD.at);
  const last = seeds.find(s => s.crop === 'qingcai');
  assert.deepEqual([last.room, last.canSow, last.inTime], [0, true, false]);
  assert.equal(seeds.find(s => s.crop === 'pumpkin').room, 28);
  must(g, 'farm.till', FIELD);
  const sown = g.dispatch('farm.sow', FIELD);
  assert.match(
    sown.facts.find(f => f.type === 'plot.sown').data.line,
    /来不及.*入夏停着，入秋接着长/,
  );
  while (g.ask('clock').day < 29) {
    must(g, 'sleep');
    const p = g.ask('farm.detail', FIELD.x, FIELD.y);
    if (g.ask('clock').day < 29) {
      assert.deepEqual(
        [p.age, p.paused, p.resumes, p.needsWater],
        [0, 'season', '入秋接着长', false],
      );
      assert.deepEqual(p.effects[0], {
        id: 'season',
        tone: 'warn',
        text: '过季了，入秋接着长',
      });
      assert.equal(
        p.effects.some(e => e.id === 'water'),
        false,
      );
      assert.equal(plotAt(g, FIELD.x, FIELD.y).paused, 'season');
    } else assert.equal(p.paused, null);
  }
  for (let i = 0; i < 6 && !g.ask('farm.detail', FIELD.x, FIELD.y).age; i++) {
    if (plotAt(g, FIELD.x, FIELD.y).needsWater) must(g, 'farm.water', FIELD);
    must(g, 'sleep');
  }
  assert.ok(g.ask('farm.detail', FIELD.x, FIELD.y).age > 0);
});

test('夏天播萝卜提示入秋天数；县城菜种按送达那天算', () => {
  const g = newGame();
  while (g.ask('clock').day < 12) must(g, 'sleep');
  assert.match(refused(g, 'town.ask', { item: 'seed.eggplant' }), /季末.*来不及/);
  while (g.ask('clock').day < 23) must(g, 'sleep');
  must(g, 'farm.till', FIELD);
  assert.match(
    refused(g, 'farm.sow', { ...FIELD, seed: 'seedRadish' }),
    /秋天、冬天才能种，还有6天入秋/,
  );
  while (g.ask('clock').day < 27) must(g, 'sleep');
  for (const day of [27, 28]) {
    if (day === 28) must(g, 'sleep');
    assert.match(refused(g, 'town.ask', { item: 'seed.bitterGourd' }), /入秋.*得等明年夏天/);
  }
});

test('三种菜种合一格，装满其他五格仍能往袋里添种子', () => {
  const g = stocked(newGame(), { seedCuke: 2, seedBean: 3, seedPumpkin: 1 });
  for (const item of ['seedCuke', 'seedBean']) must(g, 'pack.put', { item, n: 'all', at: HOME });
  const bag = g.ask('pack').slots.find(s => s.slot === 'seeds');
  assert.equal(bag.size, 1);
  assert.deepEqual(
    bag.members.map(m => [m.id, m.n]),
    [
      ['seed.qingcai', 12],
      ['seedCuke', 2],
      ['seedBean', 3],
    ],
  );
  for (const item of ['rice', 'egg', 'potato', 'herb']) must(g, 'pack.put', { item, at: HOME });
  assert.equal(g.ask('pack').room, 0);
  must(g, 'pack.put', { item: 'seedPumpkin', at: HOME });
  assert.equal(g.ask('pack').used, 6);
});

test('当天铲能收回种子，袋满退回橱柜，地况保留并可换种', () => {
  const g = stocked(newGame(), { seedPumpkin: 1, salt: 1 });
  must(g, 'pack.take', { item: 'seed.qingcai', n: 'all', at: HOME });
  for (const item of ['rice', 'egg', 'potato', 'herb', 'seedPumpkin'])
    must(g, 'pack.put', { item, at: HOME });
  must(g, 'farm.till', FIELD);
  must(g, 'farm.sow', { ...FIELD, seed: 'seedPumpkin' });
  must(g, 'pack.put', { item: 'salt', at: HOME });
  must(g, 'farm.care', { ...FIELD, kind: 'drain' });
  const detail = () => g.ask('farm.detail', FIELD.x, FIELD.y);
  const before = detail();
  assert.equal(g.ask('pack').room, 0);
  const out = g.dispatch('farm.care', { ...FIELD, kind: 'uproot' });
  assert.equal(out.facts.find(f => f.type === 'plot.cared').data.recovered, true);
  assert.equal(stored(g, 'seedPumpkin'), 1);
  assert.deepEqual(
    [detail().crop, detail().water, detail().fert, detail().drained],
    [null, before.water, before.fert, before.drained],
  );
  must(g, 'farm.sow', FIELD);
});

test('铲掉长过的菜可回放，成熟后只能收', () => {
  const g = newGame();
  plant(g);
  must(g, 'sleep');
  const saved = g.save();
  const recover = () =>
    createGame({ saved, debug: process.env.DAO_STRICT === '1' })
      .dispatch('farm.care', { ...FIELD, kind: 'uproot' })
      .facts.find(f => f.type === 'plot.cared').data;
  assert.deepEqual(recover(), recover());
  const ripe = newGame();
  growOne(ripe);
  assert.equal(refused(ripe, 'farm.care', { ...FIELD, kind: 'uproot' }), '已经能收了，收下来吧');
});

test('连续大雨泡田，查询显示积水；成熟作物剩零个清早', () => {
  const g = newGame(57);
  must(g, 'sleep');
  plant(g);
  must(g, 'sleep');
  must(g, 'sleep');
  const p = g.ask('farm.detail', FIELD.x, FIELD.y);
  assert.ok(p.water > 28);
  assert.equal(p.soil, 'soggy');
  assert.deepEqual(p.effects[0], { id: 'water', tone: 'bad', text: '泡着不长' });
  assert.equal(plotAt(g, FIELD.x, FIELD.y).soil, p.soil);
  const ripe = newGame();
  growOne(ripe);
  assert.equal(plotAt(ripe, FIELD.x, FIELD.y).daysLeft, 0);
});
