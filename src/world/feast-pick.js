import { feastTableSize } from '../art/feast-table.js';
import { feastTeaCups } from '../art/feast-tea.js';
import { BANQUET, BANQUET_LINES as words } from '../content/banquet.js';
import { BODY } from '../content/body.js';
import { TEA_FEAST_CENTER, TEA_FEAST_SEATS } from '../content/maps/village.js';
import { DEPTH } from './depth.js';
import { showEmote } from './emotes.js';
import { feastPickCamera } from './feast-pick-camera.js';

const { x: cx, y: cy } = TEA_FEAST_CENTER;
export const feastEllipse = (x, y, rx, ry) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
export const feastSurface = (x, y) => feastEllipse(x, y, feastTableSize.rx, feastTableSize.ry) <= 1;
export const seatAtPixel = (x, y) =>
  TEA_FEAST_SEATS.findIndex(c => Math.abs(x - c.px) <= 7 && Math.abs(y - c.py) <= 6);
export const seatAtTile = (x, y) => TEA_FEAST_SEATS.findIndex(c => c.x === x && c.y === y);
export function pickFeastProp(props, px, py) {
  return props
    .filter(p => Math.abs(px - p.px) <= p.rx && Math.abs(py - p.py) <= p.ry)
    .sort((a, b) => b.depth - a.depth)[0]?.target;
}
export function createFeastPicker(scene, scenery, laid, hero, onChange) {
  const { game, shell } = scene.deps;
  const camera = feastPickCamera(scene);
  let current = null;
  let steam = null;
  const nodes = [];
  const view = () => game.ask('banquet', current.at, { seat: current.seat });
  const clear = () => nodes.splice(0).forEach(n => n.destroy());
  const eligible = dish => dish?.left > 0 && dish.by !== hero;
  const guests = seats =>
    scene.villagers.filter(actor => {
      const row = seats.find(s => s.id === actor.id);
      return (
        row &&
        laid.get(actor.id) === TEA_FEAST_SEATS[row.seat] &&
        actor.present &&
        actor.sprite.texture.key.startsWith('feast:sit:')
      );
    });
  function paint(flash = null) {
    clear();
    const { dishes, seats } = view();
    const { picks, focus, give, chair } = current;
    const find = id => dishes.find(d => d.id === id);
    const dish = find(focus);
    for (const { id, image } of scenery.pickSpots()) {
      const picked = picks.includes(id);
      const given = give?.id === id;
      if (!eligible(find(id)) || (!picked && !given && id !== focus)) continue;
      const key = picked && given ? 'both' : picked ? 'picked' : given ? 'given' : 'focus';
      const mark = scene.add
        .image(image.x, image.y, 'feast-mark:' + key)
        .setOrigin(image.originX, image.originY)
        .setScale(image.scaleX, image.scaleY)
        .setDepth(image.depth + 1)
        .setName('feast-mark:' + id);
      nodes.push(mark);
      if (id === flash)
        scene.tweens.add({ targets: mark, alpha: { from: 0.2, to: 1 }, duration: 90, repeat: 2 });
    }
    if (eligible(dish) || give) {
      for (const actor of guests(seats)) {
        if (give && actor.id !== give.to) continue;
        const badge = scene.add
          .image(actor.px, actor.py - 27, give ? 'feast-bowl:given' : 'feast-bowl:offer')
          .setName('feast-bowl:' + actor.id)
          .setDepth(DEPTH.emote + 1)
          .setOrigin(0.5, 1)
          .setAlpha(give ? 1 : 0.58);
        nodes.push(badge);
      }
    }
    const thirsty = game.ask('body').thirst < BODY.thirsty;
    if (thirsty && !steam) {
      const [x, y] = feastTeaCups[chair.cup];
      steam = scene.add
        .image(cx + x, cy + y - 2, 'feast:steam:0')
        .setOrigin(0.5, 1)
        .setName('feast-tea-steam')
        .setScale(0.62)
        .setDepth(DEPTH.emote - 2);
    }
    const gift = give && { to: give.to, dish: find(give.id) };
    shell.set({ feastPick: { dish, picks: picks.map(find), gift, thirsty, hero } });
  }
  function frame(delta) {
    if (!current) return;
    current.ms += delta;
    steam?.setTexture('feast:steam:' + (Math.floor(current.ms / 390) % 2));
    camera.frame();
  }
  function dismiss(actor) {
    if (actor?.emote?.texture?.key !== 'emote:bowl') return;
    actor.emote.destroy();
    actor.emote = null;
  }
  function close() {
    if (!current) return false;
    clear();
    steam?.destroy();
    steam = null;
    dismiss(scene.villagers.find(v => v.id === current.give?.to));
    camera.close();
    current = null;
    scene.busy = false;
    scene.hintKey = '';
    shell.set({ feastPick: null });
    onChange();
    return true;
  }
  function confirm() {
    if (!current || shell.paused()) return false;
    const { at, picks, give } = current;
    const out = game.dispatch('feast.sit', {
      at,
      ...(picks.length ? { picks } : {}),
      ...(give ? { give } : {}),
    });
    if (!out.ok) scene.refuse(out.reason);
    else close();
    return true;
  }
  function tap(x, y) {
    if (!current || shell.paused()) return false;
    const { dishes, seats } = view();
    const id = scenery.pickAt(x, y);
    if (id !== undefined) {
      const dish = dishes.find(d => d.id === id);
      current.focus = id;
      const { picks, give } = current;
      if (!dish?.left) scene.refuse(words.noPortion);
      if (eligible(dish)) {
        if (picks.includes(id)) current.picks = picks.filter(p => p !== id);
        else if (picks.length < BANQUET.picks && dish.left > Number(give?.id === id))
          picks.push(id);
      }
      paint(id);
      return true;
    }
    const target = guests(seats).find(actor => actor.sprite.getBounds().contains(x, y));
    if (target && current.give?.to === target.id) {
      current.give = null;
      dismiss(target);
      paint();
    } else if (target && !current.give) {
      const dish = dishes.find(d => d.id === current.focus);
      if (!eligible(dish)) return true;
      current.give = { to: target.id, id: dish.id };
      if (dish.left === 1) current.picks = current.picks.filter(p => p !== dish.id);
      showEmote(scene, target, 'bowl');
      paint();
    }
    return true;
  }
  return {
    active: () => current,
    open(at, chair) {
      camera.open();
      current = {
        at,
        chair,
        seat: TEA_FEAST_SEATS.indexOf(chair),
        picks: [],
        focus: null,
        give: null,
        ms: 0,
      };
      scene.player.stop();
      scene.busy = true;
      scene.cursor.setVisible(false);
      onChange();
      paint();
    },
    close,
    frame,
    confirm,
    tap,
  };
}
