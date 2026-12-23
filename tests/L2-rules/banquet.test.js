import { RUMOR_NOTE_TITLE } from '../../src/content/voice/rules.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame } from '../../src/port/game.js';
import { SAVE_VERSION } from '../../src/sim/index.js';
import {
  BANQUET,
  BANQUET_COMMON,
  BANQUET_GIVEN,
  BANQUET_GIVEN_NEXT,
  BANQUET_MENU,
  BANQUET_SAY,
} from '../../src/content/banquet.js';
import { MAPS, walkable } from '../../src/content/maps/index.js';
import { banquetScore, houseTier, tasting, SEATS } from '../../src/sim/banquet.js';
import { bestFire, must, near, newGame, refused, stocked, STOVE } from '../helpers.js';

const at = SEATS[0];
const tea = near('tea', 'tea');
const supplies = { newRice: 6, pork: 6, ginger: 6, stickyRice: 4, redBean: 4, wood: 12 };
const day38 = seed => {
  const g = newGame(seed);
  while (g.ask('clock').day < 38) must(g, 'sleep');
  return stocked(g, supplies);
};
const time = (g, to) => {
  let now = g.ask('clock').minute;
  while (now < to) {
    must(g, 'clock.advance', { minutes: Math.min(120, to - now) });
    now = g.ask('clock').minute;
  }
  assert.equal(now, to);
};
const meal = (g, items, servings = 3, at = STOVE) => {
  const recipe = { items, method: 'stew', servings };
  must(g, 'cook', { ...recipe, log: bestFire(g, recipe), at });
  const d = g.ask('kitchen', at).dishes.at(-1);
  if (d.pot) must(g, 'pot.carry', { pot: d.pot, at });
  else must(g, 'dish.carry', { id: d.id, at });
  return d;
};
const go = (g, to) => must(g, 'travel.to', { to });
const heard = g => g.ask('heard').filter(x => x.act.startsWith('feast'));
const reopen = g => createGame({ saved: g.save(), debug: process.env.DAO_STRICT === '1' });

test('自行挑两样菜、让一道给同桌：第一筷按来由吃，饱腹、心情、好感各有区别', () => {
  const g = day38(42);
  go(g, 'tea');
  time(g, 720);
  const { dishes } = g.ask('banquet', at);
  const [festival] = dishes.filter(d => d.fits);
  const plain = dishes.filter(d => !d.fits);
  assert.ok(festival && plain.length >= 2);
  const a = reopen(g);
  const b = reopen(g);
  const to = 'gui';
  const picks = [festival.id, plain[0].id];
  const input = { at, picks, give: { to, id: festival.id } };
  const out = a.dispatch('feast.sit', input);
  assert.ok(out.ok, out.reason);
  const event = out.facts.find(f => f.type === 'feast.sat').data;
  assert.equal(event.meals[to][0].id, festival.id);
  assert.deepEqual(
    event.eaten.map(d => d.id),
    picks,
  );
  assert.ok(event.reactions.some(r => r.given && r.by === to && r.id === festival.id));
  const actualBites = [0, 1].flatMap(i =>
    Object.entries(event.meals).flatMap(([by, courses]) =>
      courses[i] ? [{ by, id: courses[i].id }] : [],
    ),
  );
  assert.deepEqual(
    event.tastes.map(({ by, id }) => ({ by, id })),
    actualBites,
  );
  assert.ok(event.tastes.some(t => t.id === festival.id && t.by === to));
  const savedText = JSON.stringify(a.save());
  assert.ok(!savedText.includes('"given"'));
  assert.ok(!savedText.includes('"tastes"'));
  const r = a.ask('banquet').result;
  assert.ok(!r.reactions.some(x => x.given));
  must(b, 'feast.sit', { at, picks: plain.slice(0, 2).map(d => d.id) });
  assert.notDeepEqual(b.ask('banquet').result.eaten, r.eaten);
  assert.notEqual(a.ask('body').hunger, b.ask('body').hunger);
  assert.notEqual(a.ask('body').mood, b.ask('body').mood);
  assert.ok(a.ask('opinion', to).value > b.ask('opinion', to).value);
  assert.equal(a.save().version, SAVE_VERSION);
  assert.deepEqual(reopen(a).save(), a.save());
});

test('同一盘菜按最爱、新粮、应景、火候回应，半生和糊锅优先', () => {
  const g = day38(42);
  const dish = meal(g, ['newRice', 'pork', 'ginger']);
  go(g, 'tea');
  time(g, 720);
  must(g, 'feast.put', { id: dish.id, at });
  const { id } = g.ask('banquet', at).dishes.find(d => d.by === 'hero');
  const to = 'shi';
  const favorite = '土豆炖豆子';
  const variants = [
    [{ base: favorite, fresh: true, fits: true, quality: 'great' }, 'favorite', 'praise'],
    [{ fresh: true, fits: true, quality: 'good' }, 'fresh', 'praise'],
    [{ fresh: false, fits: true, quality: 'under' }, 'fits', 'plain'],
    [{ fresh: false, fits: false, quality: 'plain' }, 'plain', 'plain'],
    [{ fresh: false, fits: false, quality: 'good' }, 'praise', 'praise'],
    [{ base: favorite, quality: 'burnt' }, 'bad', 'bad'],
    [{ base: favorite, quality: 'raw' }, 'bad', 'bad'],
  ];
  const lines = variants.map(([changes, reason, kind]) => {
    const saved = structuredClone(g.save());
    // 固定同一盘的展示名和落筷，逐项隔离会影响选词的来由。
    for (const row of saved.state.world.banquet.dishes) {
      if (row.id === id) Object.assign(row, changes);
      else row.left = 0;
    }
    const game = createGame({ saved, debug: process.env.DAO_STRICT === '1' });
    const out = game.dispatch('feast.sit', { at });
    assert.ok(out.ok, out.reason);
    const event = out.facts.find(f => f.type === 'feast.sat').data;
    const response = event.reactions.find(r => r.by === to);
    assert.equal(response.reason, reason);
    assert.equal(response.kind, kind);
    assert.equal(response.line, BANQUET_SAY[to][reason].replace('{dish}', dish.name));
    assert.deepEqual(
      event.tastes.find(r => r.by === to),
      { by: to, id, kind, reason },
    );
    const result = game.ask('banquet').result;
    assert.ok(result.reactions.every(r => !Object.hasOwn(r, 'reason')));
    assert.ok(!Object.hasOwn(result.favorite, 'reason'));
    return response.line;
  });
  assert.equal(new Set(lines.slice(0, 5)).size, 5);
});

test('同一口菜夹给不同村民，当场和隔天开口各有各的记法，回放一致', () => {
  const seed = 42;
  const start = day38(seed);
  const dish = meal(start, ['newRice', 'pork', 'ginger']);
  go(start, 'tea');
  time(start, 720);
  must(start, 'feast.put', { id: dish.id, at });
  const offered = start.ask('banquet', at).dishes.find(d => d.common);
  const run = to => {
    const g = reopen(start);
    const out = g.dispatch('feast.sit', { at, give: { to, id: offered.id } });
    assert.ok(out.ok, out.reason);
    const event = out.facts.find(f => f.type === 'feast.sat').data;
    const given = event.reactions.find(r => r.given);
    assert.equal(given.by, to);
    assert.equal(given.reason, 'given');
    assert.equal(given.line, BANQUET_GIVEN[to].replace('{dish}', offered.name));
    const expected = BANQUET_GIVEN_NEXT[to].replace('{dish}', offered.name);
    assert.deepEqual(g.save().state.world.banquet.said[to], {
      kind: 'plain',
      name: offered.name,
      why: null,
      line: expected,
    });
    must(g, 'sleep');
    const next = reopen(g);
    const villager = next.ask('residents').find(p => p.id === to);
    if (next.ask('hero').map !== villager.map) go(next, villager.map);
    const news = next.ask('resident.greeting', to);
    assert.equal(news, expected);
    return { line: given.line, news, save: next.save() };
  };
  const a = run('shi');
  const b = run('gui');
  assert.notEqual(a.line, b.line);
  assert.notEqual(a.news, b.news);
  assert.deepEqual(a, run('shi'));
  assert.deepEqual(b, run('gui'));
});

test('挑菜与让菜只在命令里拒绝，首筷免吃撑但第二筷照旧', () => {
  const g = day38(42);
  const mine = meal(g, ['newRice', 'pork', 'ginger']);
  go(g, 'tea');
  time(g, 720);
  must(g, 'feast.put', { id: mine.id, at });
  const saved = structuredClone(g.save());
  const { dishes } = saved.state.world.banquet;
  const [one, zero, big] = dishes.filter(d => d.by !== 'hero');
  assert.ok(one && zero && big);
  one.left = 1;
  zero.left = 0;
  one.fulls.fill(12);
  big.fulls.fill(12);
  saved.state.world.vitals.hero.hunger = 100;
  saved.state.world.vitals.hero.thirst = 0;
  const full = createGame({ saved, debug: process.env.DAO_STRICT === '1' });
  const before = full.save();
  for (const args of [
    { picks: null },
    { picks: [] },
    { picks: [one.id, one.id] },
    { picks: [one.id, zero.id, big.id] },
    { picks: [99999] },
    { picks: [mine.id] },
    { picks: [zero.id] },
    { give: null },
    { give: { to: 'hero', id: one.id } },
    { give: { to: 'nobody', id: one.id } },
    { give: { to: 'gui', id: mine.id } },
    { give: { to: 'gui', id: zero.id } },
    { picks: [one.id], give: { to: 'gui', id: one.id } },
  ]) {
    assert.ok(refused(full, 'feast.sit', { at, ...args }));
    assert.deepEqual(full.save(), before);
  }
  const both = reopen(full);
  const reference = reopen(g);
  must(reference, 'feast.sit', { at });
  const first = reference.ask('banquet').result.eaten[0].id;
  const defaultMeal = structuredClone(g.save());
  defaultMeal.state.world.vitals.hero.hunger = 100;
  for (const d of defaultMeal.state.world.banquet.dishes) d.fulls.fill(d.id === first ? 12 : 0);
  const automatic = createGame({ saved: defaultMeal, debug: process.env.DAO_STRICT === '1' });
  must(automatic, 'feast.sit', { at });
  assert.equal(automatic.ask('banquet').result.eaten[0].id, first);
  assert.equal(automatic.ask('body').stuffed, 0);
  must(full, 'feast.sit', { at, picks: [one.id] });
  assert.equal(full.ask('banquet').result.eaten[0].id, one.id);
  assert.equal(full.ask('body').stuffed, 0);
  assert.equal(full.ask('body').thirst, 0);
  must(both, 'feast.sit', { at, picks: [one.id, big.id] });
  assert.ok(both.ask('body').stuffed > 0);
});

test('秋社茶摊午时开桌，两段皆可上桌；坐席对应空地，家底紧也来坐', () => {
  const g = day38(42);
  assert.ok(SEATS.every(s => walkable(MAPS.tea, s.x, s.y)));
  go(g, 'tea');
  time(g, 719);
  assert.equal(g.ask('banquet', at).open, false);
  assert.match(refused(g, 'feast.sit', { at }), /午后/);
  time(g, 720);
  const table = g.ask('banquet', at);
  assert.equal(table.open, true);
  assert.equal(table.place, 'tea');
  assert.equal(table.seats.length, 6);
  assert.equal(new Set(table.seats.map(s => s.x + ',' + s.y)).size, 6);
  assert.equal(newGame().ask('banquet', at).today, false);
  assert.ok(table.dishes.length > 0);
  const publicDishes = table.dishes.filter(d => d.common);
  assert.equal(publicDishes.length, 1);
  assert.ok(Object.values(BANQUET_COMMON.qiushe).includes(publicDishes[0].base));
  assert.notEqual(publicDishes[0].by, 'hero');
  assert.ok(table.dishes.some(d => !d.common));
  for (const dish of table.dishes) {
    if (!dish.common) assert.ok(BANQUET_MENU[dish.by].includes(dish.base));
    assert.equal(dish.left, 4);
    assert.equal(dish.empty, false);
  }
  time(g, 1199);
  assert.equal(g.ask('banquet', at).open, true);
  time(g, 1200);
  assert.equal(g.ask('banquet', at).open, false);
  assert.equal(g.ask('banquet', at).dishes.length, 0);
  assert.match(refused(g, 'feast.sit', { at }), /收了/);
  assert.ok(heard(g).some(x => x.act === 'feastMissed'));
});

test('各户带菜和尝菜小表：家底门槛、最爱、火候、入味、应景、新米、好感', () => {
  for (const [traits, coins] of [
    [['generous'], 15],
    [['stingy'], 80],
    [[], 40],
  ]) {
    assert.equal(houseTier({ n: 1 }, coins + 100, traits), null);
    assert.equal(houseTier(null, coins, traits), 'good');
    assert.equal(houseTier(null, coins - 1, traits), 'plain');
  }
  const row = {
    base: '蛋炒饭',
    name: '新米蛋炒饭',
    by: 'hero',
    quality: 'good',
    flavor: 2,
    fits: true,
    fresh: true,
  };
  assert.equal(banquetScore(row, 'aman', 'hero', 30, -2), 51);
  assert.equal(banquetScore({ ...row, by: 'aman' }, 'aman', 'hero', 30, -2), 49);
  assert.equal(tasting(row, 'aman').why, 'feasted');
  assert.equal(tasting({ ...row, fits: false, fresh: false }, 'aman').why, 'tasted');
  assert.equal(tasting({ ...row, quality: 'burnt' }, 'aman').why, 'cool');
  assert.equal(tasting({ ...row, quality: 'plain' }, 'aman').why, null);
});

test('整锅端菜、摆出空碗、全桌落座与好感；读档原样接席且不再结算', () => {
  let g = day38(42);
  const carried = meal(g, ['newRice', 'pork', 'ginger']);
  assert.equal(g.ask('table').hands.length, 3);
  time(g, 720);
  assert.match(refused(g, 'feast.put', { id: carried.id }), /桌边/);
  go(g, 'tea');
  const offTable = { x: at.x, y: at.y - 1 };
  assert.match(refused(g, 'feast.put', { id: carried.id, at: offTable }), /桌边/);
  assert.match(refused(g, 'feast.put', { id: 999999, at }), /先从灶台/);
  const beforeWares = g.ask('table').ware;
  assert.ok(must(g, 'feast.put', { id: carried.id, at }).includes('feast.put'));
  assert.equal(g.ask('table').hands.length, 0);
  assert.deepEqual(g.ask('table').ware, beforeWares);
  const dish = g.ask('banquet', at).dishes.find(d => d.by === 'hero');
  assert.equal(dish.left, 3);
  assert.ok(dish.fits && dish.fresh);
  assert.equal(dish.common, false);
  assert.equal(g.ask('banquet', at).dishes.filter(d => d.common).length, 1);
  const beforeLoad = g.save();
  const legacy = structuredClone(beforeLoad);
  legacy.version = 55;
  legacy.state.world.meta.version = 55;
  delete legacy.state.world.narrate;
  const commonId = g.ask('banquet', at).dishes.find(d => d.common).id;
  const oldPot = legacy.state.world.banquet.dishes.find(d => d.id === commonId);
  oldPot.name = oldPot.base = BANQUET_MENU[oldPot.by][0];
  const existingV55 = createGame({ saved: legacy, debug: process.env.DAO_STRICT === '1' });
  assert.equal(existingV55.save().version, beforeLoad.version);
  assert.equal(existingV55.ask('banquet', at).dishes.filter(d => d.common).length, 0);
  assert.deepEqual(existingV55.save().state.world.banquet, legacy.state.world.banquet);
  const loaded = reopen(g);
  assert.deepEqual(loaded.ask('banquet', at), g.ask('banquet', at));
  const out = loaded.dispatch('feast.sit', { at });
  assert.ok(out.ok, out.reason);
  const result = out.facts.find(f => f.type === 'feast.sat').data;
  const q = loaded.ask('banquet', at);
  assert.equal(q.sat, true);
  assert.deepEqual(
    q.seats.find(s => s.id === 'hero'),
    { id: 'hero', seat: 0, ...at },
  );
  assert.ok(result.eaten.every(d => d.by !== 'hero'));
  assert.ok(result.reactions.length > 0);
  assert.ok(result.firstEmpty);
  assert.ok(q.dishes.find(d => d.id === result.firstEmpty.id).empty);
  const guest = result.reactions.find(r => r.why === 'feasted').by;
  assert.equal(loaded.ask('opinion', guest).parts.find(p => p.id === 'why.feasted').delta, 8);
  assert.equal(loaded.ask('opinion', guest).parts.find(p => p.id === 'why.feasted').left, 40);
  assert.match(refused(loaded, 'feast.sit', { at }), /吃过了/);
  const portions = q.dishes.reduce((n, d) => n + d.portions - d.left, 0);
  assert.equal(portions, Object.values(result.meals).flat().length + result.eaten.length);
  for (const choices of Object.values(result.meals)) {
    assert.ok(choices.length <= 2);
    assert.equal(new Set(choices.map(d => d.id)).size, choices.length);
  }
  g = reopen(loaded);
  assert.deepEqual(g.save(), loaded.save());
  must(g, 'sleep');
  assert.equal(g.ask('banquet').dishes.length, 0);
  assert.deepEqual(g.save().state.world.banquet.dishes, []);
  assert.deepEqual(g.save().state.world.banquet.seats, []);
  // 从没聊过的人也认得同桌吃过的菜，次日第一句不是初见的自我介绍。
  const villager = g.ask('residents').find(p => p.id === guest);
  if (g.ask('hero').map !== villager.map) go(g, villager.map);
  assert.match(g.ask('resident.greeting', guest), /新米社饭/);
});

function eve(g, kind) {
  if (['brought', 'dropped', 'left'].includes(kind)) {
    const d = meal(g, ['newRice', 'pork', 'ginger'], 1);
    go(g, 'tea');
    time(g, 720);
    must(g, 'feast.put', { id: d.id, at });
  }
  if (kind === 'left') {
    const saved = structuredClone(g.save());
    // 村里菜够分，焦了的那盘留下来，走实际散席和见闻记录。
    for (const dish of saved.state.world.banquet.dishes) {
      if (dish.by === 'hero') {
        Object.assign(dish, { quality: 'burnt', fits: false, fresh: false, flavor: 1 });
      } else {
        dish.left = dish.portions = BANQUET.housePortions;
        dish.fulls = Array(dish.portions).fill(8);
      }
    }
    g = createGame({ saved, debug: process.env.DAO_STRICT === '1' });
  }
  if (kind === 'empty') {
    go(g, 'tea');
    time(g, 720);
  }
  if (kind === 'brought' || kind === 'empty') must(g, 'feast.sit', { at });
  if (kind === 'absent') time(g, 730);
  must(g, 'sleep');
  const notes = g.ask('notes', 39);
  assert.ok(!notes.some(n => n.title === '秋社'));
  const note = notes.find(n => n.title === RUMOR_NOTE_TITLE)?.text;
  const { headline } = g.ask('narrate.morning');
  assert.ok(headline && headline.speaker !== 'hero');
  assert.ok(note.includes(headline.fallback));
  const said = g.save().state.world.banquet.said;
  for (const [id, reply] of Object.entries(said)) {
    const villager = g.ask('residents').find(p => p.id === id);
    if (g.ask('hero').map !== villager.map) go(g, villager.map);
    assert.equal(g.ask('resident.greeting', id), reply.line);
  }
  if (g.ask('hero').map !== 'tea') go(g, 'tea');
  const out = g.dispatch('tea.do', { kind: 'listen', at: tea });
  assert.ok(out.ok, out.reason);
  const { line, voice, forecast } = out.facts.find(f => f.type === 'tea.done').data;
  assert.ok(line.includes(headline.fallback));
  assert.equal(voice, headline.key);
  assert.ok(forecast);
  return {
    note,
    headline,
    tea: line,
    seen: heard(g),
    last: g.save().state.world.banquet.result,
  };
}

test('秋社次日统一由说书人出风闻和茶话，同桌招呼照旧', () => {
  const start = day38(42);
  const a = eve(reopen(start), 'brought');
  const b = eve(reopen(start), 'empty');
  const c = eve(reopen(start), 'absent');
  const d = eve(reopen(start), 'dropped');
  const left = eve(reopen(start), 'left');
  assert.equal(a.seen[0].act, 'feastDish');
  assert.equal(a.seen[0].feast.eater, a.seen[0].to);
  assert.equal(a.seen[0].feast.favorite, a.last.favorite.by);
  assert.match(a.note, /新米社饭/);
  assert.equal(a.headline.facts[0].act, 'feastDish');
  assert.equal(left.headline.facts[0].act, 'feastLeft');
  assert.equal(b.headline.facts[0].act, 'feastEmpty');
  assert.equal(c.headline.facts[0].act, 'feastMissed');
  assert.equal(b.seen[0].act, 'feastEmpty');
  assert.match(b.note, /空手/);
  assert.match(b.tea, /空手/);
  assert.equal(c.seen[0].act, 'feastMissed');

  assert.ok(c.last.meals.shi.length > 0);
  assert.equal(c.last.reactions.length, 0);
  assert.equal(d.last.playerSeat, -1);
  assert.equal(d.seen[0].act, 'feastDish');
  assert.ok(d.last.reactions.length > 0);
  assert.equal(a.seen[0].day, 38);
  assert.deepEqual(eve(reopen(start), 'brought'), a);
  assert.notEqual(eve(day38(43), 'brought').last.favorite.score, a.last.favorite.score);
});

test('一桌最多端三道，第四道拒绝不丢菜；糯米算新粮，收席不占家里碗盘', () => {
  const g = day38(42);
  for (let i = 0; i < 4; i++) {
    if (i) go(g, 'yard');
    const d = meal(g, ['stickyRice', 'redBean'], 1);
    go(g, 'tea');
    if (!i) time(g, 720);
    if (i < 3) must(g, 'feast.put', { id: d.id, at });
    else {
      const before = g.save();
      assert.match(refused(g, 'feast.put', { id: d.id, at }), /三道/);
      assert.deepEqual(g.save(), before);
    }
  }
  const mine = g.ask('banquet', at).dishes.filter(d => d.by === 'hero');
  assert.equal(mine.length, 3);
  assert.ok(mine.every(d => d.fresh && d.fits && d.left === 1));
  assert.equal(g.ask('table').hands.length, 1);
  must(g, 'sleep');
  assert.equal(g.ask('table').hands.length, 1);
  assert.deepEqual(g.save().state.world.banquet.dishes, []);
});

test('v54 老档升 v55：不丢旧物与便条，午后老档可立即上桌，错过的老秋社不补算', () => {
  const saved = JSON.parse(
    readFileSync(new URL('../fixtures/save-v54.json', import.meta.url), 'utf8'),
  );
  const g = createGame({ saved, debug: process.env.DAO_STRICT === '1' });
  assert.equal(g.save().version, SAVE_VERSION);
  assert.equal(g.save().state.world.meta.version, SAVE_VERSION);
  assert.deepEqual(g.save().state.world.notes, saved.state.world.notes);
  assert.deepEqual(g.save().state.world.hands, saved.state.world.hands);
  assert.equal(g.save().state.world.banquet.day, 0);
  const inline = structuredClone(saved);
  Object.assign(inline.state.world.clock, { day: 38, minute: 13 * 60 });
  Object.assign(inline.state.world.people.hero, { map: 'tea', ...at });
  const inFest = createGame({ saved: inline, debug: process.env.DAO_STRICT === '1' });
  assert.equal(inFest.ask('banquet', at).canSit, true);
  must(inFest, 'feast.sit', { at });
  assert.equal(inFest.ask('banquet', at).sat, true);
  inline.state.world.clock.day = 39;
  const gone = createGame({ saved: inline, debug: process.env.DAO_STRICT === '1' });
  assert.equal(gone.ask('banquet', at).open, false);
  assert.deepEqual(heard(gone), []);
});

test('每个地图席号都能上菜、落座，保存并重读时保留原席号', () => {
  const base = day38(42);
  const dish = meal(base, ['newRice', 'pork', 'ginger']);
  go(base, 'tea');
  time(base, 720);
  for (const [seat, at] of SEATS.entries()) {
    const g = reopen(base);
    assert.ok(must(g, 'feast.put', { at, id: dish.id }).includes('feast.put'));
    assert.ok(must(g, 'feast.sit', { at }).includes('feast.sat'));
    assert.equal(g.ask('banquet').result.playerSeat, seat);
    assert.equal(reopen(g).ask('banquet').result.playerSeat, seat);
    const { x, y, dir } = g.ask('hero');
    assert.deepEqual({ x, y, dir }, at);
    assert.equal(new Set(g.ask('banquet').seats.map(s => s.seat)).size, 7);
  }
});
