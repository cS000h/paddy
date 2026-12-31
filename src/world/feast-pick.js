import { feastTableSize } from '../art/feast-table.js';
import { feastTeaCups } from '../art/feast-tea.js';
import { BANQUET, BANQUET_LINES as words } from '../content/banquet.js';
import { feastAllows } from '../content/feast-flow.js';
import { BODY } from '../content/body.js';
import { TEA_FEAST_CENTER, TEA_FEAST_SEATS } from '../content/maps/village.js';
import { DEPTH } from './depth.js';
import { feastPickCamera } from './feast-pick-camera.js';
import { feastDishCenter, feastPickMarks } from './feast-pick-marks.js';
import { pointOnScreen } from './screen.js';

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
  const marks = feastPickMarks(scene);
  let current, steam, presentation, focusImage;
  const view = () => game.ask('banquet', current.at, { seat: current.seat });
  const eligible = dish => dish?.left > 0 && dish.by !== hero;
  const guests = seats =>
    seats.flatMap(({ id, seat }) => {
      if (laid.get(id) !== TEA_FEAST_SEATS[seat]) return [];
      const actor = scene.villagers.find(v => v.id === id);
      const bowl = scenery.bowlAt(seat);
      return actor?.present && bowl ? [{ actor, bowl }] : [];
    });
  function publish(force = false) {
    const center = focusImage && feastDishCenter(focusImage);
    const at = center && pointOnScreen(scene, center.x, center.y);
    const anchor = at && { x: Math.round(at.x), y: Math.round(at.y) };
    const prev = presentation.anchor;
    if (!force && prev?.x === anchor?.x && prev?.y === anchor?.y) return;
    presentation = { ...presentation, anchor };
    shell.set({ feastPick: presentation });
  }
  function paint() {
    marks.clear();
    marks.hush();
    const { dishes, seats } = view();
    const { picks, focus, give, chair } = current;
    const find = id => dishes.find(d => d.id === id);
    const dish = find(focus);
    const spots = scenery.pickSpots();
    focusImage = spots.find(p => p.id === focus)?.image;
    for (const { id, image } of spots) {
      const picked = picks.includes(id);
      const given = give?.id === id;
      if (eligible(find(id)) && (picked || given || id === focus))
        marks.plate(id, image, picked || given);
    }
    if (eligible(dish) || give)
      for (const { actor, bowl } of guests(seats)) {
        if (give && actor.id !== give.to) continue;
        const source = spots.find(p => p.id === give?.id);
        marks.bowl(actor.id, bowl, !!give, source);
      }
    if (game.ask('body').thirst < BODY.thirsty && !steam) {
      const [x, y] = feastTeaCups[chair.cup];
      steam = scene.add
        .image(cx + x, cy + y - 2, 'feast:steam:0')
        .setOrigin(0.5, 1)
        .setName('feast-tea-steam')
        .setScale(0.62)
        .setDepth(DEPTH.emote - 2);
    }
    const gift = give && { to: give.to, dish: find(give.id) };
    presentation = { dish, picks: picks.map(find), gift, hero };
    publish(true);
  }
  function frame(delta) {
    if (!current) return;
    current.ms += delta;
    steam?.setTexture('feast:steam:' + (Math.floor(current.ms / 390) % 2));
    marks.hush();
    camera.frame();
    publish();
  }
  function close() {
    if (!current) return false;
    marks.clear();
    marks.restore();
    steam?.destroy();
    steam = null;
    camera.close();
    current = null;
    scene.busy = false;
    scene.hintKey = '';
    shell.set({ feastPick: null, toast: null });
    onChange();
    return true;
  }
  function confirm() {
    if (!current || shell.paused() || !feastAllows('pick', 'confirm')) return false;
    const { at, picks, give } = current;
    if (!picks.length && !give && !current.warned) {
      current.warned = true;
      shell.set({ toast: null });
      shell.toast(words.confirmEmpty);
      return true;
    }
    const out = game.dispatch('feast.sit', {
      at,
      ...(picks.length ? { picks } : {}),
      ...(give ? { give } : {}),
    });
    if (!out.ok) scene.refuse(out.reason);
    else close();
    return true;
  }
  function pickDish(id, dish) {
    current.warned = false;
    const { picks, give } = current;
    current.focus = id;
    if (!dish?.left) scene.refuse(words.noPortion);
    if (eligible(dish)) {
      if (picks.includes(id)) current.picks = picks.filter(p => p !== id);
      else if (picks.length < BANQUET.picks && dish.left > Number(give?.id === id)) picks.push(id);
    }
  }
  function passDish(actor, dish) {
    current.warned = false;
    if (current.give?.to === actor.id) current.give = null;
    else if (!current.give && eligible(dish)) {
      current.give = { to: actor.id, id: dish.id };
      if (dish.left === 1) current.picks = current.picks.filter(p => p !== dish.id);
    }
  }
  function tap(x, y) {
    if (!current || shell.paused() || !feastAllows('pick', 'pick')) return false;
    const { dishes, seats } = view();
    const dish = dishes.find(d => d.id === current.focus);
    const seated = guests(seats);
    const bowl =
      (eligible(dish) || current.give) && seated.find(p => p.bowl.getBounds().contains(x, y));
    const id = bowl ? undefined : scenery.pickAt(x, y);
    const target = bowl || seated.find(p => p.actor.sprite.getBounds().contains(x, y));
    if (id !== undefined)
      pickDish(
        id,
        dishes.find(d => d.id === id),
      );
    else if (target) passDish(target.actor, dish);
    else return true;
    paint();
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
      shell.toast(words.guide, true, true);
      onChange();
      paint();
    },
    close,
    frame,
    confirm,
    tap,
  };
}
