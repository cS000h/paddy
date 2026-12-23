// L3 存档契约：存了能读，读了能接着玩；最低支持版本起每个版本留一份样本，保证旧档一直读得了。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createGame } from '../../src/port/game.js';
import { SAVE_FORMAT, MIN_SAVE_VERSION, OldSaveError } from '../../src/port/save.js';
import { originTies } from '../../src/content/settle.js';
import { SAVE_TEXT } from '../../src/content/save.js';
import { SAVE_VERSION } from '../../src/sim/index.js';
import { newGame, must, growOne, carried, FIELD, MIRROR } from '../helpers.js';

const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');

test('存档经过一次 JSON 往返，读回来和原来一模一样，还能接着玩', () => {
  const g = newGame(3);
  growOne(g);
  must(g, 'talk', { to: 'shi' });
  const text = JSON.stringify(g.save());
  const back = createGame({ saved: JSON.parse(text), debug: process.env.DAO_STRICT === '1' });
  assert.equal(JSON.stringify(back.save()), text);
  assert.equal(back.revision(), g.revision());
  must(back, 'farm.harvest', FIELD);
  assert.equal(carried(back, 'veg.qingcai'), 1);
});

test('认不出来的存档会被拒绝，不会悄悄开新档', () => {
  assert.throws(() => createGame({ saved: { hello: 1 } }), /这不是《稻》的存档/);
  assert.throws(
    () => createGame({ saved: { format: SAVE_FORMAT, version: SAVE_VERSION + 1, state: {} } }),
    /认不出来/,
  );
  const broken = JSON.parse(JSON.stringify(newGame().save()));
  broken.state.world.clock.day = -5;
  assert.throws(() => createGame({ saved: broken }), /存档无法通过检查：clock: day/);
});

test('低于最低支持版本的旧存档（第 52 版、第 1 版）会被拒绝，给出原因且不改原档', () => {
  const sample = newGame().save();
  for (const version of [52, 1]) {
    const old = JSON.parse(JSON.stringify(sample));
    old.version = version;
    const before = JSON.stringify(old);
    assert.throws(
      () => createGame({ saved: old }),
      err => {
        assert.ok(err instanceof OldSaveError);
        assert.equal(err.message, SAVE_TEXT.tooOld(version));
        return true;
      },
    );
    assert.equal(JSON.stringify(old), before);
  }
});

test('最低支持版本起每版都有样本，样本都能升到当前版本并继续玩', () => {
  const files = readdirSync(fixtures).filter(f => /^save-v\d+\.json$/.test(f));
  const versions = files.map(f => Number(f.match(/\d+/)[0])).sort((a, b) => a - b);
  assert.deepEqual(
    versions,
    Array.from({ length: SAVE_VERSION - MIN_SAVE_VERSION + 1 }, (_, i) => MIN_SAVE_VERSION + i),
    `第 ${MIN_SAVE_VERSION} 版起每个版本各要一份 tests/fixtures/save-vN.json`,
  );
  for (const file of files) {
    const g = createGame({
      saved: JSON.parse(readFileSync(path.join(fixtures, file), 'utf8')),
      debug: process.env.DAO_STRICT === '1',
    });
    assert.equal(g.save().version, SAVE_VERSION);
    must(g, 'sleep');
    assert.ok(g.ask('clock').day >= 2);
  }
});

test('v58 按旧物对上来历，不换旧友，不重发盘缠；五项皆空和未落脚仍能区分', () => {
  const fixture = JSON.parse(readFileSync(path.join(fixtures, 'save-v58.json'), 'utf8'));
  const before = structuredClone(fixture);
  const g = createGame({ saved: fixture, debug: process.env.DAO_STRICT === '1' });
  const actual = g.ask('growth').origin;
  assert.deepEqual(actual, {
    origin: 'mountain-forager',
    family: 'honest',
    own: 'gregarious',
    legacy: { reason: 'keeper', friend: 'gui' },
  });
  assert.deepEqual(
    originTies(actual).map(t => t.who),
    ['gui'],
  );
  const w = g.save().state.world;
  for (const key of ['households', 'packs', 'persona', 'opinion', 'ledger'])
    assert.deepEqual(w[key], before.state.world[key], key);
  assert.deepEqual(fixture, before, '迁移不动传进来的旧档');
  const load = record => {
    const old = structuredClone(fixture);
    old.state.world.growth.hero.origin = record;
    return createGame({ saved: old, debug: process.env.DAO_STRICT === '1' }).ask('growth').origin;
  };
  const prior = fixture.state.world.growth.hero.origin;
  for (const key of Object.keys(prior))
    assert.throws(() => load({ ...prior, [key]: [prior[key]] }), key);
  assert.equal(load(null), null);
  assert.deepEqual(load({ reason: null, keepsake: null, family: null, own: null, friend: null }), {
    origin: null,
    family: null,
    own: null,
  });
  const mapping = {
    sickle: 'uncle-field',
    spatula: 'inn-cook',
    giftbox: 'old-friends',
    towel: 'former-server',
    basket: 'mountain-forager',
    float: 'flood-boat',
    bell: 'tired-peddler',
    abacus: 'former-broker',
    poems: 'resting-scholar',
    grinder: 'retired-herbal',
  };
  for (const [keepsake, origin] of Object.entries(mapping)) {
    const migrated = load({ ...fixture.state.world.growth.hero.origin, keepsake, own: null });
    assert.equal(migrated.origin, origin);
    assert.equal(migrated.own, null);
    assert.equal(migrated.legacy.friend, 'gui');
  }
});

test('v56 读入保留性情和同一过客的编号，白天缺槽也不漏掉次日来客', () => {
  const old = JSON.parse(readFileSync(path.join(fixtures, 'save-v56.json'), 'utf8'));
  const w = old.state.world;
  Object.assign(w.clock, { day: 3, minute: 12 * 60 });
  const lin = {
    id: 'v_1',
    name: '林先生',
    role: 'scholar',
    look: 'hero/feast/tail/2',
    map: 'tea',
    x: 11,
    y: 12,
    dir: 'down',
    traits: ['爱茶', '爱吃'],
    until: 3,
    rel: 2,
    talkedDay: 0,
    done: false,
  };
  const entry = {
    id: lin.id,
    name: lin.name,
    role: lin.role,
    traits: lin.traits,
    rel: 2,
    visits: 1,
  };
  w.visitors = { day: 3, active: [lin], book: [entry, { ...entry, id: 'v_124' }] };
  const copy = structuredClone(old);
  const g = createGame({ saved: old, debug: process.env.DAO_STRICT === '1' });
  assert.deepEqual(old, copy);
  assert.equal(g.save().version, SAVE_VERSION);
  const v = g.save().state.world.visitors;
  // 这两个期望值来自 v56，而不是拿新迁移函数和自己比较。
  assert.deepEqual(v.active[0].tempers, ['generous', 'calm', 'content']);
  assert.deepEqual(v.book[0].tempers, v.active[0].tempers);
  assert.equal(v.book[0].no, v.active[0].no);
  assert.equal(v.book[0].look, lin.look);
  assert.equal(v.book[1].look, 'hero/feast/tail/2');
  assert.equal(v.active[0].no, 8);
  assert.equal(v.book[1].no, 9);
  assert.deepEqual(v.book[1].tempers, ['honest', 'content', 'diligent']);
  assert.equal(v.nextNo, 10);
  assert.equal(v.active[0].stress, 0);
  assert.equal(v.active[0].about, '');
  assert.deepEqual(v.slots, []);
  must(g, 'sleep');
  assert.equal(g.ask('clock').day, 4);
  assert.equal(g.ask('visitors').active.length, 2);
  assert.ok(g.save().state.world.visitors.slots.every(s => s.day > 4));
});

test('第4日的最低支持版存档升级后仍停在第4日，钱、种下的菜和乡邻熟悉度不被重开', () => {
  const old = JSON.parse(readFileSync(path.join(fixtures, 'save-v53.json'), 'utf8'));
  old.state.world.clock.day = 4;
  const before = JSON.stringify(old);
  const g = createGame({ saved: old, debug: process.env.DAO_STRICT === '1' });
  assert.equal(g.ask('clock').day, 4);
  for (const [id, h] of Object.entries(old.state.world.households)) {
    const now = g.save().state.world.households[id];
    assert.equal(now.coins, h.coins);
    assert.equal(now.can, h.can);
    assert.deepEqual(now.members, h.members);
    for (const [item, n] of Object.entries(h.items)) {
      const carried = h.members.reduce(
        (sum, who) => sum + (g.save().state.world.packs[who].items[item] || 0),
        0,
      );
      assert.ok((now.items[item] || 0) + carried >= n, '原有物品保留，种子迁到行囊');
    }
  }
  for (const [id, value] of Object.entries(old.state.world.bonds.known))
    assert.equal(g.save().state.world.bonds.known[id], value);
  assert.equal(
    Object.keys(g.save().state.world.land.yard.plots).length,
    Object.keys(old.state.world.land.yard.plots).length,
  );
  assert.equal(JSON.stringify(old), before, '迁移不改调用者持有的原档');
});

test('衣镜只换得上衣箱里有的，拒绝无效选项，读档保留人物外观', () => {
  const g = newGame();
  const wear = { coat: 'field', hair: 'loose', at: MIRROR };
  assert.equal(g.dispatch('wardrobe.wear', wear).ok, false);
  must(g, 'travel.to', { to: 'cottage' });
  must(g, 'wardrobe.wear', wear);
  const saved = JSON.stringify(g.save());
  assert.equal(g.dispatch('wardrobe.wear', { ...wear, hair: '未知' }).ok, false);
  assert.equal(g.dispatch('wardrobe.wear', { ...wear, coat: 'winter' }).ok, false);
  assert.equal(JSON.stringify(g.save()), saved);
  const back = createGame({ saved: JSON.parse(saved) });
  assert.equal(back.ask('hero').look, 'hero/field/loose/3');
  must(back, 'wardrobe.wear', { ...wear, coat: 'plain' });
  assert.equal(back.ask('hero').look, 'hero/plain/loose/3');
});

test('v57 读入将现有六桩标为手写第一桩，进度与阶段原样保留', () => {
  const old = JSON.parse(readFileSync(path.join(fixtures, 'save-v57.json'), 'utf8'));
  const w = old.state.world;
  w.clock.day = 25;
  w.hopes.shi = { state: 'saving', n: 55, stage: 1, told: 0, side: true, since: 4, at: 0 };
  w.hopes.aman = { state: 'done', n: 100, stage: 2, told: 2, side: true, since: 6, at: 24 };
  w.hopes.gui = { state: 'idle', n: 0, stage: 0, told: -1, side: false, since: 0, at: 0 };
  const copy = structuredClone(old);
  const g = createGame({ saved: old, debug: process.env.DAO_STRICT === '1' });
  assert.deepEqual(old, copy);
  assert.equal(g.save().version, SAVE_VERSION);
  const h = g.save().state.world.hopes;
  assert.equal(h.shi.kind, 'custom');
  assert.equal(h.shi.round, 1);
  assert.equal(h.shi.n, 55);
  assert.equal(h.shi.stage, 1);
  assert.equal(h.shi.told, 0);
  assert.equal(h.shi.side, true);
  assert.equal(h.aman.kind, 'custom');
  assert.equal(h.aman.round, 1);
  assert.equal(h.aman.at, 24);
  assert.equal(h.gui.kind, 'custom');
  assert.equal(h.gui.round, 0);
});
