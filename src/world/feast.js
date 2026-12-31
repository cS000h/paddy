import { tea, TEA_FEAST_DEFAULT, TEA_FEAST_SEATS } from '../content/maps/village.js';
import { BANQUET_LINES } from '../content/banquet.js';
import { feastAllows, feastOpen, feastPhase, feastUi } from '../content/feast-flow.js';
import { STAGE_TEXT } from '../content/feast-stage.js';
import { findPath, TILE } from './logic.js';
import { frameOf } from './textures.js';
import { tileOccupied } from './target.js';
import { feastFilm, feastPortions } from './feast-film.js';
import { feastStageCamera } from './feast-stage-camera.js';
import { createFeastStage } from './feast-stage.js';
import { createFeastAfter } from './feast-after.js';
import { createFeastWarmup } from './feast-warmup.js';

import { createFeastView, feastWalkable } from './feast-view.js';
import { createFeastPicker, feastSurface, seatAtPixel, seatAtTile } from './feast-pick.js';
const same = (a, b) => a?.x === b?.x && a?.y === b?.y;
const quiet = {
  open: () => false,
  phase: () => 'closed',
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
  quiet: () => false,
  staging: () => false,
  speaker: () => null,
};

export function createFeast(scene) {
  if (scene.map.id !== tea.id) return quiet;
  const { game, shell, intents } = scene.deps;
  const scenery = createFeastView(scene);
  const hero = game.ask('hero').id;
  const table = () => game.ask('banquet', scene.at());
  const laid = new Map();
  const after = createFeastAfter(scene, laid);
  const picker = createFeastPicker(scene, scenery, laid, hero, sync);
  const stageCamera = feastStageCamera(scene);
  const warmup = createFeastWarmup(scene, scenery);
  const offCancel = intents.on(
    'cancel',
    () => !shell.paused() && feastAllows(currentPhase(), 'cancel') && picker.close(),
  );
  let session, playing, stage;
  let breath = 0;
  let heroAway = false;

  function currentPhase() {
    return feastPhase({
      open: session?.open === true,
      picker: !!picker.active(),
      staging: !!stage,
      result: !!session?.result,
      modal: shell.get().modal?.kind,
      minute: session?.result ? game.ask('clock').minute : 0,
    });
  }

  function publishPhase() {
    const phase = currentPhase();
    const stageUi = feastUi(phase, 'stage');
    const state = shell.get();
    if (state.feastPhase === phase && state.feastStage === stageUi) return phase;
    shell.set({ feastPhase: phase, feastStage: stageUi });
    return phase;
  }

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

  function updateActors(view) {
    const film = feastUi(currentPhase(), 'stage');
    const here = film
      ? null
      : new Set(
          game
            .ask('residents')
            .filter(p => p.map === 'tea' && p.visible)
            .map(p => p.id),
        );
    const guests = view.seats.filter(s => s.id !== hero && (!here || here.has(s.id)));
    for (const actor of scene.villagers) {
      const seat = guests.find(s => s.id === actor.id)?.seat;
      const spot = TEA_FEAST_SEATS[seat];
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
      costume(actor, spot, film ? stage.pose(actor.id) : after.pose(actor.id));
      laid.set(actor.id, spot);
    }

    const seat = picker.active()?.chair ?? TEA_FEAST_SEATS[view.result?.playerSeat];
    if (!heroAway && same(seat, scene.player.tile))
      costume(scene.player, seat, film ? stage.pose(hero) : 'rest');
    else stand(scene.player);
  }
  function sync() {
    const active = picker.active();
    const view = active ? game.ask('banquet', active.at, { seat: active.seat }) : table();
    if (active && !view.open) return picker.close();
    const wasOpen = session?.open === true;
    const changed = wasOpen !== view.open;
    session = view;
    if (wasOpen && !view.open && playing) finish(false);
    if (view.open || changed) updateActors(view.open ? view : { ...view, seats: [] });
    draw(playing ? playing.count : 0);
    publishPhase();
  }

  function draw(count = 0) {
    if (!session) return;
    if (playing) playing.count = count;
    const dishes = playing
      ? feastPortions(playing.dishes, playing.bites, Math.min(playing.bites.length, count))
      : session.dishes;
    scenery.render(session.open, dishes);
  }

  function finish(card = true) {
    const last = playing;
    if (!last) return false;
    stage?.clear();
    stage = null;
    playing = null;
    stageCamera.close();
    scenery.clearBite();
    scene.busy = false;
    scene.hintKey = '';
    shell.set({ toast: null });
    scenery.render(!!session?.open, feastPortions(last.dishes, last.bites, last.bites.length));
    updateActors(session ?? { seats: [] });
    scene.updateHint();
    if (card) {
      shell.set({ modal: { kind: 'feastResult', result: last.result, brought: last.brought } });
      publishPhase();
    }
    return true;
  }

  function frame(delta) {
    if (!session?.open) return;
    breath += delta;
    scenery.frame(breath, delta);
    picker.frame(delta);
    if (stage) {
      stageCamera.frame();
      stage.frame(delta);
    } else {
      warmup.frame({
        open: session.open,
        seats: session.seats,
        dishes: session.dishes,
        quiet: feastUi(currentPhase(), 'picker') || !!session.result,
        breath,
      });
    }
    after.frame(breath, currentPhase());
    if (session) updateActors(session);
    publishPhase();
  }

  function onFacts(facts) {
    if (facts.some(f => f.type === 'feast.put')) sync();
    const fact = facts.find(f => f.type === 'feast.sat');
    if (!fact) return;
    picker.close();
    sync();
    const r = fact.data;
    heroAway = false;
    const brought = session.dishes.filter(d => d.by === r.who).map(d => d.name);
    const seated = session.seats.map(s => ({ ...s, ...TEA_FEAST_SEATS[s.seat] }));
    playing = { bites: [], brought, result: r, dishes: session.dishes, count: 0 };
    draw(0);
    const film = feastFilm({
      result: r,
      tastes: r.tastes,
      reactions: r.reactions,
      dishes: session.dishes,
      seats: seated,
      dishPoint: scenery.dishPoint,
      hero: r.who,
      day: r.day,
    });
    playing.bites = film.bites;
    stage = createFeastStage(scene, scenery, film, {
      hero: r.who,
      dishes: session.dishes,
      seats: seated,
      phase: currentPhase,
      onPortions: count => draw(count),
      onDone: () => finish(true),
    });
    stageCamera.open();
    scene.player.stop();
    scene.busy = true;
    shell.set({ toast: null });
    publishPhase();
    shell.toast(STAGE_TEXT.open, false, true);
    scene.updateHint();
    stage.frame(0);
    updateActors(session);
    publishPhase();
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
    const phase = currentPhase();
    if (feastUi(phase, 'stage')) return null;
    const h = choose();
    if (
      feastUi(phase, 'afterDialog') &&
      h.open &&
      session?.result &&
      h.reason === BANQUET_LINES.done
    ) {
      const text = BANQUET_LINES.afterTitle;
      return { text, verb: text, ok: true };
    }
    const reason = h.open && h.reason === BANQUET_LINES.where ? '' : h.reason;
    return {
      text: reason || (h.serving ? '把' + h.dish.name + '端上圆桌' : '在圆桌边坐下'),
      verb: h.verb,
      ok: !reason,
    };
  }

  function use(index = -1) {
    const here = scene.player.tile;
    const seat = TEA_FEAST_SEATS[index] ?? TEA_FEAST_SEATS[TEA_FEAST_DEFAULT];
    const phase = currentPhase();
    if (!feastAllows(phase, 'use')) return false;
    const start = choose();
    if (after.open(session, start.reason, phase)) return true;
    if (!start.open || (session.result && start.reason)) return scene.refuse(start.reason);
    const done = () => {
      scene.player.face(seat.dir);
      const h = choose();
      if (h.reason) return scene.refuse(h.reason);
      const at = scene.at();
      if (!h.serving) return picker.open(at, seat);
      const out = game.dispatch('feast.put', { at, id: h.dish.id });
      if (!out.ok) scene.refuse(out.reason);
      else shell.toast(h.dish.name + '摆上了圆桌。');
    };
    // 凳脚可能压着桌裙；只有这次要坐的凳子能作为最后一格。
    const walk = (x, y) =>
      same(seat, { x, y }) ||
      (feastWalkable(scene, x, y) && (same(here, { x, y }) || !tileOccupied(scene, x, y)));
    const path = findPath(walk, here, seat);
    if (!path) return scene.refuse('暂时走不到空位。');
    scene.player.walk(path, done);
  }

  function linger(arrived) {
    const seat = TEA_FEAST_SEATS[session?.result?.playerSeat];
    if (!feastAllows(currentPhase(), 'linger') || !seat) return false;
    const player = scene.player;
    const here = player.tile;
    const path = findPath(
      (x, y) => same(seat, { x, y }) || (feastWalkable(scene, x, y) && !tileOccupied(scene, x, y)),
      here,
      seat,
    );
    if (!path) return null;
    const sit = () => {
      heroAway = false;
      player.face(seat.dir);
      updateActors(session);
      arrived();
    };
    player.walk(path, sit);
    return () => player.onArrive === sit || (!heroAway && same(seat, player.tile));
  }

  function rise() {
    heroAway = true;
    scene.player.stop();
    stand(scene.player);
  }

  function tap(wx, wy) {
    const seat = seatAtPixel(wx, wy);
    if (
      !feastAllows(currentPhase(), 'use') ||
      !session?.open ||
      (seat < 0 && !feastSurface(wx, wy))
    )
      return false;
    use(seat);
    return true;
  }
  return {
    open: () => feastOpen(currentPhase()),
    phase: currentPhase,
    target(x, y) {
      const seat = seatAtTile(x, y);
      return session?.open && (seat >= 0 || feastSurface((x + 0.5) * TILE, (y + 0.5) * TILE))
        ? { x, y, act: 'feast', seat }
        : null;
    },
    sync,
    linger,
    rise,
    stageProgress: () => stage?.progress() ?? null,
    frame,
    onFacts,
    tap,
    hint,
    use,
    skip: () => (feastAllows(currentPhase(), 'skip') ? (stage ? stage.skip() : finish()) : false),
    staging: () => feastUi(currentPhase(), 'stage'),
    nudge: () => (feastAllows(currentPhase(), 'nudge') ? stage?.nudge?.() : false),
    pick: picker.tap,
    confirm: picker.confirm,
    seated: v => laid.has(v.id),
    quiet: () => feastUi(currentPhase(), 'hush'),
    speaker: () => stage?.speaker?.() ?? null,
    destroy() {
      offCancel();
      stageCamera.close();
      stage?.clear();
      stage = null;
      playing = null;
      warmup.destroy();
      picker.close();
      laid.clear();
      scenery.destroy();
      shell.set({ feastPhase: 'closed', feastStage: false });
    },
  };
}
