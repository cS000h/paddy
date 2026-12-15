import { mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { scenePacks } from './village-sim.mjs';
import { paced } from './voice-eval-transport.mjs';
import { checkScene, branches } from './scene-trial-check.mjs';
import { firstPrompt, secondPrompt } from './scene-trial-prompts.mjs';
import { report } from './scene-trial-report.mjs';
import { WHY } from '../src/content/opinion.js';
import { SCENES, SCENE_CHECK } from '../src/content/scenes.js';
import { PLACE_WORDS } from '../src/content/deeds.js';
import { checkChance } from '../src/content/events.js';

export const selection =
  '推进盼头加4，有正好感加2，出力或耗材加2，有见证或消息加1，纯拿钱物减2。损害盼头减4。检定取两种后果均分，同分取靠前的。';
function score(o) {
  const work = o.energy || o.cost;
  const value =
    (o.hope > 0 ? 4 : o.hope < 0 ? -4 : 0) +
    (o.like?.some(([, r]) => WHY[r].n > 0) ? 2 : 0) +
    (work ? 2 : 0) +
    (o.seen || o.news ? 1 : 0);
  return !value && !work && !(o.coins < 0) && (o.gain || o.coins > 0) ? -2 : value;
}
export function choose(s, { seed, attrs, pack }) {
  const scores = s.opts.map(o => {
    const bs = branches(o);
    return bs.reduce((n, b) => n + score(b), 0) / bs.length;
  });
  const option = s.opts[scores.indexOf(Math.max(...scores))];
  const c = option.check;
  if (!c) return { scores, option, result: '无需检定', outcome: option };
  const chance = checkChance(attrs[c.attr], SCENE_CHECK.dc);
  const dice =
    (createHash('sha256').update([seed, pack.day, option.key].join('/')).digest().readUInt32BE(0) /
      2 ** 32) *
    100;
  const ok = dice < chance;
  const outcome = { ...option, ...(ok ? c.ok : c.bad) };
  delete outcome.check;
  return {
    scores,
    option,
    chance,
    dice,
    result: ok ? '成功' : '失败',
    near: !ok && dice < chance + SCENE_CHECK.near ? c.near : null,
    outcome,
  };
}
export const picking =
  '只看第三天清晨前已知的新事。排除债务，优先当事人、再同地点、再预报落空、再其他非闲聊、最后天气。同级取最早。';
export function continuation(first, row) {
  const { pack, future } = row;
  const day = future[2];
  const actors = pack.people.filter(
    p => [first.a, first.b].includes(p.id) || JSON.stringify(first).includes(p.name),
  );
  const rank = e =>
    actors.some(p => [e.who, e.to].includes(p.id) || e.line.includes(p.name))
      ? 5
      : first.place && e.line.includes(PLACE_WORDS[first.place])
        ? 4
        : e.line.startsWith('原报')
          ? 3
          : e.weather
            ? 1
            : e.act === 'chat'
              ? 0
              : 2;
  const event = future
    .slice(0, 3)
    .flatMap(x => x.events)
    .filter(e => !/[债借欠账垫]|还.*钱/.test(e.line) && !(e.day === day.day && e.act))
    .sort((a, b) => rank(b) - rank(a))[0];
  return {
    first,
    chosen: choose(first, row),
    event,
    day: day.day,
    actors: actors.map(({ id, name }) => ({
      id,
      name,
      present: day.people.some(p => p.id === id),
    })),
    hopes: day.hopes.filter(h => actors.some(p => p.id === h.who)),
  };
}
function transport() {
  const key = process.env.DEEPSEEK_API_KEY;
  if (!key) throw Error('未配置 DEEPSEEK_API_KEY');
  const endpoint = new URL(
    (process.env.DEEPSEEK_BASE_URL ?? 'https://api.deepseek.com').replace(/\/$/, '') +
      '/chat/completions',
  );
  if (endpoint.protocol !== 'https:') throw Error('只接受 HTTPS');
  const model = process.env.VOICE_MODEL ?? 'deepseek-flash';
  return {
    model,
    parallel: 6,
    async send(messages) {
      try {
        const r = await fetch(endpoint, {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(12000),
          headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model,
            messages,
            response_format: { type: 'json_object' },
            thinking: { type: 'disabled' },
          }),
        });
        if (!r.ok) return { reason: 'HTTP ' + r.status };
        return { text: (await r.json()).choices?.[0]?.message?.content };
      } catch (e) {
        return { reason: e.name === 'TimeoutError' ? '超时' : '请求失败' };
      }
    },
  };
}
function judge({ text, reason }, people) {
  if (reason) return { errors: ['请求：' + reason] };
  try {
    const scene = JSON.parse(text);
    return { scene, errors: checkScene(scene, people) };
  } catch {
    return { raw: text, errors: ['字段：无效 JSON'] };
  }
}
// 固定样本只验证管道。对照组也续写，避免读者从篇幅辨认来源。
const controls = [
  ['hope.gui', 0],
  ['year.pest', 4],
  ['hope.qiao', 5],
  ['hope.yun', 6],
];
const mockIds = [
  'door.ferry',
  'year.flood',
  'hope.zhou',
  'sheshu.dish',
  'hope.shi',
  'duanwu.drum',
  'qiushe.bowl',
  'dongzhi.tale',
  'chuxi.couplet',
  'sheshu.toast',
];
function fixture(i, second) {
  const scene = structuredClone(SCENES[mockIds[i % mockIds.length]]);
  if (scene.feast) {
    scene.a = 'aman';
    if (scene.b) scene.b = 'gui';
  }
  if (second) {
    const a = second.first.a;
    const turn =
      {
        lift: '那筐底下压着一张旧水路图，认不认得这道弯？',
        dig: '沟底翻出个小陶哨，吹一声，隔岸竟有人应！',
        help: '上回你搭手的事，有人画进了茶摊的门帘！',
        smoke: '艾草烟一散，田里竟多了只套脚环的鸽子。',
      }[second.chosen.option.key] ?? '大伙儿要把前儿那桩事编成小戏，缺个敲锣的。';
    return {
      kind: 'year',
      a,
      story: [
        (second.chosen.result === '失败' ? '上回差了把劲，' : '过了几日，') +
          '{a}急匆匆赶来，鞋底还沾着泥。',
      ],
      say: ['“' + turn + '”'],
      opts: [
        {
          key: 'join',
          label: '去搭把手',
          energy: true,
          reply: '“好，那我去叫人！”',
          like: [['a', 'helped']],
        },
        { key: 'wait', label: '改天再去', story: '{a}点了点头，往茶摊去了。' },
      ],
    };
  }
  return scene;
}
async function run(real) {
  const api = real ? transport() : null;
  const dir = '.cache/scene-trial';
  mkdirSync(dir, { recursive: true });
  const save = (name, data) =>
    writeFileSync(
      dir + '/' + name,
      typeof data === 'string' ? data : JSON.stringify(data, null, 2),
    );
  const rows = scenePacks();
  save('packs.json', rows);
  const trials = rows.map((row, i) => ({ row, i }));
  const batch = async (items, second) => {
    const prompts = items.map(t => (second ? secondPrompt(t.input) : firstPrompt(t.row.pack)));
    return api
      ? paced(prompts, api)
      : items.map(t => ({ text: JSON.stringify(fixture(t.i, second ? t.input : null)) }));
  };
  const replies = await batch(trials, false);
  trials.forEach((t, i) => (t.first = judge(replies[i], t.row.pack.people)));
  controls.forEach(([id, i]) =>
    trials.push({
      id,
      i,
      row: rows[i],
      first: judge({ text: JSON.stringify(SCENES[id]) }, rows[i].pack.people),
    }),
  );
  const valid = trials.filter(t => !t.first.errors.length);
  for (const t of valid) t.input = continuation(t.first.scene, t.row);
  if (api && valid.length) await delay(2100);
  const next = await batch(valid, true);
  valid.forEach((t, i) => (t.second = judge(next[i], t.row.future[2].people)));
  const result = report(trials, api?.model ?? '离线样例', selection, picking);
  save('读本.md', result.reader);
  save('答案.md', result.key);
  save('report.json', result.data);
  console.log(dir, result.data.metrics);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length !== 3 || !['--mock', '--deepseek'].includes(process.argv[2]))
    throw Error('请选择 --mock 或 --deepseek');
  await run(process.argv[2] === '--deepseek');
}
