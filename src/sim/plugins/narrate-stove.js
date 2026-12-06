import { ITEMS } from '../../content/pantry.js';
import { stoveTalk } from '../critique.js';
import { fitsFestival } from '../dish.js';

export const narrateStove = {
  id: 'sim.narrateStove',
  requires: ['voices', 'kitchen', 'pack', 'people', 'queries'],
  install({ services: { voices, kitchen, pack, people, queries } }) {
    function talk(w, pot) {
      const dish = kitchen.find(w, pot);
      if (!dish) return { critique: null, thought: null, alias: null };
      const speaker = people.who(w);
      const stocked = Object.keys(ITEMS).filter(id => pack.reach(w, speaker, id) > 0);
      return stoveTalk(dish, {
        ...kitchen.book(w),
        speaker,
        stocked,
        seed: w.meta.seed,
        fits: fitsFestival(dish, dish.day),
      });
    }
    queries.define('stove.talk', talk);
    voices.provide('dish', {
      requests: () => [],
      find(w, key) {
        const parts = /^dish\.([1-9]\d*)\.([1-9]\d*)\.(critique|thought|alias)$/.exec(key);
        if (!parts) return null;
        const result = talk(w, Number(parts[2]))[parts[3]];
        return result?.key === key ? result : null;
      },
    });
  },
};
