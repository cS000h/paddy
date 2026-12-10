import assert from 'node:assert/strict';
import test from 'node:test';
import { createGame } from '../../src/port/game.js';
import { createSim, PLUGINS } from '../../src/sim/index.js';
import { profileOf, scoreOf } from '../../src/sim/deeds.js';
import { planVisitors, lockVisitors } from '../../src/sim/visitor-profile.js';
import { must } from '../helpers.js';

const visitors = g => g.save().state.world.visitors;
const proposal = { tempers: ['diligent', 'honest', 'brave'], about: '带了一路山风。' };
function withSlots() {
  const g = createGame({ seed: 5, debug: true });
  must(g, 'sleep');
  must(g, 'sleep');
  assert.equal(visitors(g).slots.length, 2);
  return g;
}
function refuse(g, input) {
  const before = g.save();
  const out = g.dispatch('visitor.describe', input);
  assert.equal(out.ok, false);
  assert.ok(!out.fault, JSON.stringify(out));
  assert.deepEqual(g.save(), before);
}

test('林先生保留旧性情，人物档案能算流动人的分、心烦由过客切片保存', () => {
  const probe = {
    id: 'test.visitorProfile',
    requires: ['persona', 'queries', 'commands'],
    install({ services: { persona, queries, commands } }) {
      queries.define('test.visitorProfile', (w, id) => persona.get(w, id));
      commands.register('test.visitorVex', ({ draft, input }) => {
        persona.vex(draft.world, input.id, input.delta);
      });
    },
  };
  const sim = createSim({ plugins: [...PLUGINS, probe], debug: true });
  const snapshot = () => sim.dispatcher.snapshot();
  const lin = snapshot().world.visitors.active[0];
  assert.equal(lin.id, 'v_1');
  assert.equal(lin.no, 8);
  assert.equal(snapshot().world.visitors.nextNo, 9);
  assert.equal(lin.stress, 0);
  assert.ok(lin.about && !lin.aboutAi);
  assert.deepEqual(lin.tempers, ['generous', 'calm', 'content']);
  const dossier = () => sim.queries.run('test.visitorProfile', snapshot().world, lin.id);
  const p = profileOf(dossier(), 'visitor');
  assert.equal(p.kind, 'visitor');
  assert.deepEqual(p.tempers, lin.tempers);
  assert.ok(Number.isFinite(scoreOf({ base: 2, at: {}, tags: [] }, p, { roll: 0.5 }, 0)));
  const vex = delta =>
    sim.dispatcher.dispatch({
      type: 'test.visitorVex',
      revision: snapshot().revision,
      id: lin.id,
      delta,
    });
  assert.ok(vex(39).ok);
  assert.equal(dossier().stress, 39);
  assert.ok(vex(75).ok);
  assert.equal(dossier().stress, 100);
  assert.ok(vex(-120).ok);
  assert.equal(dossier().stress, 0);
});

test('提前写入与不接模型的兜底都可复现，睡觉不重抽，锁定后拒绝', () => {
  const g = withSlots();
  const [s, other] = visitors(g).slots;
  must(g, 'visitor.describe', { slot: s.id, ...proposal });
  const plain = withSlots();
  const replay = createGame({ saved: structuredClone(plain.save()), debug: true });
  const before = structuredClone(g.save().state.world);
  planVisitors(before, s.day, { random: () => assert.fail('已有槽位不应重抽') });
  assert.deepEqual(before, g.save().state.world);
  must(g, 'sleep');
  must(plain, 'sleep');
  must(replay, 'sleep');
  assert.deepEqual(plain.save(), replay.save());
  const { returning: _r, ...fallback } = s.fallback;
  const find = (game, id) => visitors(game).active.find(v => v.id === id);
  assert.deepEqual(find(plain, fallback.id), fallback);
  assert.deepEqual(find(g, fallback.id), { ...fallback, ...proposal, aboutAi: true });
  assert.deepEqual(find(g, other.fallback.id), find(plain, other.fallback.id));
  assert.ok(visitors(g).slots.every(q => q.day > s.day));
  assert.equal(g.save().state.world.meta.seed, plain.save().state.world.meta.seed);
  assert.equal(visitors(g).nextNo, before.visitors.nextNo);
  refuse(g, { slot: s.id, ...proposal });
});

test('档案命令整条拒绝非明日、已锁、越界性情、名字地名与非法来历', () => {
  const g = withSlots();
  const [s] = visitors(g).slots;
  for (const patch of [
    { tempers: ['mystery', 'sly', 'shy'] },
    { tempers: ['lazy', 'diligent', 'shy'] },
    { tempers: ['calm', 'calm', 'shy'] },
    { tempers: ['calm', 'shy'] },
    { about: '雨'.repeat(25) },
    { about: '桂嫂叫我来的。' },
    { about: '我路过樟树茶摊。' },
    { about: '来自外村123。' },
    { role: 'healer' },
  ])
    refuse(g, { slot: s.id, about: '且歇一歇。', ...patch });
  for (const edit of [
    q => {
      q.day++;
    },
    q => {
      q.locked = true;
    },
  ]) {
    const save = structuredClone(g.save());
    const [q] = save.state.world.visitors.slots;
    edit(q);
    q.id = q.day + ':' + q.fallback.id;
    refuse(createGame({ saved: save }), { slot: q.id, about: '沿路看春色。' });
  }
  const save = structuredClone(g.save());
  const [q] = save.state.world.visitors.slots;
  q.day -= 1;
  q.id = q.day + ':' + q.fallback.id;
  const expired = createGame({ saved: save });
  must(expired, 'sleep');
  assert.ok(!visitors(expired).slots.some(x => x.id === q.id));
  assert.ok(!visitors(expired).active.some(x => x.id === q.fallback.id));
});

test('熟客回访保留旧性情和编号，不把上次来历带回，不能再写性情', () => {
  const save = structuredClone(withSlots().save());
  const v = save.state.world.visitors;
  const [s] = v.slots;
  const { id, name, role, look, traits, tempers, no } = s.fallback;
  v.book.push({ id, name, role, look, traits, tempers, no, rel: 2, visits: 1 });
  s.fallback.returning = true;
  s.fallback.rel = 2;
  const g = createGame({ saved: save });
  refuse(g, { slot: s.id, tempers: proposal.tempers, about: proposal.about });
  must(g, 'sleep');
  const back = visitors(g).active.find(x => x.id === id);
  assert.deepEqual(back.tempers, tempers);
  assert.equal(back.no, no);
  assert.equal(back.look, v.book[0].look);
  assert.equal(back.about, s.fallback.about);
  assert.equal(back.aboutAi, false);
  assert.equal(visitors(g).book[0].visits, 2);
  const later = structuredClone(g.save().state.world);
  lockVisitors(later, back.until + 1);
  assert.ok(!later.visitors.active.some(x => x.id === id));
  assert.ok(!Object.hasOwn(later.visitors.book[0], 'about'));
});
