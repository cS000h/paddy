import { DEPTH } from './depth.js';
import { P } from '../art/palette.js';
import { groundAt } from '../content/maps/index.js';
import { TILE } from './logic.js';

const rgb = c => ((c & 255) << 16) | (c & 65280) | ((c >>> 16) & 255);
const RAIN = {
  drizzle: { density: 2700, length: 5, slant: 1, speed: 0.09, ink: P.w5, alpha: 0.58 },
  rain: { density: 1550, length: 8, slant: 3, speed: 0.13, ink: P.i2, alpha: 0.69 },
  storm: { density: 950, length: 12, slant: 6, speed: 0.18, ink: P.i3, alpha: 0.77 },
};

export function weatherEffects(scene) {
  const sky = scene.add.graphics().setDepth(DEPTH.weather);
  const rings = scene.add.graphics().setDepth(DEPTH.weeds + 1);
  let stormSince = null;
  let lastThunder = -1;
  return {
    update(time, code, indoor, map, audio) {
      sky.clear();
      rings.clear();
      if (code !== 'storm') stormSince = null;
      const camera = scene.cameras.main;
      const { x, y } = camera.getWorldPoint(0, 0);
      const w = camera.width / camera.zoom;
      const h = camera.height / camera.zoom;
      if (code === 'storm') {
        stormSince ??= time;
        const elapsed = time - stormSince;
        const strike = Math.floor(elapsed / 17000);
        const beat = elapsed % 17000;
        if (beat >= 2800 && lastThunder !== strike) {
          lastThunder = strike;
          audio.thunder();
        }
        if (!indoor && beat >= 2300 && beat < 2460 && !scene.deps.platform.reducedMotion()) {
          sky.fillStyle(rgb(P.l0), 0.23 * (1 - (beat - 2300) / 160));
          sky.fillRect(x, y, w, h);
        }
      } else {
        lastThunder = -1;
      }
      if (indoor) return;
      const rain = RAIN[code];
      if (rain) {
        const n = Math.max(28, Math.min(340, Math.round((w * h) / rain.density)));
        sky.lineStyle(1, rgb(rain.ink), rain.alpha);
        for (let i = 0; i < n; i++) {
          const px = Math.floor(x + ((i * 47.31 + time * 0.023) % (w + 12)) - 6);
          const py = Math.floor(y + ((i * 29.73 + time * rain.speed) % (h + 24)) - 12);
          sky.lineBetween(px, py, px - rain.slant, py + rain.length);
        }
        // 一圈在原地慢慢散开，镜头移动时跟着脚下的地走。
        for (let i = 0; i < Math.min(45, Math.ceil(n / 4)); i++) {
          const cycle = (time + i * 137) / 620;
          const phase = cycle % 1;
          const tick = Math.floor(cycle);
          const rx = ((i * 131 + tick * 171) % (map.width * TILE)) + 0.5;
          const ry = ((i * 71 + tick * 97) % (map.height * TILE)) + 0.5;
          if (rx < x || rx > x + w || ry < y || ry > y + h) continue;
          const tile = groundAt(map, Math.floor(rx / TILE), Math.floor(ry / TILE));
          const water = tile.water && tile.id !== 'paddy';
          const size = 2 + phase * (water ? 12 : 5);
          rings.lineStyle(1, rgb(water ? P.w0 : rain.ink), (1 - phase) * 0.67);
          rings.strokeEllipse(rx, ry, size, size * 0.43);
        }
      } else if (code === 'fog') {
        sky.fillStyle(rgb(P.l0), 0.14);
        for (let i = 0; i < 5; i++)
          sky.fillEllipse(x + ((time / 140 + i * 73) % (w + 100)) - 50, y + 25 + i * 29, 140, 35);
      } else if (code === 'snow') {
        sky.fillStyle(rgb(P.l0), 0.85);
        for (let i = 0; i < 75; i++) {
          const px = Math.floor(x + ((i * 47 + time / 170) % (w + 12)));
          const py = Math.floor(y + ((i * 29 + time / 65) % (h + 12)));
          sky.fillRect(px, py, 2, 2);
        }
      }
    },
  };
}
