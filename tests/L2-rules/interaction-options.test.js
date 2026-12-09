import assert from 'node:assert/strict';
import test from 'node:test';
import { createGame } from '../../src/port/game.js';
import { RESIDENT_MENU as MENU } from '../../src/content/encounters.js';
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
  g = createGame({ saved, debug: true });
  const at = where(g, 'zhou');
  must(g, 'talk', { to: 'zhou', at });
  return { g, at };
}

const options = (g, at, walking = false) => g.ask('interaction.options', 'zhou', at, walking);

test('三种当场选择只直达一项，约茶溢出也进还有，每个命令仍能发出', () => {
  const { g, at } = sample();
  const before = g.save();
  const rows = options(g, at);
  assert.deepEqual(g.save(), before);
  assert.equal(top(rows).length, MENU.limit);
  assert.deepEqual(top(rows), ['scene.door.ferry.lift', MENU.more, '聊聊', '递东西']);
  assert.deepEqual(
    rows.filter(row => row.command === 'scene.choose').map(row => [row.key, row.group]),
    [
      ['scene.door.ferry.lift', undefined],
      ['scene.door.ferry.call', MENU.more],
      ['scene.door.ferry.away', MENU.more],
    ],
  );
  assert.equal(rows.find(row => row.command === 'invite')?.group, MENU.more);
  const debt = rows.find(row => row.input?.kind === 'repay');
  assert.equal(debt.rank, MENU.situation.dueDebt);
  const commands = ['scene.choose', 'invite', 'gift', 'talk'];
  const clickable = rows.filter(row => commands.includes(row.command) || row === debt);
  for (const row of clickable) {
    assert.ok(row.input, row.key);
    const copy = createGame({ saved: before, debug: true });
    assert.ok(must(copy, row.command, { ...row.input, at }).includes(row.result), row.key);
  }
});

test('到期才抬高还债优先级，随后是招呼或聊聊、送礼、约见', () => {
  const { g, at } = sample({ scene: false });
  const rows = options(g, at);
  const debt = rows.find(row => row.input?.kind === 'repay');
  assert.equal(rows[0], debt);
  assert.equal(debt.rank, MENU.situation.dueDebt);
  const later = sample({ scene: false, due: false });
  assert.equal(
    options(later.g, later.at).find(row => row.input?.kind === 'repay').rank,
    MENU.situation.regular,
  );
  const daily = options(g, at, true);
  assert.deepEqual([...new Set(daily.map(row => row.category))], ['chat', 'gift', 'meet']);
  assert.deepEqual(top(daily), ['聊聊', '递东西', 'invite.zhou']);
  assert.deepEqual(
    [...new Set(rows.map(row => row.category))],
    ['situation', 'chat', 'gift', 'meet'],
  );
  assert.ok(rows.every((row, i) => !i || rows[i - 1].rank <= row.rank));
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
