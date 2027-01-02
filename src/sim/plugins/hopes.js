// 村民的盼头（#255）：六人各自先过完手写的第一桩，之后隔 7–14 天按 #88 打分与处境起下一桩，
// 全村同时进行中维持 2–4 桩。进度只从种类表列出的真事里来；玩家帮忙合计至多占 need 一半，送礼每桩只认一次。
//   fame / feastPrep 设揭晓日：前一天便条预告，当天睡下判成败，成败进见闻。
//   事实 hope.started {who, kind, round, want, brief, why, line}、hope.stage、hope.done、hope.failed
//   查询 hopes → 六位村民各盼什么、到哪一段、办成没有；wantAi 表示这句是否模型补写
//   #254：下一桩盼头最晚头一天挂进 hopeSlots，模型经 hope.describe 只补写显示用的 want
import { is } from '../../kernel/schema.js';
import { STREAM, roll } from '../streams.js';
import { ON_MAP, PEOPLE, mapOfPlace } from '../../content/people.js';
import { HOPES, HOPE_PACE as P, HOPE_LIFE, HOPE_KINDS } from '../../content/hopes.js';
import { FEASTS } from '../../content/almanac.js';
import { isFairDay } from '../../content/calendar.js';
import { whyOf } from '../deeds.js';
import { showSlots } from '../hope-scenes.js';
import { hopeSlotsOk, planHopeSlots, startSlots, describeHope } from '../hope-slots.js';
import {
  IDS,
  STAGE_WORDS,
  freshHope,
  hopeOk,
  needOf,
  sourcesOf,
  stageOf,
  shouldAbandonEarly,
  hopeText,
  giftMatches,
  pickNextHope,
  cooldownDays,
} from '../hopes-logic.js';

export const hopes = {
  id: 'sim.hopes',
  provides: ['hopes'],
  requires: [
    'schema',
    'commands',
    'queries',
    'reactions',
    'compute',
    'core',
    'persona',
    'purse',
    'almanac',
    'opinion',
    'residents',
    'witness',
  ],
  writes: ['hopes', 'hopeSlots'],
  install(ctx) {
    const {
      schema,
      commands,
      queries,
      reactions,
      compute,
      core,
      persona,
      purse,
      almanac,
      opinion,
      residents,
      witness,
    } = ctx.services;

    schema.slice('hopes', {
      initial: () => Object.fromEntries(IDS.map(id => [id, freshHope()])),
      validate: x =>
        (is.keyedBy(x, IDS) && Object.entries(x).every(([id, h]) => hopeOk(h, id))) || 'hopes',
    });
    schema.slice('hopeSlots', { initial: () => [], validate: hopeSlotsOk });

    const name = id => PEOPLE[id].name;
    const said = ([by, line]) => `${name(by)}：${line}`;
    const tempersOf = (w, id) => persona.get(w, id)?.tempers || [];
    const textOf = (w, id, h = w.hopes[id]) => hopeText(id, h, tempersOf(w, id));
    const api = { persona, purse, opinion };

    function resetCapsIfNewDay(w, h) {
      if (h.capDay !== w.clock.day) {
        h.capDay = w.clock.day;
        h.caps = {};
      }
    }

    function grantSource(w, id, capKey, pts, cap) {
      const h = w.hopes[id];
      if (h?.state !== 'saving' || pts <= 0 || cap <= 0) return;
      // 揭晓日照常记清早这一轮，白天的事只计玩家插手，不再反复攒分。
      if (HOPE_KINDS[h.kind]?.reveal) {
        const day = w.clock.day;
        if (day > h.params.day || (day === h.params.day && capKey !== 'env')) return;
      }
      resetCapsIfNewDay(w, h);
      const used = h.caps[capKey] || 0;
      const add = Math.min(pts, Math.max(0, cap - used));
      if (!add) return;
      h.caps[capKey] = used + add;
      h.n = Math.min(needOf(id, h), h.n + add);
    }

    function grantPlayer(w, id, n, { isGift = false } = {}) {
      const h = w.hopes[id];
      if (h?.state !== 'saving' || !Number.isInteger(n) || n === 0) return;
      const need = needOf(id, h);
      if (n < 0) {
        h.n = Math.max(0, h.n + n);
        return;
      }
      if (isGift && h.gifted) return;
      const cap = Math.floor(need * HOPE_LIFE.playerCapRate);
      const add = Math.min(n, Math.max(0, cap - h.playerN));
      if (isGift) h.gifted = true;
      if (!add) return;
      h.playerN += add;
      h.n = Math.min(need, h.n + add);
    }

    /** 帮一把、使绊子：正数计入玩家 50% 上限；成败另到结算时判断。 */
    function push(w, id, n) {
      grantPlayer(w, id, n);
    }

    function applyEffects(w, id, h, ok, day) {
      if (h.kind === 'custom') {
        persona.vex(w, id, ok ? -P.done : P.fail);
        return;
      }
      const def = HOPE_KINDS[h.kind];
      const out = ok ? def.done : def.fail;
      persona.vex(w, id, out.vex);
      if (ok) {
        if (def.done.coins) {
          const house = purse.houseOf(id);
          if (house) purse.move(w, house, def.done.coins, def.name);
        }
        if (def.done.opinion && h.params.target) {
          const [why] = def.done.opinion;
          opinion.note(w, id, h.params.target, why);
          opinion.note(w, h.params.target, id, why);
        }
        if (def.done.fameOpinion) {
          const [why, count] = def.done.fameOpinion;
          const peers = ON_MAP.filter(x => x !== id)
            .map((x, i) => ({
              x,
              op: opinion.of(w, x, id).value,
              r: roll(w, STREAM.hopePick, day, IDS.indexOf(id), 120 + i),
            }))
            .sort((a, b) => b.op - a.op || a.r - b.r)
            .slice(0, count);
          for (const p of peers) opinion.note(w, p.x, id, why, undefined, day);
        }
      } else if (def.fail.opinionFail && h.params.target) {
        opinion.note(w, id, h.params.target, def.fail.opinionFail[0]);
      }
    }

    function finishHope(w, id, ok, day, emit, { gaveUp = false, seenBy = null } = {}) {
      const h = w.hopes[id];
      const text = textOf(w, id, h);
      h.state = ok ? 'done' : 'failed';
      h.at = day;
      applyEffects(w, id, h, ok, day);
      const where = residents.positions(w).find(p => p.id === id);
      const place = h.params.place || where?.place || null;
      const map = place ? mapOfPlace(place) : where?.map || 'tea';
      witness.record(w, {
        who: id,
        to: h.params.target || null,
        act: ok ? 'hopeDone' : 'hopeFailed',
        map,
        place,
        day,
        seenBy,
        brief: text.brief,
      });
      if (ok) {
        const { story, say, reacts, after } = text.done;
        core.post(w, { title: name(id) + '办成了', text: story + after });
        emit('hope.done', {
          who: id,
          kind: h.kind,
          round: h.round,
          line: story,
          notes: [`${name(id)}：${say}`, ...reacts.map(said)],
        });
      } else {
        const line = gaveUp ? text.fail.giveUp : text.fail.story;
        const say = gaveUp ? text.fail.giveUpSay : text.fail.say;
        core.post(w, { title: name(id) + '没办成', text: line });
        emit('hope.failed', {
          who: id,
          kind: h.kind,
          round: h.round,
          gaveUp,
          line,
          notes: [`${name(id)}：${say}`],
        });
      }
    }

    function startHope(w, id, kind, params, why, day, emit, aiWant = null) {
      const h = w.hopes[id];
      Object.assign(h, {
        state: 'saving',
        kind,
        params,
        round: h.round + 1,
        n: 0,
        stage: 0,
        told: -1,
        side: false,
        since: day,
        at: 0,
        playerN: 0,
        gifted: false,
        capDay: day,
        caps: {},
        mark: persona.get(w, id)?.stress || 0,
        aiWant,
      });
      const text = textOf(w, id, h);
      core.post(w, { title: name(id) + '的盼头', text: text.stages[0][0] });
      emit('hope.started', {
        who: id,
        kind,
        round: h.round,
        want: aiWant ?? text.want,
        brief: text.brief,
        why,
        line: text.stages[0][0],
      });
      emit('hope.stage', {
        who: id,
        kind,
        round: h.round,
        stage: 0,
        line: text.stages[0][0],
        say: text.stages[0][1],
      });
    }

    function applyMorningSource(w, id, h, day) {
      const src = sourcesOf(id, h);
      if (h.kind === 'rest') {
        const cur = persona.get(w, id)?.stress || 0;
        const drop = h.mark - cur;
        if (drop >= 4) grantSource(w, id, 'env', src.stressDrop[1], src.envCap);
        else if (drop > 0) grantSource(w, id, 'env', src.stressDrop[0], src.envCap);
        h.mark = cur;
        return;
      }
      const house = purse.houseOf(id);
      const fortune = house ? purse.fortune(w, house) : 0;
      const short = house ? purse.short(w, house) : null;
      let pts = 0;
      if (src.fortune && !(h.kind === 'gear' && short)) {
        if (fortune > 0) pts += src.fortune[1];
        else if (fortune === 0) pts += src.fortune[0];
      }
      if (src.fair && isFairDay(day)) pts += src.fair;
      if (src.fairOrFeast && (isFairDay(day) || almanac.feast(w))) pts += src.fairOrFeast;
      if (src.feastAhead && h.params.day - day <= 3) pts += src.feastAhead;
      const cap = src.envCap ?? src.fortuneCap ?? 0;
      if (pts > 0 && cap > 0) grantSource(w, id, 'env', pts, cap);
    }

    // 空出的名额用同一天的日期续起；揭晓者白天仍实际占着一个名额。
    function replenish(w, day, emit) {
      const started = new Set();
      let active = IDS.filter(id => w.hopes[id].state === 'saving').length;
      const canRound1 = id =>
        w.hopes[id].state === 'idle' && w.hopes[id].round === 0 && day >= HOPES[id].start;
      const cooled = (id, minGap = null) => {
        const h = w.hopes[id];
        if (h.state !== 'done' && h.state !== 'failed') return false;
        const gap = minGap ?? cooldownDays(w, id, h.at);
        return day - h.at >= gap;
      };
      const order = list =>
        list
          .map((id, i) => ({
            id,
            at: w.hopes[id].at,
            r: roll(w, STREAM.hopePick, day, i, 211),
          }))
          .sort((a, b) => a.at - b.at || a.r - b.r)
          .map(x => x.id);

      for (const id of order(IDS.filter(id => canRound1(id) || cooled(id)))) {
        if (active >= HOPE_LIFE.maxActive) break;
        if (canRound1(id)) {
          startHope(w, id, 'custom', {}, [], day, emit);
          started.add(id);
          active++;
        } else {
          const pick = pickNextHope(w, id, api, false, day);
          if (!pick) continue;
          startHope(w, id, pick.kind, pick.params, whyOf(pick.terms), day, emit);
          started.add(id);
          active++;
        }
      }

      if (day >= HOPES.shi.start + 2 && active < HOPE_LIFE.minActive) {
        for (const id of order(
          IDS.filter(id => canRound1(id) || cooled(id, HOPE_LIFE.minCooldown)),
        )) {
          if (active >= HOPE_LIFE.minActive) break;
          if (canRound1(id)) {
            startHope(w, id, 'custom', {}, [], day, emit);
            started.add(id);
            active++;
          } else {
            const pick = pickNextHope(w, id, api, true, day);
            if (!pick) continue;
            startHope(w, id, pick.kind, pick.params, whyOf(pick.terms), day, emit);
            started.add(id);
            active++;
          }
        }
      }
      return started;
    }

    reactions.on('day.ended', (s, e, emit) => {
      // 内核此时已排了次日清早；见闻、冷却以及口碑从办事那日算，结果便条次晨读。
      const w = s.world;
      const { day, minute } = e.data;
      // 天气记录还停在当天，推当天的站位时只给查询一份按当天看时间的视图。
      const ended = { ...w, clock: { ...w.clock, day } };
      let closed = false;
      for (const id of IDS) {
        const h = w.hopes[id];
        if (h.state !== 'saving' || !HOPE_KINDS[h.kind]?.reveal || day !== h.params.day) continue;
        const { place } = h.params;
        const slots = showSlots(day, place).filter(slot => slot <= residents.slotOf(minute));
        const present = slots.length ? residents.placesOn(ended, day, slots.at(-1)) : {};
        const seenBy = ON_MAP.filter(who => present[who] === place);
        finishHope(w, id, h.n >= needOf(id, h), day, emit, { seenBy });
        closed = true;
      }
      if (closed) replenish(w, day, emit);
      // 钟已拨到次日；清掉旧槽，缺的次日槽补挂上（旧档也一样）。
      w.hopeSlots = w.hopeSlots.filter(s => s.day > day);
      planHopeSlots(w, e.data.day + 1, api);
    });

    reactions.on(
      'day.started',
      (s, e, emit) => {
        const w = s.world;
        const day = w.clock.day;
        // 1. 结算进行中的盼头成败（先判正常完成或到期，再判过半未达两成提前放手）
        for (const id of IDS) {
          const h = w.hopes[id];
          if (h.state !== 'saving') continue;
          const need = needOf(id, h);
          if (h.kind === 'custom') {
            const def = HOPES[id];
            const big = FEASTS[almanac.feast(w)?.id]?.big;
            if (h.n >= need && (!def.feast || big)) finishHope(w, id, true, day, emit);
            else if (day - h.since > def.days) finishHope(w, id, false, day, emit);
            else if (shouldAbandonEarly(id, h, day))
              finishHope(w, id, false, day, emit, { gaveUp: true });
          } else if (HOPE_KINDS[h.kind].reveal) {
            if (day > h.params.day) finishHope(w, id, false, day, emit);
            else if (day < h.params.day && shouldAbandonEarly(id, h, day))
              finishHope(w, id, false, day, emit, { gaveUp: true });
          } else {
            if (h.n >= need) finishHope(w, id, true, day, emit);
            else if (day - h.since > HOPE_KINDS[h.kind].days) finishHope(w, id, false, day, emit);
            else if (shouldAbandonEarly(id, h, day))
              finishHope(w, id, false, day, emit, { gaveUp: true });
          }
        }

        const started = startSlots(w, day, emit, startHope);
        for (const id of replenish(w, day, emit)) started.add(id);

        // 3. 当日清早真事加分、揭晓日前一天便条预告、阶段推进
        for (const id of IDS) {
          const h = w.hopes[id];
          if (h.state !== 'saving' || started.has(id)) continue;
          applyMorningSource(w, id, h, day);
          if (HOPE_KINDS[h.kind]?.reveal && h.params.day === day) continue;
          const text = textOf(w, id, h);
          if (HOPE_KINDS[h.kind]?.reveal && h.params.day === day + 1 && text.preview) {
            core.post(w, { title: name(id) + '明日亮相', text: text.preview });
          }
          const stage = stageOf(h.n, needOf(id, h));
          if (stage > h.stage) {
            h.stage = stage;
            core.post(w, { title: name(id) + '的盼头', text: text.stages[stage][0] });
            emit('hope.stage', {
              who: id,
              kind: h.kind,
              round: h.round,
              stage,
              line: text.stages[stage][0],
              say: text.stages[stage][1],
            });
          }
        }
        planHopeSlots(w, day + 1, api);
      },
      { priority: 75 },
    );

    // 真实发生的事推进盼头：村民自己做成的 #88 动作、了结局面、玩家搭把手、对口送礼
    reactions.on('deed.done', (s, e) => {
      const w = s.world;
      const d = e.data;
      if (IDS.includes(d.who)) {
        const h = w.hopes[d.who];
        if (h?.state === 'saving') {
          const src = sourcesOf(d.who, h);
          if (h.kind === 'makeUp' && d.to === h.params.target) {
            const pts =
              d.id === 'chat'
                ? src.pairChat
                : ['treat', 'relief', 'lend'].includes(d.id)
                  ? src.pairGift
                  : 0;
            grantSource(w, d.who, 'pair', pts, src.pairCap);
          } else if (src.deeds && Object.hasOwn(src.deeds, d.id)) {
            grantSource(w, d.who, 'deed', src.deeds[d.id], src.deedCap);
          }
        }
      }
      if (d.to && IDS.includes(d.to)) {
        const h = w.hopes[d.to];
        if (
          h?.state === 'saving' &&
          h.kind === 'makeUp' &&
          d.who === h.params.target &&
          ['chat', 'treat', 'relief', 'lend'].includes(d.id)
        ) {
          const src = sourcesOf(d.to, h);
          grantSource(w, d.to, 'pair', src.otherPair, src.pairCap);
        }
      }
    });

    reactions.on('scene.settled', (s, e) => {
      const w = s.world;
      const by = e.data.by;
      if (!IDS.includes(by)) return;
      const h = w.hopes[by];
      if (h?.state !== 'saving') return;
      const src = sourcesOf(by, h);
      if (src.settled) grantSource(w, by, 'settled', src.settled, src.settled);
    });

    reactions.on('favor.helped', (s, e) => {
      const w = s.world;
      const to = e.data.to;
      if (IDS.includes(to)) {
        const h = w.hopes[to];
        if (h?.state === 'saving') grantPlayer(w, to, sourcesOf(to, h).favor || 0);
      }
      for (const id of IDS) {
        const h = w.hopes[id];
        if (h.state === 'saving' && h.kind === 'makeUp' && h.params.target === to)
          grantPlayer(w, id, sourcesOf(id, h).favor || 0);
      }
    });

    reactions.on('gift.given', (s, e) => {
      const w = s.world;
      const to = e.data.to;
      if (!IDS.includes(to)) return;
      const h = w.hopes[to];
      if (h?.state !== 'saving') return;
      const src = sourcesOf(to, h);
      if (src.gift && giftMatches(to, h, e.data)) grantPlayer(w, to, src.gift, { isGift: true });
    });

    /** 见面头一句：他自己的盼头到了新的一段；第一桩手写盼头攒到一半以后，会帮、会拆台的那位先说他们的。 */
    function newsOf(w, to) {
      const h = w.hopes[to];
      if (h?.state === 'saving' && h.told < h.stage) {
        const text = textOf(w, to, h);
        return { line: text.stages[h.stage][1], own: true };
      }
      for (const id of IDS) {
        const o = w.hopes[id];
        if (o.state !== 'saving' || o.kind !== 'custom' || o.stage < 1 || o.side) continue;
        if (HOPES[id].helper[0] === to) return { line: HOPES[id].helper[1], side: id };
        if (HOPES[id].spoiler[0] === to) return { line: HOPES[id].spoiler[1], side: id };
      }
      return null;
    }

    compute.tap(
      'talk.news',
      (r, { w, to }) => {
        const n = w.hopes && newsOf(w, to);
        if (n) r.value = n.line;
      },
      { priority: 25 },
    );

    reactions.on('person.talked', (s, e) => {
      const w = s.world;
      const to = e.data.to;
      const n = e.data.gained && newsOf(w, to);
      if (!n || compute.run('talk.news', { w, to }, { value: '', parts: [] }).value !== n.line)
        return;
      if (n.own) w.hopes[to].told = w.hopes[to].stage;
      else w.hopes[n.side].side = true;
    });

    commands.register('hope.describe', ({ draft, input }) => describeHope(draft.world, input));

    queries.define('hopes', w =>
      IDS.map(id => {
        const h = w.hopes[id];
        const text = textOf(w, id, h);
        return {
          who: id,
          name: name(id),
          kind: h.kind,
          round: h.round,
          want: h.aiWant ?? text.want,
          wantAi: h.aiWant !== null,
          state: h.state,
          stage: h.state === 'saving' ? STAGE_WORDS[h.stage] : null,
          after: h.state === 'done' ? text.done.after : null,
        };
      }),
    );

    ctx.provide('hopes', Object.freeze({ push: ctx.own(push) }));
  },
};
