// 南沟和小溪的动水只画在水面上，不参与水位结算、寻路或存档。
import { PADDY } from '../content/paddy.js';
import { DEPTH } from './depth.js';
import { TILE } from './logic.js';

const riverX = y => 40 + 0.3 * Math.sin(y * 0.28 - 0.7);
const clamp = v => Math.max(0, Math.min(1, v));
const mix = (a, b, u) => a + (b - a) * u;

export function creekThread(t, lane) {
  const y = t * 33 - 0.5;
  return [riverX(y) + lane, y];
}

export function ditchThread(t, lane) {
  const x = 4.2 + 35.8 * t;
  const bend = clamp((x - 35.5) / 4.5);
  return [x, 27.49 + bend * bend * 1.6 + lane];
}

export function gateThread(t, to, lane) {
  const u = to === 'in' ? 1 - t : t;
  return [
    PADDY.gate.x + 0.5 + lane + Math.max(0, u - 0.76) * 1.1,
    PADDY.gate.y + mix(0.47, 1.55, u),
  ];
}

export function attachPaddyCurrent(scene, map) {
  if (map.id !== PADDY.map) return () => {};
  const ink = scene.add
    .graphics()
    .setName('paddy-current')
    .setDepth(DEPTH.reflection + 1);
  const throat = scene.add
    .graphics()
    .setName('paddy-gate-current')
    .setDepth((PADDY.gate.y + 1) * TILE + 0.25);
  let frame = -1;
  let gate = null;
  const refresh = () => {
    gate = scene.deps.game.ask('paddy').gate;
  };
  refresh();
  const release = scene.deps.game.onCommit(refresh);
  scene.events.once('shutdown', release);

  function stroke(brush, point, width, alpha, color, eligible) {
    const x = Math.round(point[0] * TILE);
    const y = Math.round(point[1] * TILE);
    const v = scene.cameras.main.worldView;
    if (x < v.x - 8 || x > v.right + 8 || y < v.y - 8 || y > v.bottom + 8) return;
    brush.fillStyle(color, alpha);
    // 逐像素裁到水面，河纹不越岸、不浮在石桥上。
    for (let i = -width; i <= width; i++) if (eligible(x + i, y)) brush.fillRect(x + i, y, 1, 1);
  }
  const wet = (x, y) => map.ground[Math.floor(y / TILE)]?.[Math.floor(x / TILE)] === 'w';
  return time => {
    const next = Math.floor(time / 68);
    if (next === frame) return;
    frame = next;
    const seconds = frame * 0.068;
    ink.clear();
    throat.clear();
    for (let i = 0; i < 42; i++) {
      const t = (i * 0.127 + seconds * 0.023) % 1;
      const a = 0.17 + (0.15 * (1 + Math.sin(i * 2 + seconds * 1.7))) / 2;
      stroke(ink, creekThread(t, ((i % 7) - 3) * 0.4), 2 + (i % 3), a, 0xd6e4db, wet);
    }
    for (let i = 0; i < 26; i++) {
      const t = (i * 0.173 + seconds * 0.027) % 1;
      const a = 0.27 * Math.min(1, t * 10, (1 - t) * 16);
      stroke(ink, ditchThread(t, ((i % 3) - 1) * 0.19), 2 + (i % 3), a, 0xe1e9d9, wet);
    }
    if (gate === 'in' || gate === 'out') {
      for (let i = 0; i < 9; i++) {
        const t = (i / 9 + seconds * 0.72) % 1;
        const a = 0.72 * Math.min(1, t * 8, (1 - t) * 7);
        stroke(throat, gateThread(t, gate, ((i % 3) - 1) * 0.1), 1, a, 0xe1efdb, () => true);
      }
    }
  };
}
