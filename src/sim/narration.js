import { noise } from './noise.js';
import { PEOPLE } from '../content/people.js';
import { MAPS } from '../content/maps/index.js';
import { PLACE_WORDS } from '../content/deeds.js';
import { ITEMS } from '../content/pantry.js';
import { RECIPES, FRESH_PREFIX } from '../content/recipes.js';
import { FEASTS } from '../content/almanac.js';
import { dateOf, termOf } from '../content/calendar.js';
import {
  BANQUET_ACTS,
  FEAST_VOICE_LINES,
  NARRATE_LIMITS,
  NARRATE_LINES,
} from '../content/voice/rules.js';
import { checkNarration, knownVoiceEntities } from './voice-check.js';

/** @typedef {{id:number, day:number, act:string, who:string, to?:string, map?:string,
 * place?:string, thing?:string, secret?:boolean, knows:string[],
 * feast?:{dish?:string,favorite?:string}}} Event */
/** @typedef {{player:string, day:number, seed:number, familiar:Record<string,number>,
 * told:Record<string,number>, festival?:boolean}} Context */
const interest = {
  withdraw: 5,
  treat: 10,
  repay: 10,
  fix: 10,
  gift: 10,
  dish: 10,
  relief: 15,
  reliefQuiet: 15,
  snap: 15,
  match: 15,
  aroma: 15,
  reap: 15,
  feast: 15,
  welsh: 20,
  feastDish: 20,
  feastTasted: 20,
  feastLeft: 20,
  feastEmpty: 20,
  feastMissed: 20,
};
// 网关请求、浏览器缓存和二次校验按同样的字段认一条；改字段时一起核对。
export const narrationStamp = item =>
  JSON.stringify([item.key, item.genre, item.speaker, item.facts, item.allowed, item.limit]);

export const narrationKey = (/** @type {Event} */ event) => event.act + ':' + event.who;

export function scoreNarration(/** @type {Event} */ event, /** @type {Context} */ context) {
  if (event.act === 'chat' || event.day !== context.day - 1) return null;
  const last = context.told[narrationKey(event)];
  if (last !== undefined && context.day - last <= 4) return null;
  const mine = event.who === context.player || event.to === context.player;
  const familiar = Math.min(
    3,
    Math.max(context.familiar[event.who] ?? 0, context.familiar[event.to] ?? 0),
  );
  const first = last === undefined;
  const score =
    (interest[event.act] ?? 10) +
    (mine ? 20 : 0) +
    familiar * 10 +
    (first ? 20 : 0) +
    (context.festival ? 25 : 0);
  return { mine, familiar, first, score };
}

function speakerFor(/** @type {Event} */ event, /** @type {Context} */ context) {
  const others = event.knows.filter(
    who =>
      who !== event.who && who !== event.to && who !== context.player && Object.hasOwn(PEOPLE, who),
  );
  others.sort(
    (a, b) => (context.familiar[b] ?? 0) - (context.familiar[a] ?? 0) || a.localeCompare(b, 'en'),
  );
  return (
    others[0] ?? (event.to !== context.player && event.knows.includes(event.to) ? event.to : null)
  );
}

function compareChoices(a, b, /** @type {Context} */ context) {
  return (
    (context.festival
      ? Number(BANQUET_ACTS.includes(b.event.act)) - Number(BANQUET_ACTS.includes(a.event.act))
      : 0) ||
    Number(b.mine) - Number(a.mine) ||
    b.familiar - a.familiar ||
    Number(b.first) - Number(a.first) ||
    b.score - a.score ||
    noise(context.seed, context.day, a.event.id) - noise(context.seed, context.day, b.event.id) ||
    a.event.id - b.event.id
  );
}

export function selectRumors(/** @type {Event[]} */ events, /** @type {Context} */ context) {
  const choices = events.flatMap(event => {
    if (event.secret) return [];
    const rank = scoreNarration(event, context);
    const speaker = rank && speakerFor(event, context);
    if (context.festival && event.act === 'feastTasted' && !PEOPLE[event.to]?.name) return [];
    const banquet = context.festival && BANQUET_ACTS.includes(event.act);
    return rank && (banquet || rank.score >= 15) && speaker ? [{ event, speaker, ...rank }] : [];
  });
  choices.sort((a, b) => compareChoices(a, b, context));
  const selected = [];
  const keys = new Set();
  for (const choice of choices) {
    const key = narrationKey(choice.event);
    if (keys.has(key) || (choice.mine && selected.some(item => item.mine))) continue;
    keys.add(key);
    selected.push(choice);
    if (selected.length === 2) break;
  }
  return selected;
}

export function selectChronicle(/** @type {Event[]} */ events, /** @type {Context} */ context) {
  const known = events.flatMap(event => {
    if (!event.knows.includes(context.player)) return [];
    const rank = scoreNarration(event, context);
    return rank ? [{ event, ...rank, score: rank.score + (event.secret ? 15 : 0) }] : [];
  });
  return known.sort((a, b) => compareChoices(a, b, context))[0]?.event ?? null;
}

// 现有宴席动作都属于秋社长桌。支持多节令宴席后，从事件快照读节令编号。
const banquetName = Object.values(FEASTS).find(f => 'banquet' in f && f.banquet)?.name;

function factOf(/** @type {Event} */ event, player) {
  const person = id => (id === player ? '你' : PEOPLE[id]?.name);
  const place = PLACE_WORDS[event.place] ?? MAPS[event.map]?.name;
  const thing = event.feast?.dish ?? (event.thing && (ITEMS[event.thing]?.name ?? event.thing));
  const favorite = person(event.feast?.favorite);
  const dish = event.feast?.dish;
  const fresh = freshRecipe(dish);
  const recipe = fresh ?? RECIPES.find(([name]) => name === dish);
  const partIds = recipe?.[2] ?? [];
  const recorded = event.thing && ITEMS[event.thing];
  // 配方写的是类别。只有见闻点明实际用了同类食材，才允许说它的原名。
  const parts = partIds
    .map(id => (recorded?.kin === id ? recorded.name : ITEMS[id]?.name))
    .filter(name => name && [...name].length >= 2);
  if ((fresh || isFreshPorridge(dish)) && !parts.includes(FRESH_PREFIX))
    parts.unshift(FRESH_PREFIX);
  return {
    act: event.act,
    day: event.day,
    term: termOf(dateOf(event.day)),
    ...(event.act.startsWith('feast') && banquetName ? { festival: banquetName } : {}),
    ...(parts.length ? { parts } : {}),
    actor: person(event.who) ?? '村里人',
    ...(person(event.to) ? { recipient: person(event.to) } : {}),
    ...(place ? { place } : {}),
    ...(thing ? { thing } : {}),
    ...(favorite ? { favorite } : {}),
  };
}

const freshRecipe = name => RECIPES.find(([base]) => name?.endsWith(FRESH_PREFIX + base));

const isFreshPorridge = name => name?.endsWith(FRESH_PREFIX + '粥') === true;

const factNames = (fact, freshBase = freshRecipe(fact.thing)?.[0]) =>
  [
    fact.actor,
    fact.recipient,
    fact.place,
    fact.thing,
    freshBase,
    fact.favorite,
    fact.term,
    fact.festival,
    ...(fact.parts ?? []),
  ].filter(word => word && word !== '你' && word !== '村里人');

export function makeNarrationItem(/** @type {Event} */ event, speaker, genre, player) {
  if (
    !Object.hasOwn(NARRATE_LIMITS, genre) ||
    !event.knows.includes(speaker) ||
    (event.secret && (genre !== 'chronicleLine' || speaker !== player))
  ) {
    return null;
  }
  const fact = factOf(event, player);
  const allowed = [...new Set(factNames(fact))];
  const item = {
    key: `${genre === 'chronicleLine' ? 'book' : 'news'}.${event.day}.${event.id}`,
    genre,
    speaker,
    facts: [fact],
    limit: NARRATE_LIMITS[genre],
    allowed,
    fallback: '',
  };
  const name = speaker === event.who ? '我' : fact.actor;
  const hers = event.to === speaker ? '我' : fact.recipient;
  const values = {
    a: name,
    b: hers === '我' || allowed.includes(hers) ? hers : null,
    dish: allowed.includes(fact.thing) ? fact.thing : null,
  };
  const templates = FEAST_VOICE_LINES[event.act]?.[genre === 'chronicleLine' ? 'book' : 'rumor'];
  const names = [...(templates ?? []), NARRATE_LINES[event.act] ?? '昨儿有件事'];
  // 新米及去掉前缀的菜名只供模型校验，兜底沿用旧实体表，免得改变回放里的选句。
  const dish = event.feast?.dish;
  const fallbackAllowed =
    freshRecipe(dish) || isFreshPorridge(dish) ? factNames({ ...fact, parts: [] }, '') : allowed;
  const fallbackItem = { ...item, allowed: fallbackAllowed };
  const catalog = [...knownVoiceEntities, ...fallbackAllowed];
  for (const template of names) {
    const line = template.replace(/\{(a|b|dish)\}/g, (slot, key) => values[key] ?? slot);
    if (!line.includes('{') && checkNarration(fallbackItem, line, catalog).ok) {
      item.fallback = line;
      break;
    }
  }
  if (!item.fallback) item.fallback = '昨儿有件事';
  return item;
}

export function narrationRequests(/** @type {Event[]} */ events, /** @type {Context} */ context) {
  const rumors = selectRumors(events, context);
  const chronicle = selectChronicle(events, context);
  const items = rumors.map(({ event, speaker }, i) =>
    makeNarrationItem(event, speaker, i ? 'rumorEcho' : 'rumorHeadline', context.player),
  );
  if (chronicle)
    items.push(makeNarrationItem(chronicle, context.player, 'chronicleLine', context.player));
  const told = [
    ...new Set(
      [...rumors.map(({ event }) => event), ...(chronicle ? [chronicle] : [])].map(narrationKey),
    ),
  ];
  return { items, told };
}

export function narrationEvalRow(item, /** @type {Event[]} */ events, player, game) {
  const yesterday = events.filter(event => event.day === item.facts[0].day);
  const known = new Set(
    yesterday
      .filter(event => event.knows.includes(item.speaker))
      .flatMap(event => factNames(factOf(event, player))),
  );
  const forbiddenEntities = [
    ...new Set(
      yesterday
        .filter(event => !event.knows.includes(item.speaker))
        .flatMap(event => factNames(factOf(event, player))),
    ),
  ].filter(name => !known.has(name));
  return {
    id: `${game}.${item.key}`,
    game,
    day: item.facts[0].day,
    genre: item.genre,
    speaker: item.speaker,
    limit: item.limit,
    allowed: item.allowed,
    fallback: item.fallback,
    knownFacts: item.facts,
    allFacts: yesterday.map(event => factOf(event, player)),
    forbiddenEntities,
  };
}
