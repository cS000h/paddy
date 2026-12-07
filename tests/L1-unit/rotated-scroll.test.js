import assert from 'node:assert/strict';
import test from 'node:test';
import { dragAxis, pickScroller } from '../../src/platform/rotated-scroll.js';
import { viewport } from '../../src/platform/web.js';

test('竖持时物理向右是游戏画面向上', () => {
  const globals = {
    innerWidth: 390,
    innerHeight: 844,
    matchMedia: () => ({ matches: true, addEventListener() {} }),
    addEventListener() {},
  };
  const previous = Object.getOwnPropertyDescriptors(globalThis);
  Object.assign(globalThis, globals);
  try {
    const view = viewport({ style: {}, classList: { toggle() {} } });
    assert.equal(view.size().rotated, true);
    assert.deepEqual(view.toLocalDelta(32, 0), { x: 0, y: -32 });
  } finally {
    for (const key of Object.keys(globals)) {
      if (previous[key]) Object.defineProperty(globalThis, key, previous[key]);
      else delete globalThis[key];
    }
  }
});

test('累计位移超过八像素才按主轴开始拖动', () => {
  assert.equal(dragAxis({ x: 0, y: -8 }), null);
  assert.equal(dragAxis({ x: 3, y: 4 }), null);
  assert.equal(dragAxis({ x: 1, y: -9 }), 'y');
  assert.equal(dragAxis({ x: -10, y: 3 }), 'x');
});

test('按所选方向跳过不能滚的节点，找到最近的可滚祖先', () => {
  const node = (parentElement, scrollWidth, scrollHeight, overflowX, overflowY) => ({
    parentElement,
    scrollWidth,
    scrollHeight,
    clientWidth: 20,
    clientHeight: 20,
    style: { overflowX, overflowY },
  });
  const outer = node(null, 20, 60, 'hidden', 'auto');
  const gifts = node(outer, 60, 20, 'scroll', 'auto');
  const hidden = node(gifts, 60, 60, 'hidden', 'visible');
  const leaf = node(hidden, 20, 20, 'auto', 'scroll');
  const style = el => el.style;
  assert.equal(pickScroller(leaf, 'y', style), outer);
  assert.equal(pickScroller(leaf, 'x', style), gifts);
  assert.equal(pickScroller(outer, 'x', style), null);
});
