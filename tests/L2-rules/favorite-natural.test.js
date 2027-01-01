// L2 规则：爱吃什么不当见面台词，在饭点、茶摊、别人提起和送食材时慢慢露出。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, must, refused, wait, travel, stocked, HOME } from '../helpers.js';

const talked = out => out.facts.find(f => f.type === 'person.talked').data;
const bond = (g, id) => g.ask('bonds').find(b => b.id === id);

test('见面不报自己的菜名；别人提起只带出一个口味；到了饭点才说自己爱吃什么', () => {
  const g = newGame();
  const first = talked(g.dispatch('talk', { to: 'shi' }));
  assert.equal(first.favorite, null, '初见不说口味');
  assert.doesNotMatch(first.line, /土豆炖豆子/);
  must(g, 'sleep');
  const day2 = talked(g.dispatch('talk', { to: 'shi' }));
  assert.equal(day2.favorite, null, '寻常上午也不报自己的菜名');
  assert.match(day2.line, /阿满/);
  assert.match(day2.line, /蛋炒饭/);
  assert.equal(bond(g, 'aman').favorite, '蛋炒饭', '别人提起的记在阿满名下');
  assert.equal(bond(g, 'shi').favorite, null, '不是石伯自己报的');
  wait(g, 660); // 傍晚饭点，石伯回了小院
  const meal = talked(g.dispatch('talk', { to: 'shi' }));
  assert.equal(meal.favorite, '土豆炖豆子');
  assert.match(meal.line, /土豆炖豆子/);
  assert.equal(bond(g, 'shi').favorite, '土豆炖豆子');
});

test('茶摊闲话带出一个还没听说过的口味，也记下来；同一天不能再听', () => {
  const g = newGame();
  travel(g, 'tea');
  const at = { x: 17, y: 11 };
  const out = g.dispatch('tea.do', { kind: 'listen', at });
  assert.equal(out.ok, true, out.reason);
  const said = out.facts.find(f => f.type === 'tea.done').data;
  const known = g.ask('bonds').filter(b => b.favorite);
  assert.equal(known.length, 1, '一次只带出一个');
  const who = known[0];
  assert.match(said.line, new RegExp(who.name));
  assert.match(said.line, new RegExp(who.favorite));
  assert.equal(said.voice, undefined, '这回没有村志播报，闲话照常露出来');
  assert.equal(refused(g, 'tea.do', { kind: 'listen', at }), '今天已经做过了');
});

test('送来的食材正好做他最爱吃的菜，才自然提起那一口；普通食材和别的菜不硬说', () => {
  const g = stocked(newGame(), { egg: 1 });
  must(g, 'pack.put', { item: 'egg', n: 1, at: HOME });
  const out = g.dispatch('gift', { to: 'gui', item: 'egg' });
  assert.equal(out.ok, true, out.reason);
  const given = out.facts.find(f => f.type === 'gift.given').data;
  assert.equal(given.favorite, false, '送食材不改「最爱吃的菜」这条结算');
  assert.equal(given.learned, '青菜蛋花汤');
  assert.match(given.line, /青菜蛋花汤/);
  assert.equal(bond(g, 'gui').favorite, '青菜蛋花汤');

  const h = stocked(newGame(), { egg: 1 });
  must(h, 'pack.put', { item: 'egg', n: 1, at: HOME });
  const plain = h.dispatch('gift', { to: 'shi', item: 'egg' });
  assert.equal(plain.ok, true, plain.reason);
  assert.equal(plain.facts.find(f => f.type === 'gift.given').data.learned, null);
  assert.equal(bond(h, 'shi').favorite, null, '鸡蛋不是石伯最爱那道菜的料');
});

test('自家种的菜送对了人，原来那句「自己种的」还在，后面接上他想做的那道菜', () => {
  const g = stocked(newGame(), { 'veg.qingcai': 1 });
  must(g, 'pack.put', { item: 'veg.qingcai', n: 1, at: HOME });
  const out = g.dispatch('gift', { to: 'gui', item: 'veg.qingcai' });
  assert.equal(out.ok, true, out.reason);
  const given = out.facts.find(f => f.type === 'gift.given').data;
  assert.match(given.line, /自己种的/);
  assert.match(given.line, /青菜蛋花汤/);
  assert.equal(given.learned, '青菜蛋花汤');
});
