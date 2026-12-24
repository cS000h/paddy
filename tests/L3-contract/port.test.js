// L3 端口契约：外壳能用的东西就这些。这里的清单变了，说明端口变了——要有意为之，
// 并且同步检查 world / panels 里用到它们的地方。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, MALFORMED_REASON } from '../../src/port/game.js';
import { newGame, must, settle, stocked, bestFire, FIELD, STOVE } from '../helpers.js';
import { FEASTS } from '../../src/content/almanac.js';
import { CALENDAR } from '../../src/content/calendar.js';
import { TEA_FEAST_SEATS } from '../../src/content/maps/village.js';

const COMMANDS = [
  'book.buy',
  'book.read',
  'book.skim',
  'clock.advance',
  'cook',
  'dish.carry',
  'dish.clear',
  'dish.eat',
  'dish.pack',
  'dish.store',
  'dish.set',
  'dish.lift',
  'dish.wash',
  'display.put',
  'display.take',
  'table.eat',
  'tale.hear',
  'drink',
  'eat',
  'farm.care',
  'farm.harvest',
  'farm.refill',
  'farm.sow',
  'farm.till',
  'farm.water',
  'paddy.reap',
  'paddy.thresh',
  'paddy.gate',
  'paddy.pound',
  'feast.put',
  'feast.sit',
  'fish.cast',
  'fish.lesson',
  'fish.scoop',
  'fish.hook',
  'fish.land',
  'fish.quit',
  'gather',
  'ground.pick',
  'favor.help',
  'gift',
  'homestead',
  'origin.settle',
  'origin.harvest',
  'pack.put',
  'pack.take',
  'person.place',
  'prize.use',
  'search',
  'sip',
  'sky.look',
  'sleep',
  'nap',
  'news.look',
  'talk',
  'travel',
  'travel.to',
  'market.visit',
  'neighbor.sell',
  'fair.guess',
  'decor.buy',
  'town.ask',
  'town.hand',
  'decor.set',
  'fair.weigh',
  'neighbor.swap',
  'market.buy',
  'market.sell',
  'match.after',
  'match.inspect',
  'match.join',
  'match.measure',
  'passer.pick',
  'tea.do',
  'invite',
  'visit.meet',
  'visit.cancel',
  'event.choose',
  'visitor.talk',
  'visitor.fulfill',
  'visitor.describe',
  'visitor.place',
  'wardrobe.wear',
  'wardrobe.buy',
  'hook.use',
  'hat.buy',
  'ware.buy',
  'pot.carry',
  'fair.lot',
  'fair.toss',
  'tailor.sew',
  'chest.open',
  'stress.cope',
  'match.visit',
  'yard.fix',
  'aroma.serve',
  'achievement.wear',
  'leaning.answer',
  'scene.choose',
  'debt.do',
  'gossip.tell',
];
const QUERIES = [
  'persona',
  'opinion',
  'resident.greeting',
  'favor.options',
  'interaction.options',
  'residents',
  'market',
  'stalls',
  'match',
  'match.options',
  'passers',
  'passer.options',
  'tea',
  'achievements',
  'achievement.board',
  'action.cost',
  'body',
  'bonds',
  'catalog',
  'comfort',
  'clock',
  'cook.fire',
  'cook.preview',
  'cook.ready',
  'drink.why',
  'farm.detail',
  'farm.overview',
  'farm.plots',
  'farm.seeds',
  'farm.why',
  'paddy',
  'fishing',
  'fish.fight',
  'fish.mood',
  'goods',
  'ground',
  'search',
  'search.spots',
  'search.why',
  'growth',
  'guide',
  'hero',
  'home',
  'homestead',
  'outings',
  'weather',
  'kitchen',
  'ledger',
  'notes',
  'pack',
  'prize.traces',
  'visits',
  'modifiers',
  'nap',
  'neighbor.wants',
  'dealTale',
  'neighbor.swapFor',
  'fair.game',
  'decor',
  'town',
  'ware.shop',
  'events',
  'visitors',
  'visitors.positions',
  'wardrobe',
  'purse',
  'heard',
  'stress',
  'table',
  'deeds',
  'diet',
  'display',
  'match.visit',
  'match.visit.options',
  'yard.built',
  'yard.fix',
  'yard.fixes',
  'yard.keepsakes',
  'leaning',
  'almanac',
  'banquet', // menu 只列村民已经备好的菜；dishes 仍只在开席后显示。
  'narrate.morning',
  'narrate.book',
  'narrate.requests',
  'stove.talk',
  'chat.voice',
  'narrate.check',
  'attire',
  'chest',
  'gear',
  'hopes',
  'scenes',
  'shelf',
  'scene.options',
  'debts',
  'debts.options',
  'gossip.options',
  'tailor',
];

test('端口对外只有这几样', () => {
  const g = createGame();
  assert.deepEqual(Object.keys(g).sort(), [
    'ask',
    'commands',
    'dispatch',
    'on',
    'onCommit',
    'queries',
    'revision',
    'save',
    'stop',
  ]);
});

test('命令清单和查询清单', () => {
  const g = createGame();
  assert.deepEqual(g.commands(), [...COMMANDS].sort());
  assert.deepEqual(g.queries(), [...QUERIES].sort());
});

test('每个查询开局就能回答，答案是纯数据', () => {
  const g = newGame();
  const args = {
    'action.cost': ['hoe'],
    'drink.why': [18, 18, { x: 17, y: 18, dir: 'right' }],
    'farm.plots': ['yard'],
    'farm.seeds': [FIELD.at],
    'farm.why': ['hoe', 6, 19, FIELD.at],
  };
  for (const name of QUERIES) {
    const answer = g.ask(name, ...(args[name] || []));
    assert.deepEqual(
      JSON.parse(JSON.stringify(answer ?? null)),
      answer ?? null,
      `${name} 的答案不是纯数据`,
    );
  }
  assert.deepEqual(g.ask('farm.overview'), {
    ripe: 0,
    thirsty: 0,
    soggy: 0,
    dry: 0,
    paused: 0,
  });
  const hero = g.ask('hero');
  assert.deepEqual(
    [hero.id, hero.name, hero.energy, hero.energyMax, hero.map],
    ['hero', '你', 100, 100, 'yard'],
  );
  assert.deepEqual(Object.keys(g.ask('clock')).sort(), [
    'clock',
    'day',
    'dayOfSeason',
    'hour',
    'late',
    'minute',
    'period',
    'season',
    'seasonName',
    'stopped',
    'year',
  ]);
});

test('命令的结果只有两种形状', () => {
  const g = newGame();
  const ok = g.dispatch('farm.till', FIELD);
  assert.deepEqual(Object.keys(ok), ['ok', 'facts']);
  assert.ok(ok.facts.every(f => typeof f.type === 'string' && typeof f.data === 'object'));
  assert.deepEqual(g.dispatch('farm.till', FIELD), { ok: false, reason: '这一格已经锄过了' });
  assert.deepEqual(g.dispatch('no.such.command'), { ok: false, reason: 'Unknown command' });
});

test('每条成功的命令通知一次；被拒绝的不通知；可以只听一种事实', () => {
  const g = newGame();
  const commits = [];
  const tilled = [];
  // 锄地有时翻出蚯蚓（看这一格、这一刻），那条事实不算在这里
  const off = g.onCommit(facts =>
    commits.push(facts.map(f => f.type).filter(t => t !== 'worm.found')),
  );
  g.on('plot.tilled', f => tilled.push(f.data));
  must(g, 'farm.till', FIELD);
  g.dispatch('farm.till', FIELD);
  assert.deepEqual(commits, [
    ['action.performed', 'plot.tilled', 'achievement.earned', 'guide.done'],
  ]);
  assert.deepEqual(tilled, [{ map: 'yard', x: 6, y: 19 }]);
  off();
  must(g, 'farm.sow', FIELD);
  assert.equal(commits.length, 1);
});

test('一个听众出错，别的听众照常听到，错交给 onError；没给 onError 时命令做完再抛出来', () => {
  const heard = [];
  const g = createGame({ seed: 1, onError: (error, info) => heard.push([error.message, info]) });
  const after = [];
  g.onCommit(() => {
    throw new Error('面板坏了');
  });
  g.onCommit(facts => after.push(facts.length)); // 比如自动存档
  g.on('plot.tilled', () => {
    throw new Error('画面坏了');
  });
  must(g, 'farm.till', FIELD);
  assert.equal(after.length, 1, '前一个听众出错，后一个照样听到');
  assert.deepEqual(heard, [
    ['画面坏了', { listener: 'plot.tilled' }],
    ['面板坏了', { listener: 'commit' }],
  ]);
  const quiet = newGame();
  quiet.onCommit(() => {
    throw new Error('没人接的错');
  });
  assert.throws(() => quiet.dispatch('farm.till', FIELD), /没人接的错/);
  assert.equal(quiet.revision(), 1, '世界照常往前走了，只是错没有被吞掉');
});

test('命令的输入要是干净的数据：原型链上的名字、不是普通对象的值，挡在门口', () => {
  const g = newGame();
  for (const input of [
    { item: 'constructor' },
    { item: '__proto__' },
    { at: { toString: 1 } },
    { items: ['rice', 'hasOwnProperty'] },
    { at: new Map() },
  ]) {
    const out = g.dispatch('eat', input);
    assert.equal(out.ok, false, JSON.stringify(input));
    assert.equal(out.reason, MALFORMED_REASON);
  }
  assert.equal(g.revision(), 0);
});

test('落脚命令只收来历和两个性子，成长页原样取回，两位旧识仍由隔壁桂嫂迎门', () => {
  const g = newGame();
  const sheet = { origin: 'old-friends', family: 'gregarious', own: 'calm' };
  assert.equal(g.ask('growth').origin, null);
  const out = g.dispatch('origin.settle', sheet);
  assert.ok(out.ok);
  assert.deepEqual(g.ask('growth').origin, sheet);
  const f = out.facts.find(row => row.type === 'origin.settled').data;
  assert.deepEqual(Object.keys(f).sort(), ['friend', 'keepsake', 'line', 'origin', 'ties', 'who']);
  assert.deepEqual(f.ties, ['aman', 'qiao']);
  assert.equal(f.friend, 'aman');
  assert.equal(out.facts.find(row => row.type === 'origin.greeted').data.who, 'gui');
});

test('事实和存档都是冻结的，外壳改不了规则里的数据', () => {
  const g = newGame();
  const out = g.dispatch('farm.till', FIELD);
  assert.throws(() => (out.facts[0].data.n = 0), TypeError);
  assert.throws(() => (g.save().state.world.clock.day = 9), TypeError);
});

test('秋社席前可查六户菜单，开席后与桌上村民菜一致，查询不改存档', () => {
  let game = newGame(42);
  settle(game);
  const oldBanquet = game.save().state.world.banquet;
  assert.deepEqual(game.ask('banquet').menu, []);
  game = stocked(game, { newRice: 1, pork: 1, ginger: 1, wood: 2 });
  const feast = FEASTS.qiushe;
  const day = feast.season * CALENDAR.seasonDays + feast.day;
  while (game.ask('clock').day < day) must(game, 'sleep');
  const advance = minute => {
    while (game.ask('clock').minute < minute)
      must(game, 'clock.advance', { minutes: Math.min(120, minute - game.ask('clock').minute) });
  };
  const read = () => {
    const before = JSON.stringify(game.save());
    const view = game.ask('banquet');
    assert.equal(JSON.stringify(game.save()), before);
    return view;
  };
  advance(11 * 60);
  const { menu, dishes } = read();
  assert.equal(new Set(menu.map(d => d.by)).size, 6);
  assert.equal(menu.filter(d => d.common).length, 1);
  assert.ok(menu.every(d => typeof d.method === 'string' && d.id < 0));
  for (const d of menu)
    assert.deepEqual(Object.keys(d), ['id', 'by', 'name', 'base', 'method', 'common']);
  assert.deepEqual(dishes, []);
  const legacy = structuredClone(game.save());
  legacy.state.world.banquet = oldBanquet;
  assert.deepEqual(createGame({ saved: legacy }).ask('banquet').menu, []);

  advance(12 * 60);
  const recipe = { items: ['newRice', 'pork', 'ginger'], method: 'stew', servings: 1, at: STOVE };
  must(game, 'cook', { ...recipe, log: bestFire(game, recipe) });
  const playerDish = game.ask('kitchen', STOVE).dishes.at(-1).id;
  must(game, 'dish.carry', { id: playerDish, at: STOVE });
  must(game, 'travel.to', { to: 'tea' });
  must(game, 'feast.put', { id: playerDish, at: TEA_FEAST_SEATS[0] });
  const open = read();
  assert.ok(open.dishes.some(d => d.id === playerDish));
  assert.deepEqual(open.menu, menu);
  assert.deepEqual(
    open.dishes.filter(d => d.id < 0).map(d => d.id),
    menu.map(d => d.id),
  );
  must(game, 'sleep');
  assert.deepEqual(read().menu, []);
});
test('常驻村民选项增加 category 和 rank，原有按钮分组与命令输入照旧', () => {
  const g = newGame();
  const gui = g.ask('residents').find(person => person.id === 'gui');
  must(g, 'talk', { to: gui.id });
  const rows = g.ask('interaction.options', gui.id, gui);
  assert.ok(rows.length);
  for (const row of rows) {
    assert.ok(['situation', 'chat', 'gift', 'meet', 'other'].includes(row.category));
    assert.ok(Number.isFinite(row.rank));
    assert.equal(typeof row.key, 'string');
    assert.equal(typeof row.label, 'string');
    if (row.group !== undefined) assert.equal(typeof row.group, 'string');
  }
  const news = rows.find(row => row.key === 'topic.news');
  assert.equal(news.group, '聊聊');
  assert.equal(news.command, 'talk');
  assert.deepEqual(news.input, { to: 'gui', topic: 'news', walking: false });
});

test('过客查询保留原字段并提供已落地的档案，不暴露槽位', () => {
  const g = newGame(1);
  const v = g.ask('visitors').active[0];
  assert.equal(v.id, 'v_1');
  assert.equal(v.role, 'scholar');
  assert.deepEqual(v.traits, ['爱茶', '爱吃']);
  assert.deepEqual(v.tempers, ['generous', 'calm', 'content']);
  assert.equal(typeof v.about, 'string');
  assert.equal(v.aboutAi, false);
  assert.deepEqual(Object.keys(g.ask('visitors')).sort(), ['active', 'book']);
  assert.deepEqual(g.ask('visitors.positions'), [
    {
      id: v.id,
      map: v.map,
      place: v.spot,
      x: v.x,
      y: v.y,
      dir: v.dir,
      visible: true,
      atDoor: false,
    },
  ]);
});

test('村民自行了结的事实含局面、做的人、选项、缘由和话', () => {
  const g = newGame(1);
  settle(g);
  assert.equal(g.dispatch('sleep').ok, true);
  const out = g.dispatch('sleep');
  assert.equal(out.ok, true);
  const row = out.facts.find(f => f.type === 'scene.settled');
  assert.ok(row);
  const { id, by, pick, why, line } = row.data;
  assert.deepEqual(Object.keys(row.data).sort(), ['by', 'id', 'line', 'pick', 'why']);
  assert.equal(id, 'door.ferry');
  assert.equal(by === null, pick === null);
  assert.ok(why.length && why.every(k => typeof k === 'string'));
  assert.ok(typeof line === 'string' && line.length > 0);
});

test('盼头查询保持原有字段并附带种类与轮次；起念事实 hope.started 带缘由', () => {
  const g = newGame(7);
  settle(g);
  const started = [];
  g.on('hope.started', f => started.push(f.data));
  for (let d = 1; d <= 55; d++) must(g, 'sleep');
  const rows = g.ask('hopes');
  assert.equal(rows.length, 6);
  for (const row of rows) {
    for (const k of ['who', 'name', 'want', 'state', 'stage', 'after', 'kind', 'round'])
      assert.ok(k in row, `hopes 缺少 ${k}`);
  }
  const r2 = started.find(x => x.round >= 2);
  assert.ok(r2);
  assert.deepEqual(Object.keys(r2).sort(), [
    'brief',
    'kind',
    'line',
    'round',
    'want',
    'who',
    'why',
  ]);
  assert.ok(Array.isArray(r2.why));
});
