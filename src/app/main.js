// 启动入口：把平台、规则（经由端口）、输入意图、世界画面、界面面板接到一起。
// 这里只管组装和跨着几块的流程：读档、自动存档、清早备份、时间流逝，以及出了岔子怎么办。
// 面板按钮能做的事分在同目录的几个文件里。
import '../panels/style.css';
import '../panels/play-hud.css';
import '../panels/settle.css';
import '../panels/book.css';
import '../panels/catalog.css';
import '../panels/diet.css';
import '../panels/fishing.css';
import '../panels/fire.css';
import '../panels/person.css';
import '../panels/wardrobe.css';
import { createGame } from '../port/game.js';
import { OldSaveError } from '../port/save.js';
import { createWebPlatform } from '../platform/web.js';
import { createIntents } from '../shell/intents.js';
import { createShellState, TOOLBAR_TOOLS } from '../shell/state.js';
import { createWorld } from '../world/index.js';
import { createPanels } from '../panels/index.js';
import { CALENDAR } from '../content/calendar.js';
import { MAPS } from '../content/maps/index.js';
import { createProblems } from './problems.js';
import { showFallback } from './fallback.js';
import { saveActions } from './saves.js';
import { encounterActions } from './encounter.js';
import { homeActions } from './home.js';
import { createNarrationVoice } from './voice.js';
import { marketActions } from './market.js';
import { decorActions } from './decor.js';
import { fieldActions } from './field.js';
import { growthActions, growthNotices } from './growth.js';
import { dietNotices } from './diet.js';
import { pulseActions, pulseNotices } from './pulse.js';
import { activityActions } from './activities.js';
import { kitchenActions } from './kitchen.js';
import { readingActions } from './reading.js';
import { travelActions } from './travel.js';
import { feastAfterFlow } from './feast-after.js';
import { playtestLog } from './playlog.js';

const platform = createWebPlatform(document.getElementById('app'));
const debug = platform.debug();

// 规则、画面、面板、计时，哪儿出错都交到这里；错得太密时弹小窗告诉玩家进度已经存好。
let shell = null;
const problems = createProblems({
  onBurst: () => shell?.set({ modal: { kind: 'trouble' } }),
});
const report = (error, where) => problems.report(error, where);
platform.onStray(report);

try {
  start();
} catch (error) {
  // 启动时就出错：给一页说明，进度不动；能导出浏览器里的原档
  report(error, 'start');
  document.getElementById('boot')?.remove();
  showFallback(document.getElementById('ui'), {
    error,
    rawSave: platform.storage.raw(),
    download: platform.files.download,
  });
}

function start() {
  const onError = (error, { command, listener }) =>
    report(error, command ? 'rules:' + command.type : 'listener:' + listener);

  // 读档失败时仅开临时体验局，暂停自动保存，绝不覆盖浏览器原档。
  let game;
  const seed = platform.seed();
  let loadProblem = '';
  let saving = true;
  let restored = false;
  let saveTimer = 0;
  try {
    const saved = platform.storage.load();
    game = createGame({ saved, seed, debug, onError });
    restored = !!saved;
  } catch (error) {
    console.warn('存档读不了，已保护原档：', error);
    loadProblem =
      error instanceof OldSaveError
        ? `${error.message}。已停止自动覆盖，可先导出浏览器原档。`
        : '原来的进度暂时读不了，已停止自动覆盖。请先导出浏览器原档留作备份。';
    saving = false;
    game = createGame({ seed, debug, onError });
  }

  const playlog = playtestLog(game);
  playlog.connect();
  const harvestArrival =
    platform.firstHarvest && !loadProblem && game.ask('almanac').today?.id === 'qiushe';
  if (platform.firstHarvest) platform.finishStart();
  playlog.start(game.ask('clock').day, harvestArrival ? { startMode: 'qiushe' } : undefined);
  const intents = createIntents({ onError: report });
  shell = createShellState({ onError: report });
  const url = document.querySelector('meta[name="voice-gateway"]')?.getAttribute('content')?.trim();
  const voice = createNarrationVoice({ game, url });
  const world = createWorld({
    voiceLine: voice.line,
    parent: document.getElementById('stage'),
    game,
    intents,
    shell,
    platform,
    report,
    map: MAPS[game.ask('hero').map],
    restored: restored && !harvestArrival,
  });

  const here = () => world.heroAt() || undefined;

  /** 发命令；被拒绝就把原因说给玩家（规则出错时，原因是端口给的一句人话）。 */
  function run(type, input) {
    const out = game.dispatch(type, input);
    if (!out.ok) shell.toast(out.reason);
    return out;
  }

  // 存档：每次世界有变化之后稍等一下再存；窗口被切走时立刻存，并记下站在哪儿。
  let warnedSave = false;
  const saveNow = () => {
    if (!saving || !game.ask('growth').origin) return;
    if (!platform.storage.save(game.save()) && !warnedSave) {
      warnedSave = true;
      shell.toast('进度暂时存不进浏览器，请在行囊里打开“进度与玩法”导出备份。');
    }
  };
  const stopSaving = () => {
    saving = false;
    // 拿着的那格吃完、卖光、送掉了：手里就空了
    const held = shell.get().held;
    if (held && !game.ask('pack').slots.some(s => s.key === held)) shell.set({ held: null });
    clearTimeout(saveTimer);
  };

  function switchSlot(mode, begin = false) {
    if (mode === platform.startMode && !begin) return;
    if (game.ask('growth').origin) saveNow();
    stopSaving();
    platform.switchStart(mode, begin);
  }
  function openHarvest() {
    if (platform.storageFor('qiushe').raw()) switchSlot('qiushe');
    else actions.origin(true);
  }

  // 面板上的按钮能做的事。按钮写 data-do="名字"，带的 data-* 会传进来。
  const deps = { game, shell, platform, run, here, world, voice, report };
  const feastAfter = feastAfterFlow(deps, intents);
  const actions = {
    ...feastAfter.actions,
    ...saveActions({
      ...deps,
      loadProblem,
      stopSaving,
      problems,
      playlog,
      openHarvest,
      switchSlot,
    }),
    ...homeActions(deps),
    ...encounterActions(deps),
    ...marketActions(deps),
    ...decorActions(deps),
    ...fieldActions(deps),
    paddyGate({ to }) {
      if (shell.get().modal?.kind !== 'paddyGate') return;
      shell.set({ modal: null });
      world.setPaddyGate(to);
    },
    paddyPound({ item }) {
      if (shell.get().modal?.kind !== 'paddyMill') return;
      shell.set({ modal: null });
      world.millRice(item);
    },
    ...growthActions({ ...deps, debug, switchSlot, loadProblem }),
    ...pulseActions(deps),
    ...activityActions(deps),
    ...kitchenActions(deps),
    ...readingActions(deps),
    ...travelActions(deps),
    reload() {
      saveNow();
      location.reload();
    },
    calm() {
      problems.calm();
      shell.set({ modal: null });
    },
  };

  createPanels({
    voiceLine: voice.line,
    voiceAlias: voice.alias,
    root: document.getElementById('ui'),
    game,
    intents,
    shell,
    platform,
    actions,
    onPlaylogPanels: playlog.panels,
    here,
    report,
    spot: who => world.headOnScreen(who),
    fieldScreen: peek => world.scene()?.fieldScreen(peek),
    skipFeast: () => world.scene()?.feast?.skip(),
  });
  document.getElementById('boot')?.remove();

  growthNotices(game, shell);
  dietNotices(game, shell);
  pulseNotices(game, shell);
  if (!game.ask('growth').origin) actions.origin(platform.startMode === 'qiushe');
  if (harvestArrival) {
    const day = game.ask('clock').day;
    shell.set({ modal: { kind: 'notes', day, notes: game.ask('notes', day), gifts: [] } });
  }
  if (loadProblem) actions.saves();

  intents.on('tool', data => {
    const id = data.id
      ? TOOLBAR_TOOLS.find(t => t.id === data.id)?.id
      : TOOLBAR_TOOLS[data.index]?.id;
    if (id && !shell.paused())
      shell.set({ tool: id, manualTool: !(shell.get().manualTool && shell.get().tool === id) });
  });
  intents.on('tool.step', data => !shell.paused() && shell.stepTool(data.by));
  // 拿起行囊里的一格：点种子袋先挑一种菜种；再点同一格是放下，空着手
  intents.on('hold', data => {
    if (shell.paused()) return;
    const slots = game.ask('pack', here()).slots;
    const slot = data.key ? slots.find(s => s.key === data.key) : slots[data.index];
    const now = shell.get();
    if (!slot || slot.key === now.held) {
      const seedHeld = now.manualTool && now.tool === 'seed' && now.held;
      return shell.set({ held: null, ...(seedHeld ? { manualTool: false } : {}) });
    }
    if (slot.slot === 'seeds') {
      shell.set({ held: null });
      return actions.seeds();
    }
    return shell.set({ held: slot.key, manualTool: false });
  });

  game.onCommit(facts => {
    // 到了新地方，让工具栏重新按面前的东西挑。
    const hero = game.ask('hero').id;
    if (
      shell.get().manualTool &&
      facts.some(f => f.type === 'person.travelled' && f.data.who === hero)
    )
      shell.set({ manualTool: false });
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 400);
    // 刚醒来：另存一份“今天清早”，玩坏了能退回来
    if (saving && facts.some(f => f.type === 'day.started')) platform.storage.saveDawn(game.save());
  });
  platform.onHide(event => {
    if (event?.type === 'pagehide' || document.visibilityState === 'hidden')
      playlog.hidden(event?.type === 'pagehide');
    intents.release();
    const at = here();
    if (at && !shell.paused()) game.dispatch('person.place', at);
    saveNow();
  });
  // 同一份进度在另一个页面里存了档：这边不再自动存，免得两边互相覆盖
  platform.onOtherTab(() => {
    if (!saving) return;
    stopSaving();
    shell.set({ modal: { kind: 'elsewhere' } });
  });

  // 时间：现实里每过一小会儿，游戏里就过十分钟。有小窗弹着、窗口不在前台时，时间不走。
  // 先约好下一帧再干活：这一帧出了错，时间照样往前走。
  let carried = 0;
  let last = performance.now();
  document.addEventListener('visibilitychange', () => {
    last = performance.now();
    if (document.visibilityState === 'visible') playlog.visible();
  });
  function tick(now) {
    requestAnimationFrame(tick);
    const seconds = Math.min(0.25, (now - last) / 1000);
    last = now;
    try {
      if (document.visibilityState !== 'visible') return;
      playlog.active(seconds);
      if (shell.paused() || game.ask('clock').stopped || feastAfter.frame(now)) return;
      carried += seconds / CALENDAR.realSecondsPerGameMinute;
      if (carried >= CALENDAR.tickMinutes) {
        carried -= CALENDAR.tickMinutes;
        game.dispatch('clock.advance', { minutes: CALENDAR.tickMinutes });
      }
    } catch (error) {
      report(error, 'time');
    }
  }
  requestAnimationFrame(tick);

  // 调试入口：网址带 ?debug 时，测试和控制台可以通过它直接操作。
  if (debug)
    window.__dao = {
      game,
      shell,
      intents,
      world,
      platform,
      problems,
      voiceRejected: voice.rejected,
      voiceStale: voice.stale,
    };
}
