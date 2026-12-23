// L2 规则：买卖引出的三件小事（G-32 第三节）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, must, refused, carried, stored } from '../helpers.js';
import { createGame } from '../../src/port/game.js';
import { kindOf } from '../../src/content/pantry.js';

/** 改存档里的世界再接着玩：天气、钟点、小事的记数都从这儿摆。 */
function tweak(game, change) {
  const saved = JSON.parse(JSON.stringify(game.save()));
  change(saved.state.world);
  return createGame({ saved, debug: process.env.DAO_STRICT === '1' });
}

/** 把人放到这位乡邻身边（同一张图、同一格），返回站的地方。 */
function beside(game, who) {
  const p = game.ask('residents').find(v => v.id === who);
  assert.ok(p?.visible, `${who} 这会儿在村里`);
  const g = tweak(game, w => Object.assign(w.people.hero, { map: p.map, x: p.x, y: p.y }));
  return { g, at: { x: p.x, y: p.y } };
}

const has = (g, item) => carried(g, item) + stored(g, item);

test('桂嫂：七天里有三天卖给或换给她菜和盐，第三天送一碗腌菜、心情涨；隔太久不算，一局只送一回', () => {
  /** 摆好「之前哪几天做过」（days 是离今天几天前），身上带着她今天要的、算数的东西，站到她跟前。 */
  function setUp(ago) {
    let g0 = null;
    let item = null;
    // 她今天要的东西里得有菜或盐（只问香草、辣椒的日子不算），挑一个这样的日子
    for (let d = 10; d < 40 && !item; d++) {
      g0 = tweak(newGame(), w => {
        w.clock.day = d;
        w.dealTales = { days: ago.map(n => d - n), n: {}, told: [] };
      });
      item = g0
        .ask('neighbor.wants', 'gui')
        .items.find(k => ['salt', 'cabbage', 'radish', 'longbean'].includes(k));
    }
    assert.ok(item, '找得到她要菜或盐的日子');
    const stocked = tweak(g0, w => (w.packs.hero.items[item] = 3));
    return { ...beside(stocked, 'gui'), item };
  }
  const { g, at, item } = setUp([6, 3]);
  const pickles = has(g, 'pickle');
  const mood = g.ask('body').mood;
  const out = g.dispatch('neighbor.sell', { to: 'gui', item, at });
  assert.match(out.facts.find(f => f.type === 'neighbor.sold').data.line, /雪里蕻/);
  assert.ok(has(g, 'pickle') > pickles, '送了腌菜');
  assert.ok(g.ask('body').mood > mood, '心情涨了');
  assert.deepEqual(g.save().state.world.dealTales.told, ['gui']);
  const again = has(g, 'pickle');
  must(g, 'neighbor.sell', { to: 'gui', item, at });
  assert.equal(has(g, 'pickle'), again, '一局只送一回');

  // 头一回是八天前：七天里只有两天，不送
  const b = setUp([7, 3]);
  const before = has(b.g, 'pickle');
  must(b.g, 'neighbor.sell', { to: 'gui', item: b.item, at: b.at });
  assert.equal(has(b.g, 'pickle'), before);
  // 同一天卖了又换，只算一天
  const c = setUp([3]);
  must(c.g, 'neighbor.sell', { to: 'gui', item: c.item, at: c.at });
  c.g.dispatch('neighbor.swap', { to: 'gui', item: c.item, at: c.at });
  assert.equal(c.g.save().state.world.dealTales.days.length, 2);
});

test('老周：拿竹篾柳条换满两回才算，赶上晴天午后去听古；没赶上灰着说等什么时候，听过就没了', () => {
  const base = tweak(newGame(), w => {
    w.dealTales.n = { zhou: 2 };
    w.weather.today = 'sunny';
    w.clock.minute = 9 * 60;
  });
  assert.deepEqual(base.ask('dealTale', 'zhou'), {
    ready: false,
    why: '老周说晴天午后船头暖和，那时再来听古',
  });
  const noon = tweak(base, w => (w.clock.minute = 13 * 60));
  assert.equal(noon.ask('dealTale', 'zhou').ready, true);
  const { g, at } = beside(noon, 'zhou');
  const row = g.ask('interaction.options', 'zhou', at).find(r => r.command === 'tale.hear');
  assert.ok(row && !row.reason, '买卖里多一行听古');
  const mood = g.ask('body').mood;
  must(g, 'tale.hear', { to: 'zhou', at });
  assert.ok(g.ask('body').mood > mood);
  assert.equal(refused(g, 'tale.hear', { to: 'zhou', at }), '这件事已经有过了');
  assert.ok(!g.ask('interaction.options', 'zhou', at).some(r => r.command === 'tale.hear'));
  // 只换了一回的不算
  const once = tweak(noon, w => (w.dealTales.n = { zhou: 1 }));
  assert.deepEqual(once.ask('dealTale', 'zhou'), { ready: false, why: '' });
});

test('云姑：秋冬拿普通松果也换得出东西（鹅卵石）', () => {
  const g = tweak(newGame(), w => (w.clock.day += 28));
  assert.deepEqual(g.ask('neighbor.swapFor', 'yun', 'pinecone'), { item: 'pebble', n: 1 });
});

test('云姑：拿艾草松果换满三回，春夏晴天留一撮茶芽；秋冬凑够了等开春', () => {
  const spring = tweak(newGame(), w => {
    w.dealTales.n = { yun: 3 };
    w.weather.today = 'sunny';
  });
  assert.equal(spring.ask('dealTale', 'yun').ready, true);
  const autumn = tweak(spring, w => (w.clock.day += 28));
  assert.match(autumn.ask('dealTale', 'yun').why, /春夏晴天/);
});
