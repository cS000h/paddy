// L4 长局（慢）：一局玩一年多。日子长了才会露头的毛病——数到上限、列表越攒越长、
// 某个季节才走到的分支出错、存档越来越大——在这里抓。快测试里的乱玩只玩到开春几天。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WITNESS_KEEP } from '../../src/content/deeds.js';
import { MAX_ACTIVE, MAX_BOOK } from '../../src/sim/visitor-profile.js';
import { createGame } from '../../src/port/game.js';
import { createChaos, askEverything } from '../chaos.js';
import { bestFire, must, stocked, near, travel, settle, STOVE } from '../helpers.js';

const show = errors =>
  errors
    .slice(0, 5)
    .map(e => `${e.type}: ${e.message}`)
    .join('\n');

test('玩过一年多：不出错、不卡住，存档不走样，也不会越存越大；每条命令都做成过', () => {
  const done = {};
  for (const seed of [21, 22]) {
    const c = createChaos(seed, { debug: false });
    const seasons = new Set();
    let biggest = 0;
    // 节令会让乱玩的走法不同。六千步还没走过一百天时，再给一段，仍要过同样的检查。
    for (let i = 0; i < 6500 && (i < 6000 || c.game.ask('clock').day <= 100); i += 500) {
      c.run(500);
      seasons.add(c.game.ask('clock').season);
      assert.deepEqual(askEverything(c.game), [], `第 ${seed} 局第 ${i + 500} 步`);
      const text = JSON.stringify(c.game.save());
      biggest = Math.max(biggest, text.length);
      const back = createGame({ saved: JSON.parse(text) });
      assert.equal(JSON.stringify(back.save()), text, '存档往返走样了');
      assert.ok(back.dispatch('sleep', {}).ok, `第 ${seed} 局第 ${i + 500} 步之后睡不下`);
    }
    assert.deepEqual(c.errors, [], show(c.errors));
    assert.ok(c.game.ask('clock').day > 100, '一局应该玩过一百天');
    assert.equal(seasons.size, 4, '四个季节都该走到');
    // 灶台最多 40 份饭、菜地格数有限，存档该有个顶；超过这个数，多半是哪里只进不出
    assert.ok(biggest < 60000, `存档长到了 ${biggest} 字`);
    for (const [type, t] of Object.entries(c.tally)) done[type] = (done[type] || 0) + t.ok;
  }
  // 能摆、能放生的彩头太稀罕，一年也未必碰上一样：从行囊和家里都放着几样的存档接着乱玩一阵
  // （乱玩的人见了就卖、就送、就往篮里放，只放一个转眼就没了）
  // 比完鱼第二天钓客上门、院门口聚着闻香来的人也难碰上：睡到第二天清早，昨天算比过一场，
  // 再在灶上做一锅拿手的极品蛋炒饭
  const first = structuredClone(createGame({ seed: 24 }).save());
  Object.assign(first.state.world.people.hero, { map: 'yard', x: 10, y: 9, dir: 'up' });
  first.state.world.packs.hero.items['egg.fine'] = 1;
  first.state.world.packs.hero.items.potato = 1;
  const cook = createGame({ saved: first });
  assert.ok(cook.dispatch('sleep', {}).ok);
  const meal = { items: ['rice', 'egg.fine'], method: 'fry' };
  const at = { x: 10, y: 9, dir: 'up' };
  assert.ok(cook.dispatch('cook', { ...meal, log: bestFire(cook, meal), at }).ok);
  // 再烤一个土豆：能随手吃的装进行囊（dish.pack）也难碰上
  const roast = { items: ['potato'], method: 'roast' };
  assert.ok(cook.dispatch('cook', { ...roast, log: bestFire(cook, roast), at }).ok);
  // 再熬一锅白粥拨两份：连锅端（pot.carry）也难碰上
  const congee = { items: ['rice'], method: 'stew' };
  assert.ok(cook.dispatch('cook', { ...congee, servings: 2, log: bestFire(cook, congee), at }).ok);
  const save = structuredClone(cook.save());
  save.state.world.match.echo = {
    day: 1,
    host: 'he',
    result: 'win',
    seen: [],
    rumor: null,
    how: null,
  };
  const prizes = { 'prize.pumpkinKing': 5, 'prize.doubleYolkEgg': 5, 'prize.goldenRedCarp': 5 };
  Object.assign(save.state.world.packs.hero.items, prizes);
  // 买卖引出的小事要换满几回、还得赶上晴天午后或春夏晴天，乱玩难凑齐：老周、云姑都算换够了
  save.state.world.dealTales.n = { zhou: 2, yun: 3 };
  Object.assign(save.state.world.households.home.items, prizes);
  // 修院子的材料也难攒齐：家里放够修院角彩头台的（不用检定）
  Object.assign(save.state.world.households.home.items, { pebble: 4, straw: 8 });
  // 能往屋里展陈位上摆的稀罕物（青瓷片、古钱）钓上来也难：家里放两样
  Object.assign(save.state.world.households.home.items, { shard: 1, oldCoin: 1 });
  // 托阿满捎县城货要攒好些钱：家里放够
  save.state.world.households.home.coins += 400;
  // 心烦满了、憋着没挑毛病的样子也难碰上：一并放进去
  save.state.world.persona.hero.stress = 100;
  save.state.world.vexes.hero.snap = ['drink', 'spree', 'recluse'];
  // 大成的称号也要玩上大半年：放一个已经挣到的
  save.state.world.achievements.hero.earned['book.grades'] = 1;
  const lucky = createChaos(24, { debug: false, saved: save }).run(1500);
  assert.deepEqual(lucky.errors, [], show(lucky.errors));
  for (const [type, t] of Object.entries(lucky.tally)) done[type] = (done[type] || 0) + t.ok;
  // 集日赶集比大瓜、托阿满捎货也难碰上：从集日早上开一局，身上带着瓜、家里放够钱
  const fair = structuredClone(createGame({ seed: 25 }).save());
  Object.assign(fair.state.world.clock, { day: 4, minute: 23 * 60 }); // 睡一觉就是第 5 日集日
  // 行囊里只带瓜：开局零碎多了，满了就领不了比瓜的彩头
  // 再带一匹绸缎：托桂嫂缝青绸衫要先托阿满捎，乱玩难凑上
  // 再带一个装了水的水壶，给自动玩家一次喝水的机会。
  fair.state.world.packs.hero.items = { pumpkin: 3, silk: 1, flask: 1 };
  fair.state.world.packs.hero.flask = 3;
  fair.state.world.households.home.items.pumpkin = 30;
  fair.state.world.households.home.coins += 400;
  fair.state.world.dealTales.n = { zhou: 2, yun: 3 }; // 开春集日，云姑出摊，赶上晴天就留茶芽
  const market = createChaos(25, { debug: false, saved: fair }).run(1500);
  assert.deepEqual(market.errors, [], show(market.errors));
  for (const [type, t] of Object.entries(market.tally)) done[type] = (done[type] || 0) + t.ok;
  // 以后加了命令，乱玩的人不会用，这里就提醒去 tests/chaos.js 里教它
  // 把少见的秋八日割稻和晴天下午听古分别摆成可重放的开局。
  const autumn = createGame({ seed: 42 });
  while (autumn.ask('clock').day < 36) must(autumn, 'sleep');
  const rice = createChaos(42, { debug: false, saved: autumn.save() }).run(15);
  assert.deepEqual(rice.errors, [], show(rice.errors));
  for (const type of ['paddy.reap', 'paddy.thresh', 'paddy.pound']) {
    assert.ok(rice.tally[type]?.ok, type);
    done[type] = (done[type] || 0) + rice.tally[type].ok;
  }
  const tales = structuredClone(createGame().save());
  const world = tales.state.world;
  world.dealTales.n.zhou = 2;
  world.clock.minute = 13 * 60;
  world.weather.today = 'sunny';
  const zhou = createGame({ saved: tales })
    .ask('residents')
    .find(p => p.id === 'zhou');
  assert.ok(zhou?.visible);
  const byZhou = { x: zhou.x, y: zhou.y };
  Object.assign(world.people.hero, { map: zhou.map, ...byZhou });
  const listener = createGame({ saved: tales });
  assert.ok(must(listener, 'tale.hear', { to: 'zhou', at: byZhou }).includes('tale.heard'));
  done['tale.hear'] = (done['tale.hear'] || 0) + 1;

  // 得等钱胖子亮出压过你的鱼才能验，单独从他亮完暗篓里的鱼接着比。
  const fishDay = createGame({ seed: 42 });
  while (fishDay.ask('clock').day < 10) must(fishDay, 'sleep');
  const host = fishDay.ask('match');
  assert.equal(host?.host, 'qian');
  const fishSave = structuredClone(fishDay.save());
  const byHost = { x: host.x - 1, y: host.y };
  Object.assign(fishSave.state.world.people.hero, { map: host.map, ...byHost, dir: 'right' });
  const miss = { fish: null, len: 0 };
  Object.assign(fishSave.state.world.match.today, {
    phase: 'suspect',
    mine: [{ fish: 'carp', len: 12 }, miss, miss],
    his: [{ fish: 'carp', len: 20 }, miss, miss],
    cheat: 0,
  });
  const inspector = createGame({ saved: fishSave, debug: true });
  assert.equal(inspector.ask('match').phase, 'suspect');
  assert.ok(must(inspector, 'match.inspect', { at: byHost, look: true }).includes('match.settled'));
  assert.equal(inspector.ask('match').phase, 'after');
  done['match.inspect'] = (done['match.inspect'] || 0) + 1;

  // 趁烤土豆还在灶台上、行囊也还有空，当场装进去。
  const snackGame = stocked(createGame({ seed: 24 }), { potato: 1 });
  must(snackGame, 'cook', { ...roast, log: bestFire(snackGame, roast), at: STOVE });
  const [snack] = snackGame.ask('kitchen', STOVE).dishes;
  assert.ok(must(snackGame, 'dish.pack', { id: snack.id, at: STOVE }).includes('dish.packed'));
  assert.ok(snackGame.ask('pack').dishes.some(dish => dish.id === snack.id));
  assert.ok(!snackGame.ask('kitchen', STOVE).dishes.some(dish => dish.id === snack.id));
  done['dish.pack'] = (done['dish.pack'] || 0) + 1;

  // 秋冬铺子添了赤豆，固定种子的随机路径不再总碰到买书；保留真实命令与钱、书两端的覆盖。
  const shelfSave = structuredClone(createGame({ seed: 25 }).save());
  shelfSave.state.world.households.home.coins += 100;
  const reader = createGame({ saved: shelfSave });
  travel(reader, 'cottage');
  const shelf = near('cottage', 'bookshelf');
  assert.ok(reader.ask('shelf', shelf).buy.some(book => book.id === 'creek'));
  const paid = reader.ask('shelf', shelf).buy.find(book => book.id === 'creek').coins;
  const coins = reader.ask('home').coins;
  assert.ok(must(reader, 'book.buy', { id: 'creek', at: shelf }).includes('book.bought'));
  assert.equal(reader.ask('home').coins, coins - paid);
  assert.ok(reader.ask('shelf', shelf).books.some(book => book.id === 'creek'));
  done['book.buy'] = (done['book.buy'] || 0) + 1;

  // 过客换站改变了长局路径，不一定有余钱置办摆设。沿用买书前的存档，独立走一遍买和换。
  const owner = createGame({ saved: shelfSave });
  travel(owner, 'cottage');
  const bed = near('cottage', 'bed');
  const before = owner.ask('home').coins;
  const quilt = owner.ask('decor').bed.styles.find(s => s.id === 'quilt');
  const change = (type, style) => {
    assert.ok(must(owner, type, { slot: 'bed', style, at: bed }).includes('decor.changed'));
    assert.equal(owner.ask('decor').bed.on, style);
    assert.equal(owner.ask('home').coins, before - quilt.price);
    done[type] = (done[type] || 0) + 1;
  };
  change('decor.buy', 'quilt');
  change('decor.set', 'default');

  // 预备一锅秋社饭，长局即使从没恰好端着一道菜撞见宴席，也真走一次上桌和落座。
  const feastDay = createGame({ seed: 42 });
  while (feastDay.ask('clock').day < 38) must(feastDay, 'sleep');
  const feast = stocked(feastDay, { newRice: 2, pork: 2, ginger: 2 });
  const feastMeal = { items: ['newRice', 'pork', 'ginger'], method: 'stew' };
  must(feast, 'cook', { ...feastMeal, servings: 3, log: bestFire(feast, feastMeal), at: STOVE });
  must(feast, 'pot.carry', { pot: feast.ask('kitchen', STOVE).dishes.at(-1).pot, at: STOVE });
  while (feast.ask('clock').minute < 720) must(feast, 'clock.advance', { minutes: 60 });
  const mealRun = createChaos(42, { debug: true, saved: feast.save() }).run(12);
  assert.deepEqual(mealRun.errors, [], show(mealRun.errors));
  for (const type of ['feast.put', 'feast.sit']) {
    assert.ok(mealRun.tally[type]?.ok, type);
    done[type] = (done[type] || 0) + mealRun.tally[type].ok;
  }

  // 从夏天直接演练南埂水口，不打断长年演练原本的随机动作。
  const summer = createGame({ seed: 42 });
  settle(summer);
  while (summer.ask('clock').season < 1) must(summer, 'sleep');
  const ditch = createChaos(42, { debug: true, saved: summer.save(), tryPaddyGate: true }).run(4);
  assert.deepEqual(ditch.errors, [], show(ditch.errors));
  assert.ok(ditch.tally['paddy.gate']?.ok);
  done['paddy.gate'] = (done['paddy.gate'] || 0) + ditch.tally['paddy.gate'].ok;

  const fastForward = createGame({ seed: 42 });
  settle(fastForward);
  while (fastForward.ask('clock').day < 38) must(fastForward, 'sleep');
  const start = createChaos(42, { debug: true, saved: fastForward.save() }).run(4);
  assert.deepEqual(start.errors, [], show(start.errors));
  assert.ok(start.tally['origin.harvest']?.ok);
  done['origin.harvest'] = start.tally['origin.harvest'].ok;

  // 一年乱走没在午前走到床边时，固定走一次歇晌，仍检查真实命令、时辰和日期。
  const noon = createGame({ seed: 42 });
  settle(noon);
  travel(noon, 'cottage');
  while (noon.ask('clock').minute < 720) must(noon, 'clock.advance', { minutes: 60 });
  const beforeNap = noon.ask('clock');
  assert.ok(must(noon, 'nap', { mode: 'hour', at: near('cottage', 'bed') }).includes('nap.taken'));
  assert.equal(noon.ask('clock').day, beforeNap.day);
  assert.ok(noon.ask('clock').minute > beforeNap.minute);
  done.nap = (done.nap || 0) + 1;

  const never = createGame()
    .commands()
    .filter(type => !done[type]);
  assert.deepEqual(never, [], '这些命令乱玩时一次都没做成，在 tests/chaos.js 里教它怎么做');
});

test('开着写入检查玩到中期：没有哪个插件改了没登记的数据', () => {
  const c = createChaos(23).run(2500);
  assert.deepEqual(c.errors, [], show(c.errors));
  assert.ok(c.game.ask('clock').day > 30);
});

test('过客来去两百天，离村者的数据按期回收，存档有上限', () => {
  const g = createGame({ seed: 235 });
  settle(g);
  const departed = new Set();
  let previous = [];
  let largest = 0;
  for (let day = 1; day <= 200; day++) {
    for (let i = 0; i < 14; i++) must(g, 'clock.advance', { minutes: 60 });
    must(g, 'sleep');
    const saved = g.save();
    const w = saved.state.world;
    const active = w.visitors.active.map(v => v.id);
    for (const id of previous) if (!active.includes(id)) departed.add(id);
    previous = active;
    const stillHere = id => !id?.startsWith('v_') || active.includes(id);
    assert.ok(Object.keys(w.deeds.done).every(key => stillHere(key.split(':')[0])));
    assert.ok(w.opinion.notes.every(x => stillHere(x.from) && stillHere(x.to)));
    assert.ok(w.witness.list.every(x => x.knows.every(stillHere) && x.until > w.clock.day));
    assert.ok(w.witness.list.length <= WITNESS_KEEP);
    assert.ok(w.visitors.active.length <= MAX_ACTIVE && w.visitors.slots.length <= MAX_ACTIVE);
    assert.ok(w.visitors.book.length <= MAX_BOOK);
    const serialized = JSON.stringify(saved);
    largest = Math.max(largest, Buffer.byteLength(serialized));
    if (day % 50 === 0) {
      assert.equal(
        JSON.stringify(createGame({ saved: JSON.parse(serialized) }).save()),
        serialized,
      );
    }
  }
  assert.equal(g.ask('clock').day, 201);
  assert.ok(departed.size >= 40, `只有 ${departed.size} 位过客离开过`);
  assert.ok(largest < 100_000, `存档长到了 ${largest} 字节`);
});
