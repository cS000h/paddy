import { RUMOR_NOTE_TITLE } from '../src/content/voice/rules.js';
import { TEA_FEAST_SEATS } from '../src/content/maps/village.js';
import assert from 'node:assert/strict';
import { PADDY } from '../src/content/paddy.js';
import { plainOf } from '../src/content/pantry.js';
import { bestLog } from '../src/sim/cook-fire.js';
import { near, STOVE } from './helpers.js';

// 浏览器和纯规则用同一条路径，只通过真正的端口走路、做饭、赴宴。
export async function harvestRoute({ ask, dispatch, step, reap }) {
  async function run(type, input = {}) {
    const out = await dispatch(type, input);
    assert.equal(out.ok, true, type + ': ' + (out.detail || out.reason));
    return out.facts;
  }
  const day = await ask('clock');
  assert.equal(day.day, 38);
  // 浏览器里钟按真实时间走，机器慢时到这儿已过了几刻。
  assert.ok(day.minute >= 360 && day.minute < 420, `第 38 日 ${day.minute} 分`);
  const paddy = await ask('paddy');
  assert.equal(paddy.stage, 'ripe');
  assert.deepEqual(
    paddy.strips.map(s => s.cutBy),
    [null, null, null, null],
  );
  await step?.('reap');
  const strip = PADDY.strips[2];
  const x = strip.left;
  const input = { x, y: PADDY.north, at: { x, y: PADDY.north - 1, dir: 'down' } };
  if (reap) await reap(input, strip);
  else await run('paddy.reap', input);
  await step?.('thresh');
  await run('paddy.thresh', { at: { x: PADDY.bucket.x + 1, y: PADDY.bucket.y, dir: 'left' } });
  await step?.('mill');
  const rice = (
    await run('paddy.pound', {
      item: 'grain',
      at: { x: PADDY.mortar.x + 1, y: PADDY.mortar.y, dir: 'left' },
    })
  ).find(f => f.type === 'paddy.pounded').data.item;
  assert.equal(plainOf(rice), 'newRice');
  await step?.('cook');
  const meal = { items: [rice, 'pork', 'ginger'], method: 'stew', servings: 1, at: STOVE };
  const preview = await ask('cook.preview', meal);
  const cooked = (await run('cook', { ...meal, log: bestLog(preview.plan) })).find(
    f => f.type === 'meal.cooked',
  ).data;
  assert.equal(cooked.fits, true);
  assert.match(cooked.name, /新米社饭/);
  await step?.('carry');
  await run('dish.carry', { id: cooked.ids[0], at: STOVE });
  await step?.('wait');
  await run('travel.to', { to: 'tea' });
  let minute = (await ask('clock')).minute;
  while (minute < 720) {
    await run('clock.advance', { minutes: Math.min(120, 720 - minute) });
    minute = (await ask('clock')).minute;
  }
  await step?.('serve');
  const at = TEA_FEAST_SEATS[0];
  assert.ok((await ask('banquet', at)).canPut);
  await run('feast.put', { id: cooked.ids[0], at });
  assert.ok((await ask('banquet', at)).dishes.some(x => x.by === 'hero' && x.fresh));
  const sat = (await run('feast.sit', { at })).find(f => f.type === 'feast.sat').data;
  assert.ok(sat.reactions.some(r => r.why === 'feasted'));
  await step?.('sleep');
  await run('travel.to', { to: 'cottage' });
  await run('sleep');
  assert.equal((await ask('clock')).day, 39);
  await step?.('news');
  const note = (await ask('notes', 39)).find(n => n.title === RUMOR_NOTE_TITLE);
  assert.match(note?.text, /新米社饭/);
  assert.ok((await ask('heard')).some(x => x.act === 'feastDish'));
  await run('travel.to', { to: 'tea' });
  const facts = await run('tea.do', { kind: 'listen', at: near('tea', 'tea') });
  const heard = facts.find(f => f.type === 'tea.done').data;
  const { headline } = await ask('narrate.morning');
  assert.equal(heard.voice, headline.key);
  assert.ok(heard.line.includes(headline.fallback));
  return note.text;
}
