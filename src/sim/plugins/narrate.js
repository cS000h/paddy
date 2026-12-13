import { is } from '../../kernel/schema.js';
import { PEOPLE } from '../../content/people.js';
import { dateOf, termOf } from '../../content/calendar.js';
import { tierOf } from '../../content/talk.js';
import { FEASTS } from '../../content/almanac.js';
import { BANQUET_ACTS, NARRATE_LINES, RUMOR_NOTE_TITLE } from '../../content/voice/rules.js';
import {
  selectRumors,
  selectChronicle,
  narrationKey,
  narrationStamp,
  makeNarrationItem,
} from '../narration.js';
import { checkNarration } from '../voice-check.js';

const maxBook = 168;
const maxMine = 8;
const person = id => typeof id === 'string' && Object.hasOwn(PEOPLE, id);
const eventOk = x =>
  is.obj(x) &&
  Number.isSafeInteger(x.id) &&
  is.int(x.day, 1) &&
  typeof x.act === 'string' &&
  Object.hasOwn(NARRATE_LINES, x.act) &&
  person(x.who) &&
  (x.to === undefined || x.to === null || person(x.to)) &&
  (x.map === undefined || is.str(x.map, 20)) &&
  (x.place === undefined || x.place === null || is.str(x.place, 20)) &&
  (x.thing === undefined || is.str(x.thing, 40)) &&
  (x.feast === undefined ||
    (is.obj(x.feast) &&
      (x.feast.dish === undefined || is.str(x.feast.dish, 40)) &&
      (x.feast.favorite === undefined || person(x.feast.favorite)))) &&
  typeof x.secret === 'boolean' &&
  is.arr(x.knows, Object.keys(PEOPLE).length) &&
  x.knows.every(person) &&
  new Set(x.knows).size === x.knows.length;
const entryOk = x =>
  is.obj(x) &&
  eventOk(x.event) &&
  person(x.speaker) &&
  x.event.knows.includes(x.speaker) &&
  typeof x.mine === 'boolean';
const toldKeys = Object.keys(NARRATE_LINES).flatMap(act =>
  Object.keys(PEOPLE).map(id => act + ':' + id),
);

function snapshot(x) {
  const { id, day, act, who, to, map, place, thing, secret, knows, feast } = x;
  return {
    id,
    day,
    act,
    who,
    ...(to ? { to } : {}),
    ...(map ? { map } : {}),
    ...(place ? { place } : {}),
    ...(thing ? { thing } : {}),
    secret: !!secret,
    knows: [...knows],
    ...(feast
      ? {
          feast: {
            ...(feast.dish ? { dish: feast.dish } : {}),
            ...(feast.favorite ? { favorite: feast.favorite } : {}),
          },
        }
      : {}),
  };
}

const voiceOf = (entry, genre, player) =>
  makeNarrationItem(entry.event, entry.speaker, genre, player);

const newsVoice = (entry, index, player) =>
  voiceOf(entry, index ? 'rumorEcho' : 'rumorHeadline', player);

function voiceRowIndex(rows, key) {
  const parts = key.split('.', 4);
  if (parts.length !== 3) return -1;
  const [, day, id] = parts;
  return rows.findIndex(({ event }) => String(event.day) === day && String(event.id) === id);
}

export const narrate = {
  id: 'sim.narrate',
  writes: ['narrate'],
  provides: ['voices'],
  requires: ['schema', 'queries', 'reactions', 'compute', 'core', 'people', 'social', 'witness'],
  install(ctx) {
    const { schema, queries, reactions, compute, core, people, social, witness } = ctx.services;
    schema.slice('narrate', {
      initial: () => ({ day: 0, mine: [], news: [], book: [], told: {}, tea: false }),
      validate: x =>
        (is.obj(x) &&
          is.int(x.day, 0) &&
          typeof x.tea === 'boolean' &&
          is.arr(x.mine, maxMine) &&
          x.mine.every(eventOk) &&
          is.arr(x.news, 2) &&
          x.news.every(e => entryOk(e) && !e.event.secret) &&
          is.arr(x.book, maxBook) &&
          x.book.every(entryOk) &&
          is.obj(x.told) &&
          Object.entries(x.told).every(
            ([key, day]) => toldKeys.includes(key) && is.int(day, 1, x.day + 1),
          )) ||
        'narrate',
    });

    function remember(w, act, data, thing) {
      if (!thing || data.who !== people.who(w) || w.narrate.mine.length >= maxMine) return;
      w.narrate.mine.push(
        snapshot({
          id: -(w.narrate.mine.length + 1),
          day: w.clock.day,
          act,
          who: data.who,
          to: data.to,
          thing,
          knows: data.to ? [data.who, data.to] : [data.who],
        }),
      );
    }
    reactions.on('meal.cooked', (s, { data }) => {
      if (data.newDish) remember(s.world, 'dish', data, data.base);
    });
    reactions.on('gift.given', (s, { data }) =>
      remember(s.world, 'gift', data, data.dish || data.item),
    );

    reactions.on(
      'day.started',
      ({ world: w }) => {
        const n = w.narrate;
        const day = w.clock.day - 1;
        if (day <= 0 || n.day === day) return;
        const player = people.who(w);
        const festival = w.almanac.last?.day === day ? w.almanac.last.id : null;
        const context = {
          day: w.clock.day,
          player,
          seed: w.meta.root,
          told: n.told,
          festival: !!festival,
          familiar: Object.fromEntries(
            Object.keys(PEOPLE).map(id => [id, tierOf(social.familiar(w, id) ?? 0)]),
          ),
        };
        const events = [
          // 风闻和村志快照只认常驻人物，过客的事仍从当面的见闻和茶摊传开。
          ...witness
            .eventsOn(w, day)
            .filter(
              x =>
                Object.hasOwn(NARRATE_LINES, x.act) &&
                person(x.who) &&
                (x.to === null || person(x.to)),
            )
            .map(x => ({ ...x, knows: x.knows.filter(person) })),
          ...n.mine,
        ];
        const selected = selectRumors(events, context);
        n.news = selected.map(({ event, speaker, mine }) => {
          if (event.id > 0) witness.share(w, event.id, player);
          const copy = snapshot(event);
          if (!copy.knows.includes(player)) copy.knows.push(player);
          return { event: copy, speaker, mine };
        });
        // 风闻说出来以后，这件事也进入玩家的见闻。
        const heard = new Map(n.news.map(x => [x.event.id, x.event]));
        const dated = events.map(x => heard.get(x.id) ?? x);
        const picked = selectChronicle(dated, context);
        const event =
          picked ??
          snapshot({
            id: 0,
            day,
            who: player,
            knows: [player],
            act: festival ? 'feast' : 'quiet',
            thing: festival ? FEASTS[festival]?.name : termOf(dateOf(day)),
          });
        n.book.unshift({
          event: snapshot(event),
          speaker: player,
          mine: !!picked && (picked.who === player || picked.to === player),
        });
        if (n.book.length > maxBook) n.book.length = maxBook;
        for (const choice of [...selected.map(x => x.event), ...(picked ? [picked] : [])])
          n.told[narrationKey(choice)] = w.clock.day;
        n.day = day;
        n.mine = [];
        n.tea = festival
          ? BANQUET_ACTS.includes(selected[0]?.event.act)
          : (selected[0]?.score ?? 0) >= 40;
        if (n.news.length) {
          const text = n.news
            .map((row, i) => {
              const item = newsVoice(row, i, player);
              return `${item.fallback}（${PEOPLE[row.speaker].name}说的）`;
            })
            .join('。');
          core.post(w, { title: RUMOR_NOTE_TITLE, text });
        }
      },
      { priority: 92 },
    );

    function morning(w) {
      const player = people.who(w);
      const [headline = null, echo = null] = w.narrate.news.map((row, i) =>
        newsVoice(row, i, player),
      );
      return { headline, echo, tea: w.narrate.tea };
    }
    const book = (w, limit = Infinity) =>
      w.narrate.book.slice(0, Math.max(0, limit)).map(row => ({
        ...voiceOf(row, 'chronicleLine', people.who(w)),
        day: row.event.day,
        mine: row.mine,
      }));
    const sources = new Map();
    const voices = Object.freeze({
      provide(prefix, source) {
        if (sources.has(prefix)) throw new Error('Duplicate voice source: ' + prefix);
        sources.set(prefix, source);
      },
    });
    ctx.provide('voices', voices);
    voices.provide('news', {
      requests(w) {
        const { headline, echo } = morning(w);
        return [headline, echo].filter(Boolean);
      },
      find(w, key) {
        const index = voiceRowIndex(w.narrate.news, key);
        return index < 0 ? null : newsVoice(w.narrate.news[index], index, people.who(w));
      },
    });
    voices.provide('book', {
      requests(w) {
        const newest = w.narrate.book[0];
        if (!newest || newest.event.id === 0) return [];
        const line = voiceOf(newest, 'chronicleLine', people.who(w));
        return line ? [line] : [];
      },
      find(w, key) {
        const index = voiceRowIndex(w.narrate.book, key);
        return index < 0 ? null : voiceOf(w.narrate.book[index], 'chronicleLine', people.who(w));
      },
    });
    queries.define('narrate.morning', morning);
    queries.define('narrate.book', book);
    queries.define('narrate.requests', w =>
      [...sources.values()].flatMap(source => source.requests(w)),
    );
    queries.define('narrate.check', (w, item, text) => {
      if (!is.obj(item) || typeof item.key !== 'string')
        return { ok: false, reason: 'invalid_item' };
      const [prefix] = item.key.split('.', 1);
      const current = sources.get(prefix)?.find(w, item.key);
      if (!current || narrationStamp(current) !== narrationStamp(item))
        return { ok: false, reason: 'stale' };
      return checkNarration(current, text);
    });
    compute.tap(
      'tea.gossip',
      (r, { w }) => {
        const { headline, tea } = morning(w);
        if (tea && headline) r.value = headline.fallback;
      },
      { priority: 30 },
    );
    compute.tap(
      'tea.gossip',
      (r, { w }) => {
        const { headline, tea } = morning(w);
        // 五十档的回响可能盖过说书句，只在最终整句仍相同时挂标记。
        // 在规则层判等，面板不用找子串。
        if (tea && headline && r.value === headline.fallback) r.voice = headline.key;
      },
      { priority: 100 },
    );
  },
};
