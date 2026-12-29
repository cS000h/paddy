import assert from 'node:assert/strict';
import test from 'node:test';
import { createGame } from '../../src/port/game.js';
import { reasonText } from '../../src/sim/reason-text.js';
import { newGame, settle } from '../helpers.js';

const debug = process.env.DAO_STRICT === '1';
const reload = (g, f) => {
  const saved = structuredClone(g.save());
  f(saved.state.world);
  return createGame({ saved, debug });
};

test('过夜了结的局面把缘由存进见闻，玩家知道的见闻和书架都把它说成人话', () => {
  const base = newGame(9);
  settle(base);
  const saved = structuredClone(base.save());
  const w = saved.state.world;
  w.scenes.live = [{ id: 'year.flood', a: 'shi', b: null, day: 1, until: 1 }];
  w.persona.shi.tempers = ['diligent', 'calm', 'honest'];
  w.bonds.known.shi = 1;
  const g = createGame({ saved, debug });
  const out = g.dispatch('sleep');
  assert.ok(out.ok, JSON.stringify(out));
  const fact = out.facts.find(f => f.type === 'scene.settled').data;
  const item = g.save().state.world.witness.list.find(x => x.act === fact.id);
  assert.ok(item);
  assert.deepEqual(item.why, fact.why);
  const near = reload(g, world => {
    world.witness.list.find(x => x.id === item.id).knows.push('hero');
  });
  const heard = near.ask('heard').find(x => x.id === item.id);
  assert.ok(heard);
  const reason = reasonText(item.act, item.why);
  assert.ok(reason.startsWith('（大概是因为'));
  assert.ok(heard.line.endsWith(reason));
  assert.ok(near.ask('shelf').news.includes(heard.line));
});

test('秘密只有当事人能看到缘由，不知道的见闻也不说；书架只用玩家知道的说法', () => {
  const base = newGame(9);
  settle(base);
  let told, hidden, own, unseen;
  const g = reload(base, world => {
    const add = row => {
      const id = ++world.witness.seq;
      world.witness.list.push({
        id,
        day: world.clock.day,
        who: row.who,
        to: row.to ?? null,
        act: row.act,
        map: row.map ?? 'yard',
        place: row.place ?? null,
        coping: null,
        secret: row.secret,
        why: row.why,
        knows: row.knows,
        until: world.clock.day + row.fade,
      });
      return id;
    };
    told = add({
      who: 'aman',
      to: 'gui',
      act: 'chat',
      map: 'market',
      place: 'market',
      secret: false,
      why: ['ai.social', 'at.opinion'],
      knows: ['aman', 'gui', 'hero'],
      fade: 3,
    });
    hidden = add({
      who: 'qiao',
      act: 'take',
      map: 'market',
      place: 'market',
      secret: true,
      why: ['ai.honor', 'at.stress', 'strain'],
      knows: ['qiao', 'hero'],
      fade: 30,
    });
    own = add({
      who: 'hero',
      act: 'take',
      map: 'market',
      place: 'market',
      secret: true,
      why: ['ai.honor'],
      knows: ['hero'],
      fade: 30,
    });
    unseen = add({
      who: 'shi',
      to: 'yun',
      act: 'chat',
      map: 'hill',
      place: 'hill',
      secret: false,
      why: ['ai.social'],
      knows: ['shi', 'yun'],
      fade: 3,
    });
  });
  const heard = g.ask('heard');
  const toldRow = heard.find(x => x.id === told);
  assert.ok(toldRow);
  assert.ok(toldRow.line.endsWith(reasonText('chat', ['ai.social', 'at.opinion'])));
  const hiddenRow = heard.find(x => x.id === hidden);
  assert.ok(hiddenRow);
  assert.ok(!hiddenRow.line.includes('（大概是因为'));
  const ownRow = heard.find(x => x.id === own);
  assert.ok(ownRow);
  assert.ok(ownRow.line.endsWith(reasonText('take', ['ai.honor'])));
  assert.ok(!heard.some(x => x.id === unseen));
  const news = g.ask('shelf').news;
  assert.ok(news.includes(toldRow.line));
  assert.ok(
    news
      .filter(line => line.includes('大概是因为'))
      .every(line => line === toldRow.line || line === ownRow.line),
  );
});
