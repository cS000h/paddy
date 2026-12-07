import { teaView } from '../../src/panels/market.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { CHRONICLE_TEXT } from '../../src/content/chronicle.js';
import { RUMOR_NOTE_TITLE } from '../../src/content/voice/rules.js';
import { createChronicle } from '../../src/panels/chronicle.js';
import { notesView } from '../../src/panels/notices.js';
import { rumorBlock, voiceHtml } from '../../src/panels/rumor.js';

const modal = { day: 39, notes: [{ title: RUMOR_NOTE_TITLE, text: '旧句' }] };
const head = { speaker: 'aman', fallback: '头条' };
const echo = { speaker: 'gui', fallback: '余音' };
const morning = data => ({
  ask(query) {
    if (query === 'clock') return { day: 39 };
    assert.equal(query, 'narrate.morning');
    return data;
  },
});

test('风闻有头有尾、只有头条、两者皆无；旧便条不会重复或留下空列表', () => {
  const both = notesView(modal, morning({ headline: head, echo }));
  assert.match(both, /头条[\s\S]*——阿满说的[\s\S]*余音/);
  assert.equal(both.split(RUMOR_NOTE_TITLE).length - 1, 1);
  assert.doesNotMatch(both, /morning-list|旧句|AI 生成/);
  const solo = notesView(modal, morning({ headline: head }));
  assert.match(solo, /——阿满说的/);
  assert.doesNotMatch(solo, /rumor-echo/);
  const blank = notesView(modal, morning({ echo }));
  assert.doesNotMatch(blank, /morning-rumor|morning-list|旧句/);
  const other = notesView(
    { ...modal, notes: [{ title: '天色', text: '晴' }, ...modal.notes] },
    morning({ headline: head }),
  );
  assert.ok(other.indexOf('morning-rumor') < other.indexOf('morning-list'));
  assert.match(other, /天色/);
});

test('非当天便条不读风闻，模型文字和署名转义且按需标记', () => {
  const past = {
    ask(query) {
      assert.equal(query, 'clock');
      return { day: 40 };
    },
  };
  assert.equal(rumorBlock(past, assert.fail, modal), '');
  const ai = notesView(modal, morning({ headline: head }), () => ({
    text: '<b>稻&</b>',
    ai: true,
    speaker: '<阿满>',
  }));
  assert.match(ai, /rumor-heading[\s\S]*voice-label[^>]*>AI 生成<\/span>\s*<\/div>/);
  assert.match(ai, /class="rumor-headline">&lt;b&gt;稻&amp;&lt;\/b&gt;<\/p>/);
  for (const modelHead of [false, true]) {
    const both = notesView(modal, morning({ headline: head, echo }), item => ({
      text: item.fallback,
      ai: item === echo || modelHead,
    }));
    assert.equal((both.match(/class="voice-label"/g) || []).length, 1);
    assert.match(both, /rumor-heading[\s\S]*voice-label[^>]*>AI 生成<\/span>\s*<\/div>/);
    assert.match(both, /class="rumor-headline">头条<\/p>/);
    assert.match(both, /class="rumor-echo">余音<\/p>/);
  }
  assert.match(ai, /——&lt;阿满&gt;说的/);
  assert.equal(voiceHtml({ text: '"&<', ai: false }), '&quot;&amp;&lt;');
});

const row = (day, extra = {}) => ({ key: 'book.' + day, day, fallback: '风吹竹叶', ...extra });
const count = html => (html.match(/class="chronicle-row/g) || []).length;
function bookGame(read, day = 44) {
  return {
    ask(query, limit = Infinity) {
      if (query === 'clock') return { day };
      assert.equal(query, 'narrate.book');
      return read(limit).slice(0, limit);
    },
  };
}

test('村志最新在前，跨季、分页、跳过空条目，模型与规则句逐行标记', () => {
  const book = Array.from({ length: 32 }, (_, n) => row(43 - n));
  book[3] = { ...book[3], key: undefined };
  book[5].mine = true;
  const limits = [];
  const read = bookGame(limit => {
    limits.push(limit);
    return book;
  });
  const render = createChronicle(read, item => ({
    text: item.mine ? '<好饭>' : item.fallback,
    speaker: '桂嫂',
    ai: item.mine,
  }));
  const page = render();
  assert.equal(limits[0], 28);
  assert.equal(count(page), 27);
  assert.ok(page.indexOf('第 1 年 · 冬') < page.indexOf('第 1 年 · 秋'));
  assert.match(
    page,
    /chronicle-mine[\s\S]*秋 · 第 10 天 · 秋社[\s\S]*&lt;好饭&gt;.*>AI 生成<\/span>/,
  );
  assert.equal((page.match(/class="voice-label"/g) || []).length, 1);
  assert.doesNotMatch(page, /桂嫂|说的|<好饭>/);
  assert.match(page, /再往前翻/);
  assert.match(page, /今年记了 31 天，1 天和你有关/);
  assert.equal(count(render(56)), 31);
  assert.doesNotMatch(render(56), /再往前翻/);
});

test('村志统计只在打开时取，同一天切换分支后更新，旧档有空态', () => {
  let book = Array.from({ length: 30 }, (_, n) => row(43 - n));
  let completeReads = 0;
  const render = createChronicle(
    bookGame(limit => {
      if (!Number.isFinite(limit)) completeReads++;
      return book;
    }),
  );
  assert.match(render(), /今年记了 30 天，0 天和你有关/);
  render();
  assert.equal(completeReads, 1);
  book = [row(43, { key: 'book.other', mine: true }), ...book.slice(1, 29)];
  assert.match(render(), /今年记了 29 天，1 天和你有关/);
  assert.equal(completeReads, 2);
  book = [];
  assert.match(render(), new RegExp(CHRONICLE_TEXT.empty));
});

test('茶摊按当前头条键换句，保留天气、标识和转义，旧键退回原句', () => {
  const headline = { key: 'news.38.1', fallback: '昨天的规则风闻' };
  const game = {
    ask: name => (name === 'tea' ? { tea: ['茶', '清'], options: [] } : { headline }),
  };
  const modal = { line: '<原话>', forecast: '<晴>', voice: headline.key };
  const online = item => {
    assert.equal(item, headline);
    return { text: '<模型话>', ai: true };
  };
  const model = teaView(modal, game, null, online);
  assert.match(model, /明天可能&lt;晴&gt;。.*&lt;模型话&gt;.*AI 生成/);
  assert.doesNotMatch(model, /<模型话>|<晴>|原话/);
  const offline = teaView(modal, game);
  assert.match(offline, /昨天的规则风闻/);
  assert.doesNotMatch(offline, /voice-label/);
  for (const voice of [undefined, 'old.key']) {
    const fallback = teaView({ ...modal, voice, ai: true }, game, null, assert.fail);
    assert.match(fallback, /&lt;原话&gt;/);
    assert.doesNotMatch(fallback, /voice-label/);
  }
  assert.match(
    teaView(modal, game, null, () => ({ text: '' })),
    /&lt;原话&gt;/,
  );
});
