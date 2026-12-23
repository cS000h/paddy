// 门边挂钩和床头旧木箱（sim/plugins/gear.js，G-40 三、四）。
// 挂钩：下雨顺手披蓑衣戴斗笠、挂回换回原来那件；斗笠挡小雨不挡大雨；出院门没拿提一句、一天一回。
// 木箱：看旧物旧事、收着家书；一季节令前后或大雨天偶尔翻出一样，一季最多两样；对口的乡邻提一句。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../../src/port/game.js';
import { newGame, must, refused, near } from '../helpers.js';
import { HOOK_LINES, KEEPSAKE_STORIES, CHEST_FINDS, HATS } from '../../src/content/gear.js';
import { KEEPSAKES } from '../../src/content/settle.js';

const HOOK = near('cottage', 'hook');
const CHEST = near('cottage', 'chest');
const STALL = { x: 19, y: 11, dir: 'up' };

/** 改一改存档再读回来；人在小屋里。 */
function room(edit, map = 'cottage') {
  const g0 = newGame();
  if (map !== 'yard') must(g0, 'travel.to', { to: map });
  const saved = JSON.parse(JSON.stringify(g0.save()));
  const w = saved.state.world;
  w.clock.day = 3;
  w.clock.minute = 9 * 60;
  w.weather.now = w.weather.today = 'cloudy';
  edit(w);
  return createGame({ saved, debug: process.env.DAO_STRICT === '1' });
}
const rainy =
  (kind = 'drizzle') =>
  w => {
    w.weather.now = w.weather.today = kind;
    w.wardrobe.owned.home.coat.push('rain');
    w.gear.hats.home.push('douli');
  };
const wet = g => g.ask('comfort').parts.some(p => p.id === 'body.wet');

test('挂钩：下雨顺手披上蓑衣、戴上斗笠，挂回去换回原来那件；空着时说一句', () => {
  assert.match(
    refused(
      room(() => {}),
      'hook.use',
      { at: HOOK },
    ),
    /木钉空着/,
  );
  const g = room(rainy());
  must(g, 'wardrobe.wear', { coat: 'field', hair: 'plain', at: near('cottage', 'dresser') });
  assert.equal(g.ask('gear').hook, 'full');
  must(g, 'hook.use', { at: HOOK });
  assert.equal(g.ask('wardrobe').worn.coat, 'rain');
  assert.equal(g.ask('gear').on.hat, 'douli');
  assert.equal(g.ask('gear').hook, 'empty');
  const out = g.dispatch('hook.use', { at: HOOK });
  assert.equal(out.facts.find(f => f.type === 'hook.used').data.line, HOOK_LINES.wetHang);
  assert.equal(g.ask('wardrobe').worn.coat, 'field', '换回原来那件');
  assert.equal(g.ask('gear').on.hat, null);
  assert.match(refused(g, 'hook.use', { at: CHEST }), /挂钩跟前/);
});

test('斗笠挡小雨不挡大雨；蓑衣大雨也挡；晴天戴着跟没戴一样', () => {
  const creek = (kind, edit) => {
    const g = room(w => {
      rainy(kind)(w);
      edit(w);
    }, 'creek');
    return wet(g);
  };
  const hatOnly = w => (w.gear.on.hero = { hat: 'douli', under: null });
  const coat = w => (w.wardrobe.worn.hero.coat = 'rain');
  assert.equal(
    creek('drizzle', () => {}),
    true,
  );
  assert.equal(creek('drizzle', hatOnly), false);
  assert.equal(creek('rain', hatOnly), true, '大雨光戴斗笠不够');
  assert.equal(creek('rain', coat), false);
});

test('出院门下着雨、门边还挂着蓑衣：提一句，一天一回；披上了就不提', () => {
  const leave = g => g.dispatch('travel.to', { to: 'creek' }).facts.map(f => f.type);
  const g = room(rainy(), 'yard');
  assert.ok(leave(g).includes('gear.nudged'));
  must(g, 'travel.to', { to: 'yard' });
  assert.ok(!leave(g).includes('gear.nudged'), '一天只提一回');
  const dressed = room(w => {
    rainy()(w);
    w.wardrobe.worn.hero.coat = 'rain';
  }, 'yard');
  assert.ok(!leave(dressed).includes('gear.nudged'));
  const dry = room(w => w.wardrobe.owned.home.coat.push('rain'), 'yard');
  assert.ok(!leave(dry).includes('gear.nudged'), '不下雨不提');
});

test('布摊买斗笠、草帽：草帽只夏天有；买过不再卖；挂在门边', () => {
  const g = room(w => (w.households.home.coins = 100), 'market');
  must(g, 'hat.buy', { id: 'douli', at: STALL });
  assert.match(refused(g, 'hat.buy', { id: 'douli', at: STALL }), /已经挂着/);
  assert.match(refused(g, 'hat.buy', { id: 'straw', at: STALL }), /没有这一样/);
  assert.equal(g.ask('home').coins, 100 - HATS.douli.buy);
  assert.deepEqual(g.ask('gear').hats, ['douli']);
});

test('木箱：看得见落脚单带来的旧物和旧事、收到的家书；对口的乡邻今天头一回说话提一句', () => {
  for (const [id, k] of Object.entries(KEEPSAKE_STORIES)) {
    assert.ok(KEEPSAKES[id], id);
    assert.ok(k.story.length <= 62 && k.says.length <= 30, id);
  }
  const g = room(w => {
    w.growth.hero.crafts = ['fishing'];
    w.growth.hero.origin = { origin: 'flood-boat', family: 'calm', own: 'gregarious' };
    w.books.hero.letters = [{ day: 2, text: '家里都好，勿念。' }];
    w.bonds.known.zhou = 5;
  });
  must(g, 'chest.open', { at: CHEST });
  const c = g.ask('chest');
  assert.equal(c.keepsake.name, KEEPSAKES.float.name);
  assert.equal(c.keepsake.story, KEEPSAKE_STORIES.float.story);
  assert.equal(c.letters.length, 1);
  assert.equal(c.openedToday, true);
  assert.match(refused(g, 'chest.open', { at: HOOK }), /木箱跟前/);
  // 黄铜浮漂对口的是老周：走到他跟前，今天头一句提它
  const zhou = () => g.ask('residents').find(p => p.id === 'zhou');
  must(g, 'travel.to', { to: zhou().map });
  assert.equal(g.ask('resident.greeting', 'zhou'), KEEPSAKE_STORIES.float.says);
});

test('木箱底：一季头两天、末两天或大雨天偶尔翻出一样，隔开几天，一季最多两样；平常日子什么也没有', () => {
  const openOn = (day, edit = () => {}) => {
    const g = room(w => {
      w.clock.day = day;
      edit(w);
    });
    const f = g.dispatch('chest.open', { at: CHEST }).facts.find(x => x.type === 'chest.opened');
    return { g, find: f.data.find };
  };
  assert.equal(openOn(7).find, null, '一季中间、不下大雨');
  assert.equal(openOn(1).find, CHEST_FINDS.list[0].id);
  assert.equal(openOn(7, w => (w.weather.now = 'rain')).find, CHEST_FINDS.list[0].id);
  const twice = w =>
    (w.chests.hero.found = [
      { day: 1, id: 'scrap' },
      { day: 8, id: 'coins' },
    ]);
  assert.equal(openOn(14, twice).find, null, '这一季已经两样');
  const gap = w => (w.chests.hero.found = [{ day: 12, id: 'scrap' }]);
  assert.equal(openOn(14, gap).find, null, '刚翻出过');
  // 第二样是旧铜钱，第三样是红头绳（白学一种高马尾）
  const coins = openOn(13, w => (w.chests.hero.found = [{ day: 1, id: 'scrap' }]));
  assert.equal(coins.find, 'coins');
  const string = openOn(
    15,
    w =>
      (w.chests.hero.found = [
        { day: 1, id: 'scrap' },
        { day: 2, id: 'coins' },
      ]),
  );
  assert.equal(string.find, 'string');
  assert.ok(string.g.ask('wardrobe').hair.find(h => h.id === 'pony').owned);
});

test('挂钩上剩什么换哪张图；头上戴着的帽子写进外观第五段（A-40）', () => {
  const hookOf = edit => room(edit).ask('gear').hook;
  const coat = w => w.wardrobe.owned.home.coat.push('rain');
  const hats =
    (...ids) =>
    w =>
      w.gear.hats.home.push(...ids);
  assert.equal(hookOf(hats('douli')), 'douli');
  assert.equal(hookOf(hats('straw')), 'straw');
  assert.equal(hookOf(hats('douli', 'straw')), 'douli', '两顶都在、没蓑衣时画斗笠');
  assert.equal(hookOf(coat), 'coat');
  assert.equal(
    hookOf(w => (coat(w), hats('straw')(w))),
    'coatStraw',
  );
  assert.equal(
    hookOf(w => (coat(w), hats('douli', 'straw')(w))),
    'full',
  );
  // 晴天取下草帽戴上：外观带上草帽，挂钩上剩斗笠
  const g = room(w => {
    hats('douli', 'straw')(w);
    w.weather.now = w.weather.today = 'sunny';
  });
  assert.equal(g.ask('hero').look.split('/').length, 1);
  must(g, 'hook.use', { at: HOOK });
  const hat = g.ask('gear').on.hat;
  assert.equal(g.ask('hero').look.split('/')[4], hat);
  assert.equal(g.ask('gear').hook, hat === 'douli' ? 'straw' : 'douli');
  must(g, 'hook.use', { at: HOOK });
  assert.equal(g.ask('hero').look.split('/').length, 1, '挂回去就不戴了');
});
