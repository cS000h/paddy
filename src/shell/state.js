// 外壳自己的状态：手里拿着哪件工具、行囊里哪一格、有没有弹着对话框、提示条写什么、天色是什么颜色。
// 这些不是游戏世界的一部分（不进存档），但世界画面和界面面板都要用，所以放在两边都够得着的地方。
import { TOOLS } from '../content/items.js';
import { notifyAll } from './notify.js';

// 采收由地块自动决定，手动切换和底栏只用其余三件。
export const TOOLBAR_TOOLS = Object.freeze(TOOLS.filter(t => t.id !== 'hand'));

/**
 * @param {object} [options]
 * @param {(error: unknown, where: string) => void} [options.onError]
 *   某个订阅者出错时调用；别的订阅者照常收到。没给就在通知完之后抛出来。
 */
export function createShellState({ onError = null } = {}) {
  let state = Object.freeze({
    seed: null,
    seedBar: false,
    facingFarmable: false, // 光标吸到身边的地也算
    tool: TOOLBAR_TOOLS[0].id, // 当前工具
    manualTool: false,
    held: null, // 拿在手里的是行囊里哪一格（pack 查询里 slots 的 key），null 是空着手
    servings: null, // 灶台上一锅拨几份，记着上回选的；null 是照下锅几样定
    journal: false, // 手记是否打开，不进存档
    modal: null, // 弹着的东西：null，或 {kind: 'talk' | 'sleep' | 'sign' | 'notes', …}
    peek: null, // 看地小卡跟着地块和站位走，不影响暂停
    hint: null, // 面前这一格能做什么：{text, ok}
    feastPick: null, // 还没确认的宴席选择，不进存档
    feastStage: false, // 开席放映期间隐藏事件线索提示
    toast: null, // 一句短提示：{text, id, keep}；keep 是要紧的话，说着时别的话排队
    veil: 0, // 0–1，过夜时盖住世界的那层纸
  });
  const listeners = new Set();
  let toastId = 0;

  const api = {
    get: () => state,
    /** 改一部分状态；没有变化就不通知。 */
    set(patch) {
      const next = { ...state, ...patch };
      if (next.modal) {
        next.peek = null;
        next.journal = false;
      }
      if (Object.keys(next).every(k => next[k] === state[k])) return;
      state = Object.freeze(next);
      notifyAll(listeners, [state], onError, 'shell');
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    /** 有弹框时世界暂停：不走路、不过时间。 */
    paused: () => state.modal !== null,
    /** 冒一句话；keep 为真是要紧的（头一回找到、升了本事、头一回出极品），band 为真时强制作底栏字幕。 */
    toast(text, keep = false, band = false, who = null, ai = false) {
      api.set({
        toast: {
          text,
          id: ++toastId,
          keep: !!keep,
          band: !!band,
          ...(who ? { who } : {}),
          ...(ai ? { ai } : {}),
        },
      });
    },
    /** 换到工具栏上的前一件或后一件。 */
    stepTool(by) {
      const tools = TOOLBAR_TOOLS;
      const index = tools.findIndex(t => t.id === state.tool);
      api.set({ tool: tools[(index + by + tools.length) % tools.length].id, manualTool: true });
    },
  };
  return Object.freeze(api);
}
