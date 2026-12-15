import { mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { scenePacks } from './village-sim.mjs';
import { paced } from './voice-eval-transport.mjs';
import { checkScene } from './scene-trial-check.mjs';
import { firstPrompt, secondPrompt } from './scene-trial-prompts.mjs';
import { report } from './scene-trial-report.mjs';
import { SCENES, SCENE_CHECK } from '../src/content/scenes.js';
import { PLACE_WORDS } from '../src/content/deeds.js';
import { checkChance } from '../src/content/events.js';

export function resolveOption(option, { seed, attrs, pack }) {
  const c = option.check;
  if (!c) return { option, result: '无需检定', outcome: option };
  const chance = checkChance(attrs[c.attr], SCENE_CHECK.dc);
  const dice =
    (createHash('sha256').update([seed, pack.day, option.key].join('/')).digest().readUInt32BE(0) /
      2 ** 32) *
    100;
  const ok = dice < chance;
  const outcome = { ...option, ...(ok ? c.ok : c.bad) };
  delete outcome.check;
  return {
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
export function continuation(first, row, sharedEvent) {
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
  const event =
    sharedEvent ??
    future
      .slice(0, 3)
      .flatMap(x => x.events)
      .filter(e => !/[债借欠账垫]|还.*钱/.test(e.line) && !(e.day === day.day && e.act))
      .sort((a, b) => rank(b) - rank(a))[0];
  return {
    first,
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
const openings = [
  ['田头的农谚抄到最后，偏偏空着一句。', '陪石伯补农谚', '去田里找例子'],
  ['板车的轮子还没安上，阿满想先试试车板。', '扶稳车板', '拿稻草当货'],
  ['铺子门前的竹篮混在了一起。', '分拣竹篮', '招呼失主'],
  ['桂嫂见门口多了一篮菜，追出门去。', '沿路问问', '把篮子摆在门口'],
  ['渡口的货筐太沉，船板压得直响。', '一起抬筐', '分两趟搬'],
  ['茶摊刚支起来，风把茶叶吹到了竹席上。', '一起捡茶', '借块布挡风'],
  ['田埂上多了两行歪歪斜斜的脚印。', '跟着脚印找', '把缺口填上'],
  ['客人走了，留下一把没撑开的伞。', '去路口追', '挂在茶摊边'],
  ['铺子里来了个认错路的客人。', '领去渡口', '画张路图'],
  ['桂嫂晾的菜干让风刮到了树上。', '搭梯子取', '找根长竹竿'],
];
function mockFirst(t) {
  const [story, label, other] = openings[t.i];
  return {
    kind: t.row.pack.lead.topic === '盼头' ? 'hope' : 'year',
    a: t.row.pack.lead.id,
    story: [story],
    say: ['“你说这可怎么好？”'],
    opts: [
      {
        key: 'help',
        label,
        energy: true,
        check: {
          attr: 'tige',
          near: '再使把劲就好了。',
          ok: { reply: '“可算赶上了！”' },
          bad: { story: '两个人忙了半天，还是差了一步。' },
        },
      },
      { key: 'try', label: other, story: '{a}听完，放下手里的活儿去张罗。' },
      { key: 'leave', label: '先回家', story: '你摆摆手，沿小路回去了。' },
    ],
  };
}
function mockNext({ first, chosen }) {
  const turn =
    chosen.result === '失败'
      ? '上回没做成，今天有人带了新法子。'
      : chosen.option === first.opts[0]
        ? '上回做成的事，孩子们也想学一回。'
        : chosen.option === first.opts[1]
          ? '你出的主意传开了，茶摊上有人想再试一回。'
          : '那天你走后，街坊们自己想了个法子。';
  return {
    kind: 'year',
    a: first.a,
    story: ['{a}又来找你，说起你那天选的「' + chosen.option.label + '」。'],
    say: ['“' + turn + '”'],
    opts: [
      { key: 'join', label: '去看看', story: '你俩往茶摊走去。' },
      { key: 'wait', label: '等会儿再去', story: '{a}先走了。' },
    ],
  };
}

// 不让换成 year 等类别就能照写本批已经预留的同一件心愿。
const themes = {
  shi: /农谚|谚语.{0,6}册/,
  aman: /板车|包铁.{0,3}车/,
  qiao: /补.{0,6}招牌|招牌.{0,6}下字/,
  gui: /小军.{0,8}(回|归)|迎.{0,6}小军/,
  zhou: /大修.{0,3}渡船|生辰.{0,4}河灯/,
  yun: /头茬新茶|茶摊.{0,6}山歌/,
};
export function validateOpening(first, lead) {
  if (first.errors.length) return first;
  const s = first.scene;
  if (s.a !== lead.id) first.errors.push('人名：主角应是' + lead.name);
  if (s.opts.length > 3) first.errors.push('字段：第一幕最多三个选项');
  if (lead.topic !== '盼头' && (s.kind === 'hope' || JSON.stringify(s.opts).includes('"hope":')))
    first.errors.push('题材：本篇未分配盼头');
  const text = JSON.stringify(s);
  for (const [id, pattern] of Object.entries(themes)) {
    if ((lead.topic !== '盼头' || id !== lead.id) && pattern.test(text))
      first.errors.push('题材：写到了未分配的盼头 ' + id);
  }
  return first;
}
export async function evaluate(rows, api = null) {
  let requests = 0;
  async function batch(items, prompt, mock) {
    if (requests + items.length > 60) throw Error('超过六十次请求上限');
    requests += items.length;
    const prompts = items.map(prompt);
    return api ? paced(prompts, api) : items.map(x => ({ text: JSON.stringify(mock(x)) }));
  }
  const trials = rows.map((row, i) => ({ row, i, paths: [] }));
  const replies = await batch(trials, t => firstPrompt(t.row.pack), mockFirst);
  trials.forEach(
    (t, i) => (t.first = validateOpening(judge(replies[i], t.row.pack.people), t.row.pack.lead)),
  );
  for (const [id, i] of controls)
    trials.push({
      id,
      i,
      row: rows[i],
      paths: [],
      first: judge({ text: JSON.stringify(SCENES[id]) }, rows[i].pack.people),
    });
  // 同一村况连手写对照也共用一件变故，优先用试写开头选事。
  const events = new Map();
  for (const t of trials) {
    if (t.first.errors.length) continue;
    const input = continuation(t.first.scene, t.row, events.get(t.i));
    events.set(t.i, input.event);
    t.input = input;
    t.paths = t.first.scene.opts.map(option => ({ chosen: resolveOption(option, t.row) }));
  }
  const jobs = trials.flatMap(t =>
    t.paths.map(path => ({ path, t, input: { ...t.input, chosen: path.chosen } })),
  );
  if (api && jobs.length) await delay(2100);
  const next = await batch(
    jobs,
    j => secondPrompt(j.input),
    j => mockNext(j.input),
  );
  jobs.forEach(({ path, t }, i) => (path.second = judge(next[i], t.row.future[2].people)));
  return report(trials, api?.model ?? '离线样例', requests, picking);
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
  const result = await evaluate(rows, api);
  save('packs.json', rows);
  save('盲读.html', result.reader);
  save('答案.md', result.key);
  save('report.json', result.data);
  console.log(dir, result.data.requests, result.data.metrics);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length !== 3 || !['--mock', '--deepseek'].includes(process.argv[2]))
    throw Error('请选择 --mock 或 --deepseek');
  await run(process.argv[2] === '--deepseek');
}
