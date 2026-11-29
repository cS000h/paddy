// 集日货郎摊套小瓦罐的蓄力条（G-41）：按住「掷圈」键，针在条上匀速来回滑；松手那一刻针在哪儿就是力道，
// 量成 0 到 100 的整数交给规则（fair.toss），套没套中由规则说。这里只管画针、记按住和松手。
// 按住时被打断（pointercancel、切到后台）不算扔；松一次只扔一圈。
const PERIOD = 1800; // 针走一个来回的毫秒数
const KEYS = new Set([' ', 'enter']);

/** 按住了 ms 毫秒，针在哪儿（0 到 100，从左往右再回来）。 */
export function powerAt(ms) {
  const p = (Math.max(0, ms) % PERIOD) / (PERIOD / 2);
  return Math.round((p <= 1 ? p : 2 - p) * 100);
}

export function animateToss(root, shell, actions) {
  let live = true;
  let since = null; // 按下的时刻；没按着是 null
  const open = () =>
    shell.get().modal?.kind === 'market' && !!root.querySelector('[data-toss-hold]');
  const down = event => {
    if (since !== null || !open()) return;
    event.preventDefault?.();
    since = performance.now();
  };
  const up = () => {
    if (since === null) return;
    const power = powerAt(performance.now() - since);
    since = null;
    if (open()) actions.fairToss({ power });
  };
  const cancel = () => {
    since = null;
  };
  const onDown = event => {
    if (event.target.closest?.('[data-toss-hold]')) down(event);
  };
  const onKey = event => {
    if (!KEYS.has(event.key.toLowerCase()) || event.repeat || !open()) return;
    event.preventDefault();
    if (event.type === 'keydown') down(event);
    else up();
  };
  const onHide = () => document.hidden && cancel();
  root.addEventListener('pointerdown', onDown);
  addEventListener('pointerup', up);
  addEventListener('pointercancel', cancel);
  addEventListener('keydown', onKey, true);
  addEventListener('keyup', onKey, true);
  document.addEventListener('visibilitychange', onHide);

  function frame(now) {
    if (!live) return;
    const needle = root.querySelector('[data-toss-needle]');
    if (needle) needle.style.left = (since === null ? 0 : powerAt(now - since)) + '%';
    if (since !== null && !open()) since = null;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  return () => {
    live = false;
    root.removeEventListener('pointerdown', onDown);
    removeEventListener('pointerup', up);
    removeEventListener('pointercancel', cancel);
    removeEventListener('keydown', onKey, true);
    removeEventListener('keyup', onKey, true);
    document.removeEventListener('visibilitychange', onHide);
  };
}
