import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../../src/port/game.js';
import { SAVE_VERSION } from '../../src/sim/index.js';
import { newGame, settle, must } from '../helpers.js';
import { RESIDENT_MENU } from '../../src/content/encounters.js';
import { RETURN_GIFT } from '../../src/content/people.js';
import { witnessLine } from '../../src/sim/plugins/witness.js';

function reload(g, setup = () => {}) {
  const saved = structuredClone(g.save());
  assert.equal(saved.version, SAVE_VERSION);
  setup(saved.state.world);
  return createGame({ saved, debug: process.env.DAO_STRICT === '1' });
}
function morning(seed = 4) {
  const g = newGame(seed);
  settle(g);
  return reload(g, w => {
    w.weather.forecast = 'rain';
  });
}
const options = (g, id = 'shi') => g.ask('interaction.options', id, g.ask('hero'));
const help = g => options(g).find(x => x.command === 'favor.help');
const give = g => must(g, 'gift', { to: 'shi', item: 'cake' });
const work = g => must(g, 'favor.help', { to: 'shi' });

test('田里有活还得有雨前的理由，缺钱只换说法，体力不足不能结算', () => {
  const g = morning();
  assert.match(help(g).confirm, /雨/);
  const poor = reload(g, w => {
    w.purses.houses.shi.short = { id: 'waterwheel', day: 1, n: 1 };
  });
  assert.match(help(poor).confirm, /手头紧/);
  const quiet = reload(poor, w => {
    w.weather.forecast = 'cloudy';
  });
  assert.ok(!help(quiet));
  assert.ok(!quiet.dispatch('favor.help', { to: 'shi' }).ok);
  const tired = reload(g, w => {
    w.people.hero.energy = 3;
  });
  assert.match(help(tired).reason, /体力/);
  assert.ok(!tired.dispatch('favor.help', { to: 'shi' }).ok);
  assert.equal(tired.ask('heard').length, 0);
  const night = reload(g, w => {
    w.clock.minute = 1200;
  });
  assert.ok(!night.ask('favor.options', 'gui').some(x => x.command === 'favor.help'));
  assert.deepEqual(
    g
      .ask('interaction.options', 'shi', g.ask('hero'), true)
      .filter(x => x.command === 'favor.help'),
    [],
  );
});

for (const order of ['只帮忙', '先送礼', '后送礼'])
  test(order + '：好感、见闻分别记，读档重复点击和次日便条只结一次', () => {
    let g = morning();
    if (order === '先送礼') give(g);
    const before = g.ask('hero').energy;
    work(g);
    if (order === '后送礼') give(g);
    assert.equal(g.ask('hero').energy, before - 4);
    assert.equal(g.ask('opinion', 'shi').parts.find(p => p.id === 'why.helped').delta, 4);
    if (order !== '只帮忙') assert.ok(g.ask('bonds').find(p => p.id === 'shi').giftedToday);
    assert.equal(g.ask('heard').filter(x => x.act === 'favorHelp' && x.to === 'shi').length, 1);
    g = reload(g);
    assert.ok(!g.dispatch('favor.help', { to: 'shi' }).ok);
    assert.ok(!help(g));
    assert.equal(g.save().state.world.bonds.owed.length, 1);
    const out = g.dispatch('sleep');
    const returned = out.facts.filter(f => f.type === 'gift.returned');
    assert.equal(returned.length, 1);
    assert.equal(returned[0].data.item, RETURN_GIFT.shi.item);
    assert.equal(returned[0].data.n, RETURN_GIFT.shi.n);
    assert.equal(
      g.ask('notes').filter(n => n.title === '石伯的回礼' && n.text.includes('搭把手')).length,
      1,
    );
    assert.ok(!must(reload(g), 'sleep').includes('gift.returned'));
  });

test('同一人前两天不再求助，第四天重新出现，别人的活照常', () => {
  let g = morning();
  work(g);
  assert.ok(options(g, 'aman').some(x => x.command === 'favor.help'));
  for (let day = 2; day <= 4; day++) {
    must(g, 'sleep');
    g = reload(g, w => {
      w.weather.now = 'cloudy';
      w.weather.forecast = 'rain';
    });
    assert.equal(Boolean(help(g)), day === 4);
  }
});

test('只问玩家听过且本人参与的事，按情境名次排列，一级不超过四项', () => {
  let g = morning();
  assert.ok(!options(g).some(x => x.key.startsWith('heard.')));
  g = reload(g, w => {
    for (const [who, to, known] of [
      ['shi', 'aman', true],
      ['gui', 'shi', true],
      ['gui', 'aman', true],
      ['shi', 'gui', false],
    ]) {
      w.witness.list.push({
        id: ++w.witness.seq,
        who,
        to,
        act: 'chat',
        day: 1,
        until: 4,
        secret: false,
        map: 'yard',
        place: null,
        coping: null,
        why: [],
        knows: [who, to, ...(known ? ['hero'] : [])],
      });
    }
  });
  const rows = options(g);
  const heard = rows.filter(x => x.key.startsWith('heard.'));
  assert.deepEqual(
    heard.map(x => x.key),
    ['heard.2', 'heard.1'],
  );
  assert.match(heard[0].line, /我也在/);
  assert.match(heard[1].line, /我跟人/);
  assert.equal(help(g).rank, RESIDENT_MENU.situation.help);
  assert.ok(rows.findIndex(x => x.command === 'favor.help') < rows.indexOf(heard[0]));
  assert.ok(new Set(rows.map(r => r.group || r.key)).size <= 4);
});

test('受助者和第三人聊过才传话，首聊提起，已有了结见闻优先', () => {
  let g = morning();
  work(g);
  const line = '听说你给石伯搭了把手。';
  assert.notEqual(g.ask('resident.greeting', 'aman'), line);
  assert.deepEqual(g.save().state.world.witness.list[0].knows, ['hero', 'shi']);
  for (let i = 0; i < 8; i++) must(g, 'clock.advance', { minutes: 90 });
  must(g, 'sleep');
  const w = g.save().state.world;
  assert.ok(
    w.witness.list.some(x => x.act === 'chat' && [x.who, x.to].sort().join() === 'aman,shi'),
  );
  assert.equal(g.ask('resident.greeting', 'aman'), line);
  const other = reload(g, state => {
    state.bonds.known.aman = 1;
    state.witness.list.push({
      id: ++state.witness.seq,
      act: 'year.flood',
      day: 2,
      until: 9,
      who: 'shi',
      to: null,
      secret: false,
      map: 'yard',
      place: null,
      coping: null,
      why: [],
      knows: ['shi', 'aman'],
    });
  });
  const s = other.save().state.world;
  assert.equal(
    other.ask('resident.greeting', 'aman'),
    witnessLine(s, s.witness.list.at(-1)) + '。',
  );
  must(g, 'talk', { to: 'aman' });
  assert.notEqual(g.ask('resident.greeting', 'aman'), line);
});

test('当天在村的流动过客仍然只有原来的接话和交付选项', () => {
  const g = morning();
  for (let i = 0; i < 12; i++) {
    const v = g.ask('visitors').active[0];
    if (v) {
      if (g.ask('hero').map !== v.map) must(g, 'travel.to', { to: v.map });
      const rows = g.ask('interaction.options', v.id, v);
      assert.ok(rows.some(r => r.command === 'visitor.talk'));
      assert.ok(rows.every(r => !r.command || r.command.startsWith('visitor.')));
      assert.deepEqual(g.ask('favor.options', v.id), []);
      return;
    }
    must(g, 'sleep');
  }
  assert.fail('没有遇到过客');
});
