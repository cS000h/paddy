// 界面面板：日期、身体、工具栏、提示、手记、各种小窗、触屏的摇杆圈和那枚“做”的印、冒出来的字。
// 面板不改世界：要做事就发意图或调用 actions（由 app 提供），要显示就问端口。
// 这个文件只管接线；常驻的几块在 hud.js，手记在 journal.js，小窗在 modals.js，
// 摇杆圈在 stick.js，冒出来的字在 captions.js，得了成就、新衣时落下的纸条在 award.js。
import { seedBar } from './field.js';
import './seed-bar.css';
import { renderFeastTag } from './feast-tag.js';
import { animateFishing } from './fishing.js';
import { animateToss } from './toss.js';
import { animateFire } from './fire.js';
import { showWeChatHint } from './notices.js';
import { modalView, brokenSheet, closesOnBackdrop, placementOf } from './modals.js';
import { HUD_HTML, renderHud, syncToolbar, syncStamp } from './hud.js';
import { feastBar, feastStamp } from './feast-bar.js';
import { harvestStepView, journalView, nextStepView } from './journal.js';
import { STAGE_TEXT } from '../content/feast-stage.js';
import { feastAllows, feastUi } from '../content/feast-flow.js';
import { PEOPLE } from '../content/people.js';
import { CHRONICLE_PAGE, createChronicle } from './chronicle.js';
import { offlineVoiceLine } from '../shell/voice.js';
import './chronicle.css';
import './field.css';
import './feast-stage.css';
import { bindStick } from './stick.js';
import { createCaptions, typeOut } from './captions.js';
import { createAwards, slipOf } from './award.js';
import { esc } from './html.js';
import { ITEMS } from '../content/items.js';

// 不必飘出来的流水：干活花的体力（印上和提示条上已经写了）、在行囊和橱柜之间挪东西。
const MOVES = new Set(['装进行囊', '从行囊里拿出来']);
const worthSaying = e => {
  if (e.k === 'energy') return e.d > 0;
  if (e.k.startsWith('item:') || e.k.startsWith('pack:'))
    return e.d > 0 && !!e.why && !MOVES.has(e.why);
  return true;
};

/**
 * @param {object} deps 面板依赖
 * @param {HTMLElement} deps.root 面板挂载的根节点
 * @param {object} deps.game 端口
 * @param {object} deps.intents 输入意图
 * @param {object} deps.shell 外壳状态
 * @param {object} deps.platform 平台
 * @param {object} deps.actions 按钮名字 → 做什么（app 提供）
 * @param {() => object|undefined} deps.here 操控的人此刻站在哪一格
 * @param {(who?: string) => ({x: number, y: number}|null)} [deps.spot] 人物头顶的画面位置
 * @param {(error: unknown, where: string) => void} [deps.report] 面板里出错交给谁（默认抛出）
 * @param {(visible: Array<string | undefined>) => void} [deps.onPlaylogPanels]
 *   向试玩记录报告当前打开的面板；列表里的 undefined 表示没有面板。
 * @param {typeof offlineVoiceLine} [deps.voiceLine] 读取风闻、村志、品鉴等口吻文字。
 * @param {(name: string) => string | undefined} [deps.voiceAlias] 读取谱外菜已有的别名。
 * @param {() => void} [deps.skipFeast] 略过正在播放的宴席演出。
 */
export function createPanels({
  root,
  game,
  intents,
  shell,
  platform,
  actions,
  onPlaylogPanels = () => {},
  here,
  voiceLine = offlineVoiceLine,
  voiceAlias = () => undefined,
  spot = () => null,
  skipFeast = () => {},
  report = error => {
    throw error;
  },
}) {
  root.innerHTML = `${HUD_HTML}
    <aside class="card journal" data-id="journal" hidden></aside>
    <div class="hint" data-id="hint" hidden></div>
    <div class="feast-tag" data-id="feastTag" hidden></div>
    <div class="seed-bar" data-id="seedBar" hidden></div>
    <div class="feast-bar" data-id="feastPick" hidden></div>
    <button type="button" class="feast-skip" data-id="feastSkip" data-do="feastSkip"
      aria-keyshortcuts="Escape" hidden>${STAGE_TEXT.skip}</button>
    <div class="stick" data-id="stick" hidden><i></i></div>
    <button class="do" data-id="do" hidden></button>
    <div class="modal" data-id="modal" hidden></div>`;
  const nodes = /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll('[data-id]'));
  const el = Object.fromEntries([...nodes].map(node => [node.dataset.id, node]));
  const veil = document.getElementById('veil');
  const speakerName = id => PEOPLE[id]?.name ?? game.ask('passers').find(p => p.id === id)?.name;
  const captions = createCaptions(root, spot, speakerName);
  const awards = createAwards(root, slip => slip.sound && platform.audio.play(slip.sound));
  const small = profile => profile.narrow || profile.compact;
  const touch = () => platform.device.profile().touch;
  let journalOpen = shell.get().journal;
  let journalTab = 'goals';
  let chronicleShown = CHRONICLE_PAGE;
  const chronicle = createChronicle(game, voiceLine);
  let seenLedger = game.ask('ledger').at(-1)?.seq || 0;
  let seed = shell.get().seed;
  let shownModal = null; // 画在纸上的是哪一个小窗（同一个就不重画，免得滚动位置跳回顶上）
  let shownPhase = null; // 小窗内容也可能按阶段表变（比如席间小结的“起身”），阶段变了要重画
  let finishTyping = () => {};
  let nextTimer = 0;

  /** 字变了才换，不变就不碰 DOM。 */
  const fill = (node, html) => {
    if (node.innerHTML !== html) node.innerHTML = html;
  };

  // 常驻的几块，加上手记（开着时）或左上角的“下一步”（合着时）。
  function renderAll(opened = false) {
    root.classList.toggle('touch', touch());
    renderHud(el, { game, shell });
    if (journalOpen) {
      const book = journalTab === 'chronicle' ? chronicle(chronicleShown, opened) : '';
      fill(el.journal, journalView(game, touch(), journalTab, book));
    }
    el.journal.classList.toggle('chronicle-open', journalOpen && journalTab === 'chronicle');
    el.journal.hidden = !journalOpen;
    const next = journalOpen ? '' : harvestStepView(game, touch()) || nextStepView(game, touch());
    el.next.hidden = !next;
    fill(el.next, next);
  }

  // “下一步”：刚换了目标时连怎么做一起说，过一会儿收成一行；点一下再展开。
  // 矮屏（横着的手机）上只有三百来像素高，换了目标也只亮一行，不自己展开，免得跟头顶的气泡打架（G-14 第 5 条）。
  // 只有头一个目标例外：新手还不知道怎么动手，手机上也展开一次。
  let nudgeDue = false; // 有说明等着展开
  let nudging = false; // 正自动展开着
  const firstGoal = () => !game.ask('guide').some(g => g.done);
  function nudgeNext() {
    nudgeDue = true;
    flushNudge();
  }
  // 小窗开着时表停着、人也动不了，说明等关了再展开；展开着又来了小窗，关掉以后重新算。
  function flushNudge() {
    if (shell.get().modal) {
      if (nudging) nudgeDue = true;
      return;
    }
    if (!nudgeDue) return;
    nudgeDue = false;
    if (!small(platform.device.profile()) || firstGoal()) {
      openNext();
      nudging = true;
    }
  }
  function openNext() {
    el.next.classList.add('open');
    clearTimeout(nextTimer);
    nextTimer = setTimeout(() => {
      el.next.classList.remove('open');
      nudging = false;
    }, 9000);
  }

  // 流水：上一条命令之后新记的几笔，从人头顶飘起来，一两秒就散。
  function renderFeed() {
    const fresh = game.ask('ledger', seenLedger);
    if (!fresh.length) return;
    seenLedger = fresh.at(-1).seq;
    const said = fresh.filter(worthSaying).slice(-3);
    captions.float(
      said.map(e => ({
        text: e.text,
        up: e.d > 0 || e.k.startsWith('buff:'),
        fine: e.d > 0 && !!ITEMS[e.k.split(':')[1]]?.fine,
      })),
    );
  }

  function renderModal(state, force = false) {
    const modal = state.modal;
    root.classList.toggle('modal-open', !!modal);
    root.dataset.place = modal ? placementOf(modal) : '';
    const morning = modal?.kind === 'notes';
    if (root.dataset.morning !== String(morning)) {
      root.dataset.morning = String(morning);
      for (const node of root.children)
        if (node !== el.modal && node instanceof HTMLElement) node.inert = morning;
    }
    el.modal.hidden = !modal;
    if (!modal) {
      shownModal = null;
      shownPhase = null;
      finishTyping();
      return void (el.modal.innerHTML = '');
    }
    if (modal === shownModal && state.feastPhase === shownPhase && !force) return;
    const sameKind = shownModal?.kind === modal.kind;
    const sameLine = sameKind && shownModal?.line === modal.line;
    shownModal = modal;
    shownPhase = state.feastPhase;
    // 落脚单只有上半张纸滚动，挑性子重绘时不能把玩家送回页首。
    const origin = modal.kind === 'origin';
    const scrollArea = origin ? '.settle-body' : '.sheet';
    const scroller = el.modal.querySelector(scrollArea);
    const rosterTop = el.modal.querySelector('.folio-ledger nav')?.scrollTop || 0;
    const keep = force || (sameKind && origin) ? scroller?.scrollTop : 0;
    try {
      el.modal.className = 'modal ' + placementOf(modal);
      el.modal.innerHTML = modalView(modal, game, here(), voiceLine, voiceAlias, state.feastPhase);
      // 同一张纸上换衣、翻页或买东西时，保留纸的位置，只在打开时演入场。
      const sheet = /** @type {HTMLElement} */ (el.modal.firstElementChild);
      if (sameKind) sheet.style.animation = 'none';
    } catch (error) {
      el.modal.innerHTML = brokenSheet();
      report(error, 'panels:' + modal.kind);
      return;
    }
    const roster = el.modal.querySelector('.folio-ledger nav');
    if (roster) roster.scrollTop = rosterTop;
    if (keep) el.modal.querySelector(scrollArea).scrollTop = keep;
    // 说话的那一句一个字一个字地出来；同一句重画时不再重来
    const say = el.modal.querySelector('.say');
    finishTyping();
    finishTyping = say && !sameLine ? typeOut(say) : () => {};
  }

  function renderShell(state) {
    veil.style.opacity = state.veil;
    const phase = state.feastPhase;
    const showStage = feastUi(phase, 'stage');
    const showSkip = feastAllows(phase, 'skip');
    const showPick = feastUi(phase, 'picker') && !!state.feastPick;
    el.seedBar.hidden = !state.seedBar || !!state.modal || showStage || showPick;
    if (!el.seedBar.hidden) fill(el.seedBar, seedBar(game, here()));
    root.classList.toggle('feast-stage', showStage);
    el.feastSkip.hidden = !showSkip;
    if (state.journal !== journalOpen) {
      journalOpen = state.journal;
      if (journalOpen) chronicleShown = CHRONICLE_PAGE;
      renderAll(journalOpen);
    }
    const panel =
      state.modal?.kind === 'book' && state.modal.tab === 'persona' ? 'person' : state.modal?.kind;
    onPlaylogPanels(
      journalOpen ? (journalTab === 'chronicle' ? ['journal', 'chronicle'] : ['journal']) : [panel],
    );
    const drawer = journalOpen && (touch() || small(platform.device.profile()));
    root.classList.toggle('drawer-open', drawer);
    el.toolbar.inert = !!state.modal || drawer;
    el.stick.hidden = el.do.hidden = !touch() || !!state.modal || drawer;
    el.feastPick.hidden = !showPick || !!state.modal || drawer;
    if (!el.feastPick.hidden) fill(el.feastPick, feastBar(state.feastPick, touch(), phase));
    renderFeastTag(el.feastTag, root, el.feastPick.hidden ? null : state.feastPick, phase);
    el.hint.hidden = showPick || !state.hint || !!state.modal || touch();
    if (state.hint) {
      el.hint.className = 'hint' + (state.hint.ok ? '' : ' no');
      const html = esc(state.hint.text) + (state.hint.ok ? '<kbd>空格</kbd>' : '');
      fill(el.hint, html);
    }
    syncStamp(el.do, showPick ? feastStamp : state.hint);
    syncToolbar(el, state);
    renderModal(state);
    if (state.modal?.kind === 'notes' && !el.modal.contains(document.activeElement))
      /** @type {HTMLElement} */ (el.modal.querySelector('.main'))?.focus();
  }
  let lastToast = null;
  function renderToast(state) {
    if (!state.toast) {
      if (lastToast) {
        lastToast = null;
        captions.clear();
      }
      return;
    }
    if (state.toast === lastToast) return;
    lastToast = state.toast;
    const { text, keep, band, who, ai } = state.toast;
    captions.say(text, keep, band, who, ai);
    // 行囊满了：底下那排格子闪一下，看得出是哪儿满了
    if (/行囊满/.test(state.toast.text)) {
      el.slots.classList.remove('full');
      void el.slots.offsetWidth;
      el.slots.classList.add('full');
    }
  }

  // 按钮要做的事出错（包括 async 的），交给 report，不让它变成页面上没人接的错
  function run(fn, what) {
    try {
      const out = fn();
      if (out && typeof out.catch === 'function')
        out.catch(error => report(error, 'action:' + what));
    } catch (error) {
      report(error, 'action:' + what);
    }
  }

  // 只和这块屏幕有关的几件事，面板自己办：开合手记、声音、全屏、菜单、看身上的数
  const LOCAL = {
    journalTab({ tab }) {
      if (tab !== journalTab) chronicleShown = CHRONICLE_PAGE;
      journalTab = tab;
      renderShell(shell.get());
      renderAll(true);
      el.journal.querySelector('section').scrollTop = 0;
      const button = /** @type {HTMLElement} */ (el.journal.querySelector(`[data-tab="${tab}"]`));
      button?.focus();
    },
    chronicleMore() {
      const previous = el.journal.querySelectorAll('.chronicle-row').length;
      chronicleShown += CHRONICLE_PAGE;
      renderAll();
      const rows = /** @type {NodeListOf<HTMLElement>} */ (
        el.journal.querySelectorAll('.chronicle-row')
      );
      rows[previous]?.focus();
    },
    journal() {
      if (shell.get().modal?.kind === 'menu') shell.set({ modal: null });
      shell.set({ journal: !shell.get().journal });
    },
    mute() {
      platform.audio.setMuted(!platform.audio.muted());
      LOCAL.menu();
    },
    async fullscreen() {
      shell.set({ modal: null });
      await platform.fullscreen.toggle();
    },
    menu() {
      const fs = platform.fullscreen;
      shell.set({
        modal: {
          kind: 'menu',
          muted: platform.audio.muted(),
          fullscreen: fs.available() ? fs.active() : null,
        },
      });
    },
    dismiss: () => shell.set({ modal: null }),
    close: () => shell.set({ modal: null }),
    feastSkip: () => feastAllows(shell.get().feastPhase, 'skip') && skipFeast(),
    book: () => intents.emit('book'),
    feastCancel: () => intents.emit('cancel'),
    feastConfirm: () => intents.emit('act'),
    next: openNext,
    vital({ vital }) {
      const node = el[vital];
      if (node) shell.toast(node.getAttribute('title'));
    },
  };
  // 点击：按钮上写着 data-do（做什么）、data-tool（选哪件农具）或 data-slot（拿起行囊里哪一格）
  root.addEventListener('click', event => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest('button');
    if (!button || button.disabled) {
      // 点在对话框里（不是按钮）：那句话还在一个字一个字地出，就让它一下子出完
      if (event.target.closest('.sheet.dialogue')) finishTyping();
      return;
    }
    platform.audio.unlock();
    if (button.dataset.tool === 'seed') return run(actions.seeds, 'seeds');
    if (button.dataset.tool) return intents.emit('tool', { id: button.dataset.tool });
    if (button.dataset.slot) return intents.emit('hold', { key: button.dataset.slot });
    const what = button.dataset.do;
    if (LOCAL[what]) return run(() => LOCAL[what](button.dataset), what);
    if (what && actions[what]) return run(() => actions[what](button.dataset), what);
    return undefined;
  });
  // 点小窗外面的空白处也能关掉（手机上长的小窗不用滚到底找按钮）；开局的选择除外。
  el.modal.addEventListener('click', event => {
    const modal = shell.get().modal;
    if (event.target === el.modal && modal && closesOnBackdrop(modal)) shell.set({ modal: null });
  });
  let stampPointer = null;
  el.do.addEventListener('pointerdown', event => {
    // 摇杆上已经有一根手指时，按印章的那根仍然算数。
    if (stampPointer !== null || event.button !== 0) return;
    stampPointer = event.pointerId;
    el.do.setPointerCapture(event.pointerId);
    intents.emit('act', { phase: 'down' });
  });
  // “做”按下时册页就开了，不让同一指抬起时补发的点击落到新出现的遮罩上。
  el.do.addEventListener(
    'touchstart',
    event => {
      if (shell.get().modal?.kind === 'fieldSheet') event.preventDefault();
    },
    { passive: false },
  );
  const releaseStamp = event => {
    if (event.pointerId !== stampPointer) return;
    stampPointer = null;
    intents.emit('act', { phase: 'up' });
  };
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
    el.do.addEventListener(type, releaseStamp);
  el.do.addEventListener('click', event => {
    if (!event.detail) intents.emit('act');
  });

  // 有小窗的时候：确认键按主按钮，取消键关掉
  const offAct = intents.on('act', ({ phase }) => {
    if (phase === 'up') return;
    if (shell.get().modal) {
      const main = /** @type {HTMLButtonElement} */ (el.modal.querySelector('button.main'));
      (main || el.modal.querySelector('button'))?.click();
    }
  });
  const offCancel = intents.on('cancel', () => {
    if (feastAllows(shell.get().feastPhase, 'skip')) return run(LOCAL.feastSkip, 'feastSkip');
    const modal = shell.get().modal;
    if (modal && closesOnBackdrop(modal)) shell.set({ modal: null });
    else if (shell.get().seedBar) shell.set({ seedBar: false });
    else if (!modal && journalOpen) LOCAL.journal();
  });
  let lastNext = '';

  const offs = [
    animateFishing(root, shell, actions, platform),
    animateToss(root, shell, actions),
    animateFire(root, shell, actions, game, platform),
    offAct,
    offCancel,
    bindStick(el.stick, intents),
    // 世界变了：重画常驻的面板、飘出新的流水；开着的小窗也跟着重画（里面的数可能变了）
    game.onCommit(facts => {
      for (const f of facts) {
        const slip = slipOf(f, game);
        if (slip) awards.show(slip);
      }
      renderAll();
      renderFeed();
      const goal = el.next.querySelector('[data-step]')?.getAttribute('data-step');
      if (goal && goal !== lastNext) nudgeNext();
      lastNext = goal;
      if (shell.get().modal) renderModal(shell.get(), true);
      else if (shell.get().seedBar) renderShell(shell.get());
    }),
    shell.subscribe(state => {
      // 换了菜种，工具栏上那一格的图和数也要换
      if (state.seed !== seed) {
        seed = state.seed;
        renderAll();
      }
      renderShell(state);
      renderToast(state);
      flushNudge();
    }),
    platform.device.onChange(profile => {
      if (small(profile) && journalOpen) shell.set({ journal: false });
      // 键鼠和触屏说“怎么做”的话不一样，手记和“下一步”跟着重写
      renderAll();
      renderShell(shell.get());
    }),
  ];
  showWeChatHint(root, platform, run);
  renderAll();
  renderShell(shell.get());
  lastNext = el.next.querySelector('[data-step]')?.getAttribute('data-step');
  if (lastNext) nudgeNext();
  return {
    refresh: renderAll,
    destroy() {
      offs.forEach(off => off());
      shell.set({ journal: false });
      awards.stop();
      captions.destroy();
      root.innerHTML = '';
    },
  };
}
