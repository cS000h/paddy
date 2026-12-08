import { REAP_LINE } from '../content/harvest-steps.js';
import { fill } from '../content/text.js';
import { harvestStepFor } from '../shell/harvest-steps.js';
import { PADDY, RICE_VARIETIES } from '../content/paddy.js';
import {
  PADDY_WATERS,
  PADDY_CROPS,
  paddyGround,
  paddyCrop,
  riceSheaf,
  wiltedCrop,
} from '../art/index.js';
import { waterSource } from '../content/maps/index.js';
import { TILE, findPath } from './logic.js';
import { DEPTH } from './depth.js';

const STAGE = {
  seedling: 'seedling',
  tillering: 'tiller',
  heading: 'heading',
  filling: 'filling',
  ripe: 'ripe',
  stubble: 'stubble',
};
export const paddyStrip = (x, y) =>
  y >= PADDY.north && y <= PADDY.south
    ? PADDY.strips.findIndex(s => x >= s.left && x <= s.right)
    : -1;
const variant = (x, y) => (x % 4) + (y % 4) * 4;

export function paddyLook(view, x, y) {
  const i = paddyStrip(x, y);
  if (i < 0) return null;
  const crop = view.strips[i].cutBy ? 'stubble' : (STAGE[view.stage] ?? null);
  const level = view.level;
  const water =
    level < PADDY.waterSourceMin ? 'dry' : view.flooded || level >= 25 ? 'deep' : 'shallow';
  return { water, crop, variant: variant(x, y) };
}

export function paddyTarget(scene, x, y, remote = false) {
  if (scene.map.id !== PADDY.map || paddyStrip(x, y) < 0) return null;
  const q = scene.deps.game.ask('paddy', scene.at(), { x, y });
  if (!q.strips[paddyStrip(x, y)].canReap || (!remote && q.reapWhy)) return null;
  return { kind: 'paddy', mode: 'reap', x, y, rank: 4 };
}

// 点的是稻垄，不是叫人下水。就近从该列的南北田埂任选一头。
export function approachPaddy(walk, from, hit) {
  let best = null;
  for (const [row, step, dir] of /** @type {Array<[number, number, 'down' | 'up']>} */ ([
    [PADDY.north, -1, 'down'],
    [PADDY.south, 1, 'up'],
  ])) {
    const target = { ...hit, y: row };
    const y = row + step;
    // 南埂水口占这一格，仍可从相邻的一格伸镰，不必绕到北埂。
    const stands = walk(hit.x, y) ? [hit.x] : [hit.x - 1, hit.x + 1];
    for (const x of stands) {
      if (!walk(x, y)) continue;
      const path = findPath(walk, from, { x, y });
      if (path && (!best || path.length < best.path.length)) best = { path, target, dir };
    }
  }
  return best;
}

export function sceneWaterSource(scene, x, y) {
  const level =
    scene.map.id === PADDY.map && paddyStrip(x, y) >= 0 ? scene.deps.game.ask('paddy').level : null;
  return waterSource(scene.map, x, y, level);
}

export function paddyThing(thing) {
  if (thing?.act === 'paddyGate') return { ...thing, mode: 'gate' };
  if (thing?.act === 'paddyThresh') return { ...thing, mode: 'thresh' };
  if (thing?.act === 'paddyMill') return { ...thing, mode: 'pound' };
  return null;
}
const VERB = { reap: '割稻', thresh: '掼稻', pound: '舂米' };

export function paddyHint(scene, t) {
  const q = scene.deps.game.ask('paddy', scene.at(), t);
  if (t.mode === 'gate')
    return {
      text: q.gateWhy || '看看水口和苗情',
      verb: '水口',
      ok: !q.gateWhy,
    };
  const verb = VERB[t.mode];
  const reason =
    t.mode === 'reap'
      ? q.reapWhy
      : t.mode === 'thresh'
        ? q.threshWhy
        : q.pound.some(o => !o.reason)
          ? null
          : q.pound.find(o => o.item === q.poundItem)?.reason || q.pound[0].reason;
  return { text: reason || verb, verb, ok: !reason };
}

// 画面记住还没割到的格子。离开场景后只按规则里的稻茬重画。
const visuals = new WeakMap();
const cellKey = (x, y) => x + ':' + y;
const REAP_MS = 1200;

function reapStrip(scene, strip, target, finish) {
  const visual = visuals.get(scene);
  if (!visual) return finish();
  const cells = visual.cells
    .filter(c => paddyStrip(c.x, c.y) === strip)
    .sort((a, b) => Math.abs(a.y - target.y) - Math.abs(b.y - target.y) || a.x - b.x);
  scene.player.stop();
  scene.busy = true;
  scene.player.setPose('raise');
  cells.forEach(({ x, y }, i) => {
    scene.time.delayedCall(((i + 1) * REAP_MS) / cells.length, () =>
      scene.guard(() => {
        visual.left.delete(cellKey(x, y));
        visual.refresh();
        if (i % 4 === 0) scene.player.setPose('strike');
        if (i % 4 === 2) scene.player.setPose('raise');
        scene.effects?.straw?.(x * TILE + 8, y * TILE + 10);
      }),
    );
  });
  scene.time.delayedCall(REAP_MS, () =>
    scene.guard(() => {
      visual.left.clear();
      visual.refresh();
      scene.player.setPose(null);
      scene.busy = false;
      scene.hintKey = '';
      finish();
    }),
  );
}

export function doPaddy(scene, t, item = null) {
  const { game, shell, platform } = scene.deps;
  const q = game.ask('paddy', scene.at(), t);
  if (t.mode === 'gate') {
    if (q.gateWhy) return scene.refuse(q.gateWhy);
    if (!item) return shell.set({ modal: { kind: 'paddyGate' } });
    const out = scene.send('paddy.gate', t, { to: item });
    if (!out.ok) return scene.refuse(out.reason);
    const info = out.facts.find(f => f.type === 'paddy.gated');
    if (info) shell.toast(info.data.line);
    return out;
  }
  if (t.mode === 'pound' && !item) {
    const ready = q.pound.filter(o => !o.reason);
    if (ready.length > 1) return shell.set({ modal: { kind: 'paddyMill', options: ready } });
    item = ready[0]?.item ?? q.poundItem ?? q.pound[0].item;
  }
  const visual = visuals.get(scene);
  const strip = paddyStrip(t.x, t.y);
  if (t.mode === 'reap' && visual) {
    for (const c of visual.cells)
      if (paddyStrip(c.x, c.y) === strip) visual.left.add(cellKey(c.x, c.y));
  }
  const out = scene.send('paddy.' + t.mode, t, item ? { item } : {});
  if (!out.ok) {
    if (t.mode === 'reap') visual?.left.clear();
    const missing =
      (t.mode === 'thresh' && !q.sheaves.japonica && !q.sheaves.glutinous) ||
      (t.mode === 'pound' && q.poundItem === null);
    const next = missing ? harvestStepFor(game) : null;
    if (next) scene.time.delayedCall(950, () => scene.guard(() => shell.toast(next.text)));
    return out;
  }
  const event = out.facts.find(
    f =>
      f.type === { reap: 'paddy.reaped', thresh: 'paddy.threshed', pound: 'paddy.pounded' }[t.mode],
  );
  const d = event?.data;
  if (t.mode === 'reap' && d) {
    platform.audio.play('harvest');
    reapStrip(scene, d.strip, t, () => {
      const n = game.ask('paddy').strips.filter(s => !s.cutBy).length;
      shell.toast(fill(REAP_LINE, { variety: RICE_VARIETIES[d.variety].name, n }), true);
    });
    return out;
  }
  scene.performer.play('paddy:' + t.mode, {
    target: { x: t.x, y: t.y },
    then: () => {
      if (!d) return;
      if (d.fine || d.firstPound)
        scene.effects.found(scene.player.px, scene.player.py - 23, !!d.fine);
      if (d.fine) platform.audio.play('fine');
      platform.haptic(d.fine ? [14, 60, 24] : undefined);
      shell.toast(d.line, d.fine || d.firstPound);
    },
  });
  return out;
}

const groundKey = (water, v) => 'paddy:ground:' + water + ':' + v;
const cropKey = (crop, v) => 'paddy:crop:' + crop + ':' + v;

export function paddyTextures(add) {
  for (let v = 0; v < 16; v++) {
    for (const water of PADDY_WATERS) add(groundKey(water, v), paddyGround(water, v));
    for (const crop of PADDY_CROPS) {
      const grid = paddyCrop(crop, v);
      add(cropKey(crop, v), grid);
      if (crop !== 'ripe' && crop !== 'stubble') add(cropKey(crop, v) + ':dry', wiltedCrop(grid));
    }
  }
  add('paddy:sheaf', riceSheaf());
}

export function setupPaddy(scene) {
  if (scene.map.id !== PADDY.map) return () => {};
  const { north, south, strips, bucket } = PADDY;
  const cells = [];
  for (let y = /** @type {number} */ (north); y <= south; y++) {
    for (let x = strips[0].left; x <= strips.at(-1).right; x++) {
      if (scene.map.ground[y][x] !== 'r') continue;
      const ground = scene.add
        .image(x * TILE, y * TILE, groundKey('shallow', 0))
        .setOrigin(0)
        .setDepth(DEPTH.terrain + 1);
      const plant = scene.add
        .image(x * TILE, y * TILE, cropKey('seedling', 0))
        .setOrigin(0)
        .setDepth((y + 1) * TILE - 2);
      // 露出地景本身随四季变色的草埂；垄间窄缝仅留水或泥，仍在原格上点收。
      const left = x === strips[0].left ? 3 : 0;
      const right = x === strips.at(-1).right ? 3 : 0;
      const top = y === north ? 3 : 0;
      const bottom = y === south ? 3 : 0;
      ground.setCrop(left, top, TILE - left - right, TILE - top - bottom);
      const furrow = strips.some(s => s.left === x) ? 2 : 0;
      plant.setCrop(left + furrow, top, TILE - left - right - furrow, TILE - top - bottom);
      cells.push({ x, y, ground, plant });
    }
  }
  const bundles = Array.from({ length: 4 }, (_, i) =>
    scene.add
      .image(
        bucket.x * TILE - 1 - (i % 2) * 5,
        (bucket.y + 1) * TILE - 1 - Math.floor(i / 2) * 4,
        'paddy:sheaf',
      )
      .setOrigin(0.5, 1)
      .setDepth((bucket.y + 1) * TILE - 2 + i / 10),
  );
  let last = '';
  const left = new Set();
  const refresh = () => {
    const q = scene.deps.game.ask('paddy');
    const count = q.sheaves.japonica + q.sheaves.glutinous;
    const gate = scene.scenery.find(s => s.kind === 'paddyGate');
    const look = q.gate && q.gate !== 'shut' ? q.gate : null;
    if (gate && gate.look !== look) {
      gate.look = look;
      if (scene.season !== null) scene.dress(gate);
    }
    const key = [
      q.stage,
      q.level,
      q.dryDays,
      q.flooded,
      ...q.strips.map(s => s.cutBy),
      count,
      left.size,
    ].join(':');
    if (key === last) return;
    last = key;
    for (const c of cells) {
      const { water, crop: current, variant: v } = paddyLook(q, c.x, c.y);
      const crop = left.has(cellKey(c.x, c.y)) ? 'ripe' : current;
      c.ground.setTexture(groundKey(water, v));
      c.plant.setVisible(!!crop);
      if (crop) {
        const dry = q.dryDays >= PADDY.dryWarning && crop !== 'ripe' && crop !== 'stubble';
        c.plant.setTexture(cropKey(crop, v) + (dry ? ':dry' : ''));
      }
    }
    bundles.forEach((sprite, i) => sprite.setVisible(i < count));
  };
  visuals.set(scene, { cells, left, refresh });
  refresh();
  const off = scene.deps.game.onCommit(refresh);
  return () => {
    off();
    visuals.delete(scene);
  };
}
