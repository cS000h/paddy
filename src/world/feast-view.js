import {
  feastCups,
  feastDinerBowl,
  feastHarvestBundle,
  feastLanterns,
  feastSideStand,
  feastTableSize,
  feastPlates,
  feastRoundTable,
  feastSteam,
  feastStool,
  feastTableSetting,
} from '../art/feast-table.js';
import { feastSeated } from '../art/feast-seated.js';
import { feastBiteOffset, feastDishArt, feastFoodKind } from '../art/feast-food.js';
import { feastTeaCup, feastTeaCups } from '../art/feast-tea.js';
import { P } from '../art/palette.js';
import { objectSprite } from '../art/index.js';
import {
  TEA_FEAST_CENTER,
  TEA_FEAST_DEFAULT,
  TEA_FEAST_LEGACY,
  TEA_FEAST_SEATS,
} from '../content/maps/village.js';
import { feastEllipse, pickFeastProp } from './feast-pick.js';
import { feastDishCenter } from './feast-pick-marks.js';
import { feastSelection } from '../content/banquet.js';
import { walkable } from '../content/maps/index.js';
import { TILE, tileOf } from './logic.js';
import { gridToCanvas } from './textures.js';

const { x: cx, y: cy } = TEA_FEAST_CENTER;
const stoneTables = [
  [9, 11],
  [13, 12],
];
const stoneStools = [
  [8, 11],
  [12, 12],
  [15, 12],
];
const matches = (pairs, x, y) => pairs.some(([tx, ty]) => x === tx && y === ty);

// 同一组坐标画摆设、接点按，也给走到跟前的玩家一个查看提示。
const feastProps = [
  {
    px: 124,
    py: 199,
    depth: 211,
    key: 'festivalStand',
    make: () => feastSideStand(true),
    rx: 19,
    ry: 14,
    label: '看看秋社供桌',
    text: '红布上摆着两碗新米饭，先敬今年的好收成。',
  },
  ...[
    [116, 214],
    [151, 211],
    [266, 204],
    [283, 208],
  ].map(([px, py]) => ({
    px,
    py,
    depth: py + 7,
    key: 'basket',
    make: feastHarvestBundle,
    rx: 11,
    ry: 11,
    label: '看看稻穗篮',
    text: '竹篮里是今年新割下的稻穗，谷粒一颗挨一颗。',
  })),
].map(({ px, py, key, label, text, ...art }) => ({
  px,
  py,
  key,
  ...art,
  target: { ...tileOf(px, py + (key === 'basket' ? 7 : 0)), act: 'sign', label, text },
}));

const propAt = (x, y) => feastProps.find(p => p.target.x === x && p.target.y === y);
export const feastPropAt = (scene, x, y) => (scene.feast?.open() ? propAt(x, y)?.target : null);
export const feastPropAtPixel = (scene, px, py) =>
  scene.feast?.open() ? pickFeastProp(feastProps, px, py) : null;

// 画面上的桌面（56×34，桌裙到 cy+41）加上人身半宽，脚点进不来。
const floorFoot = (x, y) => feastEllipse(x, y - 5, 62, 40);
const oldTableCell = (x, y) =>
  stoneTables.some(([tx, ty]) => (x === tx || x === tx + 1) && y === ty);
const timber = x => TEA_FEAST_LEGACY.columns.includes(x);
const stoneOrStool = s =>
  (s.kind === 'table' && matches(stoneTables, s.x, s.y)) ||
  (s.kind === 'stool' && matches(stoneStools, s.x, s.y));

export const feastGroundWalkable = (scene, x, y) =>
  (scene.feast?.open() && oldTableCell(x, y)) || walkable(scene.map, x, y);

export function feastWalkable(scene, x, y) {
  if (!scene.feast?.open()) return walkable(scene.map, x, y);
  if (floorFoot((x + 0.5) * TILE, y * TILE + 13) < 1) return false;
  return feastGroundWalkable(scene, x, y);
}

export function feastBlocksStep(scene, px, py) {
  if (!scene.feast?.open()) return false;
  const before = floorFoot(scene.player.px, scene.player.py);
  const next = floorFoot(px, py);
  // 刚开席时脚在新桌底的玩家仍可以向外走。
  return next < 1 && next < before;
}

export const hiddenTeaTable = (scene, x, y) => scene.feast?.open() && matches(stoneTables, x, y);

export function feastVisitorRoom(x, y) {
  const px = (x + 0.5) * TILE;
  const py = y * TILE + 13;
  // 以整个人的占画范围让位，不只避开桌脚。桌前、预留凳、两头灯和供案都留空。
  return (
    !(Math.abs(px - cx) < 64 && py > cy - 31 && py < cy + 68) &&
    !(px < 153 && px > 108 && py > 145 && py < 232) &&
    !(px > 250 && px < 299 && py > 136 && py < 229) &&
    !(px > 115 && px < 222 && py < 126)
  );
}

export function feastVisitorSpot(scene, visitor, occupied) {
  if (!scene.feast?.open() || feastVisitorRoom(visitor.x, visitor.y)) return visitor;
  const clearSpots = [
    [14, 6],
    [18, 6],
    [16, 5],
    [19, 13],
    [20, 10],
  ];
  const best = clearSpots
    .filter(([x, y]) => feastVisitorRoom(x, y) && walkable(scene.map, x, y) && !occupied(x, y))
    .sort(
      ([ax, ay], [bx, by]) =>
        Math.abs(ax - visitor.x) +
        Math.abs(ay - visitor.y) -
        Math.abs(bx - visitor.x) -
        Math.abs(by - visitor.y),
    )[0];
  return best ? { x: best[0], y: best[1], dir: 'down' } : visitor;
}

export function createFeastView(scene) {
  const old = scene.scenery.filter(
    s =>
      s.kind.startsWith('feast') ||
      (s.kind === 'stool' && timber(s.x) && Math.abs(s.y - TEA_FEAST_LEGACY.row) === 1),
  );
  const stones = scene.scenery.filter(
    s => stoneOrStool(s) || (s.kind === 'lantern' && s.x === 7 && (s.y === 8 || s.y === 13)),
  );
  const counter = scene.scenery.find(s => s.kind === 'teaCounter')?.sprite;
  for (const s of old) s.sprite.setVisible(false);

  const base = [];
  const settings = [];
  const bowls = [];
  let steam = null;
  let bite = null;
  const courses = new Map();
  let layout = null;
  let painted = '';
  const texture = (key, make) => {
    if (!scene.textures.exists(key)) scene.textures.addCanvas(key, gridToCanvas(make()));
    return key;
  };
  const add = (list, x, y, depth, key, make, ox = 0.5, oy = 0.5) => {
    const image = scene.add.image(x, y, texture('feast:' + key, make));
    list.push(image.setOrigin(ox, oy).setDepth(depth));
    return image;
  };
  const clear = list => {
    for (const image of list) image.destroy();
    list.length = 0;
  };
  const top = cy + 42;
  function setLayout(open) {
    layout = open;
    clear(base);
    bowls.length = 0;
    steam = null;
    clearBite();
    for (const s of stones) s.sprite.setVisible(!open);
    counter?.setVisible(!open);
    if (!open) {
      add(base, 140, 145, 156, 'dailyStand', () => feastSideStand(false));
      add(base, 147, 195, 201, 'basket', feastHarvestBundle);
      add(base, 185, 162, 167, 'stool', () => feastStool());
      for (const [x, y] of stoneTables)
        add(base, x * TILE + 16, y * TILE + 2, (y + 1) * TILE + 1, 'teaBowl', () =>
          feastTableSetting('teaBowl'),
        );
      return;
    }
    if (counter)
      add(
        base,
        counter.x,
        counter.y,
        counter.depth,
        'festivalTeaCounter',
        () => objectSprite('teaCounter', 0, 'feast').grid,
        counter.originX,
        counter.originY,
      );
    add(base, 133, 151, 151, 'sideLanterns', feastLanterns, 0.5, 1);
    add(base, 273, 138, 138, 'sideLanterns', feastLanterns, 0.5, 1);
    for (const prop of feastProps) add(base, prop.px, prop.py, prop.depth, prop.key, prop.make);
    for (const [i, c] of TEA_FEAST_SEATS.entries())
      add(
        base,
        c.px,
        c.py + 2,
        c.py + 3,
        i === TEA_FEAST_DEFAULT ? 'stool:player' : 'stool',
        () => feastStool(i === TEA_FEAST_DEFAULT),
        0.5,
        0.23,
      );
    add(
      base,
      cx,
      cy,
      cy + 17,
      'round',
      feastRoundTable,
      0.5,
      feastTableSize.originY / feastTableSize.height,
    );
    for (const [dx, dy] of feastCups)
      bowls.push(add(base, cx + dx, cy + dy, top + 0.5, 'dinerBowl', feastDinerBowl));
    for (const [dx, dy] of feastTeaCups)
      add(base, cx + dx, cy + dy, top + 0.5, 'teaCup', feastTeaCup);
    steam = add(base, cx, cy - 22, top + 1, 'steam:0', () => feastSteam(0));
    steam.setVisible(false);
  }

  function render(open, dishes) {
    if (layout !== open) setLayout(open);
    const key = JSON.stringify([
      open,
      dishes.map(d => [d.id, d.base, d.quality, d.portions, d.left, d.common]),
    ]);
    if (painted === key) return;
    painted = key;
    clear(settings);
    courses.clear();
    if (!open) return;
    const pot = dishes.find(d => d.common);
    if (pot) course(pot, 0, -5, top + 0.1, true);
    steam?.setVisible(!!pot?.left);
    const plates = dishes.filter(d => !d.common);
    plates.slice(0, feastPlates.length).forEach((d, i) => {
      const [dx, dy] = feastPlates[i];
      const scale = i >= 7 ? 0.7 : 1;
      course(d, dx, dy, top + 0.2 + i / 100, false, scale).setScale(scale);
    });
  }

  function course(dish, dx, dy, depth, pot = false, scale = 1) {
    const food = feastSelection(dish);
    const kind = feastFoodKind(food);
    const key = [pot ? 'pot' : 'dish', dish.base, dish.quality, dish.portions, dish.left].join(':');
    const [ox, oy] = feastBiteOffset(
      kind,
      dish.portions,
      Math.min(dish.left, dish.portions - 1),
      pot,
    );
    const image = add(settings, cx + dx, cy + dy, depth, key, () =>
      feastDishArt(food, dish.portions, dish.left, pot),
    );
    courses.set(dish.id, {
      image,
      dx: dx + ox * scale,
      dy: dy + oy * scale,
      kind,
      burnt: dish.quality === 'burnt',
    });
    return image;
  }

  function clearBite() {
    bite?.image.destroy();
    bite?.dots.forEach(dot => dot.destroy());
    bite = null;
  }

  function showBite(id, diner, step, { from = null, arc = null } = {}) {
    clearBite();
    const dish = courses.get(id);
    const to = feastCups[diner];
    if (!dish || !to) return;
    const start = from ? { dx: from.x - cx, dy: from.y - cy } : dish;
    const { kind, burnt } = dish;
    const image = scene.add
      .image(cx + start.dx, cy + start.dy, 'feast:morsel:' + kind + ':' + burnt)
      .setDepth(top + 2);
    const dots =
      arc === 'persimmon'
        ? [0.16, 0.32, 0.48, 0.64, 0.8].map(u => {
            const x = Math.round(cx + start.dx + (to[0] - start.dx) * u);
            const y = Math.round(cy + start.dy + (to[1] - start.dy) * u - 14 * u * (1 - u) - 2 * u);
            return scene.add
              .rectangle(x, y, 2, 2, P.c1)
              .setDepth(top + 1.9)
              .setName('feast-arc-persimmon')
              .setVisible(false);
          })
        : [];
    bite = { image, from: start, to, elapsed: 0, step, lift: from ? 14 : 8, dots };
  }

  function moveBite(delta) {
    if (!bite) return;
    bite.elapsed += delta;
    const { elapsed, step, from, to, image, lift, dots } = bite;
    if (elapsed >= step * 0.9) return clearBite();
    const t = Math.min(1, elapsed / Math.min(step * 0.55, 240));
    image.setPosition(
      Math.round(cx + from.dx + (to[0] - from.dx) * t),
      Math.round(cy + from.dy + (to[1] - from.dy) * t - lift * t * (1 - t) - 2 * t),
    );
    dots.forEach((dot, i) => dot.setVisible(t >= (i + 1) * 0.16));
  }

  return {
    render,
    sitting(look, dir, pose) {
      return texture(['feast', 'sit', look, dir, pose].join(':'), () =>
        feastSeated(look, dir, pose),
      );
    },
    dishPoint(id) {
      const c = courses.get(id);
      return c ? { x: cx + c.dx, y: cy + c.dy } : null;
    },
    seatPoint(seat) {
      const cup = feastCups[TEA_FEAST_SEATS[seat]?.cup];
      return cup ? { x: cx + cup[0], y: cy + cup[1] } : null;
    },
    flashDish(id) {
      const image = courses.get(id)?.image;
      if (image)
        scene.tweens.add({
          targets: image,
          scaleX: image.scaleX * 1.15,
          scaleY: image.scaleY * 1.15,
          duration: 160,
          yoyo: true,
          repeat: 1,
        });
    },
    showBite,
    clearBite,
    pickSpots: () =>
      Array.from(courses, ([id, { image, kind, burnt }]) => ({ id, image, kind, burnt })),
    bowlAt: seat => bowls[TEA_FEAST_SEATS[seat]?.cup],
    pickAt(x, y) {
      return [...courses].findLast(([, { image }]) => {
        const { x: cx, y: cy } = feastDishCenter(image);
        return ((x - cx) / (11 * image.scaleX)) ** 2 + ((y - cy) / (6 * image.scaleY)) ** 2 <= 1;
      })?.[0];
    },
    frame(breath, delta) {
      moveBite(delta);
      if (!steam) return;
      const phase = Math.floor(breath / 390) % 2;
      steam.setTexture(texture('feast:steam:' + phase, () => feastSteam(phase)));
    },
    destroy() {
      counter?.setVisible(true);
      clearBite();
      clear(base);
      clear(settings);
    },
  };
}
