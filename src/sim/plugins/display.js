// 屋里的展陈位：窗台、书架顶上、书案一角，各摆一件攒下的稀罕物（名单在 content/display.js）。只是好看，不加数。
// 摆上去的从身上拿，不够从家里拿；收回来进家里。人要在小屋里。存档记每处摆的是哪样。
//   display.put  {spot, item, at} → display.changed {spot, item, put: true, back, line}
//     那处原来摆着别的，换下来的收进家里（back）
//   display.take {spot, at}       → display.changed {spot, item, put: false, line}
//   查询 display → {spots: [{id, name, item, itemName, on, off}], can: [{id, name, n}]}
//   计算管道 'talk.aside'：进院的乡邻再搭话时点名夸屋里摆着的、换了的（和院里成就摆件那句隔天轮着说）
import { is } from '../../kernel/schema.js';
import { refuse } from '../../kernel/dispatch.js';
import { ITEMS } from '../../content/items.js';
import { PEOPLE } from '../../content/people.js';
import { COURT } from '../../content/keepsakes.js';
import { DECOR_SLOTS } from '../../content/furniture.js';
import { fill } from '../../content/text.js';
import {
  SPOTS,
  SPOT_IDS,
  ON_SHOW,
  SHOW_IDS,
  DECOR_PRAISE,
  DISPLAY_TEXT as T,
} from '../../content/display.js';

export const display = {
  id: 'sim.display',
  requires: ['schema', 'commands', 'queries', 'compute', 'people', 'pack', 'store', 'residents'],
  writes: ['display'],
  install(ctx) {
    const { schema, commands, queries, compute, people, pack, store, residents } = ctx.services;
    schema.slice('display', {
      initial: () => ({ on: {} }),
      validate: d =>
        (is.obj(d.on) &&
          Object.entries(d.on).every(([spot, item]) => SPOTS[spot] && ON_SHOW[item])) ||
        'display',
    });

    function inside(w, at) {
      people.place(w, at);
      if (people.me(w).map !== 'cottage') refuse(T.where);
    }
    const spotOf = id => SPOTS[id] || refuse('没有这一处');

    commands.register('display.put', ({ draft, input, fact }) => {
      const w = draft.world;
      inside(w, input.at);
      const spot = spotOf(input.spot);
      if (!ON_SHOW[input.item]) refuse(T.cant);
      const old = w.display.on[input.spot] || null;
      if (old === input.item) refuse(T.same);
      const item = ITEMS[input.item].name;
      pack.use(w, people.who(w), input.item, 1, '摆上' + spot.name);
      if (old) store.add(w, old, 1, '从' + spot.name + '收回');
      w.display.on[input.spot] = input.item;
      fact('display.changed', {
        spot: input.spot,
        item: input.item,
        put: true,
        back: old,
        line: fill(T.put, { item, spot: spot.name }),
      });
    });

    commands.register('display.take', ({ draft, input, fact }) => {
      const w = draft.world;
      inside(w, input.at);
      const spot = spotOf(input.spot);
      const old = w.display.on[input.spot];
      if (!old) refuse(T.none);
      delete w.display.on[input.spot];
      store.add(w, old, 1, '从' + spot.name + '收回');
      fact('display.changed', {
        spot: input.spot,
        item: old,
        put: false,
        line: fill(T.take, { item: ITEMS[old].name, spot: spot.name }),
      });
    });

    queries.define('display', w => {
      const me = people.who(w);
      return {
        spots: SPOT_IDS.map(id => {
          const item = w.display.on[id] || null;
          return {
            id,
            name: SPOTS[id].name,
            item,
            itemName: item ? ITEMS[item].name : null,
            on: SPOTS[id].on,
            off: SPOTS[id].off,
          };
        }),
        can: SHOW_IDS.map(id => ({ id, name: ITEMS[id].name, n: pack.reach(w, me, id) })).filter(
          x => x.n > 0,
        ),
      };
    });

    /** 这位乡邻在屋里看得见、对口会夸的：摆着的稀罕物，换了不是原样的摆设。 */
    function praisesFor(w, to) {
      const shown = Object.values(w.display.on)
        .filter(item => ON_SHOW[item].by === to)
        .map(item => ON_SHOW[item].look);
      const decor = DECOR_SLOTS.filter(s => w.decor.on[s] && DECOR_PRAISE[s]?.by === to).map(
        s => DECOR_PRAISE[s].look,
      );
      return [...shown, ...decor];
    }
    // 进了院的乡邻：两天里有一天提一句（和成就摆件那句错开一天），几句轮着说
    compute.tap('talk.aside', (r, { w, to }) => {
      if (r.value) return;
      const n = Object.keys(PEOPLE).indexOf(to);
      if (n < 0 || (w.clock.day + n) % 2 === 0) return;
      const p = residents.positions(w).find(x => x.id === to);
      const inCourt =
        p?.map === 'yard' &&
        p.x >= COURT.x0 &&
        p.x <= COURT.x1 &&
        p.y >= COURT.y0 &&
        p.y <= COURT.y1;
      if (!inCourt) return;
      const lines = praisesFor(w, to);
      if (lines.length) r.value = lines[Math.floor(w.clock.day / 2) % lines.length];
    });
  },
};
