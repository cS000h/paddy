import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FEASTS } from '../../src/content/almanac.js';
import { MAPS, walkable } from '../../src/content/maps/index.js';
import { ON_MAP, mapOfPlace } from '../../src/content/people.js';
import { ITEMS } from '../../src/content/items.js';
import { HOPE_SCENES, HOPE_SHOW_SPOTS } from '../../src/content/hope-scenes.js';
import { SCENES } from '../../src/content/scenes.js';
import { ATTRS } from '../../src/content/traits.js';
import { FEAST_GIFTS, HOPE_THINGS } from '../../src/content/hopes-things.js';
import { hopeSceneDef, revealSpot } from '../../src/sim/hope-scenes.js';

function check(kind, params, gifts, who = 'gui') {
  for (const phase of ['prep', 'day']) {
    const id = 'hope.' + kind + '.' + phase;
    assert.equal(SCENES[id], HOPE_SCENES[id]);
    const d = hopeSceneDef({ id, a: who }, { kind, params });
    const copy = [...d.story, ...d.say, ...d.opts.map(o => o.label)];
    assert.ok(d.story.length && d.say.length === 2 && new Set(d.say).size === 2, id);
    for (const line of copy)
      assert.doesNotMatch(line, /[{}]|在去|去去|出来出来|端出摆|杂货铺杂货铺/);
    for (const opt of d.opts) {
      assert.ok(opt.label.length <= 10, opt.label);
      if (opt.check) assert.ok(Object.hasOwn(ATTRS, opt.check.attr), opt.label);
    }
    if (phase === 'day') {
      assert.equal(d.place, params.place);
      assert.deepEqual(
        d.opts.map(o => o.key),
        ['watch', 'call', 'arrange', 'leave'],
      );
      assert.equal(d.opts.find(o => o.key === 'call').check.attr, 'renqing');
    } else {
      assert.equal(d.place, null);
      const rows = d.opts.filter(o => o.cost);
      assert.deepEqual(
        rows.flatMap(o => Object.keys(o.cost)),
        gifts,
      );
      for (const row of rows)
        for (const [item, n] of Object.entries(row.cost)) {
          assert.ok(Object.hasOwn(ITEMS, item) && n > 0, row.label);
          assert.notEqual(row.label, ITEMS[item].name);
        }
    }
  }
}

test('四件局面各项齐全，物件分类与各节令都填出通顺的台词和对口礼', () => {
  assert.equal(Object.keys(HOPE_SCENES).length, 4);
  for (const thing of [
    'pickle',
    'rice',
    'melon',
    'tea',
    'herbTea',
    'fan',
    'calligraphy',
    'freshFish',
    'net',
    'hoe',
  ]) {
    check('fame', { thing, place: 'tea', day: 38 }, HOPE_THINGS[thing].gifts);
  }
  for (const [feast, f] of Object.entries(FEASTS)) {
    const year = feast === 'newyear' ? 56 : 0;
    check(
      'feastPrep',
      { feast, place: f.place || 'tea', day: year + f.season * 14 + f.day },
      FEAST_GIFTS[feast],
    );
  }
  const prep = (thing, a) =>
    hopeSceneDef(
      { id: 'hope.fame.prep', a },
      {
        kind: 'fame',
        params: { thing, place: 'tea', day: 38 },
      },
    );
  const pickle = prep('pickle', 'gui').opts.find(o => o.key === 'give.radish');
  assert.match(pickle.label, /萝卜配坛/);
  assert.deepEqual(pickle.cost, { radish: 2 });
  const writing = prep('calligraphy', 'qiao').opts.find(o => o.key === 'give.oldCoin');
  assert.match(writing.label, /旧铜钱压纸角/);
  assert.deepEqual(writing.cost, { oldCoin: 2 });
});

test('每张揭晓场地的可走站位都认得，两人不重叠，不挪赴约或节令定点', () => {
  for (const [place, anchors] of Object.entries(HOPE_SHOW_SPOTS)) {
    const { spots } = MAPS[mapOfPlace(place)];
    for (const key of anchors)
      assert.ok(spots[key] && walkable(MAPS[mapOfPlace(place)], ...spots[key].slice(0, 2)), key);
    for (const a of ON_MAP) {
      for (const b of ON_MAP.filter(who => who !== a)) {
        const r = { value: {}, spots: {}, fixed: {}, waiting: null };
        const first = revealSpot(r, a, place);
        assert.ok(first, place + ' ' + a);
        r.value[a] = place;
        r.spots[a] = first;
        const second = revealSpot(r, b, place);
        assert.ok(second, place + ' ' + b);
        assert.notDeepEqual(spots[first].slice(0, 2), spots[second].slice(0, 2));
        r.fixed[a] = { place, spot: first };
        assert.equal(revealSpot(r, a, place), null);
        r.waiting = b;
        assert.equal(revealSpot(r, b, place), null);
      }
    }
  }
});
