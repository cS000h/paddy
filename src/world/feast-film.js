// 口数只来自端口的宴席事实。重放不会重新发命令，也不重新决定菜是谁吃的。
import {
  BANQUET_STAGE,
  HERO_BITE,
  REASON_MARKS,
  STAGE_HERO_GIVEN,
  STAGE_PASS,
  STAGE_TEXT,
  STAGE_URGE,
} from '../content/feast-stage.js';
import { BANQUET_COMMON } from '../content/banquet.js';

export function feastBites(result, guests, hero) {
  const rounds = Math.max(result.eaten.length, ...guests.map(id => result.meals[id]?.length || 0));
  const reactions = [...result.reactions];
  return Array.from({ length: rounds }, (_, round) =>
    [...guests.map(id => [id, result.meals[id]?.[round]]), [hero, result.eaten[round]]]
      .filter(([, meal]) => meal)
      .map(([who, meal]) => {
        const i = reactions.findIndex(
          r =>
            r.by === who && (r.given ? r.id === meal.id : meal.by === hero && r.name === meal.name),
        );
        return { who, id: meal.id, reaction: i < 0 ? null : reactions.splice(i, 1)[0] };
      }),
  ).flat();
}

export function feastPortions(dishes, bites, count) {
  const remaining = new Map(dishes.map(d => [d.id, d.portions]));
  for (const bite of bites.slice(0, count)) {
    if (remaining.has(bite.id)) remaining.set(bite.id, Math.max(0, remaining.get(bite.id) - 1));
  }
  return dishes.map(d => ({ ...d, left: remaining.get(d.id) }));
}

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const distance = (a, b) => Math.hypot(a.px - b.x, a.py - b.y);

function heroReason(dish, fits) {
  if (!dish) return null;
  if (dish.quality === 'raw' || dish.quality === 'burnt') return 'bad';
  if (dish.fresh) return 'fresh';
  if (fits) return 'fits';
  if (dish.quality === 'great' || dish.quality === 'good') return 'praise';
  return 'plain';
}

function roundEntries(result, guests, hero) {
  const rounds = Math.max(
    result.eaten?.length || 0,
    ...guests.map(id => result.meals?.[id]?.length || 0),
  );
  const reactions = [...(result.reactions || [])];
  const entries = [];
  for (let round = 0; round < rounds; round++) {
    for (const [who, meal] of [
      ...guests.map(id => [id, result.meals?.[id]?.[round]]),
      [hero, result.eaten?.[round]],
    ]) {
      if (!meal) continue;
      const i = reactions.findIndex(
        r =>
          r.by === who && (r.given ? r.id === meal.id : meal.by === hero && r.name === meal.name),
      );
      const reaction = i < 0 ? null : reactions.splice(i, 1)[0];
      entries.push({ round, who, id: meal.id, meal, reaction });
    }
  }
  return entries;
}

/** 根据宴席事实与当前落座排布，生成确定性的席间放映时间轴 `{ total, segments }`。 */
export function feastFilm({
  result,
  tastes = [],
  reactions,
  dishes = [],
  seats = [],
  dishPoint = () => null,
  hero,
  day = 0,
}) {
  const seated = seats.filter(Boolean);
  const seatOf = new Map(seated.map(s => [s.id, s]));
  const positioned = seated.filter(s => typeof s.px === 'number' && typeof s.py === 'number');
  const dishMap = new Map(dishes.map(d => [d.id, d]));
  const remaining = new Map(dishes.map(d => [d.id, d.portions]));

  const guests = [
    ...new Set([...seated.map(s => s.id), ...Object.keys(result.meals || {})]),
  ].filter(id => id !== hero);
  const feed = reactions ? { ...result, reactions } : result;
  const entries = roundEntries(feed, guests, hero);
  const step = Math.round(
    clamp(
      BANQUET_STAGE.bitesTotal / Math.max(1, entries.length),
      BANQUET_STAGE.biteMin,
      BANQUET_STAGE.biteMax,
    ),
  );

  const segments = [];
  let time = 0;

  const hostDish = dishes.find(d => d.common);
  const host = hostDish?.by ?? BANQUET_COMMON.qiushe.cooks[0];
  const hostSeated = seatOf.has(host);
  segments.push({
    at: time,
    dur: BANQUET_STAGE.raise,
    kind: 'raise',
    who: hostSeated ? host : null,
    pose: 'raise',
    ...(hostSeated ? { line: STAGE_TEXT.toast, speaker: host } : {}),
  });
  time += BANQUET_STAGE.raise;

  let tasteIdx = 0;
  let heroBites = 0;
  let clinkCount = 0;
  let lastRound = -1;
  let firstInRound = new Map();
  let emptyInserted = false;

  for (const entry of entries) {
    const { round, who, id, meal, reaction } = entry;
    if (round !== lastRound) {
      lastRound = round;
      firstInRound = new Map();
    }

    const dish = dishMap.get(id);
    if (remaining.has(id)) remaining.set(id, Math.max(0, remaining.get(id) - 1));

    let from = null;
    let arc = null;
    let passExtra = 0;
    if (reaction?.given) {
      from = hero;
      arc = 'persimmon';
      passExtra = BANQUET_STAGE.passExtra;
    } else {
      const pt = dishPoint(id);
      const diner = seatOf.get(who);
      if (pt && diner && typeof diner.px === 'number' && positioned.length) {
        if (distance(diner, pt) > BANQUET_STAGE.reach) {
          const closest = [...positioned].sort(
            (a, b) =>
              distance(a, pt) - distance(b, pt) ||
              (a.seat ?? 0) - (b.seat ?? 0) ||
              a.id.localeCompare(b.id),
          )[0];
          if (closest && closest.id !== who) {
            from = closest.id;
            passExtra = BANQUET_STAGE.passExtra;
          }
        }
      }
    }

    const firstEater = firstInRound.get(id);
    const clink = !from && !!firstEater && firstEater !== who && clinkCount < 2;
    if (clink) clinkCount++;
    if (!firstEater && !from) firstInRound.set(id, who);

    const dur = step + passExtra;
    let mark = null;
    let line;
    let speaker;
    let passLine;
    let passSpeaker;

    if (who === hero) {
      const reason = heroReason(dish, meal.fits ?? dish?.fits);
      if (reason) {
        mark = reason === 'plain' ? 'note' : REASON_MARKS[reason];
        const idx = Math.abs(day + Number(id || 0)) % 2;
        line = (heroBites === 0 ? HERO_BITE.first : HERO_BITE[reason])[idx];
        speaker = hero;
        heroBites++;
        if (from && from !== hero) {
          if (dish?.by === from) {
            passLine = STAGE_URGE[from];
            passSpeaker = from;
          } else {
            passLine = STAGE_HERO_GIVEN[idx];
            passSpeaker = hero;
          }
        }
      }
    } else {
      const t = tastes[tasteIdx++];
      const reason = t && t.by === who && t.id === id ? t.reason : null;
      mark = reason ? (REASON_MARKS[reason] ?? null) : null;
      if (reaction) {
        line = reaction.line;
        speaker = who;
      } else if (from && from !== hero) {
        speaker = from;
        line = dish?.by === from ? STAGE_URGE[from] : STAGE_PASS[from];
      }
    }

    const seg = {
      at: time,
      dur,
      kind: 'bite',
      who,
      id,
      pose: from ? 'pass' : 'reach',
      ...(mark ? { mark } : {}),
      ...(line ? { line, speaker } : {}),
      ...(passLine ? { passLine, passSpeaker } : {}),
      ...(from ? { from } : {}),
      ...(arc ? { arc } : {}),
      ...(clink ? { clink: true, clinkWith: firstEater } : {}),
    };
    segments.push(seg);
    time += dur;

    if (
      result.firstEmpty &&
      !emptyInserted &&
      id === result.firstEmpty.id &&
      remaining.get(id) === 0
    ) {
      emptyInserted = true;
      const cook = dish?.by ?? result.firstEmpty.by;
      const cookSeated = seatOf.has(cook);
      const dishName = dish?.name ?? result.firstEmpty.name;
      segments.push({
        at: time,
        dur: BANQUET_STAGE.empty,
        kind: 'empty',
        who: cookSeated ? cook : null,
        id,
        ...(cookSeated ? { mark: 'star' } : {}),
        line: STAGE_TEXT.firstEmpty.replace('{dish}', dishName),
      });
      time += BANQUET_STAGE.empty;
    }
  }

  segments.push({
    at: time,
    dur: BANQUET_STAGE.close,
    kind: 'close',
    who: result.favorite?.by ?? null,
    pose: 'rest',
    mark: 'dots',
    ...(result.favorite?.line ? { line: result.favorite.line, speaker: result.favorite.by } : {}),
  });
  time += BANQUET_STAGE.close;

  return { total: time, segments };
}
