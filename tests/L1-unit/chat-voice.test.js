import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encounterActions } from '../../src/app/encounter.js';
import { encounterView } from '../../src/panels/encounter.js';
import { narrationStamp } from '../../src/sim/narration.js';
import { chatVoice, narrateChat } from '../../src/sim/plugins/narrate-chat.js';
import { checkNarration } from '../../src/sim/voice-check.js';

const event = (id, changes) => ({
  id,
  day: 1,
  act: 'treat',
  who: 'gui',
  to: 'qiao',
  map: 'village',
  place: 'tea',
  knows: ['aman', 'gui', 'qiao'],
  ...changes,
});

test('chat.voice 能按 key 重建，见闻或心情改变就使旧事实包过期', () => {
  let query;
  let find;
  let mood = 'ok';
  narrateChat.install({
    services: {
      queries: {
        define: (_name, fn) => {
          query = fn;
        },
      },
      voices: {
        provide: (_prefix, source) => {
          find = source.find;
        },
      },
      moods: { band: () => ({ id: mood }) },
    },
  });
  const w = {
    clock: { day: 1 },
    bonds: { talked: { aman: 1 }, asked: { aman: ['news'] } },
    witness: { list: [] },
  };
  const isStale = item => {
    const current = find(w, item.key);
    return !current || narrationStamp(current) !== narrationStamp(item);
  };
  const original = query(w, 'aman');
  assert.deepEqual(find(w, original.key), original);
  w.witness.list.push(event(1));
  assert.ok(isStale(original));

  const withHearsay = query(w, 'aman');
  assert.deepEqual(find(w, withHearsay.key), withHearsay);
  mood = 'low';
  assert.ok(isStale(withHearsay));
});

test('见闻只取说话人知道且没有参与的事，同日闲聊排在后面', () => {
  const ordinary = event(1);
  const list = [
    ordinary,
    event(2, { act: 'chat' }),
    event(3, { who: 'aman' }),
    event(4, { who: 'zhou', knows: ['zhou', 'gui', 'qiao', 'shi', 'yun'] }),
  ];
  const w = { clock: { day: 1 }, witness: { list } };
  const pack = chatVoice(w, 'aman', 'good');
  assert.equal(pack.facts.hearsay, '桂嫂给小乔捎了点吃的');
  assert.equal(pack.fallback, '听说桂嫂给小乔捎了点吃的。');
  for (const mood of ['good', 'ok', 'meh', 'low']) {
    assert.ok([...chatVoice(w, 'aman', mood).fallback].length <= 30);
    assert.ok([...chatVoice({ ...w, witness: { list: [] } }, 'aman', mood).fallback].length <= 30);
  }
  assert.equal(checkNarration(pack, '好。'.repeat(16)).reason, 'too_long');
  list.push(event(5, { day: 2, act: 'chat' }));
  assert.match(chatVoice(w, 'aman', 'good').facts.hearsay, /闲聊/u);
});

test('先打招呼后首次聊近况仍会附送一句并发请求，重复问被拒后不发请求', () => {
  const pack = { fallback: '听说桂嫂给小乔捎了点吃的。' };
  let requested = 0;
  let modal = { kind: 'talk', who: 'aman' };
  let row;
  let askedNews = false;
  const actions = encounterActions({
    game: { ask: query => (query === 'chat.voice' ? pack : [row]) },
    shell: {
      get: () => ({ modal }),
      set: change => {
        modal = change.modal;
      },
    },
    here: () => ({}),
    world: {},
    report: assert.fail,
    voice: {
      line: item => ({ text: item.fallback }),
      now: async () => {
        requested++;
      },
    },
    run: (_command, input) => {
      if (input.topic === 'news' && askedNews) return { ok: false, reason: '今天已经聊过了。' };
      if (input.topic === 'news') askedNews = true;
      return {
        ok: true,
        facts: [{ type: 'person.talked', data: { ...input, line: '原话。' } }],
      };
    },
  });
  const pick = (topic, gained) => {
    row = { key: topic, command: 'talk', result: 'person.talked', input: { topic, gained } };
    actions.encounterPick({ key: topic });
  };
  pick('life', true);
  assert.equal(modal.chat, null);
  pick('news', false);
  assert.equal(modal.line, '原话。');
  assert.equal(modal.chat.text, pack.fallback);
  const render = chat => encounterView({ ...modal, chat }, { ask: () => [] }, {});
  assert.match(render(modal.chat), /原话。<\/p><p class="say">听说/u);
  assert.doesNotMatch(render(modal.chat), /AI 生成/u);
  assert.match(render({ ...modal.chat, ai: true }), /原话。<\/p><p class="say">.*AI 生成/u);
  pick('news', false);
  assert.equal(modal.chat, null);
  assert.equal(modal.line, '今天已经聊过了。');
  pick('sky', false);
  assert.equal(modal.chat, null);
  assert.equal(requested, 1);
});
