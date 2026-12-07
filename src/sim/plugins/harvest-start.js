import { refuse } from '../../kernel/dispatch.js';
import { CALENDAR } from '../../content/calendar.js';
import { ON_MAP } from '../../content/people.js';
import { MAPS } from '../../content/maps/index.js';
import { HARVEST_START } from '../../content/settle.js';
import { feastOn } from './almanac.js';

export const harvestStart = {
  id: 'sim.harvest-start',
  provides: [],
  requires: ['commands', 'people', 'body', 'social', 'store', 'kitchen', 'core', 'modifiers'],
  writes: [],
  install({ services }) {
    const { commands, people, body, social, store, kitchen, core, modifiers } = services;
    commands.register('origin.harvest', ({ draft, fact }) => {
      const w = draft.world;
      const who = people.who(w);
      const { day, minute } = w.clock;
      if (feastOn(day) !== 'qiushe' || minute !== CALENDAR.dayStart)
        refuse('只能从秋社清早开这份进度');
      // 新局唯一的一次落脚加上逐日过夜，正好与日数相等；别拿它重置在玩的档。
      if (
        draft.revision !== day ||
        !w.growth[who].origin?.reason ||
        ON_MAP.some(id => social.familiar(w, id) > 0) ||
        kitchen.practiced(w)
      )
        refuse('只能给还没开始做事的新局备秋社');
      const s = HARVEST_START;
      const why = '秋社开局';
      const v = body.get(w, who);
      body.feed(w, who, s.hunger - v.hunger, why);
      body.drink(w, who, s.thirst - v.thirst, why);
      body.mood(w, who, s.mood - v.mood, why);
      people.restore(w, who, s.energy - people.me(w).energy, why);
      const diff = s.coins - store.coins(w);
      if (diff > 0) store.earn(w, diff, why);
      else if (diff < 0) store.pay(w, -diff, why);
      for (const [id, target] of Object.entries(s.items)) {
        const n = target - store.count(w, id);
        if (n > 0) store.add(w, id, n, why);
        else if (n < 0) store.take(w, id, -n, why);
      }
      for (const id of ON_MAP) social.relate(w, id, id === 'shi' ? s.shi : s.familiar, why);
      for (const recipe of s.recipes) kitchen.learn(w, recipe);
      const [x, y, dir] = MAPS.yard.spots.start;
      people.place(w, { x, y, dir });
      core.post(w, { title: '今天可以做的', text: s.note });
      // 逐日走到秋社只为布置开局，路上攒的饭食减益不算这次的经历。
      for (const { id, from } of w.modifiers[who]) {
        if (from === '饭食') modifiers.drop(w, who, id);
      }
      fact('origin.harvested', { who, day, startMode: 'qiushe' });
    });
  },
};
