// 背地里的事（执行方案 M9 的帮、传、拿）：接济、顺手拿、传闲话。借和还在 sim/plugins/debts.js。
// 做不做走 sim/deeds.js 的打分（#88）：数在 content/deeds.js 的 DEEDS，底线在 DEED_RULES 的 can；
// 这里管什么时候打、对谁打，做了改什么。做了都发 deed.done（带缘由），见闻照旧只有当事人知道。
//   清早：每个「谁 → 哪一户」都打一遍，全村挑分最高的一对接济，最多一回；怕生的不留名
//   午前、午后：一个人在铺子里的打一回「顺手拿」，从钱匣拿几文。没人看见就没人知道是谁
//   传闲话：茶摊上闲聊以后，开口的那位对听的那位打，过了门槛把一件秘密说出去（见闻的「谁知道」加一个人）；
//     你在茶摊听闲话时在场的人都对你打，分最高的说给你听；你也能把听来的事说给人听（命令 gossip.tell），
//     厚道的人皱眉
//   事实 gossip.heard {line}、gossip.told {to, secret, line, notes}
import { refuse } from '../../kernel/dispatch.js';
import { ON_MAP } from '../../content/people.js';
import { DEEDS, DEED_ROLL } from '../../content/deeds.js';
import {
  LEDGER as L,
  GOSSIP_GROUP,
  DOOR_NOTES,
  GOSSIP_LEAD,
  GOSSIP_SAY,
  GOSSIP_THING,
  LISTEN,
  LEDGER_LABELS as LABEL,
} from '../../content/debts.js';
import { aiOf, DEED_RULES, deedProfile, weigh, choose, doneFact, whyOf } from '../deeds.js';
import { deedRoll } from '../deed-rolls.js';
import { fill } from '../debts.js';
import { visitorName, visitorPositions } from '../visitor-profile.js';

const HERO = 'hero';

export const quietDeeds = {
  id: 'sim.quietDeeds',
  requires: [
    'commands',
    'reactions',
    'compute',
    'queries',
    'core',
    'people',
    'persona',
    'residents',
    'opinion',
    'purse',
    'witness',
    'stress',
  ],
  install(ctx) {
    const { commands, reactions, compute, queries, core, people } = ctx.services;
    const { persona, residents, opinion, purse, witness, stress } = ctx.services;
    const name = (w, id) => (id === HERO ? '你' : visitorName(w, id));
    const positions = w => [...residents.positions(w), ...visitorPositions(w)];
    const api = { opinion, stress, purse, persona, witness };
    const pass = (w, from, to, n, why) => {
      purse.move(w, purse.houseOf(from), -n, why);
      purse.move(w, purse.houseOf(to), n, why);
    };
    /** a 对 b（自己做的是 null）做 id 这件事打一回分，when 是起伏的 [哪天, 哪段时辰]；做不了是 null。 */
    function judged(w, id, when, a, b) {
      const who = deedProfile(w, a, persona);
      if (DEED_RULES[id].can(w, a, b, api, who) !== true) return null;
      return { a, b, who, ...weigh(w, id, a, b, who, api, deedRoll(w, when, a, id, b)) };
    }
    const mapOf = (w, id) => positions(w).find(p => p.id === id)?.map || 'yard';
    const postNote = (w, key, map = {}) =>
      core.post(w, {
        title: fill(DOOR_NOTES[key].title, map),
        text: fill(DOOR_NOTES[key].text, map),
      });
    function near(w, to) {
      const p = residents.positions(w).find(x => x.id === to);
      return !!p?.visible && p.map === people.me(w).map;
    }

    /** 每个「谁 → 哪一户」打一遍分，全村挑分最高的一对接济，最多一回；怕生的不留名。 */
    function relief(w, emit) {
      const list = [];
      const ids = [...ON_MAP, ...visitorPositions(w).map(p => p.id)];
      for (const a of ids)
        for (const b of ids) {
          const x = a === b ? null : judged(w, 'relief', [w.clock.day, 0], a, b);
          if (x) list.push(x);
        }
      const pick = choose(list, DEED_ROLL.threshold);
      if (!pick) return;
      const { a, b } = pick;
      pass(w, a, b, L.relief.give, '接济' + name(w, b));
      opinion.note(w, b, a, 'relieved');
      stress.apply(w, a, DEEDS.relief.tags);
      const act = pick.who.ai.social < 0 ? 'reliefQuiet' : 'relief';
      const seen = witness.record(w, {
        who: a,
        to: b,
        act,
        map: mapOf(w, b),
        seenBy: [],
        why: whyOf(pick.terms),
      });
      const line = witness.line(w, seen);
      emit(
        'deed.done',
        doneFact('relief', { who: a, to: b, map: seen.map, place: null, line, terms: pick.terms }),
      );
    }

    /** 一个人在铺子里、旁边没人的打一回，过了门槛从钱匣拿几文。厚道的不拿（底线，在 can 里）。 */
    function take(w, slot, emit) {
      const out = positions(w).filter(p => p.visible && !p.atDoor);
      const list = [];
      for (const me of out) {
        const a = me.id;
        if (me.place !== 'market') continue;
        if (out.some(x => x.map === me.map && x.place === 'market' && x.id !== a)) continue;
        const x = judged(w, 'take', [w.clock.day, slot], a, null);
        if (x) list.push({ ...x, map: me.map });
      }
      const pick = choose(list, DEED_ROLL.threshold);
      if (!pick) return;
      const { a, map } = pick;
      const got = -purse.move(w, 'shop', -L.take.coins, '钱匣少了');
      if (!got) return;
      purse.move(w, purse.houseOf(a), got, '顺手拿的');
      stress.apply(w, a, DEEDS.take.tags);
      const seen = witness.record(w, {
        who: a,
        act: 'take',
        map,
        place: 'market',
        seenBy: [],
        why: whyOf(pick.terms),
      });
      postNote(w, 'shopShort', { n: got });
      const line = witness.line(w, seen);
      emit(
        'deed.done',
        doneFact('take', { who: a, to: null, map, place: 'market', line, terms: pick.terms }),
      );
    }

    // 顺手拿：午前、午后铺子里没别人的时候
    reactions.on(
      'time.passed',
      (s, e, emit) => {
        const slot = residents.slotOf(e.data.minute);
        if ((slot === 1 || slot === 2) && slot !== residents.slotOf(e.data.from))
          take(s.world, slot, emit);
      },
      { priority: 72 },
    );

    /**
     * 想把一件秘密说出去的人里分最高的那位（都没过门槛是 null）；cands 是 [说的人, 听的人]。
     * @returns {any}
     */
    function gossiper(w, cands) {
      const when = [w.clock.day, residents.slotOf(w.clock.minute)];
      const list = cands.map(([a, b]) => judged(w, 'gossip', when, a, b)).filter(x => x);
      return choose(list, DEED_ROLL.threshold);
    }
    /** 说出去一件：听的人知道了，说的人心烦跟着做法标签涨落，发一条 deed.done；返回那条见闻。 */
    function gossip(w, pick, map, emit) {
      const { a, b } = pick;
      const x = witness.tell(w, a, b, true);
      if (!x) return null;
      stress.apply(w, a, DEEDS.gossip.tags);
      const line = witness.line(w, { act: 'gossip', who: a, to: b, map, place: 'tea' });
      emit(
        'deed.done',
        doneFact('gossip', { who: a, to: b, map, place: 'tea', line, terms: pick.terms }),
      );
      return x;
    }
    // 茶摊上闲聊以后：开口的那位对听的那位打分，过了门槛说一件出去
    reactions.on('deed.done', (s, e, emit) => {
      const d = e.data;
      if (d.id !== 'chat' || d.place !== 'tea' || !d.to) return;
      const pick = gossiper(s.world, [[d.who, d.to]]);
      if (pick) gossip(s.world, pick, d.map, emit);
    });
    /** 此刻在茶摊的村民。 */
    const atTea = w =>
      positions(w)
        .filter(p => p.visible && p.place === 'tea')
        .map(p => p.id);
    /** 说的人照自己的性情怎么说这件事；稿里没写到的那几件用见闻那一句。 */
    function gossipLine(w, a, x) {
      const t = persona.get(w, a).tempers.find(k => GOSSIP_SAY[k]);
      const act = x.act === 'reliefQuiet' ? 'relief' : x.act;
      const say = t && GOSSIP_SAY[t][act];
      if (!say) return fill(GOSSIP_LEAD.lead, { a: name(w, a), line: witness.line(w, x) });
      return fill(say, {
        who: name(w, x.who),
        whom: name(w, x.to),
        thing: GOSSIP_THING[act] || '',
      });
    }
    reactions.on('tea.done', (s, e, emit) => {
      if (e.data.kind !== 'listen') return;
      const w = s.world;
      const pick = gossiper(
        w,
        atTea(w).map(a => [a, HERO]),
      );
      const x = pick && gossip(w, pick, people.me(w).map, emit);
      if (!x) return;
      const line = fill(GOSSIP_LEAD.heard, { a: name(w, pick.a), line: gossipLine(w, pick.a, x) });
      core.post(w, { title: '茶摊上的闲话', text: line });
      emit('gossip.heard', { line });
    });

    commands.register('gossip.tell', ({ draft, input, fact }) => {
      const w = draft.world,
        to = input?.to;
      if (!ON_MAP.includes(to)) refuse('没有这个人');
      if (!near(w, to)) refuse(`${name(w, to)}不在跟前`);
      const x = witness.tell(w, HERO, to, true) || witness.tell(w, HERO, to, false);
      if (!x) refuse(fill(GOSSIP_LEAD.nothing, { a: name(w, to) }));
      const ai = aiOf(persona.get(w, to));
      const honest = ai.honor >= 30;
      opinion.note(w, to, HERO, honest && x.secret ? 'tattled' : 'confided');
      stress.apply(w, HERO, x.secret ? ['gossip'] : ['chat'], fact);
      const told = fill(GOSSIP_LEAD.told, { a: name(w, to), line: witness.line(w, x) });
      const t = persona.get(w, to).tempers.find(k => LISTEN[k]) || 'gregarious';
      const back = `${name(w, to)}：${fill(LISTEN[t], { who: name(w, x.who) })}`;
      fact('gossip.told', { to, secret: x.secret, line: told, notes: [back] });
    });

    reactions.on('day.started', (s, e, emit) => relief(s.world, emit), { priority: 73 });

    queries.define('gossip.options', (w, to) =>
      ON_MAP.includes(to)
        ? [
            {
              key: 'gossip.tell',
              group: GOSSIP_GROUP,
              label: LABEL.gossip,
              reason: '',
              command: 'gossip.tell',
              input: { to },
              result: 'gossip.told',
            },
          ]
        : [],
    );
    compute.tap('resident.options', (list, { person, ask }) => {
      list.push(...ask('gossip.options', person.id));
    });
  },
};
