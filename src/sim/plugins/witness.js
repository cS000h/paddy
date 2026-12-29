// 见闻：一件事＝谁、对谁、做了什么、在哪、哪天。当时在场的人知道；有的事当事人不想让人知道（secret）；
// 过些天淡掉。以后传闲话（M9）就是把一条见闻的「谁知道」加上一个人。
// 在场：和做事的人在同一处的乡邻（作息表里的同一个去处），主角在同一张地图上也算。
//   服务 witness.record(w, {who, to?, act, map, place?, coping?, seenBy?}) → 这条见闻；witness.knows(w, 人)
//        witness.tell(w, 谁说, 对谁, 秘密?) → 说出去的那一条（谁说知道、对谁不知道、不是秘密的，挑最新的；
//        秘密为真时只挑不想让人知道的、不是自己做的）或 null
//        witness.untold(w, 谁说, 对谁) → 这样的秘密（谁说知道、对方不知道、不是他们俩做的）有几件
//   查询 heard → 主角知道的事，新的在前：{id, day, act, who, to, line, secret, mine}；
//        line 后头带上规则算出的缘由（主角知道的部分；瞒着的事只有当事人看得到缘由）
//   反应 小事里昧下东西被人看见（pulse.resolved 带 seen）记一条
import { is } from '../../kernel/schema.js';
import {
  activeVisitor,
  MAX_ACTIVE,
  visitorId,
  visitorName,
  visitorPositions,
} from '../visitor-profile.js';
import { PEOPLE, ON_MAP } from '../../content/people.js';
import { COPING } from '../../content/traits.js';
import { MAPS } from '../../content/maps/index.js';
import { VILLAGER_SNAP } from '../../content/stress-lines.js';
import { DEEDS, OTHER_DOINGS, PLACE_WORDS, COPE_WORDS, WITNESS_KEEP } from '../../content/deeds.js';
import { reasonText, whyOk } from '../reason-text.js';

const IDS = Object.keys(PEOPLE);
const ACTS = { ...DEEDS, ...OTHER_DOINGS };
/** 留不留见闻：有 fade（记几天）的才留。传闲话、借钱给人没有，存档里也不该有这样的见闻。 */
const kept = (/** @type {any} */ act) => Object.hasOwn(ACTS, act) && ACTS[act].fade > 0;
const known = (w, id) => IDS.includes(id) || Boolean(activeVisitor(w, id));
const subject = (w, id) => known(w, id) || visitorId(id);
const feastOk = x => {
  if (x.act === 'feastDish' || x.act === 'feastTasted')
    return (
      is.obj(x.feast) &&
      is.str(x.feast.dish, 40) &&
      IDS.includes(x.feast.eater) &&
      IDS.includes(x.feast.favorite) &&
      x.feast.eater === x.to
    );
  if (x.act === 'feastLeft') return is.obj(x.feast) && is.str(x.feast.dish, 40);
  return x.feast === undefined;
};
const briefOk = x =>
  x.act === 'hopeDone' || x.act === 'hopeFailed' ? is.str(x.brief, 30) : x.brief === undefined;
const itemOk = (w, x) =>
  is.obj(x) &&
  is.int(x.id, 1) &&
  is.int(x.day, 1) &&
  subject(w, x.who) &&
  (x.to === null || (subject(w, x.to) && x.to !== x.who)) &&
  kept(x.act) &&
  feastOk(x) &&
  briefOk(x) &&
  Object.hasOwn(MAPS, x.map) &&
  (x.place === null || Object.hasOwn(PLACE_WORDS, x.place)) &&
  (x.coping === null || Object.hasOwn(COPING, x.coping)) &&
  typeof x.secret === 'boolean' &&
  whyOk(x.why) &&
  is.arr(x.knows, IDS.length + MAX_ACTIVE) &&
  x.knows.every(id => known(w, id)) &&
  new Set(x.knows).size === x.knows.length &&
  is.int(x.until, 1);

/** 见闻的说法：{a} 做的人，{b} 对着的人，{place} 在哪儿，{coping} 用的哪个毛病。 */
export function witnessLine(w, /** @type {any} */ x) {
  if (x.act === 'snap' && VILLAGER_SNAP[x.who]) return VILLAGER_SNAP[x.who].aside;
  const nameOf = id => visitorName(w, id);
  const place = x.place ? PLACE_WORDS[x.place] : MAPS[x.map].name;
  return ACTS[x.act].line
    .replace('{a}', x.who === 'hero' ? '你' : nameOf(x.who))
    .replace('{b}', x.to === 'hero' ? '你' : nameOf(x.to))
    .replace('{place}', place)
    .replace('{coping}', () => (x.coping ? COPE_WORDS[x.coping] : ''))
    .replace('{dish}', () => x.feast?.dish ?? '')
    .replace('{favorite}', () => (x.feast?.favorite ? nameOf(x.feast.favorite) : ''))
    .replace('{brief}', () => x.brief ?? '');
}

export const witness = {
  id: 'sim.witness',
  provides: ['witness'],
  requires: ['schema', 'queries', 'reactions', 'people', 'residents'],
  writes: ['witness'],
  install(ctx) {
    const { schema, queries, reactions, people, residents } = ctx.services;

    schema.slice('witness', {
      initial: () => ({ seq: 0, list: [] }),
      validate: (x, w) =>
        (is.obj(x) &&
          is.int(x.seq, 0) &&
          is.arr(x.list, WITNESS_KEEP) &&
          x.list.every(item => itemOk(w, item)) &&
          x.list.every(i => i.id <= x.seq)) ||
        'witness',
    });

    /** 此刻在这张图（和这一处）的人：乡邻按作息，主角看他站在哪张图。 */
    function present(w, map, place) {
      const here = [...residents.positions(w), ...visitorPositions(w)]
        .filter(p => p.visible && !p.atDoor && p.map === map && (!place || p.place === place))
        .map(p => p.id);
      const me = people.who(w);
      if (w.people[me]?.map === map) here.push(me);
      return here;
    }

    // seenBy 给了就只有这几个人看见（小事里昧东西，规则已经算过谁在场）；没给就是此刻在场的人。
    function record(
      w,
      {
        who,
        to = null,
        act,
        map,
        place = null,
        coping = null,
        seenBy = null,
        day = w.clock.day,
        feast = undefined,
        brief = undefined,
        why = [],
      },
    ) {
      const def = ACTS[act];
      const crowd = seenBy || present(w, map, place);
      const knows = [...new Set([who, ...(to ? [to] : []), ...crowd])].filter(id => known(w, id));
      const x = w.witness;
      x.seq += 1;
      const item = {
        id: x.seq,
        day,
        who,
        to,
        act,
        map,
        place,
        coping,
        secret: def.secret,
        why: [...why],
        knows,
        until: day + def.fade,
        ...(feast ? { feast } : {}),
        ...(brief ? { brief } : {}),
      };
      // 搭把手只由受助者亲口传给聊上天的人，旁观者和普通闲话都不代传。
      if (act === 'chat' && ON_MAP.includes(who) && ON_MAP.includes(to)) {
        for (const favor of x.list) {
          if (favor.act !== 'favorHelp') continue;
          const listener = favor.to === who ? to : favor.to === to ? who : null;
          if (listener && !favor.knows.includes(listener)) favor.knows.push(listener);
        }
      }
      x.list.push(item);
      if (x.list.length > WITNESS_KEEP) x.list.splice(0, x.list.length - WITNESS_KEEP);
      return item;
    }

    const knows = (w, id) => w.witness.list.filter(x => x.knows.includes(id));

    // 一条见闻能不能由 from 说给 to 听：说的人知道、听的人还不知道、不是听的人自己做的；
    // secrets 为真：传闲话，专挑当事人不想让人知道的那几件（自己做的不说）
    const tellable = (i, from, to, secrets) =>
      i.act !== 'favorHelp' &&
      (secrets ? i.secret && i.who !== from : !i.secret) &&
      i.knows.includes(from) &&
      !i.knows.includes(to) &&
      i.who !== to;

    // 顺嘴说一件：挑最近的一条
    function tell(w, from, to, secrets = false) {
      const x = w.witness.list.findLast(i => tellable(i, from, to, secrets));
      if (!x) return null;
      x.knows.push(to);
      return x;
    }

    /** 传闲话时 from 有几件能说给 to 听的秘密（打分用）。 */
    const untold = (w, from, to) => w.witness.list.filter(i => tellable(i, from, to, true)).length;

    reactions.on(
      'day.started',
      s => {
        s.world.witness.list = s.world.witness.list.filter(x => x.until > s.world.clock.day);
      },
      { priority: 19 },
    );

    // 小事里昧下东西，有人看在眼里：主角做的，看见的人都知道（不在场的不算）。
    reactions.on('pulse.resolved', (s, e) => {
      const seen = (e.data.seen || []).filter(id => ON_MAP.includes(id));
      if (!seen.length) return;
      record(s.world, { who: e.data.who, act: 'cheat', map: e.data.map, seenBy: seen });
    });

    // 已经说给玩家听过的事，只按原期限淡掉。
    function forget(w, leaving) {
      const gone = new Set(leaving);
      const cited = new Set([...w.narrate.news, ...w.narrate.book].map(row => row.event.id));
      w.witness.list = w.witness.list.filter(x => {
        const involved = gone.has(x.who) || gone.has(x.to) || x.knows.some(id => gone.has(id));
        if (!involved) return true;
        x.knows = x.knows.filter(id => !gone.has(id));
        return x.knows.length > 0 || cited.has(x.id);
      });
    }

    queries.define('heard', w => {
      const me = people.who(w);
      return knows(w, me)
        .slice()
        .reverse()
        .map(x => ({
          id: x.id,
          day: x.day,
          act: x.act,
          who: x.who,
          to: x.to,
          line:
            witnessLine(w, x) +
            (x.secret && x.who !== me && x.to !== me ? '' : reasonText(x.act, x.why)),
          secret: x.secret,
          mine: x.who === me,
          ...(x.feast ? { feast: { ...x.feast } } : {}),
        }));
    });

    ctx.provide(
      'witness',
      Object.freeze({
        record: ctx.own(record),
        forget: ctx.own(forget),
        line: witnessLine,
        knows,
        untold,
        tell: ctx.own(tell),
        eventsOn: (w, day) => w.witness.list.filter(item => item.day === day),
        share: ctx.own((w, id, to) => {
          const item = w.witness.list.find(x => x.id === id && !x.secret);
          if (item && IDS.includes(to) && !item.knows.includes(to)) item.knows.push(to);
        }),
      }),
    );
  },
};
