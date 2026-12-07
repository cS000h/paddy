import assert from 'node:assert/strict';
import test from 'node:test';
import { paintGround, seasonGrid } from '../../src/art/index.js';
import { GROUND, MAPS } from '../../src/content/maps/index.js';
import { groundGrid } from '../../src/world/textures.js';

const yard = MAPS.yard;

test('同一地图复用底图，不同地图不共用，底图与种子 7 的原画逐像素一致', () => {
  const pixels = groundGrid(yard);
  const tiles = yard.ground.map(row => [...row].map(ch => GROUND[ch].id));
  assert.strictEqual(groundGrid(yard), pixels);
  assert.notStrictEqual(groundGrid(MAPS.creek), pixels);
  assert.deepEqual(pixels.data, paintGround(tiles, 7).data);
});

test('四季各自复用同一张地面像素图，与原来的色表换色逐像素一致', () => {
  const base = groundGrid(yard);
  for (const season of [0, 1, 2, 3]) {
    const pixels = groundGrid(yard, season);
    assert.strictEqual(groundGrid(yard, season), pixels);
    assert.deepEqual(pixels.data, seasonGrid(base, season).data);
  }
  assert.notStrictEqual(groundGrid(yard, 0), groundGrid(yard, 1));
});
