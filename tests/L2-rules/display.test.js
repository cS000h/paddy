// L2 规则：屋里的展陈位（第 7 步）。窗台、书架顶、书案一角各摆一件稀罕物，从身上或家里拿，收回进家里；
// 进院的乡邻再搭话时点名夸摆着的东西和换过的摆设（G-34 的串门夸奖），和院里成就摆件那句隔天错开。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame } from '../../src/port/game.js';
import { newGame, must, refused, stored, carried, near, travel, CUPBOARD } from '../helpers.js';
import { SPOTS, ON_SHOW, DECOR_PRAISE, DISPLAY_TEXT } from '../../src/content/display.js';
import { DECOR } from '../../src/content/furniture.js';
import { KEEPSAKES } from '../../src/content/keepsakes.js';
import { PEOPLE } from '../../src/content/people.js';
import { ITEMS } from '../../src/content/items.js';
import { MAPS } from '../../src/content/maps/index.js';

function staged(g, change) {
  const save = structuredClone(g.save());
  change(save.state.world);
  return createGame({ saved: save, debug: true });
}
const ROOM = near('cottage', 'scroll');
const spot = (g, id) => g.ask('display').spots.find(s => s.id === id);

test('名单齐整：每处有名字、每样东西有人夸，摆设六处都有一句串门的话', () => {
  for (const s of Object.values(SPOTS))
    assert.ok(
      MAPS.cottage.objects.some(([k]) => k === s.on),
      s.name,
    );
  for (const [id, x] of Object.entries(ON_SHOW)) {
    assert.ok(ITEMS[id], id);
    assert.ok(PEOPLE[x.by], id);
    assert.ok(x.look.length <= 34, x.look);
  }
  for (const slot of Object.keys(DECOR)) assert.ok(PEOPLE[DECOR_PRAISE[slot].by], slot);
});

test('摆上、换下、收回：从身上拿，换下和收回的进家里；不在屋里、不是稀罕物摆不了', () => {
  const g = staged(newGame(), w => {
    w.packs.hero.items.shard = 1;
    w.households.home.items.oldCoin = 1;
    w.packs.hero.items.radish = 1;
  });
  assert.equal(refused(g, 'display.put', { spot: 'sill', item: 'shard' }), DISPLAY_TEXT.where);
  assert.deepEqual(
    g
      .ask('display')
      .can.map(c => c.id)
      .sort(),
    ['oldCoin', 'shard'],
    '身上的和家里的都算',
  );
  travel(g, 'cottage');
  assert.equal(
    refused(g, 'display.put', { spot: 'sill', item: 'radish', at: ROOM }),
    DISPLAY_TEXT.cant,
  );
  const out = must(g, 'display.put', { spot: 'sill', item: 'shard', at: ROOM });
  assert.ok(out.includes('display.changed'));
  assert.equal(carried(g, 'shard'), 0);
  assert.equal(spot(g, 'sill').item, 'shard');
  assert.equal(spot(g, 'sill').itemName, '青瓷片');
  // 家里的铜钱换上窗台，青瓷片收进家里
  must(g, 'display.put', { spot: 'sill', item: 'oldCoin', at: CUPBOARD });
  assert.equal(stored(g, 'oldCoin'), 0);
  assert.equal(stored(g, 'shard'), 1);
  assert.equal(
    refused(g, 'display.put', { spot: 'sill', item: 'oldCoin', at: ROOM }),
    DISPLAY_TEXT.same,
  );
  must(g, 'display.take', { spot: 'sill', at: ROOM });
  assert.equal(stored(g, 'oldCoin'), 1);
  assert.equal(spot(g, 'sill').item, null);
  assert.equal(refused(g, 'display.take', { spot: 'sill', at: ROOM }), DISPLAY_TEXT.none);
  // 没有的东西摆不了
  assert.match(refused(g, 'display.put', { spot: 'desk', item: 'pinecone', at: ROOM }), /松果/);
  // 存档读回来照旧
  const back = staged(g, () => {});
  assert.deepEqual(back.ask('display'), g.ask('display'));
});

test('进院的石伯再搭话：隔天提一回屋里摆的樟木或换过的屋角，另一天提院里的锄头架', () => {
  const hoe = KEEPSAKES.find(k => k.id === 'ornHoe');
  const mine = [ON_SHOW.camphorWood.look, DECOR_PRAISE.corner.look];
  const lines = [6, 9].map(day => {
    const x = staged(newGame(), w => {
      w.clock.day = day;
      w.clock.minute = 7 * 60;
      w.weather.now = w.weather.today = 'sunny';
      w.yardFix.fixed.rack = 1;
      w.bonds.known.shi = 5;
      w.bonds.talked.shi = 0;
      w.achievements.hero.earned[hoe.for] = 1;
      w.display.on.desk = 'camphorWood';
      w.decor.owned.push('corner.basket');
      w.decor.on.corner = 'basket';
    });
    const shi = x.ask('residents').find(p => p.id === 'shi');
    assert.equal(shi.map, 'yard');
    must(x, 'talk', { to: 'shi', at: { x: shi.x + 1, y: shi.y, dir: 'left' } });
    return x.ask('resident.greeting', 'shi');
  });
  assert.ok(
    lines.some(l => mine.includes(l)),
    '屋里的摆件要夸一回',
  );
  assert.ok(
    lines.some(l => l === hoe.look),
    '院里的锄头架照旧轮得上',
  );
  // 屋里没摆、没换的，石伯就不提
  for (const day of [6, 9]) {
    const plain = staged(newGame(), w => {
      w.clock.day = day;
      w.clock.minute = 7 * 60;
      w.weather.now = w.weather.today = 'sunny';
      w.yardFix.fixed.rack = 1;
      w.bonds.known.shi = 5;
      w.bonds.talked.shi = 0;
    });
    const shi = plain.ask('residents').find(p => p.id === 'shi');
    must(plain, 'talk', { to: 'shi', at: { x: shi.x + 1, y: shi.y, dir: 'left' } });
    assert.ok(!mine.includes(plain.ask('resident.greeting', 'shi')));
  }
});

test('旧档升上来：展陈位都空着', () => {
  const saved = JSON.parse(
    readFileSync(new URL('../fixtures/save-v45.json', import.meta.url), 'utf8'),
  );
  const g = createGame({ saved, debug: true });
  assert.ok(g.ask('display').spots.every(s => s.item === null));
});
