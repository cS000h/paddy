import { feastTableSize } from '../art/feast-table.js';
import { feastTeaCups } from '../art/feast-tea.js';
import { BANQUET, BANQUET_LINES } from '../content/banquet.js';
import { BODY } from '../content/body.js';
import { PEOPLE } from '../content/people.js';
import { DEPTH } from './depth.js';
import { TEA_FEAST_CENTER, TEA_FEAST_SEATS } from '../content/maps/village.js';

export const feastEllipse = (x, y, rx, ry) =>
  ((x - TEA_FEAST_CENTER.x) / rx) ** 2 + ((y - TEA_FEAST_CENTER.y) / ry) ** 2;

export const feastSurface = (x, y) => feastEllipse(x, y, feastTableSize.rx, feastTableSize.ry) <= 1;

export const seatAtPixel = (x, y) =>
  TEA_FEAST_SEATS.findIndex(c => Math.abs(x - c.px) <= 7 && Math.abs(y - c.py) <= 6);

export const seatAtTile = (x, y) => TEA_FEAST_SEATS.findIndex(c => c.x === x && c.y === y);

export function pickFeastProp(props, px, py) {
  return props
    .filter(p => Math.abs(px - p.px) <= p.rx && Math.abs(py - p.py) <= p.ry)
    .sort((a, b) => b.depth - a.depth)[0]?.target;
}

const { x: cx, y: cy } = TEA_FEAST_CENTER;
const words = BANQUET_LINES;

export function createFeastPicker(scene, scenery, hero, onChange) {
  const { game, shell } = scene.deps;
  let current = null;
  const ink = () => scene.add.graphics().setDepth(DEPTH.emote - 2);
  const text = (x, y, line, button = false, size = '9px') =>
    scene.add
      .text(x, y, line, {
        fontFamily: "'Dao Serif', serif",
        fontSize: button ? '10px' : size,
        color: button ? '#fff6df' : '#352e24',
        backgroundColor: button ? '#38584e' : '#faf0d9',
        padding: { x: button ? 9 : 2, y: button ? 5 : 1 },
      })
      .setOrigin(0.5)
      .setResolution(4)
      .setDepth(DEPTH.emote - 1);
  const view = () => game.ask('banquet', { ...current.at, choosing: true });
  const dishName = (dishes, id) => dishes.find(d => d.id === id)?.name ?? '';
  const clear = () => {
    for (const node of current.nodes) node.destroy();
    current.nodes = [];
  };
  function position() {
    if (!current?.card) return;
    const area = scene.cameras.main.worldView;
    const edge = cx - area.left >= area.right - cx ? cx - 121 : cx + 121;
    const x = Math.max(area.left + 56, Math.min(area.right - 56, edge));
    const y = Math.max(area.top + 44, Math.min(area.bottom - 46, cy));
    current.card.setPosition(x, y);
  }
  function paint() {
    clear();
    const { dishes, seats } = view();
    const { picks, focus, give, chair } = current;
    const dish = dishes.find(d => d.id === focus);
    const detail = dish
      ? (dish.by === hero ? words.ownDish : PEOPLE[dish.by].name + words.carriedBy) +
        (!dish.left
          ? ' · ' + words.noPortion
          : dish.left === 1
            ? ' · ' + words.last
            : dish.common && dish.left === 2
              ? ' · ' + words.nearEmpty
              : '')
      : words.choose;
    const marks = ink();
    for (const spot of scenery.pickSpots()) {
      if (!picks.includes(spot.id) && spot.id !== focus && spot.id !== give?.id) continue;
      marks.lineStyle(1, spot.id === give?.id ? 0xb27645 : 0x507965, 0.9);
      marks.strokeEllipse(spot.x, spot.y, spot.width + 3, spot.height + 2);
    }
    for (const { id, seat } of seats) {
      if (!dish?.left || dish.by === hero) break;
      const { px, py } = TEA_FEAST_SEATS[seat];
      marks.lineStyle(1, give?.to === id ? 0xb27645 : 0xeee1ad, 0.9);
      marks.strokeEllipse(px, py + 7, 13, 5);
    }
    const [tx, ty] = feastTeaCups[chair.cup];
    if (game.ask('body').thirst < BODY.thirsty) {
      marks.lineStyle(1, 0xd5ac63, 0.8);
      marks.strokeEllipse(cx + tx, cy + ty, 11, 8);
      current.nodes.push(text(cx + tx, cy + ty - 9, words.tea, false, '7px'));
    }
    const paper = ink();
    paper.fillStyle(0xfaf0d9, 0.96).fillRoundedRect(-53, -36, 106, 81, 4);
    paper.lineStyle(1, 0x967950, 0.8).strokeRoundedRect(-53, -36, 106, 81, 4);
    paper.fillStyle(0xa9654b).fillRect(-39, -36, 78, 1);
    const selection = picks.map(id => dishName(dishes, id)).join('、');
    const gift = give && words.offered + PEOPLE[give.to].name + '：' + dishName(dishes, give.id);
    current.confirm = text(24, 30, words.taste, true).setName('feast-pick-confirm');
    current.cancel = text(-24, 30, words.cancel, true);
    const title = dish ? dish.name : words.choose;
    const info = (dish ? detail : words.chooseNeighbor).replace(' · ', '\n');
    current.card = scene.add
      .container(0, 0, [
        paper,
        text(0, -25, title),
        text(0, -11, info, false, '8px').setName('feast-pick-detail'),
        text(0, 4, selection ? words.selected + selection : '', false, '7px'),
        text(0, 14, gift || '', false, '8px').setName('feast-pick-status'),
        current.confirm,
        current.cancel,
      ])
      .setDepth(DEPTH.emote + 1)
      .setName('feast-pick-card');
    current.nodes.push(marks, current.card);
    position();
  }
  function close() {
    if (!current) return;
    clear();
    current = null;
    scene.busy = false;
    scene.hintKey = '';
    shell.set({ hint: null });
    onChange();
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
    if (current.confirm.getBounds().contains(x, y)) return confirm();
    if (current.cancel.getBounds().contains(x, y)) return (close(), true);
    const { dishes, seats } = view();
    const spot = scenery.pickSpots().findLast(s => s.bounds.contains(x, y));
    if (spot) {
      const dish = dishes.find(d => d.id === spot.id);
      current.focus = spot.id;
      if (dish.left && dish.by !== hero) {
        const { picks, give } = current;
        if (picks.includes(dish.id)) current.picks = picks.filter(id => id !== dish.id);
        else if (picks.length < BANQUET.picks && dish.left > Number(give?.id === dish.id))
          picks.push(dish.id);
      }
      paint();
      return true;
    }
    const to = seats.find(({ seat }) => {
      const { px, py } = TEA_FEAST_SEATS[seat];
      return Math.abs(x - px) <= 10 && y >= py - 19 && y <= py + 9;
    });
    const dish = dishes.find(d => d.id === current.focus);
    if (to && dish?.left && dish.by !== hero) {
      const next = { to: to.id, id: dish.id };
      if (current.give?.to === next.to && current.give.id === next.id) current.give = null;
      else {
        current.give = next;
        if (dish.left === 1) current.picks = current.picks.filter(id => id !== dish.id);
      }
      paint();
    }
    return true;
  }
  return {
    active: () => current,
    open(at, chair) {
      current = { at, chair, nodes: [], picks: [], focus: null, give: null };
      scene.player.stop();
      scene.busy = true;
      scene.cursor.setVisible(false);
      shell.set({ hint: { text: words.taste, verb: words.taste, ok: true, inScene: true } });
      onChange();
      paint();
    },
    close,
    position,
    confirm,
    tap,
  };
}
