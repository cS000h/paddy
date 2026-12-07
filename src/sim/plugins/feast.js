import { refuse } from '../../kernel/dispatch.js';
import { FEASTS } from '../../content/almanac.js';
import {
  BANQUET,
  BANQUET_GIVEN,
  BANQUET_GIVEN_NEXT,
  BANQUET_LINES,
} from '../../content/banquet.js';
import { TEA_FEAST_DEFAULT } from '../../content/maps/village.js';
import { ON_MAP, ROUTINE_DAY } from '../../content/people.js';
import { potOf } from '../../content/table.js';
import { feastOn } from './almanac.js';
import { SEATS, seatAt, banquetDish, banquetMenu, eatBanquet, isCommonDish } from '../banquet.js';
import { emptyBanquet, validBanquet } from '../banquet-save.js';
import { validateFeastPicks } from '../banquet-picks.js';

const banquetOn = day => {
  const def = FEASTS[feastOn(day)];
  return def?.banquet ? def : null;
};
const opens = def => ROUTINE_DAY.slots[def.slots[0]];
const guestSeats = (player, at = -1) => {
  const slots = SEATS.map((_, i) => i).filter(i => i !== at);
  return ON_MAP.filter(id => id !== player).map((id, i) => ({ id, seat: slots[i] }));
};

export const feast = {
  id: 'sim.feast',
  provides: [],
  requires: [
    'schema',
    'commands',
    'reactions',
    'queries',
    'almanac',
    'people',
    'table',
    'purse',
    'persona',
    'opinion',
    'witness',
    'body',
    'core',
    'compute',
  ],
  writes: ['banquet'],
  install(ctx) {
    const {
      schema,
      commands,
      reactions,
      queries,
      almanac,
      people,
      table,
      purse,
      persona,
      opinion,
      witness,
      body,
      core,
      compute,
    } = ctx.services;
    schema.slice('banquet', { initial: emptyBanquet, validate: validBanquet });
    const make = (w, day) => {
      const who = people.who(w);
      return {
        ...emptyBanquet(),
        day,
        dishes: banquetMenu(w, who, { purse, persona, almanac }, day, feastOn(day)),
        seats: guestSeats(who),
      };
    };
    const ensure = (w, day = w.clock.day) => {
      if (w.banquet.day !== day) w.banquet = make(w, day);
      return w.banquet;
    };
    const why = (w, at, b) => {
      const def = banquetOn(w.clock.day);
      if (!def || w.clock.minute < opens(def)) return BANQUET_LINES.when;
      if (w.clock.minute >= BANQUET.close) return BANQUET_LINES.closed;
      if (b.done) return BANQUET_LINES.done;
      if (people.me(w).map !== def.place || seatAt(at || people.me(w)) < 0)
        return BANQUET_LINES.where;
      return '';
    };
    const hands = w => table.hands(w, people.who(w));
    const putWhy = (w, b, whyNot) => {
      if (whyNot) return whyNot;
      if (b.dishes.filter(d => d.by === people.who(w)).length >= BANQUET.playerDishes)
        return BANQUET_LINES.full;
      return hands(w).length ? '' : BANQUET_LINES.hands;
    };

    function spread(w, b, player) {
      const r = b.result;
      const seenBy = b.seats.map(({ id }) => id);
      const praises = r.reactions.filter(t => t.kind === 'praise');
      const praise =
        praises.find(t => t.by === r.favorite?.by && t.name === r.favorite?.name) || praises[0];
      const { place } = banquetOn(b.day);
      const base = { who: player, map: place, place, day: b.day, seenBy };
      if (r.favorite) {
        const t = praise ?? r.favorite;
        witness.record(w, {
          ...base,
          to: t.by,
          act: praise ? 'feastDish' : 'feastTasted',
          feast: { dish: t.name, eater: t.by, favorite: r.favorite.by },
        });
      } else if (r.brought && !r.reactions.length) {
        const dish = b.dishes.find(d => d.by === player).name;
        witness.record(w, { ...base, act: 'feastLeft', feast: { dish } });
      } else if (r.emptyHanded) {
        witness.record(w, { ...base, act: 'feastEmpty' });
      } else if (!r.brought && !b.sat) {
        // 这件事让后续村志知道；没有赴宴，不增加好感或节令参与。
        witness.record(w, { ...base, act: 'feastMissed' });
      }
    }

    function settle(w, b, seat, emit, choices) {
      if (b.done) return;
      const player = people.who(w);
      b.seats = guestSeats(player, seat);
      b.sat = seat >= 0;
      const { result, tastes, responses } = eatBanquet(w, b, player, seat, opinion, choices);
      b.result = result;
      b.done = true;
      for (const t of b.result.reactions) {
        if (t.kind === 'praise' || !Object.hasOwn(b.said, t.by) || b.said[t.by].kind === 'plain')
          b.said[t.by] = { name: t.name, kind: t.kind, why: t.why, line: t.line };
        if (t.why) opinion.note(w, t.by, player, t.why, undefined, b.day);
      }
      const to = choices?.give?.to;
      const offered = to && result.meals[to][0];
      let given;
      if (offered) {
        const { id, name } = offered;
        b.said[to] = {
          kind: 'plain',
          name,
          why: null,
          line: BANQUET_GIVEN_NEXT[to].replace('{dish}', name),
        };
        given = {
          id,
          by: to,
          name,
          kind: 'plain',
          reason: 'given',
          line: BANQUET_GIVEN[to].replace('{dish}', name),
          given: true,
        };
      }
      if (b.sat) {
        b.result.eaten.forEach((c, i) => {
          body.feed(w, player, c.full, c.name, i === 0);
        });
        body.mood(w, player, BANQUET.mood, '坐在一起吃饭');
        if (b.result.eaten.some(c => c.fits))
          body.mood(w, player, BANQUET.festiveMood, '秋社吃得应景');
      }
      spread(w, b, player);
      if (offered) opinion.note(w, to, player, BANQUET.giftOpinion, undefined, b.day);
      emit(b.sat ? 'feast.sat' : 'feast.settled', {
        ...result,
        reactions: given ? [...responses, given] : responses,
        tastes,
        who: player,
        day: b.day,
        guests: b.seats.length,
      });
    }

    function close(w, b, emit) {
      settle(w, b, -1, emit);
      // 留次日传话的结果，不把空碗、剩菜或坐席留到下一天。
      b.dishes = [];
      b.seats = [];
    }

    commands.register('feast.put', ({ draft, input, fact }) => {
      const w = draft.world;
      const p = people.place(w, input.at);
      const blocked = why(w, p, w.banquet.day === w.clock.day ? w.banquet : emptyBanquet());
      if (blocked) refuse(blocked);
      const b = ensure(w);
      const reason = putWhy(w, b, '');
      if (reason) refuse(reason);
      const who = people.who(w);
      const picked = hands(w).find(d => d.id === input.id);
      if (!picked) refuse(BANQUET_LINES.hands);
      const parts = picked.whole
        ? table.dropPot(w, who, potOf(picked))
        : [table.drop(w, who, picked.id)];
      const dish = banquetDish(
        w,
        who,
        parts[0],
        parts.length,
        parts.map(d => d.full),
        almanac,
        b.day,
      );
      b.dishes.push(dish);
      almanac.join(w);
      fact('feast.put', {
        who,
        id: dish.id,
        name: dish.name,
        portions: dish.portions,
        dishes: b.dishes.filter(d => d.by === who).length,
      });
    });

    commands.register('feast.sit', ({ draft, input, fact }) => {
      const w = draft.world;
      const p = people.place(w, input.at);
      const blocked = why(w, p, w.banquet.day === w.clock.day ? w.banquet : emptyBanquet());
      if (blocked) refuse(blocked);
      const b = ensure(w);
      const seat = seatAt(p);
      const { picks, give } = input;
      const player = people.who(w);
      const reason = validateFeastPicks(b, player, guestSeats(player, seat), picks, give);
      if (reason) refuse(reason);
      const choices = picks !== undefined || give !== undefined ? { picks, give } : undefined;
      settle(w, b, seat, fact, choices);
    });

    // 早上按结完当天进账的家底定菜，不随玩家几点来而变。
    reactions.on(
      'day.started',
      (s, _e) => {
        const w = s.world;
        if (banquetOn(w.clock.day)) ensure(w);
        else if (w.banquet.day < w.clock.day - 1 && w.banquet.day > 0) w.banquet = emptyBanquet();
        else if (w.banquet.day === w.clock.day - 1 && w.banquet.result) {
          const b = w.banquet;
          const r = b.result;
          const note = r.favorite
            ? BANQUET_LINES.shared.replace('{dish}', r.favorite.name)
            : r.brought
              ? BANQUET_LINES.left.replace(
                  '{dish}',
                  witness
                    .knows(w, people.who(w))
                    .findLast(x => x.day === b.day && x.act === 'feastLeft')?.feast?.dish ?? '菜',
                )
              : r.emptyHanded
                ? BANQUET_LINES.empty
                : BANQUET_LINES.missed;
          core.post(w, { title: '秋社', text: note });
        }
      },
      { priority: 88 },
    );

    reactions.on('time.passed', (s, { data }, emit) => {
      const w = s.world;
      const def = banquetOn(data.day);
      if (!def || data.minute < opens(def) || data.day !== w.clock.day) return;
      const b = ensure(w);
      if (data.minute >= BANQUET.close) close(w, b, emit);
    });
    reactions.on('day.ended', (s, { data }, emit) => {
      if (banquetOn(data.day)) close(s.world, ensure(s.world, data.day), emit);
    });

    compute.tap(
      'talk.news',
      (r, { w, to }) => {
        const b = w.banquet;
        if (b.day === w.clock.day - 1 && Object.hasOwn(b.said, to)) {
          r.value = b.said[to].line;
          r.shared = true;
        }
      },
      { priority: 86 },
    );
    compute.tap(
      'tea.gossip',
      (r, { w }) => {
        const b = w.banquet;
        if (b.day !== w.clock.day - 1 || !b.result) return;
        const first = b.result.firstEmpty;
        if (first?.by === people.who(w))
          r.value = BANQUET_LINES.first.replace('{dish}', first.name);
        else if (b.result.emptyHanded) r.value = BANQUET_LINES.empty;
      },
      { priority: 86 },
    );

    queries.define('banquet', (w, at = null, { seat = -1 } = {}) => {
      const def = banquetOn(w.clock.day);
      const today = def !== null;
      const open = today && w.clock.minute >= opens(def) && w.clock.minute < BANQUET.close;
      const b =
        w.banquet.day === w.clock.day ? w.banquet : open ? make(w, w.clock.day) : emptyBanquet();
      const sitWhy = why(w, at, b);
      const serveWhy = putWhy(w, b, sitWhy);
      const who = people.who(w);
      const previewSeat = Number.isInteger(seat) && SEATS[seat] ? seat : TEA_FEAST_DEFAULT;
      const guests = b.sat ? b.seats : guestSeats(who, previewSeat);
      const coords = ({ id, seat }) => ({ id, seat, ...SEATS[seat] });
      const seats = open ? guests.map(coords) : [];
      if (open && b.sat) seats.push(coords({ id: who, seat: b.result.playerSeat }));
      return {
        today,
        open,
        place: def?.place ?? null,
        seats,
        sat: b.sat,
        result: b.result,
        dishes: open
          ? b.dishes.map(({ fulls: _fulls, ...d }) => ({
              ...d,
              empty: d.left === 0,
              common: isCommonDish(d, feastOn(b.day)),
            }))
          : [],
        canPut: !serveWhy,
        canSit: !sitWhy,
        putWhy: serveWhy,
        sitWhy,
      };
    });
  },
};
