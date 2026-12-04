import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { VOICE_LIMITS } from '../src/content/voice/index.js';
import { checkVoiceText } from '../server/prompts.mjs';
import { mockVoice, mockVoiceCases } from './voice-eval-mock.mjs';

const defaultOutput = fileURLToPath(new URL('./eval-output/voice-eval.json', import.meta.url));
const factData = value => value !== null && typeof value === 'object';
const names = value =>
  Array.isArray(value) && value.every(name => typeof name === 'string' && name.length > 0);

export function judgeVoice(sample, result) {
  const { text, ms, reason } = result;
  const received = typeof text === 'string';
  const formatReason = received
    ? checkVoiceText(text, sample.genre, sample.limit ?? VOICE_LIMITS[sample.genre])
    : (reason ?? 'no_candidate');
  const forbiddenHits = received
    ? sample.forbiddenEntities.filter(name => text.includes(name))
    : [];
  return {
    text,
    ms,
    received,
    formatReason,
    forbiddenHits,
    fallback: !!formatReason || forbiddenHits.length > 0,
  };
}

export function makeItem(sample, arm) {
  return {
    key: sample.id,
    genre: sample.genre,
    speaker: sample.speaker,
    facts: arm === 'known' ? sample.knownFacts : sample.allFacts,
    limit: sample.limit ?? VOICE_LIMITS[sample.genre],
    allowed: sample.allowed,
    fallback: sample.fallback,
  };
}

function validateSamples(samples) {
  if (!Array.isArray(samples) || !samples.length) throw new Error('请求文件需要非空数组');
  const keys = new Set();
  for (const [i, item] of samples.entries()) {
    if (
      !item ||
      typeof item.id !== 'string' ||
      !/^[\w.-]{1,128}$/.test(item.id) ||
      keys.has(item.id) ||
      item.genre === 'maxClauseLen' ||
      typeof item.genre !== 'string' ||
      !Object.hasOwn(VOICE_LIMITS, item.genre) ||
      typeof item.speaker !== 'string' ||
      typeof item.fallback !== 'string' ||
      !factData(item.knownFacts) ||
      !factData(item.allFacts) ||
      !names(item.allowed) ||
      !names(item.forbiddenEntities) ||
      item.forbiddenEntities.some(name => item.allowed.includes(name)) ||
      (item.limit !== undefined &&
        (!Number.isInteger(item.limit) || item.limit < 1 || item.limit > VOICE_LIMITS[item.genre]))
    )
      throw new Error(`第 ${i + 1} 条请求的字段不完整或无效`);
    keys.add(item.id);
  }
}

function summary(rows) {
  const count = rows.length;
  const observed = rows.filter(row => row.received);
  const inFormat = rows.filter(row => !row.formatReason).length;
  const leaked = rows.filter(row => row.forbiddenHits.length).length;
  const fallback = rows.filter(row => row.fallback).length;
  const games = new Set(rows.map(row => row.game).filter(game => game != null));
  const days = new Set(
    rows.filter(row => row.day != null).map(row => JSON.stringify([row.game, row.day])),
  );
  const reasons = Object.create(null);
  const mean = values =>
    values.length ? values.reduce((total, n) => total + n, 0) / values.length : null;
  for (const row of rows) {
    for (const reason of [row.formatReason, row.forbiddenHits.length ? 'knowledge_leak' : null]) {
      if (reason) reasons[reason] = (reasons[reason] ?? 0) + 1;
    }
  }
  return {
    count,
    observed: observed.length,
    inFormat,
    fallback,
    leaked,
    games: games.size || null,
    days: days.size || null,
    avgChars: mean(observed.map(row => [...row.text].length)),
    avgMs: mean(rows.map(row => row.ms).filter(Number.isFinite)),
    reasons,
  };
}

export async function evaluate(samples, arms, send, batchSize = 12) {
  validateSamples(samples);
  const reports = [];
  for (const arm of arms) {
    const rows = [];
    for (let i = 0; i < samples.length; i += batchSize) {
      const batch = samples.slice(i, i + batchSize);
      const items = batch.map(sample => makeItem(sample, arm));
      const results = await send(items, batch);
      batch.forEach((sample, index) => {
        rows.push({
          game: sample.game,
          day: sample.day,
          request: items[index],
          ...judgeVoice(sample, results[index]),
        });
      });
    }
    reports.push({ arm, ...summary(rows), rows });
  }
  return reports;
}

function gatewaySender(endpoint) {
  let last = -Infinity;
  return async function send(batch) {
    const body = JSON.stringify({ items: batch });
    if (Buffer.byteLength(body) > 32 * 1024 && batch.length > 1) {
      const split = Math.ceil(batch.length / 2);
      return [...(await send(batch.slice(0, split))), ...(await send(batch.slice(split)))];
    }
    if (Buffer.byteLength(body) > 32 * 1024) {
      return batch.map(() => ({ text: null, reason: 'body_size', ms: 0 }));
    }
    await delay(Math.max(0, 2100 - (performance.now() - last)));
    last = performance.now();
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        signal: AbortSignal.timeout(12_000),
      });
      const { items: result } = response.ok ? await response.json() : {};
      const received = new Map(
        (Array.isArray(result) ? result : []).map(item => [item.key, item.text]),
      );
      const ms = performance.now() - last;
      return batch.map(({ key }) => ({
        text: received.get(key) ?? null,
        reason: response.ok ? 'gateway_omitted' : 'http_' + response.status,
        ms,
      }));
    } catch (error) {
      const ms = performance.now() - last;
      return batch.map(() => ({
        text: null,
        reason: error.name === 'TimeoutError' ? 'timeout' : 'gateway_error',
        ms,
      }));
    }
  };
}

function rate(n, d) {
  return d ? `${n}/${d}（${((n * 100) / d).toFixed(1)}%）` : '无样本';
}

export function markdown(results, mode) {
  const metric = value => (value == null ? '未提供' : value.toFixed(1));
  const lines = [
    '# 叙事文案评测',
    '',
    mode === 'mock'
      ? '离线样例，仅用于核对统计。'
      : '本表依据网关返回。被网关拦截的原文不可见，越界数只统计能看到的文本。',
    '',
    '| 组别 | 局数 | 局日数 | 总请求数 | 有原文 | 格式合规 | 规则兜底 | 知情越界（有原文） | 知情越界（总请求） | 平均字数 | 平均响应毫秒 |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
  ];
  for (const r of results)
    lines.push(
      `| ${r.arm === 'known' ? '仅已知事实' : '全量事实'} | ${r.games ?? '未提供'} | ${r.days ?? '未提供'} | ${r.count} | ${r.observed} | ${rate(r.inFormat, r.count)} | ${rate(r.fallback, r.count)} | ${rate(r.leaked, r.observed)} | ${rate(r.leaked, r.count)} | ${metric(r.avgChars)} | ${metric(r.avgMs)} |`,
    );
  lines.push(
    '',
    '格式合规和兜底以总请求为分母。局日数按局与游戏日的组合去重。明细 JSON 含原文、拒绝原因和越界命中词。',
  );
  for (const r of results) {
    const reasons = Object.entries(r.reasons).map(([reason, n]) => `${reason} ${n} 条`);
    if (reasons.length) lines.push('', `- ${r.arm} 组的原因计数为 ${reasons.join('、')}。`);
  }
  return lines.join('\n') + '\n';
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      mock: { type: 'boolean' },
      gateway: { type: 'string' },
      endpoint: { type: 'string' },
      input: { type: 'string' },
      arm: { type: 'string' },
      n: { type: 'string' },
      out: { type: 'string' },
    },
  });
  const input = values.input ?? positionals[0];
  const endpoint =
    values.endpoint ?? (values.gateway && new URL('/api/voice', values.gateway).href);
  const n = values.n === undefined ? (values.mock ? 20 : 300) : Number(values.n);
  if (!Number.isSafeInteger(n) || n < 1) throw new Error('--n 需要正整数');
  if (
    positionals.length > 1 ||
    (values.input && positionals.length) ||
    (values.endpoint && values.gateway) ||
    (values.mock && (endpoint || input))
  ) {
    throw new Error('使用 --mock，或提供请求文件与 --gateway/--endpoint');
  }
  if (values.arm && !['known', 'all'].includes(values.arm))
    throw new Error('--arm 需要 known 或 all');
  if (!values.mock && (!input || !endpoint))
    throw new Error('提供请求文件与 --gateway，或用 --mock');
  if (endpoint && !['http:', 'https:'].includes(new URL(endpoint).protocol))
    throw new Error('网关需要 HTTP 地址');
  const out = path.resolve(values.out ?? defaultOutput);
  if (path.extname(out) !== '.json') throw new Error('--out 需要 .json 文件名');
  const source = values.mock ? mockVoiceCases() : JSON.parse(await readFile(input, 'utf8'));
  if (!Array.isArray(source)) throw new Error('请求文件需要数组');
  const results = await evaluate(
    source.slice(0, n),
    values.arm ? [values.arm] : ['known', 'all'],
    values.mock ? mockVoice : gatewaySender(endpoint),
  );
  const mode = values.mock ? 'mock' : 'gateway';
  const report = markdown(results, mode);
  await mkdir(path.dirname(out), { recursive: true });
  await writeFile(out, JSON.stringify({ mode, results }, null, 2) + '\n');
  await writeFile(out.replace(/\.json$/, '.md'), report);
  console.log(report);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
