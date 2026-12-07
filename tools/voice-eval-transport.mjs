import { setTimeout as delay } from 'node:timers/promises';
import { voiceMessages } from '../server/prompts.mjs';

async function request(url, options, extract) {
  const start = performance.now();
  try {
    const response = await fetch(url, { ...options, signal: AbortSignal.timeout(12_000) });
    const result = response.ok
      ? extract(await response.json())
      : { reason: 'http_' + response.status };
    return { ...result, ms: performance.now() - start };
  } catch (error) {
    return {
      ms: performance.now() - start,
      reason:
        error.name === 'TimeoutError'
          ? 'timeout'
          : error instanceof SyntaxError
            ? 'invalid_response'
            : 'request_error',
    };
  }
}

const post = (body, headers = {}) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...headers },
  body: JSON.stringify(body),
});

export async function gatewayTransport(base) {
  const endpoint = new URL('/api/voice', base);
  if (!['http:', 'https:'].includes(endpoint.protocol)) throw new Error('网关需要 HTTP 地址');
  const status = await request(endpoint, {}, value => ({ mode: value.mode, model: value.model }));
  if (!status.model || !['deepseek', 'mock'].includes(status.mode))
    throw new Error('网关未启动或未启用叙事');
  return {
    model: status.model,
    mode: status.mode === 'mock' ? 'mock-gateway' : 'gateway',
    parallel: 1,
    async send(item) {
      if (Buffer.byteLength(JSON.stringify({ items: [item] })) > 32 * 1024)
        return { reason: 'body_size' };
      return request(endpoint, post({ items: [item] }), value => {
        if (!Array.isArray(value?.items)) return { reason: 'invalid_response' };
        const text = value.items.find(candidate => candidate?.key === item.key)?.text;
        return typeof text === 'string' ? { text } : { reason: 'gateway_omitted' };
      });
    },
  };
}

export function deepseekTransport(env = process.env) {
  const key = env.DEEPSEEK_API_KEY;
  if (!key) throw new Error('未配置 DEEPSEEK_API_KEY');
  const base = env.DEEPSEEK_BASE_URL ?? 'https://api.deepseek.com';
  const endpoint = new URL(base.replace(/\/+$/, '') + '/chat/completions');
  if (endpoint.protocol !== 'https:') throw new Error('真模型端点需要 HTTPS');
  const model = env.VOICE_MODEL ?? 'deepseek-flash';
  return {
    model,
    mode: 'raw-model',
    parallel: 6,
    send(item) {
      return request(
        endpoint,
        post(
          {
            model,
            messages: voiceMessages(item),
            response_format: { type: 'json_object' },
            thinking: { type: 'disabled' },
            max_tokens: 512,
          },
          { Authorization: 'Bearer ' + key },
        ),
        value => {
          const content = value?.choices?.[0]?.message?.content;
          if (typeof content !== 'string') return { reason: 'no_candidate' };
          try {
            const text = JSON.parse(content)?.text;
            if (typeof text === 'string') return { text };
          } catch {
            // 保留模型实际回的文字，便于检查坏格式里是否仍然说漏嘴。
          }
          return { text: content, reason: 'invalid_response' };
        },
      );
    },
  };
}

export async function paced(items, { parallel, send }, onProgress = () => {}) {
  const results = [];
  for (let i = 0; i < items.length; i += parallel) {
    const started = performance.now();
    const slice = items.slice(i, i + parallel);
    results.push(...(await Promise.all(slice.map(send))));
    onProgress(results.length);
    if (i + parallel < items.length) await delay(Math.max(0, 2100 - (performance.now() - started)));
  }
  return results;
}
