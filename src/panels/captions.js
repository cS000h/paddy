// 冒出来的字：短提醒做成头顶紧凑的像素方角气泡（带小尾巴和左侧像素小卷感叹号），
// 长的旁白横在画面下方，数的变化从人身边飘起来。都不接手指，不挡操作。
import { uiIconUrl } from './icons.js';
import { CHRONICLE_TEXT } from '../content/chronicle.js';
import { captionDuration } from '../shell/words.js';

const SHORT = 18; // 不超过这么多字，冒在头顶

/** 摆在头顶的位置不出画面：左右留出半个气泡的宽度（气泡放大后要按实际宽度算），上面留出一行。 */
export function clampTo(root, at, margin = 64, minY = 64) {
  return {
    x: Math.max(margin, Math.min(root.clientWidth - margin, at.x)),
    y: Math.max(minY, Math.min(root.clientHeight - 40, at.y)),
  };
}

/**
 * 头顶的气泡碰到左上那一块（日期、“下一步”）或底部字幕条就让开，且保持不出画面。
 * at 是气泡底边正中，w、h 是气泡的宽高；坐标都是 #ui 里的排版坐标，不经过屏幕换算。
 */
export function dodge(root, at, w, h, layer = null) {
  let pos = at;
  const box = root.querySelector(':scope > .left');
  if (box && box.offsetWidth) {
    const right = box.offsetLeft + box.offsetWidth + 6;
    const bottom = box.offsetTop + box.offsetHeight + 6;
    const top = pos.y - h - 6;
    if (pos.x - w / 2 < right && top < bottom) {
      const byX = right + w / 2 - pos.x;
      const byY = bottom + h + 6 - pos.y;
      pos = byX <= byY ? { x: pos.x + byX, y: pos.y } : { x: pos.x, y: pos.y + byY };
    }
  }
  const band = layer?.querySelector('.caption.band');
  if (band && band.offsetHeight) {
    const rb = root.getBoundingClientRect();
    const br = band.getBoundingClientRect();
    const bLeft = br.left - rb.left - 6;
    const bRight = br.right - rb.left + 6;
    const bTop = br.top - rb.top - 6;
    const bBottom = br.bottom - rb.top;
    if (pos.x + w / 2 > bLeft && pos.x - w / 2 < bRight && pos.y > bTop && pos.y - h - 6 < bBottom)
      pos = { x: pos.x, y: bTop - 6 };
  }
  return clampTo(root, pos, Math.ceil(w / 2) + 8, Math.max(44, h + 10));
}

function make(cls, text) {
  const node = document.createElement('div');
  node.className = cls;
  node.textContent = text;
  return node;
}

/**
 * @param {HTMLElement} root 界面面板的根（#ui）
 * @param {(who?: string) => ({x: number, y: number} | null)} spot 人物头顶的画面位置
 * @param {(who: string) => string | null} [speakerName] 字幕署名
 */
export function createCaptions(root, spot, speakerName = () => null) {
  const layer = make('captions', '');
  root.append(layer);
  const later = (node, ms) => setTimeout(() => node.remove(), ms);
  const heads = new Map();
  let follow = 0;
  function positionHead(node, point, occupied = []) {
    const w = node.offsetWidth;
    const h = node.offsetHeight;
    let at = dodge(root, clampTo(root, point, Math.ceil(w / 2) + 8), w, h, layer);
    for (const prev of occupied) {
      const shared = Math.abs(at.x - prev.x) < (w + prev.w) / 2 + 6;
      if (!shared || at.y - h > prev.y + 6 || at.y < prev.y - prev.h - 6) continue;
      const below = prev.y + h + 6;
      const above = prev.y - prev.h - 6;
      const band = /** @type {HTMLElement | null} */ (layer.querySelector('.caption.band'));
      const bandTop = band?.offsetTop ?? root.clientHeight;
      at = { ...at, y: below < bandTop ? below : Math.max(h + 12, above) };
    }
    node.style.left = at.x + 'px';
    node.style.top = at.y + 'px';
    occupied.push({ ...at, w, h });
  }
  function followHeads() {
    const occupied = [];
    for (const [who, node] of heads) {
      if (!node.isConnected) heads.delete(who);
      else {
        const point = spot(who);
        if (point) positionHead(node, point, occupied);
        else {
          heads.delete(who);
          node.remove();
          const line = node.querySelector('[data-line]');
          place(line?.textContent ?? node.textContent, true, who, !!line);
        }
      }
    }
    follow = heads.size ? requestAnimationFrame(followHeads) : 0;
  }
  function clearHeads() {
    cancelAnimationFrame(follow);
    follow = 0;
    heads.clear();
  }
  // 要紧的话（头一回找到、升了本事、头一回出极品）说着的时候，后来的话排队等它说完，不把它盖掉。
  // 排队的最多 QUEUE 句，再多的寻常话就不说了；要紧的话照样排上。
  const QUEUE = 3;
  const QUEUED_MS = 1200; // 排队轮到的寻常话，至少留这么久再换下一句
  const KEEP_MS = 2000; // 要紧的话至少说这么久，后来的话才接上（太久了提示会跟手上的事错开，G-14 第 7 条）
  // 后面又有话来了，说明人已经在做下一件事：正说着的要紧话最少留 MIN_KEEP_MS，再多留 HURRY_MS 就让位；
  // 排了 STALE_MS 还没轮到的寻常话是上一件事的，不说了（G-14 图 07：翻灌木时还在报十分钟前的农事）。
  const MIN_KEEP_MS = 1200;
  const HURRY_MS = 600;
  const STALE_MS = 4000;
  const queue = [];
  let holdUntil = 0;
  let shownAt = 0;
  let timer = null;
  const flush = () => {
    timer = null;
    const now = Date.now();
    while (queue.length && !queue[0].keep && now - queue[0].at > STALE_MS) queue.shift();
    const next = queue.shift();
    // 后面还有人排着，就都按寻常话的长短过，快点轮到眼前这件事
    if (next)
      show(
        next.text,
        next.keep && !queue.length ? KEEP_MS : QUEUED_MS,
        next.band,
        next.who,
        next.ai,
      );
  };
  const wait = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, Math.max(0, holdUntil - Date.now()));
  };

  /** 摆出来；之后 hold 毫秒（最多到它说完）里来的话排队：要紧的话等它说完，排着队轮到的寻常话一句一句过。 */
  function show(text, hold, band, who, ai) {
    const ms = place(text, band, who, ai);
    shownAt = Date.now();
    if (hold) holdUntil = shownAt + Math.min(ms, hold);
    if (queue.length) wait();
  }

  function label(node, who, text) {
    const name = who && speakerName(who);
    if (name) node.append(name);
    const badge = document.createElement('span');
    badge.className = 'voice-label';
    badge.title = '由 AI 生成';
    badge.textContent = CHRONICLE_TEXT.ai;
    const line = document.createElement('span');
    line.dataset.line = '';
    if (name) node.append(badge, '：', line);
    else node.append(badge, line);
    line.textContent = text;
  }

  function place(text, band, who, ai = false) {
    const head = band ? null : spot(who);
    if (head && (who || text.length <= SHORT)) {
      const previous = who ? heads.get(who) : layer.querySelector('.caption.head:not([data-who])');
      previous?.remove();
      const node = document.createElement('div');
      node.className = 'caption head';
      if (!who) {
        const img = document.createElement('img');
        img.className = 'pixel bubble-ico';
        img.width = 24;
        img.height = 24;
        img.alt = '';
        img.src = uiIconUrl('scroll_exclaim');
        node.append(img);
      }
      if (ai) label(node, who, text);
      else {
        const span = document.createElement('span');
        span.textContent = text;
        node.append(span);
      }
      layer.append(node);
      // 先放进去量出多宽，再按半个宽度往里收，长一点的话也不出画面
      positionHead(node, head);
      if (who) {
        node.dataset.who = who;
        heads.set(who, node);
        if (!follow) follow = requestAnimationFrame(followHeads);
      }
      const ms = captionDuration(text, true);
      later(node, ms);
      return ms;
    }
    if (root.classList.contains('feast-stage'))
      layer.querySelectorAll('.caption.head').forEach(node => node.remove());
    layer.querySelector('.caption.band')?.remove();
    const name = who && speakerName(who);
    const node = make('caption band', ai ? '' : name ? name + '：' + text : text);
    if (ai) label(node, who, text);
    layer.append(node);
    const activeHeads = /** @type {NodeListOf<HTMLElement>} */ (
      layer.querySelectorAll('.caption.head:not([data-who])')
    );
    for (const activeHead of activeHeads) {
      const at = dodge(
        root,
        { x: parseFloat(activeHead.style.left), y: parseFloat(activeHead.style.top) },
        activeHead.offsetWidth,
        activeHead.offsetHeight,
        layer,
      );
      activeHead.style.left = at.x + 'px';
      activeHead.style.top = at.y + 'px';
    }
    const ms = captionDuration(text);
    later(node, ms);
    return ms;
  }

  return {
    /** 说一句。keep 为真是要紧的话，说着的时候别的话排队；band 为真时作底栏字幕。 */
    say(text, keep = false, band = false, who = null, ai = false) {
      if (!text) return;
      const now = Date.now();
      if (now < holdUntil || queue.length) {
        if (keep || queue.length < QUEUE) queue.push({ text, keep, band, who, ai, at: now });
        holdUntil = Math.max(shownAt + MIN_KEEP_MS, Math.min(holdUntil, now + HURRY_MS));
        wait();
        return;
      }
      show(text, keep ? KEEP_MS : 0, band, who, ai);
    },
    clear() {
      if (timer) clearTimeout(timer);
      timer = null;
      queue.length = 0;
      holdUntil = 0;
      clearHeads();
      layer.querySelectorAll('.caption.head, .caption.band').forEach(node => node.remove());
    },
    /** 一串数的变化，从头顶往上飘。entries: [{text, up, fine}]，up 为 true 是变多了，fine 是收到了极品。 */
    float(entries) {
      const head = spot();
      if (!head || !entries.length) return;
      const at = clampTo(root, head, 40);
      entries.forEach((entry, i) => {
        const node = make(
          'float ' + (entry.up ? 'up' : 'down') + (entry.fine ? ' fine' : ''),
          entry.text,
        );
        // 从人身侧飘起，不从头顶：头顶留给说话的气泡，两层字别叠在一起（G-14 图 05、06）
        node.style.left = at.x + 40 + 'px';
        node.style.top = at.y + 10 - i * 17 + 'px';
        node.style.animationDelay = i * 110 + 'ms';
        layer.append(node);
        later(node, (entry.fine ? 2500 : 1900) + i * 110);
      });
    },
    destroy() {
      if (timer) clearTimeout(timer);
      queue.length = 0;
      clearHeads();
      layer.remove();
    },
  };
}

/**
 * 对话里那句话一个字一个字地出来；点一下就整句显示。返回“立刻写完”的函数。
 */
export function typeOut(node, perChar = 26) {
  const full = node.textContent;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || full.length < 4) return () => {};
  const typed = document.createElement('span');
  const rest = document.createElement('span');
  rest.className = 'unsaid';
  rest.textContent = full;
  node.replaceChildren(typed, rest);
  let shown = 0;
  const finish = () => {
    clearInterval(timer);
    node.textContent = full;
  };
  const timer = setInterval(() => {
    shown += 1;
    typed.textContent = full.slice(0, shown);
    rest.textContent = full.slice(shown);
    if (shown >= full.length) finish();
  }, perChar);
  return finish;
}
