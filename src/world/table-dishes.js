// 屋里饭桌上摆着的菜：桌上有几样就画几只碗盘（带汤的海碗、别的浅盘），吃完没收的脏碗盘也画上，排在桌面上。
// 碗盘是 A-40 照实际大小画的（art/ware.js），冒热气交给碗口那一圈白。
// 只是画面：摆几样、吃不吃由规则说了算（sim/plugins/table.js）。每帧问一回桌上有什么，变了才重摆。
import { wareArt } from '../art/index.js';
import { wareOf } from '../content/table.js';
import { gridToCanvas } from './textures.js';
import { TILE } from './logic.js';

// 桌面上几只碗盘的位置（脚下中点）：相对桌子那一格脚下中点，桌子往右多占半格。
// 后排两只、前排两只；左后角让给油灯（art/room-light.js 的 oilLamp）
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

export function createTableDishes(scene) {
  const { game } = scene.deps;
  const table = scene.map.objects.find(([, , , o]) => o?.dining);
  let key = '';
  let sprites = [];
  return {
    frame() {
      if (!table) return;
      // 盛着菜的在前，吃完脏着搁在桌上的碗盘排在后面
      const t = game.ask('table');
      const names = [
        ...t.dishes.map(d => (wareOf(d) || 'plate') + '_table'),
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
