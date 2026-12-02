// 种地量数：同一格地、几种浇法，一茬菜要几天熟、浇几回、停长几天、为什么停。
// 改了浇水、天气、地力的数以后跑一跑，看「勤快」和「偷懒」差得够不够、夏天不开沟罚得重不重。
//
//   node tools/farm-sim.mjs [局数=100] [季=0]       季：0 春青菜、1 夏黄瓜、2 秋萝卜、3 冬白菜
//   node tools/farm-sim.mjs 100 all                 四季都跑
//
// 停长分三种：干停（不够湿）、泡停（太湿、积水）、别的停（冬天耐寒菜隔天长、长了草、地力见底）。
// 「勤快」照规则说的浇：farm.detail 有 needsWater 就听它的，没有（旧版本）就按「土不够润」。
// 只经过端口发命令；菜种经存档放进行囊，只为量数，不走买卖。
import { createGame } from '../src/port/game.js';
import { SOIL, CROPS } from '../src/content/items.js';

const runs = Number(process.argv[2] || 100);
const which = process.argv[3] ?? '0';
const SPOT = { x: 6, y: 19, at: { x: 6, y: 18, dir: 'down' } };
const WELL = { x: 18, y: 18, at: { x: 17, y: 18, dir: 'right' } };
const SEASONS = [
  ['春', 'seed.qingcai'],
  ['夏', 'seedCuke'],
  ['秋', 'seedRadish'],
  ['冬', 'seedCabbage'],
];
const SHEET = { reason: 'keeper', keepsake: 'sickle', family: 'boat', own: 'gregarious' };

const must = (game, type, input = {}) => {
  const out = game.dispatch(type, input);
  if (!out.ok) throw new Error(`${type} 被拒绝：${out.reason}`);
  return out;
};
const needs = p => p.needsWater ?? p.water < SOIL.moist;
const POLICIES = [
  ['勤快', needs, false],
  ['勤快开沟', needs, true],
  ['发白才浇', p => p.water < SOIL.wet, false],
  ['只浇一回', () => false, false],
];

function water(game) {
  let out = game.dispatch('farm.water', SPOT);
  if (!out.ok && out.reason.includes('水壶空了')) {
    must(game, 'farm.refill', WELL);
    out = game.dispatch('farm.water', SPOT);
  }
  return out.ok;
}

function prepareSeason(seed, season, crop) {
  const game = createGame({ seed });
  must(game, 'origin.settle', { ...SHEET, friend: 'gui' });
  for (let d = 0; d < season * 14; d++) must(game, 'sleep');
  const saved = JSON.parse(JSON.stringify(game.save()));
  const w = saved.state.world;
  const bag = w.packs[w.player.controls].items;
  bag[crop] = (bag[crop] || 0) + 2;
  return saved;
}

function oneCrop(saved, crop, wants, drain) {
  const game = createGame({ saved: structuredClone(saved) });
  must(game, 'farm.till', SPOT);
  must(game, 'farm.sow', { ...SPOT, seed: crop });
  if (drain) must(game, 'farm.care', { ...SPOT, kind: 'drain' });
  const r = { days: 0, pours: water(game) ? 1 : 0, dry: 0, wet: 0, other: 0, ripe: false };
  for (; r.days < 14; r.days++) {
    const p = game.ask('farm.detail', SPOT.x, SPOT.y);
    if (p.age >= p.days) break;
    if (r.days > 0 && wants(p) && water(game)) r.pours++;
    must(game, 'sleep');
    const q = game.ask('farm.detail', SPOT.x, SPOT.y);
    if (q.age === p.age && q.age < q.days) {
      const need = CROPS[q.crop].thirsty ? SOIL.moist : SOIL.wet;
      if (
        q.water > SOIL.soggy ||
        (q.water >= SOIL.flooded && !q.drained && game.ask('weather').tags.includes('heavy'))
      )
        r.wet++;
      else if (q.water < need) r.dry++;
      else r.other++; // 冬天耐寒菜隔天长、长了草、地力见底
    }
  }
  const end = game.ask('farm.detail', SPOT.x, SPOT.y);
  r.ripe = end.age >= end.days;
  return r;
}

const avg = (list, k) => (list.reduce((s, r) => s + r[k], 0) / list.length).toFixed(1);
const seasons = which === 'all' ? [0, 1, 2, 3] : [Number(which)];
for (const season of seasons) {
  const [name, crop] = SEASONS[season];
  console.log(`\n${name}天 · ${crop} · ${runs} 局`);
  console.log('浇法       几天熟  浇几回  干停  泡停  别的停  两周没熟');
  const starts = Array.from({ length: runs }, (_, i) => prepareSeason(i + 1, season, crop));
  for (const [label, wants, drain] of POLICIES) {
    const list = starts.map(saved => oneCrop(saved, crop, wants, drain));
    const unripe = list.filter(r => !r.ripe).length;
    const cols = [
      avg(list, 'days').padStart(5),
      avg(list, 'pours').padStart(6),
      avg(list, 'dry').padStart(4),
      avg(list, 'wet').padStart(4),
      avg(list, 'other').padStart(6),
      String(unripe).padStart(4) + ' 局',
    ];
    console.log(`${label.padEnd(5, '　')}  ${cols.join('  ')}`);
  }
}
