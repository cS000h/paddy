import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NARRATE_LIMITS } from '../src/content/voice/rules.js';
import { checkNarration } from '../src/sim/voice-check.js';
import { modelBody } from './prompts.mjs';
import { serveStatic } from './voice-static.mjs';

const route = '/api/voice';
const maxBody = 32 * 1024;
const maxItems = 12;
const fields = ['key', 'genre', 'speaker', 'facts', 'limit', 'allowed', 'fallback'];
const record = value => value && typeof value === 'object' && !Array.isArray(value);
const validItem = item =>
  record(item) &&
  Object.keys(item).length === fields.length &&
  fields.every(field => Object.hasOwn(item, field)) &&
  typeof item.key === 'string' &&
  /^[\w.-]{1,128}$/.test(item.key) &&
  typeof item.genre === 'string' &&
  Object.hasOwn(NARRATE_LIMITS, item.genre) &&
  typeof item.speaker === 'string' &&
  item.speaker.length <= 64 &&
  (record(item.facts) || Array.isArray(item.facts)) &&
  Number.isInteger(item.limit) &&
  item.limit > 0 &&
  item.limit <= NARRATE_LIMITS[item.genre] &&
  Array.isArray(item.allowed) &&
  item.allowed.length <= 16 &&
  item.allowed.every(name => typeof name === 'string' && name.length > 0) &&
  typeof item.fallback === 'string';

function send(res, code, body) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > maxBody) {
        reject(413);
        return;
      }
      chunks.push(chunk);
    });
    req.on('error', () => reject(400));
    req.on('aborted', () => reject(400));
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(400);
      }
    });
  });
}

function requestBudget(now, daily) {
  let minute = -1;
  let day = -1;
  let used = 0;
  const sources = new Map();
  return {
    allow(source) {
      const period = Math.floor(now() / 60_000);
      if (minute !== period) {
        minute = period;
        sources.clear();
      }
      const total = (sources.get(source) ?? 0) + 1;
      sources.set(source, total);
      return total <= 30;
    },
    reserveModel(items) {
      const period = Math.floor(now() / 86_400_000);
      if (day !== period) {
        day = period;
        used = 0;
      }
      if (used + items > daily) return null;
      used += items;
      return period;
    },
    release(items, reservedDay) {
      if (day === reservedDay && day === Math.floor(now() / 86_400_000))
        used = Math.max(0, used - items);
    },
  };
}

async function writeModel(item, config, fetchImpl, signal) {
  const response = await fetchImpl(config.base.replace(/\/+$/, '') + '/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + config.key,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(modelBody(item, config.model)),
    signal,
  });
  if (!response.ok) return null;
  const data = await response.json();
  const content = data.choices?.[0]?.message?.content;
  return typeof content === 'string' ? { text: JSON.parse(content)?.text } : null;
}

export function createGateway({
  env = process.env,
  fetch: fetchImpl = globalThis.fetch,
  now = Date.now,
  log = entry => console.log(JSON.stringify(entry)),
  timeoutMs = 8_000,
} = {}) {
  const key = env.DEEPSEEK_API_KEY;
  const config = {
    key,
    mode: env.VOICE_MODE ?? 'off',
    model: env.VOICE_MODEL ?? 'deepseek-flash',
    base: env.DEEPSEEK_BASE_URL ?? 'https://api.deepseek.com',
  };
  if (!['deepseek', 'mock', 'off'].includes(config.mode)) throw new Error('VOICE_MODE 无效');
  const daily = Number(env.VOICE_DAILY ?? 2000);
  if (!Number.isSafeInteger(daily) || daily < 0) throw new Error('VOICE_DAILY 无效');
  const budget = requestBudget(now, daily);
  const origins = new Set(
    (env.VOICE_ORIGINS ?? '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean),
  );

  return createServer(async (req, res) => {
    const pathname = (req.url ?? '').split('?')[0];
    if (pathname !== route) {
      if (!(await serveStatic(req, res, env.VOICE_STATIC ?? 'dist', pathname))) {
        send(res, 404, { reason: 'not_found' });
      }
      return;
    }
    const origin = req.headers.origin;
    res.setHeader('Vary', 'Origin');
    res.setHeader('Cache-Control', 'no-store');
    if (origin) {
      let same = false;
      try {
        same = new URL(origin).host === req.headers.host;
      } catch {
        // 非网址的来源照名单处理。
      }
      if (!same && !origins.has(origin)) return send(res, 403, { reason: 'origin' });
      res.setHeader('Access-Control-Allow-Origin', origin);
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      });
      res.end();
      return;
    }
    if (req.method === 'GET') return send(res, 200, { mode: config.mode, model: config.model });
    if (req.method !== 'POST') return send(res, 405, { reason: 'method' });
    // 仅在可信反向代理后开启。该头可伪造，只用于公平分配每分钟批数；当日额度仍是总闸。
    const forwarded = String(req.headers['x-forwarded-for'] ?? '')
      .split(',')[0]
      .trim();
    const ip = env.VOICE_TRUST_PROXY === '1' && forwarded ? forwarded : req.socket.remoteAddress;
    if (!budget.allow(ip)) return send(res, 429, { reason: 'rate_limit' });
    if (Number(req.headers['content-length']) > maxBody) {
      req.resume();
      return send(res, 413, { reason: 'body_size' });
    }

    let batch;
    try {
      batch = await readBody(req);
    } catch (code) {
      return send(res, code, { reason: code === 413 ? 'body_size' : 'invalid_json' });
    }
    if (
      !record(batch) ||
      Object.keys(batch).length !== 1 ||
      !Array.isArray(batch.items) ||
      !batch.items.length ||
      batch.items.length > maxItems ||
      !batch.items.every(validItem) ||
      new Set(batch.items.map(item => item.key)).size !== batch.items.length
    )
      return send(res, 400, { reason: 'invalid_items' });
    if (config.mode === 'off') return send(res, 200, { items: [] });
    if (config.mode === 'deepseek' && !config.key) return send(res, 503, { reason: 'unavailable' });
    const deepseek = config.mode === 'deepseek';
    const reservedDay = deepseek ? budget.reserveModel(batch.items.length) : null;
    if (deepseek && reservedDay === null) return send(res, 429, { reason: 'rate_limit' });

    const started = now();
    const signal = AbortSignal.timeout(timeoutMs);
    const finished = new Map();
    let answered = 0;
    const work = Promise.all(
      batch.items.map(async item => {
        try {
          let text = item.fallback;
          if (deepseek) {
            const answer = await writeModel(item, config, fetchImpl, signal);
            if (!answer || signal.aborted) return;
            answered++;
            text = answer.text;
          } else if (!checkNarration(item, text).ok) {
            text = '记下了。';
          }
          if (!signal.aborted && checkNarration(item, text).ok) {
            finished.set(item.key, { key: item.key, text });
          }
        } catch {
          // 少一条由游戏用自己的原句补上。
        }
      }),
    );
    await new Promise(resolve => {
      const ended = () => resolve(undefined);
      signal.addEventListener('abort', ended, { once: true });
      work.then(() => {
        signal.removeEventListener('abort', ended);
        ended();
      });
    });
    if (deepseek) budget.release(batch.items.length - answered, reservedDay);
    const items = batch.items.flatMap(({ key }) => (finished.has(key) ? [finished.get(key)] : []));
    log({ at: started, count: batch.items.length, ms: now() - started, ok: items.length });
    return send(res, 200, { items, ...(config.mode === 'mock' ? { mock: true } : {}) });
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const port = Number(process.env.PORT ?? 8787);
  createGateway().listen(port, () => console.log('语音网关端口', port));
}
