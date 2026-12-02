// 村志比较用的式子（#76）：Wilson 区间、Newcombe 区间（配对、不配对）、精确 McNemar、双侧 Fisher、
// Holm 校正、Connor 算要几对，和一边全是 0 或全是 1 时的精确界。不认识村子、不碰 src/，
// 所以单独放：测试直接拿手算的数核，以后别处要比两组「占几成」也能拿去用。
const Z = 1.959963984540054;
export function wilson(x, n) {
  const p = x / n,
    z2 = Z * Z,
    divisor = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / divisor;
  const half = (Z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / divisor;
  return [x === 0 ? 0 : center - half, x === n ? 1 : center + half];
}

export const zeroUpper = n => -Math.expm1(Math.log(0.05) / n);
export const connor = q =>
  q < 0.05
    ? null
    : Math.ceil(((Z * Math.sqrt(q) + 0.8416212335729143 * Math.sqrt(q - 0.05 ** 2)) / 0.05) ** 2);

export function newcombe(x, n, y, m, phi = 0) {
  const p = x / n,
    q = y / m,
    [l, u] = wilson(x, n),
    [v, t] = wilson(y, m);
  const radius = (a, b) => Math.sqrt(Math.max(0, a * a + b * b - 2 * phi * a * b));
  return [q - p - radius(q - v, u - p), q - p + radius(t - q, p - l)];
}

function logChoose(n) {
  const logs = new Float64Array(n + 1);
  for (let i = 1; i <= n; i++) logs[i] = logs[i - 1] + Math.log(i);
  return (a, b) => logs[a] - logs[b] - logs[a - b];
}

export function mcnemar(b, c) {
  const n = b + c,
    choose = logChoose(n);
  let tail = 0;
  for (let k = 0; k <= Math.min(b, c); k++) tail += Math.exp(choose(n, k) - n * Math.LN2);
  return Math.min(1, 2 * tail);
}

export function fisher(x, n, y, m) {
  const choose = logChoose(n + m),
    total = x + y;
  const logP = k => choose(n, k) + choose(m, total - k) - choose(n + m, total);
  const limit = logP(x) + Math.log1p(1e-7);
  let p = 0;
  for (let k = Math.max(0, total - m); k <= Math.min(n, total); k++) {
    const v = logP(k);
    if (v <= limit) p += Math.exp(v);
  }
  return Math.min(1, p);
}

export function holm(values) {
  const order = values.map((p, i) => ({ p, i })).sort((a, b) => a.p - b.p);
  const adjusted = [];
  let last = 0;
  for (const [rank, { p, i }] of order.entries()) {
    last = Math.min(1, Math.max(last, p * (order.length - rank)));
    adjusted[i] = last;
  }
  return adjusted;
}

export const oneLower = n => Math.exp(Math.log(0.05) / n);

export function pairedNewcombe(a, b, c, e) {
  const n = a + b + c + e,
    x = a + b,
    y = a + c;
  const denom = Math.sqrt(x * (n - x) * y * (n - y));
  return newcombe(x, n, y, n, denom ? (a * e - b * c) / denom : 0);
}
