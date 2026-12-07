import { stoveName } from '../../src/panels/stove-name.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { kitchenActions } from '../../src/app/kitchen.js';
import { createVoice } from '../../src/platform/voice.js';
import { createShellState } from '../../src/shell/state.js';
import { TEA_FEAST_SEATS } from '../../src/content/maps/village.js';
import { must, newGame, stocked, STOVE } from '../helpers.js';
import { QUALITY } from '../../src/content/recipes.js';
import { fill } from '../../src/content/text.js';
import { CRITIQUE_LINES, THOUGHT_LINES } from '../../src/content/voice/stove.js';
import { aliasItem, stoveTalk } from '../../src/sim/critique.js';
import { checkNarration } from '../../src/sim/voice-check.js';

const meal = {
  day: 1,
  id: 2,
  name: '姜汤',
  base: '姜汤',
  method: 'stew',
  spices: [],
  ingredients: ['ginger'],
  quality: 'plain',
};
const context = {
  speaker: 'hero',
  known: { 姜汤: { times: 1, first: 1 } },
  hidden: [],
  stocked: ['rice', 'egg', 'soy'],
  seed: 42,
  fits: false,
};

test('十四句品鉴与八句念头均通过共享校验', () => {
  for (const [quality, lines] of Object.entries(CRITIQUE_LINES)) {
    for (const [i, text] of lines.entries()) {
      const { critique } = stoveTalk({ ...meal, quality }, { ...context, fits: Boolean(i) });
      assert.equal(critique.fallback, text);
      assert.deepEqual(checkNarration(critique, text), { ok: true }, text);
    }
  }
  for (const [direction, lines] of Object.entries(THOUGHT_LINES)) {
    const word = direction === 'method' ? '炒' : direction === 'spice' ? '酱油' : '姜';
    const item = {
      genre: 'stoveThought',
      limit: 20,
      allowed: [word],
      facts: { direction, word },
    };
    for (const line of lines) {
      const text = fill(line, { word });
      assert.deepEqual(checkNarration(item, text), { ok: true }, text);
    }
  }
});

test('只给一个方向，不暴露目标菜名；普通名超六字关闭别名', () => {
  const { thought, alias } = stoveTalk(meal, context);
  assert.deepEqual(Object.keys(thought.facts), ['direction', 'word']);
  assert.deepEqual(thought.allowed, [thought.facts.word]);
  assert.equal(aliasItem({ ...meal, base: '炭烤清香鲜姜片' }, 'hero', true), null);
  assert.equal(aliasItem(meal, 'hero', false), null);
  assert.equal(alias.fallback, '姜汤');
  assert.equal(checkNarration(alias, '暖姜盏').ok, true);
});

test('二十锅模拟：合规候选通过，超范围食材候选退到规则句', () => {
  let accepted = 0;
  let rejected = 0;
  for (let id = 1; id <= 20; id++) {
    const talk = stoveTalk({ ...meal, id }, { ...context, fits: id % 2 === 0 });
    for (const item of [talk.critique, talk.thought]) {
      const candidate = id % 4 === 0 ? '新米也下锅' : item.fallback + '。';
      if (checkNarration(item, candidate).ok) accepted++;
      else {
        assert.equal(checkNarration(item, item.fallback).ok, true);
        rejected++;
      }
    }
  }
  assert.deepEqual({ accepted, rejected }, { accepted: 30, rejected: 10 });
});

test('有本地别名时，出锅、端菜和秋社仍只传原始命令数据', () => {
  const seed = newGame(42);
  while (seed.ask('clock').day < 38) must(seed, 'sleep');
  const game = stocked(seed, { ginger: 4, wood: 4 });
  const preview = game.ask('cook.preview', { items: ['ginger'], method: 'roast', at: STOVE });
  const transport = createVoice({ storage: null });
  assert.equal(transport.rememberAlias(preview.base, '暖姜盏'), true);
  const shell = createShellState();
  shell.set({ modal: { kind: 'kitchen', items: ['ginger'], method: 'roast' } });
  const commands = [];
  const run = (type, input) => {
    commands.push({ type, input });
    const out = game.dispatch(type, input);
    assert.equal(out.ok, true, out.reason);
    return out;
  };
  const actions = kitchenActions({
    game,
    shell,
    run,
    here: () => STOVE,
    world: {
      perform(_id, { then }) {
        then();
      },
    },
    voice: { now: async () => {}, alias: transport.alias },
    report: assert.fail,
  });
  actions.cookPlain();
  const { servedId } = shell.get().modal;
  assert.equal(shell.get().modal.cooked.base, preview.base);
  actions.cookedPack({ id: servedId });
  must(game, 'travel.to', { to: 'tea' });
  while (game.ask('clock').minute < 720) must(game, 'clock.advance', { minutes: 120 });
  run('feast.put', { id: servedId, at: TEA_FEAST_SEATS[0] });
  assert.deepEqual(
    commands.map(command => command.type),
    ['cook', 'dish.carry', 'feast.put'],
  );
  assert.equal(JSON.stringify(commands).includes('暖姜盏'), false);
  assert.equal(JSON.stringify(game.save()).includes('暖姜盏'), false);
});

test('共用命名保留预览的刀工后缀条件', () => {
  const game = stocked(newGame(42), { ginger: 5, potato: 5, cabbage: 5, rice: 5 });
  for (const [items, method, name, named] of [
    [['ginger'], 'roast', '炭烤姜片', false],
    [['potato'], 'roast', '炭烤土豆', true],
    [['ginger', 'cabbage'], 'roast', '炭烤白菜拼姜', false],
    [['ginger', 'rice'], 'stew', '姜粥', false],
  ]) {
    const result = game.ask('cook.preview', { items, method, cut: 'slice', at: STOVE });
    assert.equal(result.ok, true);
    assert.equal(result.named, named);
    assert.equal(result.name, name);
  }
});

test('新米自创菜按规则名查别名，括号保留桌面显示名', () => {
  const game = stocked(newGame(42), { ginger: 5, newRice: 5 });
  const dish = game.ask('cook.preview', {
    items: ['ginger', 'newRice'],
    method: 'stew',
    at: STOVE,
  });
  assert.equal(dish.named, false);
  assert.match(
    stoveName(dish.base, dish.name, base => {
      assert.equal(base, '姜粥');
      return '暖姜盏';
    }),
    /暖姜盏（新米姜粥）/,
  );
});

test('品鉴只给中文火候和滋味，七档均不泄露内部代码', () => {
  for (const [quality, { name }] of Object.entries(QUALITY)) {
    const { critique } = stoveTalk({ ...meal, quality, flavor: 2 }, context);
    assert.equal(Object.keys(critique).length, 7);
    assert.deepEqual(critique.facts, {
      菜名: '姜汤',
      用料: ['姜'],
      做法: '炖',
      火候: name,
      火候说法: QUALITY[quality].line,
      滋味: '滋味不错',
      头一回: '头一回做这道菜',
    });
  }
});

test('单主料不换掉原料，有添菜机会时优先添菜', () => {
  for (let seed = 0; seed < 32; seed++) {
    const options = { ...context, seed, hidden: ['姜茶'] };
    const chosen = stoveTalk(meal, options).thought;
    assert.equal(chosen.facts.direction, 'add');
    assert.ok(['米', '鸡蛋'].includes(chosen.facts.word));
    const noAddition = stoveTalk(meal, { ...options, stocked: ['soy'] }).thought;
    assert.equal(noAddition.facts.direction, 'spice');
  }
});

test('先在全部方向里找菜谱，再按添料、调料、换做法、换食材挑', () => {
  const roast = { ...meal, method: 'roast', base: '炭烤姜' };
  const method = stoveTalk(roast, { ...context, stocked: ['egg'] }).thought;
  assert.deepEqual(method.facts, { direction: 'method', word: '炖' });

  const fish = { ...meal, ingredients: ['fish'], base: '鱼汤' };
  const addition = stoveTalk(fish, { ...context, stocked: ['ginger'] }).thought;
  assert.deepEqual(addition.facts, { direction: 'add', word: '姜' });

  const withoutRecipes = { ...context, stocked: ['egg', 'soy'], hidden: ['姜茶'] };
  const fallback = stoveTalk(roast, withoutRecipes).thought;
  assert.deepEqual(fallback.facts, { direction: 'add', word: '鸡蛋' });
});
