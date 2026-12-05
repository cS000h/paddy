import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createGame } from '../../src/port/game.js';
import { BANQUET } from '../../src/content/banquet.js';
import { bestFire, must, newGame, stocked, STOVE } from '../helpers.js';

const sleepTo = (g, day) => {
  while (g.ask('clock').day < day) must(g, 'sleep');
};

test('过夜保存结构化村志，按需重建兜底与批量请求', () => {
  const g = newGame(42);
  sleepTo(g, 36);
  must(g, 'paddy.reap', { x: 29, y: 19, at: { x: 29, y: 18, dir: 'down' } });
  must(g, 'sleep');
  const book = g.ask('narrate.book');
  assert.equal(book.length, 36);
  assert.equal(book[0].facts[0].act, 'reap');
  assert.ok(book[0].mine);
  for (const item of g.ask('narrate.requests')) {
    assert.deepEqual(g.ask('narrate.check', item, item.fallback), { ok: true });
    assert.equal(g.ask('narrate.check', item, '12').ok, false);
  }
  const saved = g.save();
  assert.equal(saved.version, 56);
  assert.equal(JSON.stringify(saved.state.world.narrate).includes('fallback'), false);
  const resumed = createGame({ saved });
  assert.deepEqual(resumed.ask('narrate.book'), book);
  assert.deepEqual(resumed.ask('narrate.requests'), g.ask('narrate.requests'));
});

test('秋社带菜入席和未赴宴分别沿用实际见闻', () => {
  const absent = newGame(42);
  sleepTo(absent, 39);
  const morning = absent.ask('narrate.morning');
  assert.ok([morning.headline, morning.echo].every(item => item?.facts[0].act !== 'feastMissed'));
  assert.equal(absent.ask('notes', 39).filter(note => note.title === '秋社').length, 1);
  assert.ok(
    absent
      .ask('notes', 39)
      .filter(note => note.title === '村口风闻')
      .every(note => !/没去秋社|少了你一席/.test(note.text)),
  );
  const missed = absent.ask('narrate.book')[0];
  assert.equal(missed.facts[0].act, 'feastMissed');
  assert.equal(missed.fallback, '我没去秋社');

  let guest = newGame(42);
  sleepTo(guest, 38);
  guest = stocked(guest, { newRice: 6, pork: 6, ginger: 6, wood: 12 });
  const at = { x: BANQUET.firstX, y: BANQUET.row - 1 };
  const recipe = { items: ['newRice', 'pork', 'ginger'], method: 'stew', servings: 3 };
  must(guest, 'cook', { ...recipe, log: bestFire(guest, recipe), at: STOVE });
  const dish = guest.ask('kitchen', STOVE).dishes.at(-1);
  if (dish.pot) must(guest, 'pot.carry', { pot: dish.pot, at: STOVE });
  else must(guest, 'dish.carry', { id: dish.id, at: STOVE });
  must(guest, 'travel.to', { to: 'tea' });
  while (guest.ask('clock').minute < 720) must(guest, 'clock.advance', { minutes: 120 });
  must(guest, 'feast.put', { id: dish.id, at });
  must(guest, 'feast.sit', { at });
  must(guest, 'sleep');
  const served = guest.ask('narrate.morning').headline;
  assert.match(served.facts[0].act, /feastDish|feastTasted/);
  assert.match(served.facts[0].thing, /社饭/);
  assert.ok(served.allowed.includes(served.facts[0].thing));
  assert.match(
    served.fallback,
    new RegExp(served.facts[0].recipient === '我' ? '我' : served.facts[0].recipient),
  );
  const book = guest.ask('narrate.book')[0];
  assert.match(book.facts[0].act, /feastDish|feastTasted/);
  assert.match(book.fallback, /^我带的/);
  assert.ok(
    guest
      .ask('notes', 39)
      .some(note => note.title === '村口风闻' && note.text.includes(served.fallback)),
  );
});

test('v55 存档升级时村志留空，下一次过夜接着记录', () => {
  const saved = JSON.parse(
    readFileSync(new URL('../fixtures/save-v55.json', import.meta.url), 'utf8'),
  );
  const game = createGame({ saved, debug: true });
  assert.equal(game.save().version, 56);
  assert.deepEqual(game.ask('narrate.book'), []);
  must(game, 'sleep');
  assert.equal(game.ask('narrate.book').length, 1);
});

test('同一种子分岔后拒收原分支的候选，许可篡改也会判为过期', () => {
  const a = newGame(42);
  sleepTo(a, 36);
  const b = createGame({ saved: a.save() });
  must(a, 'paddy.reap', { x: 29, y: 19, at: { x: 29, y: 18, dir: 'down' } });
  must(a, 'sleep');
  must(b, 'sleep');

  const item = a.ask('narrate.requests').find(x => x.facts[0].act === 'reap');
  assert.ok(item);
  const check = (game, candidate) => game.ask('narrate.check', candidate, item.fallback);
  assert.deepEqual(check(a, item), { ok: true });
  assert.deepEqual(check(b, item), { ok: false, reason: 'stale' });
  assert.deepEqual(check(a, { ...item, allowed: [...item.allowed, '小乔'] }), {
    ok: false,
    reason: 'stale',
  });
  assert.deepEqual(check(a, item.key), { ok: false, reason: 'invalid_item' });

  const savedLine = a.ask('narrate.book')[0];
  must(a, 'sleep');
  assert.deepEqual(a.ask('narrate.check', savedLine, savedLine.fallback), { ok: true });
});
