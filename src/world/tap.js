// 点了世界里的一个位置（鼠标、手指轻点）：避开旁人走过去；那儿有人、过客、小事、物件、地或水，就做该做的事。
import { farmable, actAt } from '../content/maps/index.js';
import { tileOf, findPath, standBeside, dirTo } from './logic.js';
import { decorAt, decorOnWater, poke } from './interactions.js';
import { approachPaddy, doPaddy, paddyTarget, sceneWaterSource } from './paddy.js';
import { tileOccupied } from './target.js';
import { standForStallOwner } from './stall-owners.js';
import { feastPropAtPixel, feastWalkable, hiddenTeaTable } from './feast-view.js';

export function tapAt(scene, wx, wy) {
  const { shell, platform } = scene.deps;
  // 轮到夹菜时点按仍能接着放映，其他时候也不能把误触当成离席。
  if (scene.feast?.staging()) {
    scene.feast.nudge();
    return;
  }
  if (scene.feast?.pick?.(wx, wy)) return;
  if (scene.performer?.active && !shell.paused()) scene.performer.stop();
  if (scene.busy || shell.paused()) return;
  platform.audio.unlock();
  scene.approaching = null;
  const from = scene.player.tile;
  if (scene.plotTag?.tap(wx, wy) || scene.feast?.tap(wx, wy)) return;
  const person = scene.villagers.find(
    v => v.present && Math.abs(v.px - wx) < 10 && wy < v.py + 4 && wy > v.py - 28,
  );
  const visitor = !person && scene.extras?.visitorNearPixel(wx, wy);
  const owner = !person && !visitor && scene.extras?.stallOwners?.nearPixel(wx, wy);
  const pulse = !person && !visitor && !owner && scene.extras?.eventNearPixel(wx, wy);
  const actor = person || visitor || owner || pulse;
  const prop = !actor && feastPropAtPixel(scene, wx, wy);
  const tile =
    prop ||
    (person
      ? person.tile
      : visitor
        ? visitor.tile
        : owner
          ? owner.walker.tile
          : pulse
            ? { x: pulse.x, y: pulse.y }
            : tileOf(wx, wy));
  const thing =
    !actor &&
    (prop || (!hiddenTeaTable(scene, tile.x, tile.y) && actAt(scene.map, tile.x, tile.y)));
  const farm = !actor && !thing && farmable(scene.map, tile.x, tile.y);
  const lotus = !actor && !thing && decorOnWater(scene, tile.x, tile.y);
  const water = !actor && !thing && !lotus && sceneWaterSource(scene, tile.x, tile.y);
  const decor = lotus || (!actor && !thing && !farm && !water && decorAt(scene, tile.x, tile.y));

  // 只认自己的身形。脚下是田也能点自己，头部盖住邻格时让给那里的互动。
  const { player } = scene;
  const onSelf = Math.abs(wx - player.px) < 7 && wy >= player.py - 26 && wy <= player.py;
  const underfoot = tile.x === from.x && tile.y === from.y;
  if (onSelf && !actor && !thing && !decor && !water && (underfoot || !farm)) {
    player.stop();
    return scene.deps.intents.emit('book');
  }

  const ignore = person || visitor || owner?.walker || null;
  const walk = (x, y) =>
    feastWalkable(scene, x, y) &&
    ((x === from.x && y === from.y) || !tileOccupied(scene, x, y, ignore));

  const harvest = !actor && !thing && paddyTarget(scene, tile.x, tile.y, true);
  if (harvest) {
    const stand = approachPaddy(walk, from, harvest);
    if (!stand) return;
    return scene.player.walk(stand.path, () => {
      scene.player.face(stand.dir);
      doPaddy(scene, stand.target);
    });
  }

  if (!actor && !thing && !farm && !water && !decor) {
    if (tileOccupied(scene, tile.x, tile.y)) return;
    const path = findPath(walk, from, tile);
    if (path) {
      scene.effects.mark(tile.x, tile.y);
      scene.player.walk(path);
    }
    return;
  }

  // 已经紧挨着目标时，直接转身互动，不必绕路
  const nearNow = Math.max(Math.abs(from.x - tile.x), Math.abs(from.y - tile.y)) <= 1;
  const finish = dir => {
    scene.approaching = null;
    if (dir) scene.player.face(dir);
    if (person) {
      // 他停下来等你，可点的时候他可能正迈到半步：只要走到了跟前就说话，不扑空
      const here = scene.player.tile;
      const t = person.tile;
      if (person.present && Math.max(Math.abs(here.x - t.x), Math.abs(here.y - t.y)) <= 1) {
        scene.player.face(dirTo(here, t));
        return scene.talk(person);
      }
      return;
    }
    if (visitor) return scene.extras.interactVisitor(visitor);
    if (owner) return scene.extras.stallOwners.interact(owner);
    if (pulse) return scene.extras.interactEvent(pulse);
    if (prop) {
      if (scene.feast?.open()) return scene.touch(prop);
      return;
    }
    if (decor) return poke(scene, decor);
    scene.hintKey = '';
    scene.act();
  };

  if (nearNow && actor) {
    return finish(from.x === tile.x && from.y === tile.y ? scene.player.dir : dirTo(from, tile));
  }

  const stand = owner
    ? standForStallOwner(walk, from, tile, { x: owner.sx, y: owner.sy })
    : standBeside(walk, from, tile);
  if (!stand) return;
  scene.approaching = person || visitor || owner?.walker || null;
  scene.player.walk(stand.path, () => finish(stand.dir));
}
