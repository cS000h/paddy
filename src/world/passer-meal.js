import { feastSeated, wareArt } from '../art/index.js';
import { feastStool } from '../art/feast-table.js';
import { TILE } from './logic.js';
import { createCarryLayers } from './carry-actors.js';
import { frameOf, gridToCanvas } from './textures.js';

function texture(scene, key, make) {
  if (!scene.textures.exists(key)) scene.textures.addCanvas(key, gridToCanvas(make()));
  return key;
}

export function passerStool(scene, seat) {
  const x = seat.x * TILE + 8;
  const y = seat.y * TILE + 13;
  const key = texture(scene, 'feast:passer-stool', feastStool);
  return scene.add
    .image(x, y, key)
    .setOrigin(0.5, 0.8)
    .setDepth(y - 0.25);
}

export function passerMeal(scene, actor) {
  const key = texture(scene, 'held:bowl_held', () => wareArt('bowl_held').grid);
  const bowl = scene.add.image(0, 0, key).setVisible(false);
  const carry = createCarryLayers(scene, bowl);
  let seated = false;
  let compatible = true;

  function stand() {
    if (!seated) return;
    seated = false;
    actor.sprite.setTexture('person:' + actor.look, frameOf(actor.dir, 'stand'));
  }

  function poseAt(seat, pose) {
    if (!seat || !compatible) return null;
    const key = ['feast', 'passer', actor.look, seat.dir, pose].join(':');
    try {
      return texture(scene, key, () => feastSeated(actor.look, seat.dir, pose));
    } catch {
      // 未见过的换装组合仍能用走路贴图端碗，演出不必停下。
      compatible = false;
      return null;
    }
  }

  return {
    supports(seat) {
      return !!poseAt(seat, 'rest') && !!poseAt(seat, 'bite');
    },
    show(seat, pose) {
      const seatedKey = poseAt(seat, pose);
      if (!seatedKey) {
        stand();
        carry.show(actor);
        return;
      }
      carry.hide(actor);
      seated = true;
      actor.sprite.setTexture(seatedKey);
      const bite = pose === 'bite' ? 4 : 0;
      bowl
        .setOrigin(0.5, 0.5)
        .setPosition(actor.sprite.x + 2, actor.sprite.y - 12 - bite)
        .setDepth(actor.py + 0.25)
        .setVisible(true);
    },
    destroy() {
      stand();
      carry.destroy(actor);
      bowl.destroy();
    },
  };
}
