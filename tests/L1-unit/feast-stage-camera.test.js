import assert from 'node:assert/strict';
import test from 'node:test';
import { tea, TEA_FEAST_SEATS } from '../../src/content/maps/village.js';
import { stageFraming } from '../../src/world/feast-stage-camera.js';
import { fitView } from '../../src/world/logic.js';

test('桌面放映的桌面与各座位在顶栏、工具栏之间', () => {
  const height = 800;
  const { y, zoom, above, below, bottom } = stageFraming(1280, height, 3, false);
  const project = wy => (wy - y) * zoom + height / 2;
  for (const seat of TEA_FEAST_SEATS) assert.ok(project(seat.py - 30) >= above - 0.001);
  assert.ok(project(bottom) <= height - below + 0.001);
});

for (const [width, height] of [
  [640, 300],
  [844, 390],
]) {
  test(width + '×' + height + ' 放映用整数缩放，至少与平时一样大', () => {
    const { zoom: normal } = fitView(width, height, tea);
    const { y, zoom, above, top } = stageFraming(width, height, normal, true);
    assert.ok(Number.isInteger(zoom) && zoom >= 2 && zoom >= normal);
    assert.ok((top - y) * zoom + height / 2 >= above - 0.001);
  });
}

test('640×300 放不下桌腿时先保上排头顶', () => {
  const height = 300;
  const { y, zoom, above, below, top, bottom } = stageFraming(640, height, 2, true);
  const project = wy => (wy - y) * zoom + height / 2;
  assert.equal(project(top), above);
  assert.ok(project(bottom) > height - below);
});
