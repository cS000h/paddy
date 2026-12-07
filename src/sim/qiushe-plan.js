import { BANQUET_COMMON } from '../content/banquet.js';
import { ON_MAP, ROUTINE_DAY } from '../content/people.js';
import { QIUSHE_DOING, QIUSHE_PLAN as PLAN } from '../content/qiushe-day.js';
import { aiOf } from './deeds.js';
import { STREAM, roll } from './streams.js';

const cooks = BANQUET_COMMON.qiushe.cooks;

const socialOf = (w, id) => aiOf(w.persona[id]).social;
const die = (w, id, use) => roll(w, STREAM.qiusheDay, w.clock.day, ON_MAP.indexOf(id), use);

function earlyOf(w, id) {
  if (PLAN.helpers.includes(id)) return true;
  const others = ON_MAP.filter(
    who =>
      !PLAN.helpers.includes(who) &&
      !cooks.includes(who) &&
      socialOf(w, who) >= PLAN.earlySocial &&
      die(w, who, PLAN.rolls.early) < PLAN.earlyOdds,
  );
  return others.slice(0, PLAN.earlyMax - PLAN.helpers.length).includes(id);
}

export function createQiushePlan({ people, opinion, weather }) {
  return function qiushePlan(w, id) {
    const early = earlyOf(w, id);
    const host = cooks.includes(id);
    const social = socialOf(w, id);
    const lead = early ? 0 : host ? PLAN.hostLead : leadOf(w, id, social);
    const leave = Boolean(
      w.banquet.day === w.clock.day &&
      w.banquet.result &&
      w.banquet.sat &&
      !host &&
      (PLAN.workers.includes(id) ||
        (social < PLAN.staySocial && die(w, id, PLAN.rolls.leave) < PLAN.leaveOdds)),
    );
    const [, morningEnd, lunch, evening] = ROUTINE_DAY.slots;
    const minute = w.clock.minute + lead;
    let stage = 'morning';
    if (minute >= evening && leave) stage = 'after';
    else if (w.clock.minute >= lunch) stage = 'feast';
    else if (minute >= lunch) stage = 'setOff';
    else if (minute >= morningEnd && early) stage = 'early';
    return { early, lead, leave, doing: QIUSHE_DOING[id][stage] };
  };

  function leadOf(w, id, social) {
    const regard = opinion.of(w, id, people.who(w)).value;
    const minutes =
      PLAN.leadBase +
      social * PLAN.socialLead +
      regard * PLAN.opinionLead +
      die(w, id, PLAN.rolls.lead) * PLAN.leadJitter -
      (weather.has(w, 'wet') ? PLAN.wetLead : 0);
    return Math.max(0, Math.min(PLAN.leadMax, Math.round(minutes)));
  }
}
