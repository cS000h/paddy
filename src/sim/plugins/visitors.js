// 流动过客与熟人册：赶上赶集或换季刷出过客，站在茶摊、杂货铺或渡口的实处；
// 玩家走到跟前才能聊闲话、办托付（规则校验站位 at）。满意后记入熟人册，下回优先再来。
//   visitor.talk    {id, at}        → visitor.talked {id, name, line, known}
//   visitor.fulfill {id, dish?, at} → visitor.fulfilled {id, name, coins, item, line}
import { ENCOUNTER_WORDS as words } from '../../content/encounters.js';
import { is } from '../../kernel/schema.js';
import { refuse } from '../../kernel/dispatch.js';
import {
  VISITOR_ROLES,
  VISITOR_SPOTS,
  VISITOR_ABOUT,
  STARTER_VISITOR_ID,
} from '../../content/visitors.js';
import { ITEMS } from '../../content/items.js';
import { MAPS, walkable } from '../../content/maps/index.js';
import { near } from './people.js';

import {
  FIRST_NO,
  MAX_BOOK,
  visitorsOk,
  planVisitors,
  lockVisitors,
  describeVisitor,
  visitorPositions,
} from '../visitor-profile.js';
export const visitors = {
  id: 'sim.visitors',
  provides: ['visitors'],
  requires: [
    'schema',
    'commands',
    'queries',
    'reactions',
    'core',
    'people',
    'store',
    'pack',
    'kitchen',
    'body',
    'modifiers',
    'persona',
    'deeds',
    'opinion',
    'witness',
  ],
  writes: ['visitors'],
  install(ctx) {
    const { schema, commands, queries, reactions, core, people, store, pack, kitchen, body } =
      ctx.services;
    const { modifiers, persona, deeds, opinion, witness } = ctx.services;

    const makeStarter = () => {
      const role = VISITOR_ROLES.scholar;
      const pos = VISITOR_SPOTS[role.spot][0];
      return {
        id: STARTER_VISITOR_ID,
        name: '林先生',
        role: 'scholar',
        look: role.look,
        map: role.spot,
        x: pos.x,
        y: pos.y,
        dir: pos.dir,
        traits: ['爱茶', '爱吃'],
        tempers: ['generous', 'calm', 'content'],
        stress: 0,
        no: FIRST_NO,
        about: VISITOR_ABOUT.scholar,
        aboutAi: false,
        until: 3,
        rel: 0,
        talkedDay: 0,
        done: false,
      };
    };

    schema.slice('visitors', {
      initial: () => ({
        day: 1,
        active: [makeStarter()],
        book: [],
        nextNo: FIRST_NO + 1,
        slots: [],
      }),
      validate: visitorsOk,
    });

    function remember(w, v) {
      const entry = w.visitors.book.find(b => b.id === v.id);
      if (entry) {
        entry.rel = Math.max(entry.rel, v.rel);
        return;
      }
      if (w.visitors.book.length >= MAX_BOOK) w.visitors.book.shift();
      w.visitors.book.push({
        id: v.id,
        name: v.name,
        role: v.role,
        look: v.look,
        traits: [...v.traits],
        tempers: [...v.tempers],
        no: v.no,
        rel: Math.max(1, v.rel),
        visits: 1,
      });
    }

    function nearVisitor(w, input) {
      const v = w.visitors.active.find(x => x.id === input.id);
      if (!v) refuse('这位过客已经离开村子了');
      const me = people.place(w, input.at);
      if (me.map !== v.map || !near(me, v)) refuse(`走到${v.name}跟前再说话`);
      return v;
    }

    // 睡前补开缺席的槽，旧档和新档走同一条规则。day.ended 的钟已拨到新的一天。
    reactions.on('day.ended', (s, e) => planVisitors(s.world, e.data.day + 1, core));
    reactions.on(
      'day.started',
      ({ world: w }) => {
        const day = w.clock.day;
        const leaving = w.visitors.active.filter(v => v.until < day).map(v => v.id);
        if (leaving.length) {
          for (const id of leaving) {
            deeds.forget(w, id);
            opinion.forget(w, id);
          }
          witness.forget(w, leaving);
        }
        lockVisitors(w, day);
      },
      { priority: 49 },
    );
    reactions.on('day.started', s => planVisitors(s.world, s.world.clock.day + 1, core), {
      priority: 50,
    });
    commands.register('visitor.describe', ({ draft, input }) =>
      describeVisitor(draft.world, input),
    );

    // 画面上的过客走动后把落脚处报给规则，visitors.positions 和 talk/fulfill 的站位校验才跟得上。
    commands.register('visitor.place', ({ draft, input }) => {
      const v = draft.world.visitors.active.find(x => x.id === input.id);
      if (!v) refuse('这位过客已经离开村子了');
      const map = Object.hasOwn(MAPS, input.map) ? MAPS[input.map] : null;
      if (!map) refuse('没有这个地方');
      if (!is.int(input.x, 0, 999) || !is.int(input.y, 0, 999) || !walkable(map, input.x, input.y))
        refuse('那儿站不了人');
      v.map = input.map;
      v.x = input.x;
      v.y = input.y;
      if (['up', 'down', 'left', 'right'].includes(input.dir)) v.dir = input.dir;
    });

    commands.register('visitor.talk', ({ draft, input, fact }) => {
      const w = draft.world;
      const v = nearVisitor(w, input);
      if (v.talkedDay === w.clock.day) refuse(`今天已经和${v.name}聊过了，明天再来`);
      const who = people.who(w);
      const role = VISITOR_ROLES[v.role];
      v.talkedDay = w.clock.day;
      v.rel = Math.min(99, v.rel + 1);
      body.mood(w, who, 2, `和${v.name}聊闲话`);
      if (v.rel >= 2) remember(w, v);
      if (v.rel === 2) modifiers.add(w, who, 'visitor_word', 5, `听${v.name}说起外村见闻`);
      fact('visitor.talked', {
        who,
        id: v.id,
        name: v.name,
        rel: v.rel,
        known: w.visitors.book.some(b => b.id === v.id),
        line: role.talkLine,
      });
    });

    commands.register('visitor.fulfill', ({ draft, input, fact }) => {
      const w = draft.world;
      const v = nearVisitor(w, input);
      if (v.done) refuse(`${v.name}的这件事已经帮完了`);
      const who = people.who(w);
      const role = VISITOR_ROLES[v.role];
      if (role.need.kind === 'dish') {
        const dishId = input.dish;
        if (!is.int(dishId, 1)) refuse('先做好一份热饭菜再来送给过客');
        kitchen.take(w, who, dishId);
      } else {
        pack.use(w, who, role.need.item, role.need.n, `交给${v.name}`);
      }
      v.done = true;
      v.rel = Math.min(99, v.rel + 2);
      remember(w, v);
      const rw = role.reward;
      if (rw.coins) store.earn(w, rw.coins, `${v.name}的谢礼`);
      if (rw.item) pack.deliver(w, who, rw.item, rw.n, `${v.name}的谢礼`);
      if (rw.mod) modifiers.add(w, who, rw.mod, null, `帮了${v.name}`);
      body.mood(w, who, 4, `帮了${v.name}`);
      const itemName = rw.item ? ITEMS[rw.item].name : '';
      const line = `${v.name}连声道谢，留下 ${rw.coins} 文${itemName ? `和 ${rw.n} 份${itemName}` : ''}，说下回赶集还来找你。`;
      fact('visitor.fulfilled', {
        who,
        id: v.id,
        name: v.name,
        coins: rw.coins || 0,
        item: rw.item || null,
        line,
      });
    });

    queries.define('visitors.positions', visitorPositions);
    queries.define('visitors', w => ({
      active: w.visitors.active.map(v => {
        const role = VISITOR_ROLES[v.role];
        return {
          id: v.id,
          name: v.name,
          role: v.role,
          look: v.look,
          map: v.map,
          x: v.x,
          y: v.y,
          dir: v.dir,
          title: role.title,
          spot: role.spot,
          spotName: role.spotName,
          talkLine: role.talkLine,
          greeting: v.done ? words.visitorDone : words.visitorNeed(role.need.text),
          traits: v.traits,
          tempers: v.tempers,
          about: v.about,
          aboutAi: v.aboutAi,
          rel: v.rel,
          left: Math.max(1, v.until - w.clock.day + 1),
          talkedToday: v.talkedDay === w.clock.day,
          done: v.done,
          returning: w.visitors.book.some(b => b.id === v.id),
          need: role.need,
          rewardCoins: role.reward.coins,
          rewardItem: role.reward.item ? ITEMS[role.reward.item].name : null,
          rewardN: role.reward.n || 0,
        };
      }),
      book: w.visitors.book.map(b => ({
        id: b.id,
        name: b.name,
        title: VISITOR_ROLES[b.role].title,
        traits: b.traits,
        tempers: b.tempers,
        rel: b.rel,
        visits: b.visits,
        // 人物页和乡邻名册照原来的衣装画，不因回访重新拼装。
        role: b.role,
        look: b.look,
      })),
    }));

    const vex = ctx.own((w, id, delta) => {
      const v = w.visitors.active.find(x => x.id === id);
      if (!v) return 0;
      v.stress = Math.max(0, Math.min(100, v.stress + Math.round(delta)));
      return v.stress;
    });
    persona.visitorVex(vex);
    ctx.provide('visitors', Object.freeze({ active: w => w.visitors.active }));
  },
};
