import { FEASTS } from '../content/almanac.js';
import { BANQUET_LINES } from '../content/banquet.js';
import { PEOPLE } from '../content/people.js';
import { findPath, TILE } from './logic.js';
import { frameOf } from './textures.js';
import { tileOccupied } from './target.js';
import { showEmote } from './emotes.js';
import { feastBites, feastPortions } from './feast-film.js';

import {
  createFeastView,
  feastSurface,
  feastWalkable,
  guestChairs,
  hitPlayerChair,
  playerChair,
  ruleChair,
} from './feast-view.js';
const same = (a, b) => a?.x === b?.x && a?.y === b?.y;
const quiet = {
  open: () => false,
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
  const scenery = createFeastView(scene);
  const hero = game.ask('hero').id;
  const table = () =>
    game.ask('banquet', same(scene.player.tile, playerChair) ? ruleChair : scene.at());
  const laid = new Map();
  let session,
    film,
    heroChair,
    wasOpen = false;
  let breath = 0;

  function costume(actor, chair, pose) {
    actor.sprite.setPosition(chair.px, chair.py + 5);
    actor.sprite.setDepth(chair.py + 5);
    const key = scenery.sitting(actor.look, chair.dir, pose);
    if (actor.sprite.texture.key !== key) actor.sprite.setTexture(key);
    actor.shadow.setPosition(chair.px, chair.py + 8).setDepth(chair.py - 0.5);
  }

  function stand(actor) {
    if (!actor.sprite.texture.key.startsWith('feast:sit:')) return;
    actor.sprite.setTexture('person:' + actor.look, frameOf(actor.dir, 'stand'));
    actor.sync();
  }

  function seatPose(important) {
    if (!important) return 'rest';
    const phase = film.elapsed - 500 - (film.count - 1) * film.step;
    return phase < film.step * 0.55 ? 'reach' : 'bite';
  }

  function updateActors(view) {
    const guests = view.seats.filter(s => s.id !== hero);
    for (const actor of scene.villagers) {
      const index = guests.findIndex(s => s.id === actor.id);
      const spot = guestChairs[index];
      if (!spot) {
        if (laid.delete(actor.id)) {
          stand(actor);
          actor.retime(actor.plan, actor.wet, true);
        }
        continue;
      }
      if (
        laid.get(actor.id) !== spot ||
        actor.px !== spot.px ||
        actor.py !== spot.py ||
        !actor.present
      ) {
        actor.stop();
        actor.work.hide();
        actor.px = spot.px;
        actor.py = spot.py;
        actor.leaving = false;
        actor.commuting = false;
        actor.setVisible(true);
      }
      actor.dir = spot.dir;
      costume(actor, spot, seatPose(film?.active === actor.id));
      laid.set(actor.id, spot);
    }

    heroChair = view.sat && same(playerChair, scene.player.tile) ? playerChair : null;
    if (heroChair) costume(scene.player, heroChair, seatPose(film?.active === hero));
    else if (wasOpen) stand(scene.player);
  }
  function sync() {
    const view = table();
    const changed = wasOpen !== view.open;
    if (wasOpen && !view.open && film) finish(false);
    session = view;
    if (view.open || changed) updateActors(view.open ? view : { ...view, seats: [] });
    wasOpen = view.open;
    draw();
  }

  function draw() {
    if (!session) return;
    const dishes = film ? feastPortions(session.dishes, film.bites, film.count) : session.dishes;
    scenery.render(session.open, dishes);
  }

  function finish(card = true) {
    const last = film;
    if (!last) return false;
    film = null;
    scenery.clearBite();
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
    scenery.frame(breath, delta);
    if (film) {
      film.elapsed += delta;
      const count = Math.max(0, Math.floor((film.elapsed - 500) / film.step) + 1);
      if (count > film.bites.length) finish();
      else if (count > film.count) {
        film.count = count;
        const { who, id, reaction } = film.bites[count - 1];
        film.active = who;
        draw();
        const diner =
          who === hero
            ? guestChairs.length
            : session.seats.filter(s => s.id !== hero).findIndex(s => s.id === who);
        scenery.showBite(id, diner, film.step);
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
    const reason = h.open && h.reason === BANQUET_LINES.where ? '' : h.reason;
    return {
      text: reason || (h.serving ? '把' + h.dish.name + '端上圆桌' : '在圆桌边坐下'),
      verb: h.verb,
      ok: !reason,
    };
  }

  function use() {
    const here = scene.player.tile;
    const start = choose();
    if (!start.open || (session.result && start.reason)) return scene.refuse(start.reason);
    const done = () => {
      scene.player.face(playerChair.dir);
      const h = choose();
      if (h.reason) return scene.refuse(h.reason);
      const at = ruleChair;
      const out = game.dispatch(
        h.serving ? 'feast.put' : 'feast.sit',
        h.serving ? { at, id: h.dish.id } : { at },
      );
      if (!out.ok) scene.refuse(out.reason);
      else {
        // 端菜与落座只传逻辑席号；留给存档的仍是实际站得住的那一格。
        game.dispatch('person.place', scene.at());
        if (h.serving) shell.toast(h.dish.name + '摆上了圆桌。');
      }
    };
    const walk = (x, y) =>
      feastWalkable(scene, x, y) && (same(here, { x, y }) || !tileOccupied(scene, x, y));
    const path = findPath(walk, here, playerChair);
    if (!path) return scene.refuse('暂时走不到空位。');
    scene.player.walk(path, done);
  }

  function tap(wx, wy) {
    if (!session?.open || !(feastSurface(wx, wy) || hitPlayerChair(wx, wy))) return false;
    use();
    return true;
  }
  return {
    open: () => session?.open === true,
    target: (x, y) =>
      session?.open &&
      (feastSurface((x + 0.5) * TILE, (y + 0.5) * TILE) ||
        (x === playerChair.x && y === playerChair.y))
        ? { x, y, act: 'feast' }
        : null,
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
      scenery.destroy();
      heroChair = null;
    },
  };
}
