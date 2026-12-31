// 茶摊过客的上桌外演出；点选、占格与绘制都以同一位小人的可见状态为准。
import { FEASTS } from '../content/almanac.js';
import { dateOf } from '../content/calendar.js';
import { feastOpen, feastUi } from '../content/feast-flow.js';
import { PASSER_STAGE } from '../content/feast-stage.js';
import {
  tea,
  TEA_FEAST_CENTER,
  TEA_FEAST_SEATS,
  TEA_PASSER_ROAD,
  TEA_PASSER_SEATS,
  TEA_PASSER_WATCH,
} from '../content/maps/village.js';
import { lineText, passerLine } from './banter.js';
import { showEmote } from './emotes.js';
import { feastSurface } from './feast-pick.js';
import { feastWalkable } from './feast-view.js';
import { TILE, dirTo, findPath } from './logic.js';
import { passerMeal, passerStool } from './passer-meal.js';
import { passerStage } from './passer-stage.js';
import { tileOccupied } from './target.js';

const memories = new WeakMap();
const same = (a, b) => a?.x === b?.x && a?.y === b?.y;
const nearby = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) <= 2;
const firstStep = (point, dir = 'up') => ({ ...point, dir });

function memoryOf(game, restored) {
  if (!memories.has(game)) {
    const { day } = game.ask('clock');
    memories.set(game, {
      day,
      restoredDay: restored ? day : null,
      visited: new Set(),
      gone: new Set(),
    });
  }
  return memories.get(game);
}

function place(actor, spot) {
  actor.stop();
  actor.px = spot.x * TILE + 8;
  actor.py = spot.y * TILE + 13;
  actor.face(spot.dir);
  actor.sync();
}

function clearMark(actor) {
  actor.emote?.destroy();
  actor.emote = null;
}

function hide(actor) {
  clearMark(actor);
  actor.badge.setVisible(false);
  actor.setVisible(false);
  actor.stop();
}

export function createFeastVisitors(scene) {
  const { game, shell, restored } = scene.deps;
  const memory = memoryOf(game, restored);
  const cast = new Map();
  let stools = [];

  function detach(actor) {
    const entry = cast.get(actor);
    entry?.meal?.destroy();
    cast.delete(actor);
  }

  function updateDay() {
    const day = scene.today ?? game.ask('clock').day;
    if (memory.day === day) return;
    memory.day = day;
    memory.visited.clear();
    memory.gone.clear();
    for (const actor of cast.keys()) {
      detach(actor);
      actor.setVisible(true);
      actor.feastAnchor = null;
    }
  }

  const phase = () => scene.feast?.phase?.() ?? 'closed';

  function today() {
    const { season, dayOfSeason } = dateOf(scene.today ?? game.ask('clock').day);
    return (
      scene.map.id === tea.id &&
      season === FEASTS.qiushe.season &&
      dayOfSeason === FEASTS.qiushe.day
    );
  }

  function attach(actor, spot) {
    updateDay();
    if (cast.has(actor)) return true;
    if (!today() || !actor.visitor.pid || !feastOpen(phase())) return false;
    actor.feastAnchor = spot;
    const state = passerStage(null, {
      done: actor.visitor.done || memory.gone.has(actor.id),
      restored: memory.restoredDay === memory.day,
      visited: memory.visited.has(actor.id),
    });
    cast.set(actor, { state, atGoal: false, seat: null, retry: 0 });
    memory.visited.add(actor.id);
    if (state.phase === 'gone') {
      memory.gone.add(actor.id);
      hide(actor);
    } else if (state.phase === 'arrive') {
      place(actor, firstStep(TEA_PASSER_ROAD));
      actor.badge.setVisible(false);
    } else {
      place(actor, spot);
      actor.badge.setVisible(true);
    }
    return true;
  }

  function cue(actor, kind, quiet) {
    if (!kind || quiet) return;
    const mark = kind === 'arrive' ? 'question' : kind === 'thanks' ? 'heart' : 'flower';
    showEmote(scene, actor, mark);
    if (kind === 'watch') return;
    const item = passerLine(memory.day, actor.visitor, kind);
    const { text, ai } = lineText(scene, item);
    shell.toast(text, false, false, actor.id, ai);
  }

  const occupied = (actor, x, y) =>
    same(scene.player.tile, { x, y }) || tileOccupied(scene, x, y, actor);
  const walkable = (actor, x, y) =>
    feastWalkable(scene, x, y) &&
    !TEA_FEAST_SEATS.some(s => s.x === x && s.y === y) &&
    !occupied(actor, x, y);
  function free(actor, spot) {
    return (
      walkable(actor, spot.x, spot.y) && !feastSurface((spot.x + 0.5) * TILE, spot.y * TILE + 13)
    );
  }

  function travel(actor, entry, spot, dt, exit = false) {
    if (entry.atGoal || !spot) return;
    const next = actor.path[0];
    if (next && !entry.exiting && !walkable(actor, next.x, next.y)) actor.stop();
    if (actor.path.length) {
      actor.follow(dt);
      return;
    }
    entry.retry -= dt;
    if (entry.retry > 0) return;
    const path = findPath((x, y) => walkable(actor, x, y), actor.tile, spot);
    if (!path) {
      entry.retry = 0.2;
      return;
    }
    actor.walk(path, () => {
      if (exit) {
        entry.exiting = true;
        const lane = [20, 21, 22, 23].map(y => ({ x: TEA_PASSER_ROAD.x, y }));
        actor.walk(lane, () => {
          entry.atGoal = true;
        });
      } else {
        actor.face(spot.dir ?? actor.dir);
        entry.atGoal = true;
      }
    });
  }

  function pickSeat(actor, entry) {
    entry.meal = passerMeal(scene, actor);
    entry.seat = TEA_PASSER_SEATS.find(
      s =>
        free(actor, s) &&
        ![...cast.values()].some(o => o.seat === s) &&
        findPath((x, y) => walkable(actor, x, y), actor.tile, s) &&
        entry.meal.supports(s),
    );
    entry.atGoal = !entry.seat;
  }

  function advance(actor, entry, dt, quiet) {
    const previous = entry.state;
    entry.state = passerStage(previous, {
      done: actor.visitor.done,
      atGoal: entry.atGoal,
      delta: dt,
    });
    const state = entry.state;

    if (quiet) clearMark(actor);
    actor.badge.setVisible(!quiet && !actor.visitor.done && state.phase === 'wait');
    if (previous.phase !== state.phase || previous.leaving !== state.leaving) {
      entry.atGoal = false;
      if (state.phase === 'eat') {
        actor.stop();
        actor.face(dirTo(actor.tile, scene.player.tile));
      } else if (state.phase === 'watch') {
        entry.meal?.destroy();
        entry.meal = null;
        entry.seat = null;
        entry.watch = null;
      } else if (state.phase === 'gone') {
        memory.gone.add(actor.id);
        hide(actor);
      }
    }
    cue(actor, state.cue, quiet);

    if (state.phase === 'arrive') travel(actor, entry, actor.feastAnchor, dt);
    if (state.phase === 'wait' || state.phase === 'eat' || state.phase === 'watch') {
      const near = nearby(actor.tile, scene.player.tile);
      if (near && !entry.near && !quiet && !state.cue && !actor.emote)
        showEmote(scene, actor, actor.visitor.done ? 'flower' : 'question');
      entry.near = near;
    }
    if (state.phase === 'eat') {
      if (!entry.meal && state.elapsed >= PASSER_STAGE.thanks) pickSeat(actor, entry);
      if (entry.meal) {
        if (entry.seat && !entry.atGoal && occupied(actor, entry.seat.x, entry.seat.y)) {
          actor.stop();
          entry.seat = null;
          entry.atGoal = true;
        }
        if (entry.seat) travel(actor, entry, entry.seat, dt);
        const phase = (state.elapsed - PASSER_STAGE.thanks) % PASSER_STAGE.biteCycle;
        entry.meal.show(entry.atGoal && entry.seat, phase < PASSER_STAGE.bite ? 'bite' : 'rest');
      }
    }
    if (state.phase === 'watch') {
      if (state.leaving) {
        entry.watch = null;
        travel(actor, entry, TEA_PASSER_ROAD, dt, true);
      } else {
        entry.watch ??= TEA_PASSER_WATCH.find(
          s => free(actor, s) && ![...cast.values()].some(o => o.watch === s),
        );
        if (!entry.watch) entry.atGoal = true;
        else travel(actor, entry, entry.watch, dt);
        if (entry.atGoal)
          actor.face(
            dirTo(actor.tile, { x: TEA_FEAST_CENTER.x / TILE, y: TEA_FEAST_CENTER.y / TILE }),
          );
      }
    }
    actor.badge.setPosition(Math.round(actor.px), Math.round(actor.py) - 31);
  }

  return {
    attach,
    detach,
    manages: actor => cast.has(actor),
    interactive: actor => !cast.has(actor) || cast.get(actor).state.phase === 'wait',
    gone: id => today() && memory.gone.has(id),
    frame(delta) {
      updateDay();
      const now = phase();
      const open = today() && feastOpen(now);
      if (open && !stools.length) stools = TEA_PASSER_SEATS.map(s => passerStool(scene, s));
      if (!open && stools.length && ![...cast.values()].some(o => o.seat)) {
        stools.forEach(s => s.destroy());
        stools = [];
      }
      const quiet = feastUi(now, 'hush');
      // 接过饭的对话仍在时留着道谢，合上小窗后，气泡和爱心才能在景里看见。
      if (shell.paused()) return;
      const dt = Math.min(0.05, delta / 1000);
      for (const [actor, entry] of cast) {
        if (entry.state.phase !== 'gone') advance(actor, entry, dt, quiet);
      }
    },
  };
}
