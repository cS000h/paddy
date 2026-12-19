import { FEASTS } from '../../src/content/almanac.js';
import { dateOf } from '../../src/content/calendar.js';
import { AROMA_RUMOR } from '../../src/content/aroma.js';
import { ON_MAP } from '../../src/content/people.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { RUMOR_NOTE_TITLE } from '../../src/content/voice/rules.js';
import { createGame } from '../../src/port/game.js';
import { createSim, PLUGINS, SAVE_VERSION } from '../../src/sim/index.js';
import { TEA_FEAST_SEATS } from '../../src/content/maps/village.js';
import { bestFire, dine, must, near, newGame, stocked, STOVE } from '../helpers.js';

const sleepTo = (g, day) => {
  while (g.ask('clock').day < day) must(g, 'sleep');
};

const originalGenres = new Set(['rumorHeadline', 'rumorEcho', 'chronicleLine']);
const feastGenres = new Set(['banter', 'greet', 'passer']);

function originalRequests(game) {
  const requests = game.ask('narrate.requests');
  const { season, dayOfSeason } = dateOf(game.ask('clock').day);
  const feast = FEASTS.qiushe;
  const festive = season === feast.season && [feast.day - 1, feast.day].includes(dayOfSeason);
  assert.ok(requests.every(row => originalGenres.has(row.genre) || feastGenres.has(row.genre)));
  if (!festive) assert.equal(requests.filter(row => feastGenres.has(row.genre)).length, 0);
  return requests.filter(row => originalGenres.has(row.genre));
}

test('过夜保存结构化村志，按需重建兜底与批量请求', () => {
  const g = newGame(42);
  sleepTo(g, 36);
  must(g, 'paddy.reap', { x: 29, y: 19, at: { x: 29, y: 18, dir: 'down' } });
  must(g, 'sleep');
  const book = g.ask('narrate.book');
  assert.equal(book.length, 36);
  assert.deepEqual(g.ask('narrate.book', 28), book.slice(0, 28));
  assert.deepEqual(g.ask('narrate.book', 0), []);
  assert.deepEqual(g.ask('narrate.book', 100), book);
  assert.equal(book[0].facts[0].act, 'reap');
  assert.ok(book[0].mine);
  for (const item of originalRequests(g)) {
    assert.deepEqual(g.ask('narrate.check', item, item.fallback), { ok: true });
    assert.equal(g.ask('narrate.check', item, '12').ok, false);
  }
  const saved = g.save();
  assert.equal(saved.version, SAVE_VERSION);
  assert.equal(JSON.stringify(saved.state.world.narrate).includes('fallback'), false);
  const resumed = createGame({ saved });
  assert.deepEqual(resumed.ask('narrate.book'), book);
  assert.deepEqual(resumed.ask('narrate.requests'), g.ask('narrate.requests'));
});

test('过客的规则来历和模型来历都不进说书或村民接话素材', () => {
  const plain = newGame(6);
  sleepTo(plain, 37);
  const snapshot = plain.save();
  const slot = snapshot.state.world.visitors.slots.find(s => s.day === 38);
  assert.ok(slot);
  const ai = createGame({ saved: snapshot, debug: process.env.DAO_STRICT === '1' });
  const proposed = '我借了一程山风。';
  must(ai, 'visitor.describe', { slot: slot.id, about: proposed });
  const excerpts = g => {
    const saved = g.save();
    const sim = createSim({ state: saved.state });
    const w = saved.state.world;
    const requests = g.ask('narrate.requests');
    const news = ON_MAP.map(to =>
      sim.compute.run('talk.news', { w, to }, { value: '', parts: [], shared: false }),
    );
    assert.ok(requests.length > 0);
    assert.ok(news.some(row => row.value));
    return { requests, news };
  };
  must(plain, 'sleep');
  must(ai, 'sleep');
  const fallback = slot.fallback.about;
  assert.ok(fallback && fallback !== proposed);
  const profile = g => g.ask('visitors').active.find(v => v.id === slot.fallback.id);
  assert.equal(profile(plain)?.about, fallback);
  assert.equal(profile(ai)?.about, proposed);
  assert.equal(profile(ai)?.aboutAi, true);
  const original = excerpts(plain);
  const revised = excerpts(ai);
  assert.deepEqual(revised, original);
  const all = JSON.stringify([original, revised]);
  assert.ok(!all.includes(fallback) && !all.includes(proposed));
});

test('锁定四十天批量请求，秋社次日纳入缺席风闻', () => {
  const game = newGame(6);
  const requests = [];
  for (let day = 1; day <= 40; day++) {
    const items = originalRequests(game);
    requests.push(items);
    for (const item of items)
      assert.deepEqual(game.ask('narrate.check', item, item.fallback), { ok: true });
    if (day === 36) must(game, 'paddy.reap', { x: 29, y: 19, at: { x: 29, y: 18, dir: 'down' } });
    must(game, 'sleep');
  }
  // #235 过客参与村中日常，见闻的条目和次序有变，批量请求随之更新。
  // #255 盼头成败（含过半未达两成放手）进见闻并调平分值，40 天批量请求随之更新。
  const digest = createHash('sha256').update(JSON.stringify(requests)).digest('hex');
  assert.equal(digest, 'fb1993da516e7e1d03c99469d86bb3a54e6806ba0f527afe920104e4c756f6ce');
});

test('插件启动时拒绝重复登记叙事来源', () => {
  const duplicate = {
    id: 'test.duplicateVoiceSource',
    requires: ['voices'],
    install({ services: { voices } }) {
      voices.provide('book', { requests: () => [], find: () => null });
    },
  };
  assert.throws(
    () => createSim({ plugins: [...PLUGINS, duplicate] }),
    /Duplicate voice source: book/,
  );
});

test('秋社带菜入席和未赴宴分别沿用实际见闻', () => {
  const absent = newGame(42);
  sleepTo(absent, 39);
  const morning = absent.ask('narrate.morning');
  assert.equal(morning.headline.facts[0].act, 'feastMissed');
  assert.equal(absent.ask('notes', 39).filter(note => note.title === '秋社').length, 0);
  assert.ok(
    absent
      .ask('notes', 39)
      .filter(note => note.title === RUMOR_NOTE_TITLE)
      .some(note => note.text.includes(morning.headline.fallback)),
  );
  const missed = absent.ask('narrate.book')[0];
  assert.equal(missed.facts[0].act, 'feastMissed');
  assert.equal(missed.fallback, '我没去秋社');

  let guest = newGame(42);
  sleepTo(guest, 38);
  guest = stocked(guest, { newRice: 6, pork: 6, ginger: 6, wood: 12 });
  const at = TEA_FEAST_SEATS[0];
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
      .some(note => note.title === RUMOR_NOTE_TITLE && note.text.includes(served.fallback)),
  );
});

test('v55 存档升级时村志留空，下一次过夜接着记录', () => {
  const saved = JSON.parse(
    readFileSync(new URL('../fixtures/save-v55.json', import.meta.url), 'utf8'),
  );
  const game = createGame({ saved, debug: process.env.DAO_STRICT === '1' });
  assert.equal(game.save().version, SAVE_VERSION);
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
  sleepTo(a, savedLine.day + 31);
  const checkLine = candidate => a.ask('narrate.check', candidate, savedLine.fallback);
  assert.deepEqual(checkLine(savedLine), { ok: true });
  const stale = { ok: false, reason: 'stale' };
  assert.deepEqual(checkLine({ ...savedLine, facts: [] }), stale);
  assert.deepEqual(checkLine({ ...savedLine, allowed: [...savedLine.allowed, '小乔'] }), stale);
  assert.deepEqual(checkLine({ ...savedLine, key: 'dish.1.1' }), stale);
  assert.deepEqual(checkLine({ ...savedLine, key: 'book.1.9007199254740991' }), stale);
  assert.deepEqual(checkLine({ ...savedLine, key: savedLine.key + '.0' }), stale);
});

test('出锅叙事经端口重建，校验与别名展示不会写进存档或出锅事实', () => {
  const game = stocked(newGame(42), { ginger: 3, wood: 3 });
  const input = { items: ['ginger'], method: 'roast', at: STOVE };
  const out = game.dispatch('cook', input);
  assert.equal(out.ok, true, out.reason);
  const cooked = out.facts.find(event => event.type === 'meal.cooked').data;
  const { critique, thought, alias } = game.ask('stove.talk', cooked.ids[0]);
  assert.ok(critique);
  assert.ok(thought);
  assert.ok(alias);
  const save = game.save();
  for (const item of [critique, thought, alias]) {
    assert.equal(Object.keys(item).length, 7);
    assert.equal(item.allowed.length <= 16, true);
    assert.equal(
      game.ask('narrate.requests').some(row => row.key === item.key),
      false,
    );
  }
  assert.deepEqual(game.ask('narrate.check', critique, critique.fallback), { ok: true });
  assert.deepEqual(game.ask('narrate.check', alias, '暖姜盏'), { ok: true });
  assert.deepEqual(game.save(), save);
  assert.equal(JSON.stringify([save, input, cooked]).includes('暖姜盏'), false);
  assert.equal(
    game.ask('narrate.check', { ...critique, key: 'dish.99.1.critique' }, critique.fallback).reason,
    'stale',
  );
  assert.equal(save.version, SAVE_VERSION);
  dine(game, cooked.ids);
  assert.equal(game.ask('narrate.check', critique, critique.fallback).reason, 'stale');
});

const listen = game => {
  must(game, 'travel.to', { to: 'tea' });
  const result = game.dispatch('tea.do', { kind: 'listen', at: near('tea', 'tea') });
  assert.ok(result.ok, result.reason);
  return result.facts.find(f => f.type === 'tea.done').data;
};

test('中秋过后保留节令茶话，没有说书标记', () => {
  const game = newGame(42);
  sleepTo(game, 36);
  const { last } = game.save().state.world.almanac;
  assert.equal(last.id, 'zhongqiu');
  const tea = listen(game);
  assert.ok(tea.line.includes(FEASTS.zhongqiu.rumor[last.good ? 0 : 1]));
  assert.equal(Object.hasOwn(tea, 'voice'), false);
});

test('普通日子的灶香回响盖过说书句时不挂说书标记', () => {
  const game = newGame(42);
  sleepTo(game, 36);
  must(game, 'paddy.reap', { x: 29, y: 19, at: { x: 29, y: 18, dir: 'down' } });
  must(game, 'sleep');
  const { tea: tells, headline } = game.ask('narrate.morning');
  assert.ok(tells && headline);
  const saved = structuredClone(game.save());
  saved.state.world.aroma.echo = {
    day: 36,
    how: 'share',
    who: [],
    got: [],
    back: [],
    rumor: 'good',
  };
  const tea = listen(createGame({ saved, debug: process.env.DAO_STRICT === '1' }));
  assert.ok(tea.line.includes(AROMA_RUMOR.good));
  assert.equal(Object.hasOwn(tea, 'voice'), false);
  assert.ok(!tea.line.includes(headline.fallback));
});
