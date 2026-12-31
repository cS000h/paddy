import { BANQUET, BANQUET_AFTER } from './banquet.js';
import { BANQUET_STAGE } from './feast-stage.js';

// 秋社长桌只该有一个地方说了算。各文件按 phase 查这一张表，别在自己那里另算一套。
// phase 是玩家此刻能看到的状态：closed=没摆席/收了桌，before=入席前，
// pick=落座挑菜，film=开席放映，meal=席间小结卡片，after=饭后闲聊，
// leave=申时后散席（桌子还摆着，到戌时才收）。
export const FEAST_PHASES = Object.freeze({
  closed: Object.freeze({
    label: '未开席',
    open: false,
    enter: '不是秋社、还没到午时、戌时收桌，或这顿已经收走。',
    inputs: Object.freeze([]),
    leaving: Object.freeze([]),
    timeout: null,
    away: '没有宴席，玩家照常走动。',
    ui: Object.freeze({
      picker: false,
      stage: false,
      skip: false,
      resultCard: false,
      afterDialog: false,
      linger: false,
      chatter: false,
      hush: false,
    }),
  }),
  before: Object.freeze({
    label: '入席前',
    open: true,
    enter: '长桌摆开（banquet.open）且这顿还没有结果，也不在挑菜、放映或小结里。',
    inputs: Object.freeze(['use', 'move']),
    leaving: Object.freeze([
      { on: 'use', to: 'pick' },
      { on: 'banquet.close', to: 'closed' },
    ]),
    timeout: Object.freeze({
      clock: BANQUET.close,
      to: 'closed',
      note: '戌时收桌；没吃完的席到点也收。',
    }),
    away: '玩家可以走开，长桌还在；回来再点桌或按做。',
    ui: Object.freeze({
      picker: false,
      stage: false,
      skip: false,
      resultCard: false,
      afterDialog: false,
      linger: false,
      chatter: false,
      hush: false,
    }),
  }),
  pick: Object.freeze({
    label: '落座挑菜',
    open: true,
    enter: '入席前点桌或按做，在桌边坐下并打开挑菜。',
    inputs: Object.freeze(['pick', 'confirm', 'cancel']),
    leaving: Object.freeze([
      { on: 'confirm', to: 'film' },
      { on: 'cancel', to: 'before' },
      { on: 'banquet.close', to: 'closed' },
    ]),
    timeout: Object.freeze({
      clock: BANQUET.close,
      to: 'closed',
      note: '戌时收桌，挑菜的也停下来。',
    }),
    away: '已经坐下，挑菜时不能走开；起身就回入席前。',
    ui: Object.freeze({
      picker: true,
      stage: false,
      skip: false,
      resultCard: false,
      afterDialog: false,
      linger: false,
      chatter: false,
      hush: true,
    }),
  }),
  film: Object.freeze({
    label: '开席放映',
    open: true,
    enter: '挑菜时按“动筷”，规则发出 feast.sat 后开始放映。',
    inputs: Object.freeze(['skip', 'nudge']),
    leaving: Object.freeze([
      { on: 'film.finish', to: 'meal' },
      { on: 'banquet.close', to: 'closed' },
    ]),
    timeout: Object.freeze({
      wait: BANQUET_STAGE.heroWait,
      on: 'nudge',
      to: 'film',
      note: '轮到主角夹菜时最多等 6 秒，没人动就替他放过，继续放映。',
    }),
    away: '玩家留在席上，不能走动；跳过放映就直接收尾。',
    ui: Object.freeze({
      picker: false,
      stage: true,
      skip: true,
      resultCard: false,
      afterDialog: false,
      linger: false,
      chatter: false,
      hush: true,
    }),
  }),
  meal: Object.freeze({
    label: '席间',
    open: true,
    enter: '放映（或跳过）结束，弹出席间小结卡片。',
    inputs: Object.freeze(['close']),
    leaving: Object.freeze([{ on: 'close', to: 'after' }]),
    timeout: null,
    away: '小结卡片占着画面，世界和时钟都停着；收起卡片后进入饭后。',
    ui: Object.freeze({
      picker: false,
      stage: false,
      skip: false,
      resultCard: true,
      afterDialog: false,
      linger: false,
      chatter: true,
      hush: false,
    }),
  }),
  after: Object.freeze({
    label: '饭后闲聊',
    open: true,
    enter: '收起小结卡片，这顿已有结果，且还没到申时。',
    inputs: Object.freeze(['use', 'linger', 'move']),
    leaving: Object.freeze([
      { on: 'leaveAt', to: 'leave' },
      { on: 'banquet.close', to: 'closed' },
    ]),
    timeout: Object.freeze({
      clock: BANQUET_AFTER.leaveAt,
      to: 'leave',
      note: '到申时（15:00）陆续散席，长桌还摆到戌时。',
    }),
    away: '玩家可以走开，饭后闲聊继续；点桌看饭后，选“坐着听到散席”让时间走到申时。',
    ui: Object.freeze({
      picker: false,
      stage: false,
      skip: false,
      resultCard: false,
      afterDialog: true,
      linger: true,
      chatter: true,
      hush: false,
    }),
  }),
  leave: Object.freeze({
    label: '散席',
    open: true,
    enter: '饭后且时钟到申时（BANQUET_AFTER.leaveAt），长桌还没收。',
    inputs: Object.freeze(['use', 'move']),
    leaving: Object.freeze([{ on: 'banquet.close', to: 'closed' }]),
    timeout: Object.freeze({
      clock: BANQUET.close,
      to: 'closed',
      note: '戌时收桌。',
    }),
    away: '玩家可以走开；点桌只能看饭后，不能一直坐着听到散席。',
    ui: Object.freeze({
      picker: false,
      stage: false,
      skip: false,
      resultCard: false,
      afterDialog: true,
      linger: false,
      chatter: true,
      hush: false,
    }),
  }),
});

export const FEAST_PHASE_ORDER = Object.freeze([
  'closed',
  'before',
  'pick',
  'film',
  'meal',
  'after',
  'leave',
]);

// 按画面上的实际状态归相。调用方只管把手上有没有挑菜、放映、结果和弹窗报进来，
// 不在外面另写一串 if 判断现在演到哪一步。
/**
 * @param {{open?: boolean, picker?: boolean, staging?: boolean, result?: unknown, modal?: string|null, minute?: number}} [state]
 */
export function feastPhase({ open, picker, staging, result, modal, minute } = {}) {
  if (!open) return 'closed';
  if (picker) return 'pick';
  if (staging) return 'film';
  if (result) {
    if (modal === 'feastResult') return 'meal';
    if ((minute ?? 0) >= BANQUET_AFTER.leaveAt) return 'leave';
    return 'after';
  }
  return 'before';
}

export function feastAllows(phase, input) {
  return !!FEAST_PHASES[phase]?.inputs.includes(input);
}

export function feastUi(phase, key) {
  return FEAST_PHASES[phase]?.ui[key] === true;
}

export function feastNext(phase, trigger) {
  return FEAST_PHASES[phase]?.leaving.find(item => item.on === trigger)?.to ?? null;
}

export function feastOpen(phase) {
  return FEAST_PHASES[phase]?.open === true;
}
