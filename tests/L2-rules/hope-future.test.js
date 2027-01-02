// L2-63 盼头提案（#254）：头一天挂次日的槽，模型只能往未锁槽补一句具体盼头；
// 锁前写入生效、锁后/错日/改词/多写字段都整条拒绝，不写就按模板兜底；锁定时接进盼头并清槽，模型句子只供显示。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createGame } from '../../src/port/game.js';
import { createSim, SAVE_VERSION } from '../../src/sim/index.js';
import { ON_MAP } from '../../src/content/people.js';
import { planHopeSlots } from '../../src/sim/hope-slots.js';
import { ledgerBody } from '../../src/panels/person.js';
import { must, refused } from '../helpers.js';

const STRICT = process.env.DAO_STRICT === '1';
const AI = '攒钱置办新农具，来年多收两担谷。';
const game = () => createGame({ seed: 42, debug: STRICT });

function withSlots() {
  const g = game();
  must(g, 'sleep');
  must(g, 'sleep');
  const s = g.save().state.world.hopeSlots.find(x => x.day === 4);
  assert.ok(s, '第 3 天该挂出第 4 天石伯的盼头槽');
  return { g, s };
}

function refuse(g, input) {
  const before = g.save();
  const why = refused(g, 'hope.describe', input);
  assert.deepEqual(g.save(), before);
  return why;
}

test('提前写入的模型盼头次日生效，不发命令走模板兜底，锁定后槽清干净并拒绝补写', () => {
  const { g, s } = withSlots();
  const { g: plain } = withSlots();
  const replay = createGame({ saved: structuredClone(plain.save()), debug: STRICT });
  must(g, 'hope.describe', { slot: s.id, want: AI });
  assert.deepEqual(g.save().state.world.hopeSlots.find(x => x.id === s.id).ai, { want: AI });
  const before = structuredClone(g.save().state.world);
  planHopeSlots(before, s.day, { persona: { get: () => assert.fail('已有槽位不应重算') } });
  assert.deepEqual(before, g.save().state.world);
  const startedG = [];
  const startedP = [];
  g.on('hope.started', f => startedG.push(f.data));
  plain.on('hope.started', f => startedP.push(f.data));
  must(g, 'sleep');
  must(plain, 'sleep');
  must(replay, 'sleep');
  assert.deepEqual(plain.save(), replay.save());
  const row = game => game.ask('hopes').find(x => x.who === s.fallback.who);
  assert.equal(row(g).want, AI);
  assert.equal(row(g).wantAi, true);
  assert.equal(row(plain).want, s.fallback.want);
  assert.equal(row(plain).wantAi, false);
  assert.equal(startedG[0].want, AI);
  assert.equal(startedP[0].want, s.fallback.want);
  assert.equal(startedG[0].brief, startedP[0].brief);
  assert.equal(startedG[0].line, startedP[0].line);
  assert.deepEqual(startedG[0].why, startedP[0].why);
  assert.equal(g.save().state.world.meta.seed, plain.save().state.world.meta.seed);
  assert.ok(!g.save().state.world.hopeSlots.some(x => x.day <= s.day));
  assert.equal(refuse(g, { slot: s.id, want: AI }), '这份盼头槽位已经不收补写');
});

test('无槽或已锁、错日、非明日、多写字段、超长、含村民名和牵涉旧嫌隙已变都整条拒绝', () => {
  const { g, s } = withSlots();
  assert.equal(refuse(g, {}), '没有这份明日盼头');
  assert.equal(refuse(g, { slot: 42, want: AI }), '没有这份明日盼头');
  assert.equal(refuse(g, { slot: '999:shi', want: AI }), '这份盼头槽位已经不收补写');
  for (const input of [
    { slot: s.id, want: '雨'.repeat(41) },
    { slot: s.id, want: '一' },
    { slot: s.id, want: '。' },
    { slot: s.id, want: '攒钱buy布' },
    { slot: s.id, want: '找石伯借钱去。' },
    { slot: s.id, want: AI, kind: 'gear' },
    { slot: s.id, want: AI, params: {} },
  ])
    assert.equal(refuse(g, input), '这份盼头写得不合规矩', JSON.stringify(input));
  // 已锁的槽不收补写
  let save = structuredClone(g.save());
  save.state.world.hopeSlots.find(x => x.id === s.id).locked = true;
  let locked = createGame({ saved: save, debug: STRICT });
  assert.equal(refuse(locked, { slot: s.id, want: AI }), '这份盼头槽位已经不收补写');
  // 日子不对的槽不收，清早清理也不启动旧槽
  save = structuredClone(g.save());
  let q = save.state.world.hopeSlots.find(x => x.id === s.id);
  q.day = save.state.world.clock.day;
  q.id = q.day + ':' + q.fallback.who;
  const expired = createGame({ saved: save, debug: STRICT });
  assert.equal(refuse(expired, { slot: q.id, want: AI }), '这份盼头槽位已经不收补写');
  must(expired, 'sleep');
  assert.ok(!expired.save().state.world.hopeSlots.some(x => x.id === q.id));
  // 旧嫌隙没了（或还没到冷却）时，即使槽还在、命令也不收
  save = structuredClone(g.save());
  q = save.state.world.hopeSlots.find(x => x.id === s.id);
  const world = save.state.world;
  world.clock.day = 20;
  q.day = 21;
  q.id = '21:shi';
  q.fallback.kind = 'makeUp';
  q.fallback.params = { target: 'gui', why: 'outburst' };
  q.fallback.why = [];
  q.fallback.want = '把旧疙瘩解开，往后好相见。';
  world.hopes.shi.state = 'done';
  world.hopes.shi.round = 1;
  world.hopes.shi.at = 0;
  const stale = createGame({ saved: save, debug: STRICT });
  assert.equal(refuse(stale, { slot: q.id, want: AI }), '这份盼头的人或事已经变了');
  save = structuredClone(stale.save());
  save.state.world.opinion.notes.push({
    from: 'shi',
    to: 'gui',
    why: 'outburst',
    n: -6,
    until: 30,
  });
  const fresh = createGame({ saved: save, debug: STRICT });
  must(fresh, 'hope.describe', { slot: q.id, want: AI });
});

test('模型盼头只给盼头查询和人物账看，带 AI 标记，不进说书或村民接话素材', () => {
  const { g, s } = withSlots();
  const { g: plain } = withSlots();
  must(g, 'hope.describe', { slot: s.id, want: AI });
  must(g, 'sleep');
  must(plain, 'sleep');
  const excerpts = game => {
    const saved = game.save();
    const sim = createSim({ state: saved.state });
    const news = ON_MAP.map(to =>
      sim.compute.run(
        'talk.news',
        { w: saved.state.world, to },
        { value: '', parts: [], shared: false },
      ),
    );
    return { requests: game.ask('narrate.requests'), news };
  };
  const original = excerpts(plain);
  const revised = excerpts(g);
  assert.deepEqual(revised, original);
  assert.ok(original.news.some(row => row.value));
  const all = JSON.stringify([original, revised]);
  assert.ok(!all.includes(AI));
  assert.ok(!all.includes(s.fallback.want));
  const gRow = g.ask('hopes').find(x => x.who === s.fallback.who);
  const pRow = plain.ask('hopes').find(x => x.who === s.fallback.who);
  const { want: _a, wantAi: _b, ...gRest } = gRow;
  const { want: _c, wantAi: _d, ...pRest } = pRow;
  assert.deepEqual(gRest, pRest);
  // 人物账把模型写的盼头标成「AI 生成」，模板兜底的不标。
  globalThis.ImageData = class ImageData {};
  globalThis.document = {
    createElement: () => ({
      getContext: () => ({ putImageData() {} }),
      toDataURL: () => 'data:,',
    }),
  };
  const html = ledgerBody({ ledgerWho: 'shi' }, g);
  const plainHtml = ledgerBody({ ledgerWho: 'shi' }, plain);
  assert.ok(html.includes(AI));
  assert.match(html, /voice-label[^>]*title="由 AI 生成">AI 生成/);
  assert.ok(plainHtml.includes(s.fallback.want));
  assert.ok(!plainHtml.includes('由 AI 生成'));
});

test('v61 旧档升到当前版时给每位补上空模型文案位，并挂上空明日槽', () => {
  const saved = JSON.parse(
    readFileSync(new URL('../fixtures/save-v61.json', import.meta.url), 'utf8'),
  );
  const g = createGame({ saved, debug: STRICT });
  const world = g.save().state.world;
  assert.equal(g.save().version, SAVE_VERSION);
  assert.deepEqual(world.hopeSlots, []);
  for (const id of ON_MAP) {
    assert.ok(Object.hasOwn(world.hopes[id], 'aiWant'));
    assert.equal(world.hopes[id].aiWant, null);
  }
});
