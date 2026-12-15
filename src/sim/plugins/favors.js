import { refuse } from '../../kernel/dispatch.js';
import { dateOf, isFairDay } from '../../content/calendar.js';
import { FEASTS } from '../../content/almanac.js';
import { WEATHER_TYPES } from '../../content/weather.js';
import { ON_MAP, PEOPLE, ROUTINE_DAY } from '../../content/people.js';
import { JOBS, REQUESTS, ANSWERS, mention } from '../../content/favors.js';
import { OTHER_DOINGS } from '../../content/deeds.js';

const rain = type => type !== 'snow' && WEATHER_TYPES[type]?.tags.includes('wet');

export function busyJob(person, minute) {
  if (!person?.visible || person.waiting || minute >= ROUTINE_DAY.home) return;
  const slot = ROUTINE_DAY.slots.findLastIndex(start => minute >= start);
  return JOBS.find(job => job.slots.includes(slot) && job.doing.includes(person.doing));
}

function request(w, person, short) {
  const job = busyJob(person, w.clock.minute);
  if (!job) return;
  const day = w.clock.day;
  const tomorrow = dateOf(day + 1);
  const dry = !WEATHER_TYPES[w.weather.now].tags.includes('wet');
  const reasons = {
    fair: isFairDay(day),
    beforeRain: dry && rain(w.weather.forecast),
    heavyAhead: dry && WEATHER_TYPES[w.weather.forecast].tags.includes('heavy'),
    afterRain: dry && w.clock.minute < ROUTINE_DAY.slots[1] && rain(w.weather.history.at(-2)),
    eve: Object.values(FEASTS).some(
      f =>
        f.big &&
        f.season === tomorrow.season &&
        f.day === tomorrow.dayOfSeason &&
        tomorrow.year >= ('from' in f ? f.from : 1),
    ),
  };
  const key = job.reasons.find(k => reasons[REQUESTS[k][0]]);
  return key && REQUESTS[key][short ? 2 : 1];
}

export const favors = {
  id: 'sim.favors',
  requires: [
    'queries',
    'commands',
    'compute',
    'people',
    'residents',
    'purse',
    'social',
    'witness',
    'opinion',
  ],
  writes: [],
  install(ctx) {
    const { queries, commands, compute, people, residents, purse, social, witness, opinion } =
      ctx.services;
    function help(w, p) {
      const to = p.id;
      if (
        witness
          .knows(w, people.who(w))
          .some(
            x =>
              x.act === 'favorHelp' &&
              x.who === people.who(w) &&
              x.to === to &&
              w.clock.day - x.day < OTHER_DOINGS.favorHelp.fade,
          )
      )
        return;
      const line = request(w, p, purse.short(w, purse.houseOf(to) || ''));
      if (!line) return;
      const cost = people.quote(w, 'favorHelp').value;
      return {
        key: 'favor.help',
        label: '搭把手',
        confirm: line + '（体力' + cost + '）',
        reason: people.me(w).energy < cost ? '体力不够' : '',
        command: 'favor.help',
        input: { to },
        result: 'favor.helped',
      };
    }
    function nearby(w, to) {
      return residents
        .positions(w)
        .find(p => p.id === to && p.visible && p.map === people.me(w).map);
    }
    queries.define('favor.options', (w, to) => {
      const p = nearby(w, to);
      if (!p) return [];
      const row = help(w, p);
      /** @typedef {{ key: string, group: string, label: string, line: string }} HeardRow */
      /** @type {(NonNullable<ReturnType<typeof help>> | HeardRow)[]} */
      const rows = row ? [row] : [];
      for (const x of queries.run('heard', w)) {
        if (x.who !== to && x.to !== to) continue;
        const words = ANSWERS[x.act];
        if (!words) continue;
        const line = words[x.who === to ? 0 : 1] || words[0];
        rows.push({ key: 'heard.' + x.id, group: '问问听来的事', label: x.line, line });
      }
      return rows;
    });
    compute.tap('resident.options', (rows, { person, ask }) => {
      rows.push(...ask('favor.options', person.id));
    });
    commands.register('favor.help', ({ draft, input, fact }) => {
      const w = draft.world,
        to = input.to,
        who = people.who(w);
      people.place(w, input.at);
      const p = nearby(w, to);
      if (!p || !help(w, p)) refuse('眼下没有要帮的活。');
      people.spend(w, draft, 'favorHelp', fact);
      opinion.note(w, to, who, 'helped');
      witness.record(w, { who, to, act: 'favorHelp', map: p.map, seenBy: [] });
      social.owe(w, to);
      fact('favor.helped', { who, to, line: '多亏你搭把手，忙完了！' });
    });
    compute.tap(
      'talk.news',
      (r, { w, to }) => {
        if (r.value) return;
        const x = witness
          .knows(w, to)
          .findLast(
            i =>
              i.act === 'favorHelp' &&
              i.who === people.who(w) &&
              i.to !== to &&
              ON_MAP.includes(i.to),
          );
        if (x) {
          r.value = mention(PEOPLE[x.to].name);
          r.shared = true;
        }
      },
      { priority: 89 },
    );
  },
};
