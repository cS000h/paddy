import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../../src/port/game.js';
import { HOPE_KINDS } from '../../src/content/hopes-kinds.js';
import { newGame, must, settle, wait } from '../helpers.js';

const D = 38;
function edit(g, fn) {
  const save = structuredClone(g.save());
  fn(save.state.world);
  return createGame({ saved: save, debug: true });
}

function sample(seed, kind = 'fame', n = 50, playerN = 0, day = D - 4) {
  const g = newGame(seed);
  settle(g);
  return edit(g, w => {
    w.clock.day = day;
    w.persona.hero.tempers = ['honest', 'gregarious', 'generous'];
    const p = w.hopes.gui;
    const params = kind === 'fame' ? { thing: 'pickle' } : { feast: 'qiushe' };
    Object.assign(p, {
      state: 'saving',
      kind,
      n,
      playerN,
      round: 2,
      since: D - 12,
      params: { ...params, day: D, place: 'tea' },
    });
  });
}

const choices = (g, who = 'gui') => g.ask('scene.options', who);
const exists = (g, id, who = 'gui') => g.ask('scenes').find(s => s.id === id && s.a === who);
const hope = (g, who = 'gui') => g.save().state.world.hopes[who];
const sleepTo = (g, day) => {
  while (g.ask('clock').day < day) must(g, 'sleep');
};

function meet(g, who = 'gui') {
  const p = g.ask('residents').find(x => x.id === who);
  return edit(g, w => Object.assign(w.people.hero, { map: p.map, x: p.x, y: p.y + 1, dir: 'up' }));
}

test('名声和张罗各在前三天备办、前一天预告并在揭晓时现身', () => {
  for (const kind of ['fame', 'feastPrep']) {
    const prep = 'hope.' + kind + '.prep',
      day = 'hope.' + kind + '.day';
    const g = sample(12, kind);
    assert.equal(exists(g, prep), undefined);
    const original = g.save().version;
    const dawn = must(g, 'sleep');
    assert.ok(dawn.includes('scene.opened'));
    assert.equal(g.ask('clock').day, D - 3);
    assert.ok(exists(g, prep)?.now);
    assert.equal(exists(g, day), undefined);
    assert.ok(choices(g).some(o => o.input.id === prep && o.input.pick === 'work'));
    sleepTo(g, D - 1);
    assert.ok(g.ask('notes', D - 1).some(n => n.title === '桂嫂明日亮相'));
    must(g, 'sleep');
    assert.equal(hope(g).state, 'saving');
    assert.equal(exists(g, prep), undefined);
    assert.equal(exists(g, day).place, 'tea');
    wait(g, 8 * 60);
    assert.ok(exists(g, day).now);
    assert.equal(g.ask('residents').find(x => x.id === 'gui').place, 'tea');
    const read = edit(g, () => {});
    assert.deepEqual(choices(read), choices(g));
    assert.equal(read.save().version, original);
  }
});

function reveal(seed, help, playerN = 0) {
  let g = sample(seed, 'fame', HOPE_KINDS.fame.need - 10, playerN, D - 1);
  must(g, 'sleep');
  wait(g, 8 * 60);
  g = meet(g);
  let chose = null;
  if (help) {
    const call = choices(g).find(e => e.input.id === 'hope.fame.day' && e.input.pick === 'call');
    assert.ok(call, '揭晓场上可以吆喝');
    const out = g.dispatch(call.command, call.input);
    assert.ok(out.ok, out.reason);
    chose = out.facts.find(f => f.type === 'scene.chosen').data;
    assert.ok(!out.facts.some(f => f.type === 'hope.done'));
    assert.equal(
      g.ask('scenes').some(s => s.id === 'hope.fame.day' && s.a === 'gui'),
      false,
    );
  }
  assert.equal(hope(g).state, 'saving');
  const slept = must(g, 'sleep');
  return { chose, slept, h: hope(g), save: g.save() };
}

test('吆喝能补上临门一脚，结果直到睡下才出，同种子同命令可复现', () => {
  const first = reveal(1, true);
  assert.equal(first.chose.ok, true);
  assert.ok(first.slept.includes('hope.done'));
  assert.equal(first.h.at, D);
  assert.equal(first.h.state, 'done');
  assert.equal(first.save.state.world.witness.list.findLast(x => x.act === 'hopeDone').day, D);
  assert.equal(reveal(1, false).h.state, 'failed');
  assert.deepEqual(reveal(1, true), first);
  const cap = Math.floor(HOPE_KINDS.fame.need / 2);
  const missed = reveal(1, true, cap - 1);
  assert.equal(missed.chose.ok, true);
  assert.equal(missed.h.playerN, cap);
  assert.equal(missed.h.state, 'failed');
});

test('同模板的两人各自接手；礼物消耗与用途一致，旧档过日立即按未成收尾', () => {
  let g = edit(sample(17), w => {
    w.hopes.qiao = { ...w.hopes.gui, params: { ...w.hopes.gui.params, thing: 'calligraphy' } };
    w.packs.hero.items = { oldCoin: 2 };
  });
  must(g, 'sleep');
  const prep = 'hope.fame.prep';
  assert.ok(exists(g, prep, 'gui') && exists(g, prep, 'qiao'));
  g = meet(g, 'qiao');
  const coin = choices(g, 'qiao').find(e => e.input.pick === 'give.oldCoin');
  assert.match(coin.label, /压纸角/);
  const seen = hope(g, 'gui').n;
  const before = hope(g, 'qiao').n;
  must(g, coin.command, coin.input);
  assert.equal(hope(g, 'gui').n, seen);
  assert.ok(hope(g, 'qiao').n > before);
  assert.ok(exists(g, prep, 'gui'));
  assert.equal(exists(g, prep, 'qiao'), undefined);
  assert.equal(g.save().state.world.packs.hero.items.oldCoin || 0, 0);
  assert.equal(g.save().state.world.scenes.done[prep], undefined);

  const past = sample(3, 'fame', HOPE_KINDS.fame.need, 0, D + 1);
  must(past, 'sleep');
  assert.equal(hope(past).state, 'failed');
});

test('四桩都在进行时不提前补位，揭晓收工空出的名额按同一天续起', () => {
  const g = edit(sample(4, 'fame', HOPE_KINDS.fame.need, 0, D - 1), w => {
    for (const id of ['shi', 'aman', 'zhou']) {
      Object.assign(w.hopes[id], { state: 'saving', round: 1, since: D - 1, n: 20 });
    }
    Object.assign(w.hopes.qiao, { state: 'done', round: 1, at: D - 1 });
  });
  const active = () => g.ask('hopes').filter(h => h.state === 'saving').length;
  must(g, 'sleep'); // 进第 D 日，桂嫂还没揭晓，也还没给云姑腾位。
  assert.equal(active(), 4);
  assert.equal(hope(g, 'yun').state, 'idle');
  const out = must(g, 'sleep'); // 第 D 日收工结案，跟着补位。
  assert.equal(out.filter(f => f === 'hope.started').length, 1);
  assert.ok(out.includes('hope.done'));
  assert.equal(hope(g, 'yun').state, 'saving');
  assert.equal(hope(g, 'yun').since, D);
  assert.equal(active(), 4);
});

test('端午两位不常去渡口的主持人能落到已有站位，走过去仍能捧场', () => {
  const duanwu = 21;
  let g = edit(sample(1, 'feastPrep', 58, 0, duanwu - 1), w => {
    for (const id of ['aman', 'yun']) {
      w.hopes[id] = {
        ...w.hopes.gui,
        since: duanwu - 10,
        params: { feast: 'duanwu', day: duanwu, place: 'river' },
      };
    }
    w.hopes.gui.state = 'failed';
    w.hopes.gui.at = duanwu - 1;
  });
  must(g, 'sleep');
  wait(g, 6 * 60);
  const r = g.ask('residents').filter(p => ['aman', 'yun'].includes(p.id));
  assert.equal(r.length, 2);
  assert.ok(r.every(p => p.map === 'river' && Number.isInteger(p.x) && Number.isInteger(p.y)));
  assert.notDeepEqual([r[0].x, r[0].y], [r[1].x, r[1].y]);
  g = meet(g, 'aman');
  const watch = choices(g, 'aman').find(o => o.input.pick === 'watch');
  assert.equal(watch.input.id, 'hope.feastPrep.day');
  must(g, watch.command, watch.input);
});

test('收工见闻按揭晓日而非前一日的天气推在场人', () => {
  for (const [previous, today, qiaoSees] of [
    ['drizzle', 'sunny', false],
    ['sunny', 'drizzle', true],
  ]) {
    const day = 30;
    const g = edit(sample(9, 'fame', HOPE_KINDS.fame.need, 0, day), w => {
      w.clock.minute = 14 * 60;
      w.hopes.gui.params = { thing: 'pickle', day, place: 'market' };
      Object.assign(w.weather, { today, now: today, history: [previous, today] });
    });
    must(g, 'sleep');
    const witness = g.save().state.world.witness.list.findLast(w => w.act === 'hopeDone');
    assert.equal(witness.day, day);
    // 晴午小乔在溪边，只有遇雨才留在铺子里。
    assert.equal(witness.knows.includes('qiao'), qiaoSees);
  }
});
