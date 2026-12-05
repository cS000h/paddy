import {
  feastCups,
  feastHarvestBundle,
  feastLanterns,
  feastSeated,
  feastSideStand,
  feastTableSize,
  feastPlates,
  feastPot,
  feastRoundTable,
  feastSteam,
  feastStool,
  feastTableSetting,
} from '../art/feast-table.js';
import { BANQUET } from '../content/banquet.js';
import { RECIPES } from '../content/recipes.js';
import { walkable } from '../content/maps/index.js';
import { TILE, tileOf } from './logic.js';
import { gridToCanvas } from './textures.js';

const cx = ((BANQUET.firstX + BANQUET.lastX + 1) / 2) * TILE - 12;
const cy = (BANQUET.row + 0.5) * TILE + 13;
const ellipse = (x, y, rx, ry) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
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
export function feastPropAtPixel(scene, px, py) {
  if (!scene.feast?.open()) return null;
  return feastProps
    .filter(p => Math.abs(px - p.px) <= p.rx && Math.abs(py - p.py) <= p.ry)
    .sort((a, b) => b.depth - a.depth)[0]?.target;
}

const chair = (dx, dy, dir) => ({ px: cx + dx, py: cy + dy, dir });
// 凳子围成一圈，下边只放两只斜角凳；靠正南留出上菜的走道。
export const guestChairs = [
  chair(-16, -22, 'down'),
  chair(16, -22, 'down'),
  chair(-55, 4, 'right'),
  chair(43, -18, 'left'),
  chair(52, 17, 'left'),
  chair(29, 36, 'up'),
];
export const playerChair = { ...chair(-28, 32, 'up'), x: 10, y: 12 };
// 画面可挪桌，宴席规则仍用原来的席号；到新座后才翻译到旧坐标。
export const ruleChair = { x: BANQUET.firstX, y: BANQUET.row + 1, dir: 'up' };

export const feastSurface = (x, y) => ellipse(x, y, feastTableSize.rx, feastTableSize.ry) <= 1;
export const hitPlayerChair = (x, y) =>
  Math.abs(x - playerChair.px) <= 7 && Math.abs(y - playerChair.py) <= 6;

const floorFoot = (x, y) => ellipse(x, y - 5, 40, 22);
const oldTableCell = (x, y) =>
  stoneTables.some(([tx, ty]) => (x === tx || x === tx + 1) && y === ty);
const timber = x => x >= BANQUET.firstX && x <= BANQUET.lastX;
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
      (s.kind === 'stool' && timber(s.x) && Math.abs(s.y - BANQUET.row) === 1),
  );
  const stones = scene.scenery.filter(
    s => stoneOrStool(s) || (s.kind === 'lantern' && s.x === 7 && (s.y === 8 || s.y === 13)),
  );
  for (const s of old) s.sprite.setVisible(false);

  const base = [];
  const settings = [];
  let steam = null;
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
    steam = null;
    for (const s of stones) s.sprite.setVisible(!open);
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
    add(base, 133, 151, 151, 'sideLanterns', feastLanterns, 0.5, 1);
    add(base, 273, 138, 138, 'sideLanterns', feastLanterns, 0.5, 1);
    for (const prop of feastProps) add(base, prop.px, prop.py, prop.depth, prop.key, prop.make);
    for (const c of [...guestChairs, playerChair])
      add(
        base,
        c.px,
        c.py + 2,
        c.py + 3,
        c === playerChair ? 'stool:player' : 'stool',
        () => feastStool(c === playerChair),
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
      add(base, cx + dx, cy + dy, top, 'riceCup', () => feastTableSetting('riceCup'));
    add(base, cx, cy - 5, top + 0.1, 'pot', feastPot);
    steam = add(base, cx, cy - 22, top + 1, 'steam:0', () => feastSteam(0));
  }

  function render(open, dishes) {
    if (layout !== open) setLayout(open);
    const key = JSON.stringify([open, dishes.map(d => [d.id, d.left])]);
    if (painted === key) return;
    painted = key;
    clear(settings);
    if (!open) return;
    const shown = Math.max(6, dishes.length);
    for (let i = 0; i < shown && i < feastPlates.length; i++) {
      const d = dishes[i];
      const [dx, dy] = feastPlates[i];
      const state = !d ? 'placeBowl' : d.left ? 'fullPlate' : 'emptyBowl';
      const variant = i % 3;
      const recipe = d && RECIPES.find(([name]) => name === d.base);
      const selection = recipe && {
        base: recipe[0],
        method: recipe[1],
        items: recipe[2],
        spices: recipe[3],
        quality: d.quality,
      };
      const key = [state, variant, d?.left, selection?.base, selection?.quality].join(':');
      const plate = add(settings, cx + dx, cy + dy, top + 0.2 + i / 100, key, () =>
        feastTableSetting(state, variant, d?.left ?? 0, selection),
      );
      if (i >= 7) plate.setScale(0.7);
    }
  }

  return {
    render,
    sitting(look, dir, pose) {
      return texture(['feast', 'sit', look, dir, pose].join(':'), () =>
        feastSeated(look, dir, pose),
      );
    },
    frame(breath) {
      if (!steam) return;
      const phase = Math.floor(breath / 390) % 2;
      steam.setTexture(texture('feast:steam:' + phase, () => feastSteam(phase)));
    },
    destroy() {
      clear(base);
      clear(settings);
    },
  };
}
