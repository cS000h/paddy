import { FEASTS } from '../content/almanac.js';
import { BANTER_KEYS, FEAST_GREET, PASSER_LINES } from '../content/banter.js';
import { FEAST_BARKS } from '../content/barks.js';
import { fill } from '../content/text.js';

export function keyHash(key) {
  let hash = 2166136261;
  for (const ch of key) hash = Math.imul(hash ^ ch.codePointAt(0), 16777619);
  return hash >>> 0;
}

function item(key, genre, speaker, facts, lines) {
  return { key, genre, speaker, facts, fallback: fill(lines[keyHash(key) % lines.length], facts) };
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
  if (dish) facts.dish = dish.name;
  return item(BANTER_KEYS.greet(day, speaker, kind), 'greet', speaker, facts, FEAST_GREET[kind]);
}

export function passerLine(day, visitor, step) {
  const facts = { festival: FEASTS.qiushe.name, title: visitor.title };
  const key = BANTER_KEYS.passer(day, visitor.pid, step);
  return item(key, 'passer', visitor.id, facts, PASSER_LINES[step]);
}

export function lineText(_scene, item) {
  return item.fallback;
}
