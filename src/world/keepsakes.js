// 院里的成就摆件和稻穗纪念（G-31），屋里展陈位上摆的稀罕物：摆哪几件、在哪儿都问规则（查询 yard.keepsakes），这里只照着摆。
// 挂在正屋上的压在房子前面（房子的脚下在门那一格），放在地上的按脚下和人、物件前后遮挡。
import { keepsakeArt, itemIcon, displayArt, Grid } from '../art/index.js';
import { gridToCanvas } from './textures.js';
import { TILE } from './logic.js';

// 正屋门那一格的脚下（content/maps/yard.js 的 house.hero 在第 9 行）
const HOUSE_FOOT = 10 * TILE;

/** 物品图标裁掉四周空白，摆在屋里展陈位上用。 */
function trimmed(id) {
  const g = itemIcon(id);
  let [x0, y0, x1, y1] = [g.w, g.h, -1, -1];
  for (let y = 0; y < g.h; y++)
    for (let x = 0; x < g.w; x++)
      if (g.opaque(x, y)) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
  if (x1 < 0) return g;
  return new Grid(x1 - x0 + 1, y1 - y0 + 1).blit(g, -x0, -y0);
}

/** 屋里展陈位上摆着的（查询 display）：压在窗台、书架、书案那件物件上面一层。 */
function shownIn(scene) {
  if (scene.map.id !== 'cottage') return [];
  return scene.deps.game
    .ask('display')
    .spots.filter(s => s.item)
    .flatMap(s => {
      const host = scene.scenery.find(x => x.kind === s.on);
      if (!host) return [];
      const { sprite } = host;
      return [
        {
          id: 'show:' + s.id + ':' + s.item,
          art: s.item,
          x: sprite.x + s.off[0],
          y: sprite.y + s.off[1],
          depth: sprite.depth + 0.1,
        },
      ];
    });
}

export function createKeepsakes(scene) {
  const sprites = new Map();

  function texture(name) {
    const key = 'keepsake:' + name;
    if (!scene.textures.exists(key)) scene.textures.addCanvas(key, gridToCanvas(keepsakeArt(name)));
    return key;
  }

  function sync() {
    const list = scene.map.indoor ? [] : scene.deps.game.ask('yard.keepsakes', scene.map.id);
    const shown = shownIn(scene);
    const want = new Set([...list, ...shown].map(k => k.id));
    for (const [id, s] of sprites)
      if (!want.has(id)) {
        s.destroy();
        sprites.delete(id);
      }
    for (const k of shown) {
      if (sprites.has(k.id)) continue;
      // A-40 画了摆出来的样子的用它（锚在脚下，影子垂在台面上）；别的照旧用裁过的物品图标
      const own = displayArt(k.art);
      const key = 'shown:' + k.art;
      if (!scene.textures.exists(key))
        scene.textures.addCanvas(key, gridToCanvas(own ? own.grid : trimmed(k.art)));
      const [ox, oy] = own ? [own.ax / own.grid.w, own.ay / own.grid.h] : [0.5, 1];
      sprites.set(k.id, scene.add.image(k.x, k.y, key).setOrigin(ox, oy).setDepth(k.depth));
    }
    for (const k of list) {
      if (sprites.has(k.id)) continue;
      const s = scene.add
        .image(k.x, k.y, texture(k.art))
        .setOrigin(0, 1)
        .setDepth(k.wall ? HOUSE_FOOT + 0.3 : k.y + 0.2);
      sprites.set(k.id, s);
    }
  }

  function destroy() {
    for (const s of sprites.values()) s.destroy();
    sprites.clear();
  }

  return { sync, destroy };
}
