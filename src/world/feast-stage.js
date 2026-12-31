// 开席放映播放器：按 feastFilm 时间轴推进举杯、近夹远递、碰筷、见底与收尾。
import { FEAST_PHASES, feastAllows, feastUi } from '../content/feast-flow.js';
import { BANQUET_STAGE, STAGE_TEXT } from '../content/feast-stage.js';
import { showEmote } from './emotes.js';
import { feastPickMarks } from './feast-pick-marks.js';

export function createFeastStage(scene, scenery, film, hooks = {}) {
  const { shell } = scene.deps;
  const hero = hooks.hero;
  const seats = hooks.seats || [];
  const dishes = hooks.dishes || [];
  const marks = feastPickMarks(scene);
  const onPortions = hooks.onPortions || (() => {});
  const onDone = hooks.onDone || (() => {});
  const phase = hooks.phase || (() => 'film');
  const heroWait = FEAST_PHASES.film.timeout.wait;
  const seatOf = new Map(seats.map(s => [s.id, s]));

  let elapsed = 0;
  let waiting = null;
  let waited = -1;
  let entered = -1;
  let raiseToastFired = false;
  let biteReplyFired = -1;
  let speakerId = null;

  const actorOf = id => {
    if (!id) return null;
    return id === hero ? scene.player : scene.villagers.find(v => v.id === id) || null;
  };

  const say = (who, text, band) => {
    if (!text) return;
    speakerId = who;
    shell.toast(text, false, band, who);
  };

  function enter(idx, seg) {
    if (seg.kind === 'raise') return;
    if (seg.kind === 'bite') {
      const bitesSoFar = film.segments
        .slice(0, idx + 1)
        .filter(item => item.kind === 'bite').length;
      onPortions(bitesSoFar);
      if (!seg.clink) {
        const dinerCup = seatOf.get(seg.who)?.cup;
        const fromPt = seg.from ? scenery.seatPoint?.(seatOf.get(seg.from)?.seat) : null;
        scenery.showBite(seg.id, dinerCup, seg.dur, { from: fromPt, arc: seg.arc });
      } else {
        scenery.clearBite();
      }
      if (seg.clink) {
        showEmote(scene, actorOf(seg.who), 'dots');
        showEmote(scene, actorOf(seg.clinkWith), 'dots');
      } else if (seg.mark) {
        showEmote(scene, actorOf(seg.who), seg.mark);
      }
      if (seg.passLine) say(seg.passSpeaker ?? seg.from, seg.passLine, true);
      else if (seg.line) {
        const who = seg.speaker ?? seg.who;
        say(who, seg.line, who !== hero);
      }
      return;
    }
    if (seg.kind === 'empty') {
      scenery.flashDish?.(seg.id);
      if (seg.who && seg.mark) showEmote(scene, actorOf(seg.who), seg.mark);
      if (seg.line) say(null, seg.line, true);
      return;
    }
    if (seg.kind === 'close') {
      scenery.clearBite();
      for (const s of seats) showEmote(scene, actorOf(s.id), 'dots');
      if (seg.line) say(seg.speaker ?? seg.who, seg.line, true);
      else shell.set({ toast: null });
    }
  }

  function activeIndex() {
    for (let i = 0; i < film.segments.length; i++) {
      const seg = film.segments[i];
      if (elapsed >= seg.at && elapsed < seg.at + seg.dur) return i;
    }
    return -1;
  }

  function finish() {
    if (!feastUi(phase(), 'stage')) return false;
    speakerId = null;
    scenery.clearBite();
    onDone();
    return true;
  }

  function nudge() {
    if (!waiting || !feastAllows(phase(), 'nudge')) return false;
    waiting = null;
    marks.clear();
    shell.set({ toast: null });
    return true;
  }

  return {
    nudge,
    clear: marks.clear,
    progress: () => ({ elapsed, waiting: waiting && { ...waiting } }),
    frame(delta) {
      if (!feastUi(phase(), 'stage')) return;
      if (waiting) {
        waiting.since += delta;
        if (waiting.since >= heroWait) nudge();
        return;
      }
      const next = elapsed + delta;
      for (let i = entered + 1; i < film.segments.length; i++) {
        const seg = film.segments[i];
        if (next < seg.at) break;
        if (seg.kind === 'bite' && seg.who === hero && waited < i) {
          elapsed = seg.at;
          waited = i;
          waiting = { since: 0, idx: i };
          speakerId = null;
          scenery.clearBite();
          const mark = scenery.pickSpots().find(spot => spot.id === seg.id);
          if (mark) marks.plate(seg.id, mark.image, false);
          else scenery.flashDish?.(seg.id);
          const dish = dishes.find(d => d.id === seg.id);
          if (dish) shell.toast(STAGE_TEXT.yourTurn.replace('{dish}', dish.name), true, true);
          return;
        }
        entered = i;
        enter(i, seg);
      }
      elapsed = next;
      const idx = activeIndex();
      if (idx >= 0) {
        const seg = film.segments[idx];
        const local = elapsed - seg.at;
        if (seg.kind === 'raise' && seg.line && !raiseToastFired && local >= 450) {
          raiseToastFired = true;
          say(seg.speaker ?? seg.who, seg.line, true);
        }
        if (
          seg.kind === 'bite' &&
          seg.passLine &&
          seg.line &&
          biteReplyFired < idx &&
          local >= Math.min(BANQUET_STAGE.passExtra + 150, seg.dur * 0.45)
        ) {
          biteReplyFired = idx;
          say(seg.speaker ?? seg.who, seg.line, (seg.speaker ?? seg.who) !== hero);
        }
      }
      if (elapsed >= film.total) finish();
    },
    pose(id) {
      if (!feastUi(phase(), 'stage') || waiting || entered < activeIndex()) return 'rest';
      const idx = activeIndex();
      if (idx < 0) return 'rest';
      const seg = film.segments[idx];
      const local = elapsed - seg.at;
      if (seg.kind === 'raise') return 'raise';
      if (seg.kind !== 'bite') return 'rest';
      if (seg.clink) {
        if (id === seg.clinkWith) return local < seg.dur * 0.65 ? 'reach' : 'rest';
        if (id === seg.who) return local < seg.dur * 0.55 ? 'reach' : 'bite';
        return 'rest';
      }
      if (seg.from === id) return 'pass';
      if (seg.who === id) {
        if (seg.from) return local < BANQUET_STAGE.passExtra ? 'rest' : 'bite';
        return local < seg.dur * 0.55 ? 'reach' : 'bite';
      }
      return 'rest';
    },
    skip() {
      if (!feastAllows(phase(), 'skip')) return false;
      waiting = null;
      marks.clear();
      elapsed = film.total;
      entered = film.segments.length - 1;
      for (const s of seats) {
        const actor = actorOf(s.id);
        if (actor?.emote) {
          actor.emote.destroy();
          actor.emote = null;
        }
      }
      onPortions(Infinity);
      shell.set({ toast: null });
      return finish();
    },
    done: () => !feastUi(phase(), 'stage'),
    speaker: () => actorOf(speakerId),
  };
}
