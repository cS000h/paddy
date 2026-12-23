// L2-43 托桂嫂缝云纹青绸衫（G-42 三·方案 A，A-12）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, must, refused, carried } from '../helpers.js';
import { createGame } from '../../src/port/game.js';
import { TAILOR } from '../../src/content/tailor.js';
import { ITEMS } from '../../src/content/items.js';

function tweak(g, fn) {
  const saved = JSON.parse(JSON.stringify(g.save()));
  fn(saved.state.world);
  return createGame({ saved, debug: process.env.DAO_STRICT === '1' });
}
function toGui(g) {
  const p = g.ask('residents').find(v => v.id === 'gui');
  assert.ok(p.visible, '桂嫂在村里');
  if (p.map !== g.ask('hero').map) must(g, 'travel.to', { to: p.map });
  return { x: p.x, y: p.y };
}

test('绸缎交给桂嫂：两天后清早衣箱里多一件青绸衫，不收钱、不加好感；有了再交不收，绸缎留着', () => {
  assert.equal(ITEMS.silk.sell, 0, '绸缎卖不了');
  const g = tweak(newGame(), w => (w.packs.hero.items.silk = 2));
  const at = toGui(g);
  const row = g.ask('interaction.options', 'gui', at).find(r => r.command === 'tailor.sew');
  assert.ok(row, '和桂嫂说话多一行托她缝');
  const coins = g.ask('home').coins;
  const bond = g.ask('bonds').find(b => b.id === 'gui');
  const out = g.dispatch('tailor.sew', { at });
  assert.ok(out.ok, out.reason);
  assert.equal(carried(g, 'silk'), 1);
  assert.equal(g.ask('home').coins, coins);
  assert.deepEqual(
    g.ask('bonds').find(b => b.id === 'gui'),
    bond,
    '好感不动',
  );
  const day = g.ask('clock').day;
  assert.equal(g.ask('tailor').due, day + TAILOR.days);
  assert.match(refused(g, 'tailor.sew', { at }), /针线/);
  must(g, 'sleep');
  assert.ok(!g.ask('wardrobe').coat.find(c => c.id === 'cloudSilk').owned, '第二天还没好');
  must(g, 'sleep');
  assert.ok(g.ask('wardrobe').coat.find(c => c.id === 'cloudSilk').owned, '第三天清早送来了');
  assert.ok(g.ask('notes', day + 2).some(n => n.title === TAILOR.title));
  assert.equal(g.ask('tailor').due, 0);
  const again = toGui(g);
  assert.equal(refused(g, 'tailor.sew', { at: again }), TAILOR.had);
  assert.equal(carried(g, 'silk'), 1, '绸缎还在身上');
  assert.ok(!g.ask('interaction.options', 'gui', again).some(r => r.command === 'tailor.sew'));
});

test('没带绸缎、离得远不让交', () => {
  const g = newGame();
  const at = toGui(g);
  assert.equal(refused(g, 'tailor.sew', { at }), TAILOR.none);
  const far = tweak(g, w => (w.packs.hero.items.silk = 1));
  must(far, 'travel.to', { to: far.ask('hero').map === 'yard' ? 'market' : 'yard' });
  assert.equal(refused(far, 'tailor.sew', {}), TAILOR.far);
});
