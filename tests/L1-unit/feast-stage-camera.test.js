import assert from 'node:assert/strict';
import test from 'node:test';
import { TEA_FEAST_SEATS } from '../../src/content/maps/village.js';
import { stageFraming } from '../../src/world/feast-stage-camera.js';

for (const [width, height, normalZoom, compact] of [
  [640, 300, 2, true],
  [1280, 800, 3, false],
]) {
  test(width + '×' + height + ' 的桌面和各座位在顶栏、工具栏之间', () => {
    const { y, zoom, above, below, bottom } = stageFraming(width, height, normalZoom, compact);
    const project = wy => (wy - y) * zoom + height / 2;
    for (const seat of TEA_FEAST_SEATS) assert.ok(project(seat.py - 30) >= above - 0.001);
    assert.ok(project(bottom) <= height - below + 0.001);
  });
}

test('空间只够桌面和座位时，桌腿下沿超出留白，最上排人物仍在顶栏下方', () => {
  const height = 286;
  const { y, zoom, above, below, top, edge, bottom } = stageFraming(640, height, 2, true);
  const project = wy => (wy - y) * zoom + height / 2;
  assert.equal(project(top), above);
  assert.ok(project(edge) <= height - below);
  assert.ok(project(bottom) > height - below);
});
