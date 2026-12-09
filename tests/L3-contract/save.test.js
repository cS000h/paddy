// L3 存档契约：存了能读，读了能接着玩；最低支持版本起每个版本留一份样本，保证旧档一直读得了。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createGame } from '../../src/port/game.js';
import { SAVE_FORMAT, MIN_SAVE_VERSION, OldSaveError } from '../../src/port/save.js';
import { SAVE_TEXT } from '../../src/content/save.js';
import { SAVE_VERSION } from '../../src/sim/index.js';
import { newGame, must, growOne, carried, FIELD, MIRROR } from '../helpers.js';

const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');

test('存档经过一次 JSON 往返，读回来和原来一模一样，还能接着玩', () => {
  const g = newGame(3);
  growOne(g);
  must(g, 'talk', { to: 'shi' });
  const text = JSON.stringify(g.save());
  const back = createGame({ saved: JSON.parse(text), debug: true });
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
      debug: true,
    });
    assert.equal(g.save().version, SAVE_VERSION);
    must(g, 'sleep');
    assert.ok(g.ask('clock').day >= 2);
  }
});

test('第4日的最低支持版存档升级后仍停在第4日，钱、种下的菜和乡邻熟悉度不被重开', () => {
  const old = JSON.parse(readFileSync(path.join(fixtures, 'save-v53.json'), 'utf8'));
  old.state.world.clock.day = 4;
  const before = JSON.stringify(old);
  const g = createGame({ saved: old, debug: true });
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
