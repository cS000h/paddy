import { feastTableSetting } from '../art/index.js';
import { FEASTS } from '../content/almanac.js';
import { BANQUET } from '../content/banquet.js';
import { RECIPES } from '../content/recipes.js';
import { PEOPLE } from '../content/people.js';
import { walkable } from '../content/maps/index.js';
import { findPath, TILE } from './logic.js';
import { frameOf, gridToCanvas } from './textures.js';
import { tileOccupied } from './target.js';
import { showEmote } from './emotes.js';
import { feastBites, feastPortions } from './feast-film.js';

const row = BANQUET.row;
const center = x => (x + 0.5) * TILE;
const bottom = (row + 1) * TILE;
const seats = map =>
  Object.entries(map.spots)
    .filter(([k]) => k.startsWith('feast.'))
    .map(([, [x, y, dir]]) => ({ x, y, dir }));
const same = (a, b) => a?.x === b?.x && a?.y === b?.y;
const quiet = {
  sync() {},
  frame() {},
  onFacts() {},
  destroy() {},
  target() {
    return null;
  },
  skip() {
    return false;
  },
  tap() {
    return false;
  },
  seated() {
    return false;
  },
};

export function createFeast(scene) {
  if (scene.map.id !== FEASTS.qiushe.place) return quiet;
  const { game, shell } = scene.deps;
  const chairs = seats(scene.map);
  const hero = game.ask('hero').id;
  const table = () => game.ask('banquet', scene.at());
  const laid = new Map();
  let session,
    film,
    heroChair,
    wasOpen = false;
  let painted = '';
  let sprites = [];
  let breath = 0;

  function costume(actor, chair, eating = false) {
    actor.sprite.setPosition(actor.px, actor.py + (chair.dir === 'up' ? 3 : 4));
    actor.sprite.setFrame(frameOf(chair.dir, eating ? 'raise' : 'stand'));
  }

  function updateActors(view) {
    const targets = new Map(view.seats.map(s => [s.id, s]));
    for (const actor of scene.villagers) {
      const spot = targets.get(actor.id);
      if (!spot) {
        if (laid.delete(actor.id)) actor.sync();
        continue;
      }
      if (!same(laid.get(actor.id), spot) || !same(actor.tile, spot) || !actor.present) {
        actor.stop();
        actor.work.hide();
        actor.place(spot);
        actor.leaving = false;
        actor.commuting = false;
        actor.setVisible(true);
      }
      actor.face(spot.dir);
      const active =
        film?.active === actor.id ||
        (!view.result &&
          view.seats.indexOf(spot) === Math.floor(breath / 700) % view.seats.length &&
          breath % 700 < 260);
      costume(actor, spot, active);
      laid.set(actor.id, spot);
    }
    const chair = targets.get(hero);
    heroChair = view.sat && same(chair, scene.player.tile) ? chair : null;
    if (heroChair) costume(scene.player, heroChair, film?.active === hero);
    else if (wasOpen) scene.player.sync();
  }

  function render(view, dishes) {
    const key = JSON.stringify([view.open, dishes.map(d => [d.id, d.left])]);
    if (painted === key) return;
    painted = key;
    for (const spr of sprites) spr.destroy();
    const stuff = view.open
      ? dishes.map((d, i) => ({
          x: center(BANQUET.firstX) - 3 + (i % 5) * 13 + (i > 4 ? 2 : 0),
          y: bottom - (i > 4 ? 11 : 14),
          state: d.left ? 'fullPlate' : 'emptyBowl',
          variant: i % 3,
          left: d.left,
          dish: d,
        }))
      : [BANQUET.firstX, BANQUET.lastX].map(x => ({
          x: center(x),
          y: bottom - 11,
          state: 'teaBowl',
          variant: 0,
          left: 0,
        }));
    sprites = stuff.map(({ x, y, state, variant, left, dish }, i) => {
      const recipe = dish && RECIPES.find(([name]) => name === dish.base);
      const selection = recipe && {
        base: recipe[0],
        method: recipe[1],
        items: recipe[2],
        spices: recipe[3],
        quality: dish.quality,
      };
      const texture = ['feast', state, variant, left, selection?.base, selection?.quality].join(
        ':',
      );
      if (!scene.textures.exists(texture))
        scene.textures.addCanvas(
          texture,
          gridToCanvas(feastTableSetting(state, variant, left, selection)),
        );
      return scene.add
        .image(x, y, texture)
        .setOrigin(0.5, 0.5)
        .setDepth(bottom + 0.1 + i / 100);
    });
  }

  function sync() {
    const view = table();
    const changed = wasOpen !== view.open;
    if (wasOpen && !view.open && film) finish(false);
    session = view;
    if (view.open || changed) updateActors(view);
    wasOpen = view.open;
    draw();
  }

  function draw() {
    if (!session) return;
    const dishes = film ? feastPortions(session.dishes, film.bites, film.count) : session.dishes;
    render(session, dishes);
  }

  function finish(card = true) {
    const last = film;
    if (!last) return false;
    film = null;
    scene.busy = false;
    scene.hintKey = '';
    draw();
    if (card)
      shell.set({ modal: { kind: 'feastResult', result: last.result, brought: last.brought } });
    return true;
  }

  function frame(delta) {
    if (!session?.open) return;
    breath += delta;
    if (film) {
      film.elapsed += delta;
      const count = Math.max(0, Math.floor((film.elapsed - 500) / film.step) + 1);
      if (count > film.bites.length) finish();
      else if (count > film.count) {
        film.count = count;
        const { who, reaction } = film.bites[count - 1];
        film.active = who;
        draw();
        if (reaction) {
          const actor = scene.villagers.find(v => v.id === who);
          showEmote(
            scene,
            actor,
            reaction.kind === 'praise' ? 'heart' : reaction.kind === 'bad' ? 'sweat' : 'note',
          );
          shell.toast(PEOPLE[who].name + '：' + reaction.line);
        }
      }
    }
    updateActors(session);
  }

  function onFacts(facts) {
    if (facts.some(f => f.type === 'feast.put')) sync();
    const fact = facts.find(f => f.type === 'feast.sat');
    if (!fact) return;
    sync();
    const r = fact.data;
    const guestIds = session.seats.map(s => s.id).filter(id => id !== r.who);
    const bites = feastBites(r, guestIds, r.who);
    const brought = session.dishes.filter(d => d.by === r.who).map(d => d.name);
    film = {
      bites,
      brought,
      result: r,
      elapsed: 0,
      count: 0,
      step: 8800 / Math.max(1, bites.length),
    };
    scene.player.stop();
    scene.busy = true;
    shell.toast('开席了。再按一下可略过。');
    draw();
  }

  function choose() {
    const dish = game.ask('table').hands[0];
    const b = table();
    // 同一站位可以先放菜，再按一下落座；桌边仍有菜但已摆满时也能落座。
    const serving = dish && (b.canPut || !b.canSit);
    return {
      dish,
      serving,
      open: b.open,
      reason: serving ? b.putWhy : b.sitWhy,
      verb: serving ? '端上桌' : '坐下',
    };
  }

  function hint() {
    const h = choose();
    return {
      text: h.reason || (h.serving ? '把' + h.dish.name + '端上长桌' : '在长桌边坐下'),
      verb: h.verb,
      ok: !h.reason,
    };
  }

  function use(x) {
    const here = scene.player.tile;
    const start = choose();
    if (!start.open || (session.result && start.reason)) return scene.refuse(start.reason);
    const done = () => {
      const h = choose();
      if (h.reason) return scene.refuse(h.reason);
      const at = scene.at();
      const out = game.dispatch(
        h.serving ? 'feast.put' : 'feast.sit',
        h.serving ? { at, id: h.dish.id } : { at },
      );
      if (!out.ok) scene.refuse(out.reason);
      else if (h.serving) shell.toast(h.dish.name + '摆上了长桌。');
    };
    const walk = (tx, ty) =>
      walkable(scene.map, tx, ty) && (same(here, { x: tx, y: ty }) || !tileOccupied(scene, tx, ty));
    const paths = chairs
      .filter(c => walk(c.x, c.y))
      .map(c => ({ ...c, path: findPath(walk, here, c) }))
      .filter(c => c.path)
      .sort((a, b) => a.path.length - b.path.length || Math.abs(a.x - x) - Math.abs(b.x - x));
    if (!paths.length) return scene.refuse(start.reason || '暂时走不到空位。');
    const next = paths[0];
    scene.player.walk(next.path, () => {
      scene.player.face(next.dir);
      done();
    });
  }

  function tap(wx, wy) {
    const x = Math.floor(wx / TILE);
    // 桌面和坐着的人的脸可能叠在一格，只截取横过木桌的窄条。
    if (x < BANQUET.firstX || x > BANQUET.lastX || wy < bottom - 17 || wy > bottom - 6)
      return false;
    use(x);
    return true;
  }

  return {
    target: (x, y) =>
      y === row && x >= BANQUET.firstX && x <= BANQUET.lastX ? { x, y, act: 'feast' } : null,
    sync,
    frame,
    onFacts,
    tap,
    hint,
    use,
    skip: () => finish(),
    seated: v => laid.has(v.id),
    destroy() {
      film = null;
      laid.clear();
      sprites = [];
      heroChair = null;
    },
  };
}
