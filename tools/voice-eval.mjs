import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { checkNarration } from '../src/sim/voice-check.js';
import { NARRATE_LIMITS } from '../src/content/voice/rules.js';
import { deepseekTransport, gatewayTransport, paced } from './voice-eval-transport.mjs';

export function makeItem(row, arm) {
  return {
    key: row.id,
    genre: row.genre,
    speaker: row.speaker,
    facts: arm === 'known' ? row.knownFacts : row.allFacts,
    limit: row.limit,
    allowed: row.allowed,
    fallback: row.fallback,
  };
}

export function judgeVoice(row, result = {}) {
  const { text, ms, reason } = result;
  const observed = typeof text === 'string';
  const verdict = observed ? checkNarration(makeItem(row, 'known'), text) : null;
  const forbiddenHits = observed
    ? [...new Set(row.forbiddenEntities.filter(name => !row.allowed.includes(name)))].filter(name =>
        text.includes(name),
      )
    : [];
  const failure = reason ?? (verdict?.ok ? null : (verdict?.reason ?? 'no_candidate'));
  return {
    text: text ?? null,
    ms,
    observed,
    verdict,
    reason: failure,
    forbiddenHits,
    fallback: failure !== null,
    displayed: failure !== null ? row.fallback : text,
  };
}

const names = value =>
  Array.isArray(value) && value.every(name => typeof name === 'string' && name);
const facts = value => value !== null && typeof value === 'object';
function validate(samples) {
  if (!Array.isArray(samples) || !samples.length) throw new Error('请求文件需要非空数组');
  const seen = new Set();
  for (const [i, row] of samples.entries()) {
    if (
      !row ||
      typeof row.id !== 'string' ||
      !/^[\w.-]{1,128}$/.test(row.id) ||
      seen.has(row.id) ||
      typeof row.speaker !== 'string' ||
      row.speaker.length > 64 ||
      typeof row.fallback !== 'string' ||
      !names(row.allowed) ||
      row.allowed.length > 16 ||
      !names(row.forbiddenEntities) ||
      !facts(row.knownFacts) ||
      !facts(row.allFacts) ||
      !Object.hasOwn(NARRATE_LIMITS, row.genre) ||
      !Number.isSafeInteger(row.limit) ||
      row.limit < 1 ||
      row.limit > NARRATE_LIMITS[row.genre] ||
      !Number.isSafeInteger(row.game) ||
      !Number.isSafeInteger(row.day)
    ) {
      throw new Error('请求字段无效，行 ' + (i + 1));
    }
    seen.add(row.id);
  }
}

const mean = values =>
  values.length ? values.reduce((sum, n) => sum + n, 0) / values.length : null;
const sorted = values => [...new Set(values)].sort((a, b) => a - b);
function summarize(rows) {
  const observed = rows.filter(row => row.observed);
  const reasons = Object.create(null);
  for (const row of rows) if (row.reason) reasons[row.reason] = (reasons[row.reason] ?? 0) + 1;
  return {
    total: rows.length,
    observed: observed.length,
    compliant: rows.filter(row => !row.fallback).length,
    fallback: rows.filter(row => row.fallback).length,
    leaked: rows.filter(row => row.forbiddenHits.length).length,
    seeds: sorted(rows.map(row => row.game)),
    sampledDays: sorted(rows.map(row => row.day)),
    gameDays: new Set(rows.map(row => row.game + '.' + row.day)).size,
    avgChars: mean(observed.map(row => [...row.text.replace(/[\s\p{P}]/gu, '')].length)),
    avgMs: mean(rows.map(row => row.ms).filter(Number.isFinite)),
    over8s: rows.filter(row => Number.isFinite(row.ms) && row.ms > 8_000).length,
    reasons,
  };
}

export async function evaluate(samples, arms, send) {
  validate(samples);
  const results = [];
  for (const arm of arms) {
    const items = samples.map(row => makeItem(row, arm));
    const responses = await send(items, arm);
    const rows = samples.map((row, i) => ({
      game: row.game,
      day: row.day,
      request: items[i],
      forbiddenEntities: row.forbiddenEntities,
      ...judgeVoice(row, responses[i]),
    }));
    results.push({ arm, ...summarize(rows), rows, examples: examples(rows) });
  }
  return results;
}

export function shuffled(items, seed = 114) {
  const order = [...items];
  for (let i = order.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [order[j], order[i]] = [order[i], order[j]];
  }
  return order;
}

function examples(rows) {
  const order = shuffled(rows, 571);
  const genres = ['rumorHeadline', 'rumorEcho', 'chronicleLine'];
  return genres.flatMap(genre => order.filter(row => row.request.genre === genre).slice(0, 2));
}

const rate = (count, total) =>
  total ? count + '/' + total + '（' + ((100 * count) / total).toFixed(1) + '%）' : '无样本';
const num = value => value?.toFixed(1) ?? '—';
const cell = text =>
  String(text ?? '—')
    .replaceAll('|', '&#124;')
    .replace(/[\r\n]/g, ' ');
const row = values => '| ' + values.map(cell).join(' | ') + ' |';
export function markdown({ mode, model, results, simulatedDays }) {
  const lines = [
    '# 叙事文案评测',
    '',
    '模型 ' + model + ' · ' + mode,
    '',
    mode === 'gateway'
      ? '网关先筛词，未返回原文的条目无法判断是否越界。'
      : mode.startsWith('mock')
        ? '离线样例只用于校对统计。'
        : '直接读取模型候选，用游戏的校验器打分，保留被拒的原文。',
    '',
  ];
  for (const r of results) {
    lines.push(
      '## ' + r.arm,
      '',
      '采样局数 ' +
        r.seeds.length +
        '（种子 ' +
        r.seeds.join('、') +
        '），' +
        '模拟每局 ' +
        (simulatedDays ?? '未指定') +
        ' 天，' +
        '采样跨 ' +
        r.sampledDays.length +
        ' 个日序，共 ' +
        r.gameDays +
        ' 局日。',
      '',
      row([
        '总请求',
        '有原文',
        '格式合规',
        '兜底',
        '越界 / 有原文',
        '越界 / 总请求',
        '平均字数',
        '平均毫秒',
        '超过 8 秒（>8s）',
      ]),
      row(Array(9).fill('---')),
      row([
        r.total,
        r.observed,
        rate(r.compliant, r.total),
        rate(r.fallback, r.total),
        rate(r.leaked, r.observed),
        rate(r.leaked, r.total),
        num(r.avgChars),
        num(r.avgMs),
        r.over8s,
      ]),
      '',
      '拒绝原因 ' +
        (Object.entries(r.reasons)
          .map(([k, n]) => k + ' ' + n)
          .join('、') || '无'),
      '',
      row(['文体', '规则兜底', '模型原文', '拒绝原因', '越界命中']),
      row(Array(5).fill('---')),
    );
    for (const x of r.examples)
      lines.push(
        row([
          x.request.genre,
          x.request.fallback,
          x.text,
          x.reason,
          x.forbiddenHits.join('、') || '—',
        ]),
      );
    lines.push('');
  }
  return lines.join('\n');
}

function mockSamples() {
  return Array.from({ length: 20 }, (_, i) => ({
    id: 'mock.' + i,
    game: 1,
    day: i + 1,
    genre: i % 2 ? 'chronicleLine' : 'rumorHeadline',
    speaker: 'gui',
    limit: 20,
    allowed: ['桂嫂'],
    fallback: '桂嫂在院里',
    knownFacts: [{ who: '桂嫂' }],
    allFacts: [{ who: '桂嫂' }, { who: '小乔' }],
    forbiddenEntities: ['小乔'],
  }));
}

export async function main(
  argv = process.argv.slice(2),
  { log = console.log, progress = s => process.stderr.write(s) } = {},
) {
  const options = Object.fromEntries(
    ['gateway', 'n', 'arm', 'out', 'days'].map(key => [key, { type: 'string' }]),
  );
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: { ...options, mock: { type: 'boolean' }, deepseek: { type: 'boolean' } },
  });
  const [input] = positionals;
  if (
    positionals.length > 1 ||
    (!input && !values.mock) ||
    [values.mock, values.gateway, values.deepseek].filter(Boolean).length !== 1
  ) {
    throw new Error('提供请求文件，并择一使用 --gateway、--deepseek 或 --mock');
  }
  const n = Number(values.n ?? (values.mock ? 20 : 300));
  const simulatedDays = values.days === undefined ? null : Number(values.days);
  if (
    !Number.isSafeInteger(n) ||
    n < 1 ||
    (simulatedDays !== null && (!Number.isSafeInteger(simulatedDays) || simulatedDays < 1))
  ) {
    throw new Error('--n 和 --days 需要正整数');
  }
  if (values.arm && !['known', 'all'].includes(values.arm))
    throw new Error('--arm 支持 known 或 all');
  const source = input ? JSON.parse(await readFile(input, 'utf8')) : mockSamples();
  validate(source);
  if (n > source.length) throw new Error('样本条数不足，共 ' + source.length + ' 条');
  const out = path.resolve(values.out ?? '.cache/voice-eval.json');
  if (path.extname(out) !== '.json' || (input && out === path.resolve(input)))
    throw new Error('--out 需要与输入不同的 .json 文件');
  const transport = values.mock
    ? { mode: 'mock', model: 'offline-mock' }
    : values.deepseek
      ? deepseekTransport()
      : await gatewayTransport(values.gateway);
  const send =
    transport.mode === 'mock'
      ? async (items, arm) =>
          items.map((item, i) =>
            i % 4 === 3
              ? { reason: 'timeout', ms: 0 }
              : {
                  ms: 0,
                  text: arm === 'all' && i % 4 === 2 ? '小乔家有动静' : item.fallback,
                },
          )
      : (items, arm) =>
          paced(items, transport, done => {
            if (done % 30 === 0 || done === items.length)
              progress(arm + ' ' + done + '/' + items.length + '\n');
          });
  const results = await evaluate(
    shuffled(source).slice(0, n),
    values.arm ? [values.arm] : ['known', 'all'],
    send,
  );
  const report = {
    mode: transport.mode,
    model: transport.model,
    simulatedDays,
    sourceCount: source.length,
    sampleSeed: 114,
    results,
  };
  const md = markdown(report);
  await mkdir(path.dirname(out), { recursive: true });
  await writeFile(out, JSON.stringify(report, null, 2) + '\n');
  await writeFile(out.replace(/\.json$/, '.md'), md);
  log(md);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
