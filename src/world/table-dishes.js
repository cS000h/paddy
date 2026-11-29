// 屋里饭桌上摆着的菜：桌上有几样就画几只碗盘（带汤的海碗、别的浅盘），吃完没收的脏碗盘也画上，排在桌面上。
// 碗盘是 A-40 照实际大小画的（art/ware.js），冒热气交给碗口那一圈白。
// 院里灶上还有没盛走的菜时，灶上画那口锅：大铁锅拨了几份的画铁锅，一人份的画小砂锅，盛完就收。
// 只是画面：摆几样、吃不吃由规则说了算（sim/plugins/table.js、cooking.js）。每帧问一回，变了才重摆。
import { wareArt } from '../art/index.js';
import { wareOf, potOf } from '../content/table.js';
import { gridToCanvas } from './textures.js';
import { TILE } from './logic.js';

// 桌面上几只碗盘的位置（脚下中点）：相对桌子那一格脚下中点，桌子往右多占半格。
// 后排两只、前排两只；左后角让给油灯（art/room-light.js 的 oilLamp）
// 灶上那口锅的脚下：相对灶那一格脚下中点，压在灶台上原来那口铁锅的位置（art/kitchen.js 的 stove）
const POT_AT = [-1, -18];

const SPOTS = [
  [7, -12],
  [18, -12],
  [2, -8],
  [14, -8],
];

/** 一样碗盘的贴图名（第一次用时画好）。 */
function texture(scene, name) {
  const key = 'table:' + name;
  if (!scene.textures.exists(key)) scene.textures.addCanvas(key, gridToCanvas(wareArt(name).grid));
  return key;
}

/** 锚在碗盘脚下（接地影垂在桌面上，不算进脚下）。 */
function anchor(name) {
  const { grid, ax, ay } = wareArt(name);
  return [ax / grid.w, ay / grid.h];
}

/** 灶上那口锅：灶台上还有菜就画，拨过几份的（记着 pot）是大铁锅，不然是小砂锅。 */
function createStovePot(scene) {
  const stove = scene.map.objects.find(([kind]) => kind === 'stove');
  let shown = '';
  let sprite = null;
  let tick = 0;
  return () => {
    // 查询 kitchen 连菜谱册一起算，不必每帧问：隔二十帧看一眼
    if (!stove || tick++ % 20) return;
    const dishes = scene.deps.game.ask('kitchen', scene.at?.()).dishes;
    const name = !dishes.length ? '' : dishes.some(d => d.pot) ? 'wok_table' : 'claypot_table';
    if (name === shown) return;
    shown = name;
    sprite?.destroy();
    sprite = null;
    if (!name) return;
    const [, x, y] = stove;
    const foot = (y + 1) * TILE;
    sprite = scene.add
      .image((x + 0.5) * TILE + POT_AT[0], foot + POT_AT[1], texture(scene, name))
      .setOrigin(...anchor(name))
      .setDepth(foot + 0.1);
  };
}

export function createTableDishes(scene) {
  const { game } = scene.deps;
  const table = scene.map.objects.find(([, , , o]) => o?.dining);
  const stovePot = createStovePot(scene);
  let key = '';
  let sprites = [];
  return {
    frame() {
      stovePot();
      if (!table) return;
      // 盛着菜的在前，吃完脏着搁在桌上的碗盘排在后面
      const t = game.ask('table');
      // 连锅摆着的一锅只画一口锅
      const pots = new Map();
      for (const d of t.dishes.filter(x => x.whole))
        pots.set(potOf(d), (pots.get(potOf(d)) || 0) + 1);
      const names = [
        ...t.dishes.filter(d => !d.whole).map(d => (wareOf(d) || 'plate') + '_table'),
        ...[...pots.values()].map(n => (n > 1 ? 'wok' : 'claypot') + '_table'),
        ...Array(t.ware.dirty.bowl).fill('dirty_bowl'),
        ...Array(t.ware.dirty.plate).fill('dirty_plate'),
      ];
      const ids = names.join(',');
      if (ids === key) return;
      key = ids;
      for (const s of sprites) s.destroy();
      const [, x, y] = table;
      const cx = (x + 0.5) * TILE,
        foot = (y + 1) * TILE;
      sprites = names.map((name, i) => {
        const [dx, dy] = SPOTS[i % SPOTS.length];
        return scene.add
          .image(cx + dx, foot + dy, texture(scene, name))
          .setOrigin(...anchor(name))
          .setDepth(foot + 0.08 + (dy + 20) * 0.001);
      });
    },
  };
}
