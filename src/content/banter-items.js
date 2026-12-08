import { FEASTS } from './almanac.js';
import { BANTER_KEYS, FEAST_GREET, PASSER_LINES } from './banter.js';
import { FEAST_BARKS } from './barks.js';
import { dateOf } from './calendar.js';
import { PEOPLE } from './people.js';
import { NARRATE_LIMITS } from './voice/rules.js';
import { fill } from './text.js';

export function keyHash(key) {
  let hash = 2166136261;
  for (const ch of key) hash = Math.imul(hash ^ ch.codePointAt(0), 16777619);
  return hash >>> 0;
}

function item(key, genre, speaker, facts, lines) {
  const allowed = [
    PEOPLE[speaker]?.name ?? facts.title,
    PEOPLE[facts.listener]?.name,
    facts.dish,
    FEASTS.qiushe.name,
  ].filter(Boolean);
  return {
    key,
    genre,
    speaker,
    facts,
    fallback: fill(lines[keyHash(key) % lines.length], facts),
    limit: NARRATE_LIMITS[genre],
    allowed: [...new Set(allowed)],
  };
}

export function banterLine({ day, a, b, n, topic, answer = false, dish }) {
  const speaker = answer ? b : a;
  const facts = { festival: FEASTS.qiushe.name, listener: answer ? a : b, topic };
  if (topic === 'dish' && dish) facts.dish = dish.name;
  const lines = FEAST_BARKS[topic][answer ? 'reply' : 'open'][speaker];
  return item(BANTER_KEYS.banter(day, speaker, facts.listener, n), 'banter', speaker, facts, lines);
}

export function greetLine(day, speaker, kind, dish) {
  const facts = { festival: FEASTS.qiushe.name, topic: kind };
  // 「带了菜」指的是玩家手里的菜，不能填乡邻的菜名。
  if (kind !== 'dish' && dish) facts.dish = dish.name;
  return item(BANTER_KEYS.greet(day, speaker, kind), 'greet', speaker, facts, FEAST_GREET[kind]);
}

export function passerLine(day, visitor, step) {
  const facts = { festival: FEASTS.qiushe.name, title: visitor.title };
  const key = BANTER_KEYS.passer(day, visitor.pid, step);
  return item(key, 'passer', visitor.id, facts, PASSER_LINES[step]);
}

// 提前列出的台词和实机对话必须选中同一个话题。
export function feastBanter({ day, a, b, n, firstDish, secondDish }) {
  const pair = a + '|' + b;
  if (keyHash(pair + ':' + day + ':' + n + ':topic') % 10 >= 7) return null;
  const topics = ['prep', 'rice', 'fresh'];
  if (firstDish && secondDish) topics.push('dish');
  const topic = topics[keyHash(pair + ':' + day + ':' + n + ':kind') % topics.length];
  const input = { day, a, b, n, topic };
  return [
    banterLine({ ...input, dish: firstDish }),
    banterLine({ ...input, answer: true, dish: secondDish }),
  ];
}

export function festiveBanter(day) {
  const { season, dayOfSeason } = dateOf(day);
  const festival = FEASTS.qiushe;
  return season === festival.season && [festival.day - 1, festival.day].includes(dayOfSeason);
}

export const FEAST_VOICE_NIGHT = 48;
