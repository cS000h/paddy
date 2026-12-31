import assert from 'node:assert/strict';
import test from 'node:test';
import { createGame } from '../../src/port/game.js';
import { RESIDENT_MENU as MENU } from '../../src/content/encounters.js';
import { LEDGER_GROUP } from '../../src/content/debts.js';
import { ITEMS } from '../../src/content/items.js';
import { FIRST_SHEET } from '../../src/shell/settle.js';
import { SCENE_GROUP } from '../../src/content/scenes.js';
import { FIELD, HOME, must, newGame, plant, settle, stocked } from '../helpers.js';

const top = rows => [...new Set(rows.map(row => row.group || row.key))];
const where = (game, id) => {
  const person = game.ask('residents').find(row => row.id === id);
  assert.ok(person?.visible, id);
  if (game.ask('hero').map !== person.map) must(game, 'travel.to', { to: person.map });
  return { x: person.x, y: person.y + 1, dir: 'up' };
};

function sample({ scene = true, due = true } = {}) {
  let g = newGame();
  settle(g);
  g = stocked(g, { rice: 2 });
  must(g, 'pack.put', { item: 'rice', n: 1, at: HOME });
  must(g, 'sleep');
  must(g, 'clock.advance', { minutes: 120 });
  must(g, 'clock.advance', { minutes: 65 });
  const tradeItem = g.ask('neighbor.wants', 'zhou').items[0];
  g = stocked(g, { [tradeItem]: 1 });
  must(g, 'pack.put', { item: tradeItem, n: 1, at: HOME });
  const saved = structuredClone(g.save());
  const w = saved.state.world;
  const day = w.clock.day;
  w.scenes.live = scene ? [{ id: 'door.ferry', a: 'zhou', b: null, day, until: day }] : [];
  w.debts = {
    ...w.debts,
    seq: 1,
    debts: [
      {
        id: 1,
        lender: 'zhou',
        borrower: 'hero',
        n: 1,
        day: 1,
        due: due ? day : day + 4,
        why: null,
        state: 'open',
      },
    ],
  };
  g = createGame({ saved, debug: process.env.DAO_STRICT === '1' });
  const at = where(g, 'zhou');
  must(g, 'talk', { to: 'zhou', at });
  return { g, at, tradeItem };
}

const options = (g, at, walking = false) => g.ask('interaction.options', 'zhou', at, walking);

test('渡口三个选法整组置顶；买卖、还债及溢出约茶保留原命令', () => {
  const { g, at, tradeItem } = sample();
  const before = g.save();
  const rows = options(g, at);
  assert.deepEqual(g.save(), before);
  assert.equal(top(rows).length, MENU.limit);
  assert.deepEqual(top(rows), [SCENE_GROUP, MENU.more, '聊聊', '递东西']);
  const scene = rows.filter(row => row.command === 'scene.choose');
  assert.deepEqual(
    scene.map(row => row.input.pick),
    ['lift', 'call', 'away'],
  );
  const original = g.ask('scene.options', 'zhou', at);
  assert.deepEqual(
    scene.map(({ category, rank, ...row }) => row),
    original,
  );
  assert.deepEqual(rows.slice(0, 3), scene);

  const invite = rows.find(row => row.command === 'invite');
  assert.deepEqual(
    [invite.group, invite.label, invite.input],
    [MENU.more, '约明天午前茶摊坐坐', { to: 'zhou' }],
  );
  const debt = rows.find(row => row.input?.kind === 'repay');
  const repay = g.ask('debts.options', 'zhou').find(row => row.command === 'debt.do');
  assert.equal(debt.rank, MENU.situation.dueDebt);
  assert.deepEqual(
    [debt.group, debt.label, debt.command, debt.input],
    [MENU.more, MENU.mergedLabel(LEDGER_GROUP, repay.label), repay.command, repay.input],
  );

  const trade = rows.filter(row => row.command?.startsWith('neighbor.'));
  assert.ok(trade.length, '有实物可买卖');
  assert.equal(rows.find(row => row.key.startsWith('wants.')).group, MENU.more);
  assert.match(rows.find(row => row.key.startsWith('wants.')).label, /^买卖：/);
  for (const row of trade) {
    assert.equal(row.group, MENU.more);
    assert.match(row.label, /^买卖：/);
    assert.deepEqual(row.input, { to: 'zhou', item: tradeItem });
  }
  const commands = ['scene.choose', 'invite', 'gift', 'talk'];
  const clickable = rows.filter(row => commands.includes(row.command) || row === debt);
  for (const row of [...clickable, ...trade]) {
    assert.ok(row.input, row.key);
    const copy = createGame({ saved: before, debug: process.env.DAO_STRICT === '1' });
    assert.ok(must(copy, row.command, { ...row.input, at }).includes(row.result), row.key);
  }
});

test('到期才抬高还债优先级，随后是招呼或聊聊、送礼、约见', () => {
  const { g, at } = sample({ scene: false });
  const rows = options(g, at);
  const debt = rows.find(row => row.input?.kind === 'repay');
  assert.equal(top(rows)[0], LEDGER_GROUP);
  assert.equal(debt.group, LEDGER_GROUP);
  assert.equal(debt.rank, MENU.situation.dueDebt);
  const later = sample({ scene: false, due: false });
  assert.equal(
    options(later.g, later.at).find(row => row.input?.kind === 'repay').rank,
    MENU.situation.regular,
  );
  const daily = options(g, at, true);
  assert.deepEqual([...new Set(daily.map(row => row.category))], ['chat', 'gift', 'meet']);
  assert.deepEqual(top(daily), ['聊聊', '递东西', 'invite.zhou']);
  assert.deepEqual(top(rows), [LEDGER_GROUP, MENU.more, '聊聊', '递东西']);
  assert.ok(top(rows).length <= MENU.limit);
});

test('当天午前可赴约时，它是情境置顶而不是普通约见', () => {
  const { g, at } = sample({ scene: false });
  must(g, 'invite', { to: 'zhou', at });
  must(g, 'sleep');
  must(g, 'clock.advance', { minutes: 120 });
  must(g, 'clock.advance', { minutes: 65 });
  const seat = where(g, 'zhou');
  const [first] = options(g, seat);
  assert.equal(first.command, 'visit.meet');
  assert.equal(first.category, 'situation');
  assert.equal(first.rank, MENU.situation.appointment);
  assert.equal(first.group, undefined);
  assert.ok(must(g, first.command, { ...first.input, at: seat }).includes(first.result));
});

test('特殊看畦组保留原入口和地块坐标，不混进还有', () => {
  const g = newGame();
  settle(g);
  plant(g, FIELD);
  const at = where(g, 'shi');
  const rows = g.ask('interaction.options', 'shi', at);
  const plot = rows.find(row => row.plot?.x === FIELD.x && row.plot.y === FIELD.y);
  assert.equal(plot.category, 'other');
  assert.equal(plot.group, '请他看一畦');
  assert.deepEqual(plot.plot, { x: FIELD.x, y: FIELD.y });
  assert.ok(top(rows).length <= MENU.limit);
});

test('阿满第二天点开接话：当天要的东西收在「还有」里，点开说得出来', () => {
  const g = newGame(1);
  must(g, 'origin.settle', FIRST_SHEET);
  must(g, 'sleep');
  const at = where(g, 'aman');
  const before = g.save();
  const rows = g.ask('interaction.options', 'aman', at);
  assert.deepEqual(g.save(), before);
  assert.ok(top(rows).includes(MENU.more));
  const wantsRow = rows.find(row => row.key.startsWith('wants.'));
  assert.ok(wantsRow, '阿满有问当天需求的入口');
  assert.equal(wantsRow.group, MENU.more);
  assert.match(wantsRow.label, /^买卖：/);
  assert.equal(wantsRow.command, undefined);
  const wants = g.ask('neighbor.wants', 'aman');
  assert.ok(wants.items.length > 0);
  for (const id of wants.items) assert.ok(wantsRow.line.includes(ITEMS[id].name));
});
