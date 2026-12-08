import { BANTER_ROUNDS, FEAST_GREET, PASSER_LINES } from '../../content/banter.js';
import {
  feastBanter,
  festiveBanter,
  greetLine,
  passerLine,
  FEAST_VOICE_NIGHT,
} from '../../content/banter-items.js';
import { ON_MAP } from '../../content/people.js';

const guests = [...ON_MAP].sort();
const pairs = guests.flatMap((a, i) => guests.slice(i + 1).map(b => [a, b]));

export const narrateFeast = {
  id: 'sim.narrateFeast',
  requires: ['voices', 'queries'],
  install({ services: { voices, queries } }) {
    const ask = (w, name) => queries.run(name, w);
    const menu = w => new Map(ask(w, 'banquet').menu.map(d => [d.by, d]));
    const chat = (day, dishes, a, b, n) =>
      feastBanter({ day, a, b, n, firstDish: dishes.get(a), secondDish: dishes.get(b) }) ?? [];
    const greetings = dish => (dish ? ['dish', 'early', 'late', 'road'] : ['early', 'late']);

    function requests(w) {
      const { day } = w.clock;
      if (!festiveBanter(day)) return [];
      const dishes = menu(w);
      const rows = guests.flatMap(id => {
        const dish = dishes.get(id);
        return greetings(dish).map(kind => greetLine(day, id, kind, dish));
      });
      for (const visitor of ask(w, 'passers'))
        for (const step of Object.keys(PASSER_LINES)) rows.push(passerLine(day, visitor, step));
      for (const n of BANTER_ROUNDS)
        for (const [a, b] of pairs) rows.push(...chat(day, dishes, a, b, n));
      return rows.slice(0, FEAST_VOICE_NIGHT);
    }

    function find(w, key) {
      const [prefix, at, first, second, round] = key.split('.');
      const { day } = w.clock;
      if (String(day) !== at || !festiveBanter(day)) return null;
      if (prefix === 'passer') {
        if (!Object.hasOwn(PASSER_LINES, second)) return null;
        const v = ask(w, 'passers').find(v => v.pid === first);
        const item = v && passerLine(day, v, second);
        return item?.key === key ? item : null;
      }
      if (!guests.includes(first)) return null;
      const dishes = menu(w);
      if (prefix === 'greet') {
        if (!Object.hasOwn(FEAST_GREET, second)) return null;
        const dish = dishes.get(first);
        if (!greetings(dish).includes(second)) return null;
        const item = greetLine(day, first, second, dish);
        return item.key === key ? item : null;
      }
      const n = Number(round);
      if (
        prefix !== 'banter' ||
        !guests.includes(second) ||
        first === second ||
        !BANTER_ROUNDS.includes(n)
      )
        return null;
      const [a, b] = [first, second].sort();
      return chat(day, dishes, a, b, n).find(item => item.key === key) ?? null;
    }

    // 三种前缀共用一次上限，不能让每种各取四十八条。
    for (const prefix of ['banter', 'greet', 'passer'])
      voices.provide(prefix, { requests: prefix === 'banter' ? requests : () => [], find });
  },
};
