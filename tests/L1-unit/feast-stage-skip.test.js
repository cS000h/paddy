import assert from 'node:assert/strict';
import test from 'node:test';
import { createFeastStage } from '../../src/world/feast-stage.js';

function makeStage(film, dishes = []) {
  const shell = { paused: () => false, set() {}, toast() {} };
  const image = {
    setOrigin() {
      return this;
    },
    setDepth() {
      return this;
    },
    setName() {
      return this;
    },
    setScale() {
      return this;
    },
    setPosition() {
      return this;
    },
  };
  const scene = {
    deps: { shell },
    player: { id: 'hero', px: 0, py: 0 },
    villagers: [],
    children: { list: [] },
    textures: { exists: () => false },
    add: { image: () => image },
    tweens: { killTweensOf() {}, add() {} },
  };
  const scenery = { clearBite() {}, showBite() {}, pickSpots: () => [], flashDish() {} };
  let portions = -1;
  let done = 0;
  const stage = createFeastStage(scene, scenery, film, {
    hero: 'hero',
    seats: [],
    dishes,
    onPortions: count => (portions = count),
    onDone: () => done++,
  });
  return { stage, counts: () => ({ portions, done }) };
}

const film = {
  total: 5000,
  bites: [],
  segments: [
    { at: 0, dur: 2500, kind: 'raise', pose: 'raise' },
    { at: 2500, dur: 1000, kind: 'bite', who: 'shi', id: 1 },
    { at: 3500, dur: 1500, kind: 'close' },
  ],
};

test('开席放映按一下只跳到开席结尾，席间继续逐口放映', () => {
  const { stage, counts } = makeStage(film);
  stage.frame(500);
  assert.equal(stage.progress().elapsed, 500);
  assert.equal(stage.skip(), true);
  assert.equal(stage.progress().elapsed, 2500);
  assert.equal(stage.done(), false);
  assert.deepEqual(counts(), { portions: -1, done: 0 });

  stage.frame(10);
  assert.equal(stage.done(), false);
  assert.deepEqual(counts(), { portions: 1, done: 0 });
  assert.equal(stage.progress().elapsed, 2510);
});

test('席间按一下跳到整段放映结尾，已上完的菜和收尾回调只结算一次', () => {
  const { stage, counts } = makeStage(film);
  stage.frame(2600);
  assert.equal(stage.skip(), true);
  assert.equal(stage.done(), true);
  assert.equal(stage.progress().elapsed, film.total);
  assert.deepEqual(counts(), { portions: Infinity, done: 1 });
  assert.equal(stage.skip(), false);
  assert.deepEqual(counts(), { portions: Infinity, done: 1 });
});

test('等主角夹菜时按一下跳过也算席间到头，不会停在等待里', () => {
  const heroFilm = {
    total: 4000,
    bites: [],
    segments: [
      { at: 0, dur: 2000, kind: 'raise', pose: 'raise' },
      { at: 2000, dur: 2000, kind: 'bite', who: 'hero', id: 1 },
    ],
  };
  const { stage, counts } = makeStage(heroFilm, [{ id: 1, name: '土豆炖豆子' }]);
  stage.frame(0);
  stage.frame(2000);
  assert.ok(stage.progress().waiting);
  assert.equal(stage.done(), false);
  assert.equal(stage.skip(), true);
  assert.equal(stage.done(), true);
  assert.equal(stage.progress().waiting, null);
  assert.deepEqual(counts(), { portions: Infinity, done: 1 });
});
