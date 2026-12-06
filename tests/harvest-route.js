import { TEA_FEAST_SEATS } from '../src/content/maps/village.js';
import assert from 'node:assert/strict';
import { PADDY } from '../src/content/paddy.js';
import { plainOf } from '../src/content/pantry.js';
import { bestLog } from '../src/sim/cook-fire.js';
import { STOVE } from './helpers.js';

// 浏览器和纯规则用同一条路径，只通过真正的端口走路、做饭、赴宴。
export async function harvestRoute({ ask, dispatch }) {
  async function run(type, input = {}) {
    const out = await dispatch(type, input);
    assert.equal(out.ok, true, type + ': ' + (out.detail || out.reason));
    return out.facts;
  }
  const day = await ask('clock');
  assert.equal(day.day, 38);
  assert.equal(day.minute, 360);
  const paddy = await ask('paddy');
  assert.equal(paddy.stage, 'ripe');
  assert.deepEqual(
    paddy.strips.map(s => s.cutBy),
    [null, null, null, null],
  );
  for (const strip of [PADDY.strips[2], PADDY.strips[3]]) {
    const x = strip.left;
    await run('paddy.reap', { x, y: PADDY.north, at: { x, y: PADDY.north - 1, dir: 'down' } });
  }
  await run('paddy.thresh', { at: { x: PADDY.bucket.x + 1, y: PADDY.bucket.y, dir: 'left' } });
  const rice = (
    await run('paddy.pound', {
      item: 'grain',
      at: { x: PADDY.mortar.x + 1, y: PADDY.mortar.y, dir: 'left' },
    })
  ).find(f => f.type === 'paddy.pounded').data.item;
  assert.equal(plainOf(rice), 'newRice');
  const meal = { items: [rice, 'pork', 'ginger'], method: 'stew', servings: 1, at: STOVE };
  const preview = await ask('cook.preview', meal);
  const cooked = (await run('cook', { ...meal, log: bestLog(preview.plan) })).find(
    f => f.type === 'meal.cooked',
  ).data;
  assert.equal(cooked.fits, true);
  assert.match(cooked.name, /新米社饭/);
  await run('dish.carry', { id: cooked.ids[0], at: STOVE });
  await run('travel.to', { to: 'tea' });
  let minute = (await ask('clock')).minute;
  while (minute < 720) {
    await run('clock.advance', { minutes: Math.min(120, 720 - minute) });
    minute = (await ask('clock')).minute;
  }
  const at = TEA_FEAST_SEATS[0];
  assert.ok((await ask('banquet', at)).canPut);
  await run('feast.put', { id: cooked.ids[0], at });
  assert.ok((await ask('banquet', at)).dishes.some(x => x.by === 'hero' && x.fresh));
  const sat = (await run('feast.sit', { at })).find(f => f.type === 'feast.sat').data;
  assert.ok(sat.reactions.some(r => r.why === 'feasted'));
  await run('travel.to', { to: 'cottage' });
  await run('sleep');
  assert.equal((await ask('clock')).day, 39);
  const note = (await ask('notes', 39)).find(n => n.title === '秋社');
  assert.match(note?.text, /新米社饭/);
  assert.ok((await ask('heard')).some(x => x.act === 'feastDish'));
  return note.text;
}
