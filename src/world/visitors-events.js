// 村里看得见的流动过客和落到具体地点的随机小事。
// 过客用现有衣装发式拼出小人站在茶摊、杂货铺或渡口；小事在发生地冒出记号，走过去就能处理。
import { Walker } from './actors.js';
import { showEmote } from './emotes.js';
import { DEPTH } from './depth.js';
import { TILE, dirTo } from './logic.js';
import { createStir } from './stir.js';
import { createGroundFinds } from './ground-finds.js';
import { createPrizeTraces } from './prize-traces.js';
import { createYardFixes } from './yard-fixes.js';
import { createKeepsakes } from './keepsakes.js';
import { createChatter } from './chatter.js';
import { createSignposts } from './signposts.js';
import { HeldItem } from './held.js';
import { createCarryActors } from './carry-actors.js';
import { createTableDishes } from './table-dishes.js';
import { createStallOwners } from './stall-owners.js';
import { createFairCrowd } from './fair-crowd.js';
import { createWayfolk } from './wayfolk.js';
import { feastVisitorSpot } from './feast-view.js';
import { createFeastVisitors } from './feast-visitors.js';
import { createVisitorStroll } from './visitor-stroll.js';
import { syncDecor, syncRack, syncBuilt, syncHook } from './decor.js';

// 冒字的院里的事；aroma.served、yard.guest 的那句话在对话气泡里，只冒旁白
// 局面（scene.chosen）那句也在对话气泡里；碰上局面、盼头办成没办成、换季的年景只冒旁白
const SAY = [
  'yard.fixed',
  'yard.guest',
  'aroma.spread',
  'aroma.served',
  'aroma.returned',
  'scene.opened',
  'scene.chosen',
  'hope.done',
  'hope.failed',
  'almanac.year',
  'debt.asked',
  'debt.done',
  'debt.repaid',
  'debt.welshed',
  'gossip.heard',
  'gossip.told',
];
const IN_BUBBLE = ['aroma.served', 'yard.guest', 'scene.chosen', 'debt.done', 'gossip.told'];
// 钱和人情的事，村民头顶冒哪个记号（A-01 画的）
const DEBT_MARK = {
  'debt.asked': 'borrow',
  'debt.repaid': 'repay',
  'debt.welshed': 'shrug',
  dun: 'dun',
  lend: 'coin',
  borrow: 'coin',
  repay: 'repay',
  relieve: 'basket',
};

/** 挂在 VillageScene 上的过客与小事实体管理，不占 scene.js 行数。 */
export function createFieldExtras(scene) {
  const walkers = new Map();
  const visitFeast = createFeastVisitors(scene);

  const visibleWalkers = () => [...walkers.values()].filter(w => w.sprite.visible);
  const ground = createGroundFinds(scene);
  const stir = createStir(scene);
  const traces = createPrizeTraces(scene);
  const fixes = createYardFixes(scene);
  const keepsakes = createKeepsakes(scene);
  const carry = createCarryActors(scene);
  const chatter = createChatter(
    scene,
    () => visibleWalkers().filter(w => !visitFeast.manages(w)),
    carry,
  );
  const signs = createSignposts(scene);
  const held = new HeldItem(scene);
  const tableDishes = createTableDishes(scene);
  const crowd = createFairCrowd(scene);
  const wayfolk = createWayfolk(scene);
  const stroll = createVisitorStroll(scene, {
    walkers,
    visitFeast,
    bystanders: () => [...crowd.walkers(), ...wayfolk.walkers()],
    remove(w) {
      destroyWalker(w);
      walkers.delete(w.id);
    },
  });
  const stallOwners = createStallOwners(scene);
  let eventMark = null,
    eventRing = null,
    eventTween = null,
    wasFeastQuiet = false;
  const eventSpark = [];
  const syncEventVisibility = quiet => {
    for (const node of [eventRing, eventMark, ...eventSpark]) node?.setVisible(!quiet);
  };

  function clearEvent() {
    eventTween?.stop();
    eventTween = null;
    eventMark?.destroy();
    eventMark = null;
    eventRing?.destroy();
    eventRing = null;
    for (const t of eventSpark) {
      scene.tweens.killTweensOf(t);
      t.destroy();
    }
    eventSpark.length = 0;
  }

  function destroyWalker(w) {
    visitFeast.detach(w);
    w.emote?.destroy();
    w.badge?.destroy();
    w.sprite.destroy();
    w.shadow.destroy();
  }

  /** 按规则里的最新状态，把当前地图上的过客与小事记号摆出来。 */
  function sync() {
    stallOwners.sync();
    syncDecor(scene);
    syncRack(scene);
    syncBuilt(scene);
    syncHook(scene);
    ground.sync();
    traces.sync();
    fixes.sync();
    keepsakes.sync();
    const { game } = scene.deps;
    const mapId = scene.map.id;
    // 集日渡口立木牌的外乡钓客也照过客的样子站着（sim/plugins/fair-match.js）
    const host = game.ask('match');
    const caller = game.ask('match.visit');
    // 路过的外乡过客（sim/plugins/passers.js）也一样
    const list = [
      ...game.ask('visitors').active,
      ...(host ? [host] : []),
      ...(caller ? [caller] : []),
      ...game.ask('passers'),
    ].filter(v => v.map === mapId);
    stroll.sync(game.ask('visitors.positions'), !!scene.feast?.open());
    const keep = new Set(list.map(v => v.id));
    for (const [id, w] of walkers) {
      if (!keep.has(id) && !stroll.leaving(id)) {
        destroyWalker(w);
        walkers.delete(id);
      }
    }
    const occupied = (v, x, y) =>
      list.some(o => o.id !== v.id && !visitFeast.gone(o.id) && o.x === x && o.y === y) ||
      visibleWalkers().some(o => o.id !== v.id && o.tile.x === x && o.tile.y === y) ||
      (scene.player.tile.x === x && scene.player.tile.y === y);
    for (const v of list) {
      let w = walkers.get(v.id);
      const open = !!scene.feast?.open();
      const spot =
        open && w?.feastAnchor
          ? w.feastAnchor
          : feastVisitorSpot(scene, v, (x, y) => occupied(v, x, y));
      if (!w) {
        const create = at => {
          const actor = new Walker(scene, v.look, at.x, at.y, spot.dir);
          const badge = scene.add
            .image(Math.round(actor.px), Math.round(actor.py) - 31, 'emote:dots')
            .setOrigin(0.5, 1)
            .setDepth(DEPTH.emote)
            .setScale(0.75);
          const w = Object.assign(actor, { id: v.id, visitor: v, badge });
          walkers.set(v.id, w);
          w.badge.setVisible(!v.done);
          return w;
        };
        if (stroll.enter(v, create)) continue;
        w = create(spot);
      } else {
        w.visitor = v;
      }
      if (visitFeast.attach(w, spot)) continue;
      const movedForFeast = spot !== v;
      const reposition = open ? !w.feastAnchor && movedForFeast : !!w.feastAnchor;
      if (reposition) w.stop();
      if (reposition && (w.tile.x !== spot.x || w.tile.y !== spot.y)) {
        w.px = spot.x * TILE + 8;
        w.py = spot.y * TILE + 13;
        w.face(spot.dir);
        w.sync();
      }
      w.feastShifted = movedForFeast;
      w.feastAnchor = open ? spot : null;
      w.badge.setVisible(!v.done);
      w.badge.setPosition(Math.round(w.px), Math.round(w.py) - 31);
    }

    const ev = game.ask('events').active;
    clearEvent();
    if (ev && ev.map === mapId) {
      const px = ev.x * TILE + 8;
      const py = ev.y * TILE + 12;
      eventRing = scene.add
        .image(px, py + 1, 'shadow')
        .setOrigin(0.5, 0.5)
        .setDepth(py - 0.5);
      // 光一个「！」飘在草上看不出是什么事：地上再闪两点光，像那儿有样东西等人去看（G-14 图 07）
      for (const [dx, dy, delay] of [
        [-3, -2, 0],
        [4, 1, 700],
      ]) {
        const spark = scene.add
          .image(px + dx, py + dy, 'fx:glint')
          .setDepth(py)
          .setAlpha(0);
        scene.tweens.add({
          targets: spark,
          alpha: 1,
          duration: 520,
          delay,
          yoyo: true,
          repeat: -1,
          repeatDelay: 500,
        });
        eventSpark.push(spark);
      }
      eventMark = scene.add
        .image(px, py - 14, 'emote:exclaim')
        .setOrigin(0.5, 1)
        .setDepth(DEPTH.emote);
      eventTween = scene.tweens.add({
        targets: eventMark,
        y: py - 18,
        duration: 620,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
      wasFeastQuiet = !!scene.feast?.quiet?.();
      if (wasFeastQuiet) syncEventVisibility(true);
    }
  }

  const interactive = w => w.sprite.visible && !stroll.leaving(w.id) && visitFeast.interactive(w);
  const visitorAt = (x, y) =>
    visibleWalkers().find(w => interactive(w) && w.tile.x === x && w.tile.y === y) ?? null;
  const visitorNearPixel = (x, y) =>
    visibleWalkers().find(
      w => interactive(w) && Math.abs(w.px - x) < 9 && y < w.py + 3 && y > w.py - 28,
    ) ?? null;

  /** 这一格有没有待处理的小事。 */
  function eventAt(x, y) {
    const ev = scene.deps.game.ask('events').active;
    return ev && ev.map === scene.map.id && ev.x === x && ev.y === y ? ev : null;
  }

  /** 点在像素 (wx, wy) 上是不是点中了世界里的小事记号。 */
  function eventNearPixel(wx, wy) {
    const ev = scene.deps.game.ask('events').active;
    if (!ev || ev.map !== scene.map.id) return null;
    const px = ev.x * TILE + 8;
    const py = ev.y * TILE + 12;
    return Math.abs(px - wx) < 12 && wy < py + 8 && wy > py - 30 ? ev : null;
  }

  /** 走到过客跟前：转过身来，打开底部对话条。 */
  function interactVisitor(actor) {
    const { shell, platform } = scene.deps;
    if (!actor.sprite.active || !interactive(actor)) return;
    actor.stop();
    actor.feastWait = 2.8;
    actor.face(dirTo(actor.tile, scene.player.tile));
    scene.player.face(dirTo(scene.player.tile, actor.tile));
    platform.audio.play('talk');
    shell.set({
      modal: {
        kind: 'visitor',
        id: actor.id,
        line: actor.visitor.greeting,
        anchor: scene.headOnScreen(actor),
      },
    });
  }

  /** 走到小事跟前：面向该处，打开底部对话条做选择。 */
  function interactEvent(ev) {
    const { shell, platform } = scene.deps;
    if (ev.x !== scene.player.tile.x || ev.y !== scene.player.tile.y) {
      scene.player.face(dirTo(scene.player.tile, ev));
    }
    platform.audio.play('talk');
    shell.set({ modal: { kind: 'event' } });
  }

  /** 规则结算后把结果在世界里演出来：做动作、冒表情，状态与得失交给头顶飘字。 */
  function nearestVillager(sc) {
    const p = sc.player;
    const near = sc.villagers.filter(v => v.present && Math.hypot(v.px - p.px, v.py - p.py) < 96);
    return near.toSorted(
      (a, b) => Math.hypot(a.px - p.px, a.py - p.py) - Math.hypot(b.px - p.px, b.py - p.py),
    )[0];
  }

  function onFacts(facts) {
    ground.onFacts(facts);
    if (facts.length) held.refresh();
    const { platform } = scene.deps;
    let needSync = false;
    for (const f of facts) {
      const d = f.data;
      if (f.type === 'achievement.earned' && d.tier !== 'first') {
        // 攒着、大成：头上冒颗星；大成时跟前的乡邻也转过头来（G-31）
        showEmote(scene, scene.player, 'star');
        const near = d.tier === 'grand' && nearestVillager(scene);
        if (near) showEmote(scene, near, 'exclaim');
        needSync = true; // 对口的摆件当场摆进院子
      } else if (f.type === 'pulse.resolved') {
        needSync = true;
        scene.player.setPose('raise');
        // guard 当场就跑传进去的函数，所以要包在回调里面，到点才收手
        scene.time.delayedCall(260, () => scene.guard(() => scene.player.setPose(null)));
        showEmote(scene, scene.player, d.success ? 'star' : 'sweat');
        platform.audio.play(d.success ? 'harvest' : 'talk');
      } else if (f.type === 'visitor.talked' || f.type === 'visitor.fulfilled') {
        needSync = true;
        const w = walkers.get(d.id);
        if (w) showEmote(scene, w, f.type === 'visitor.fulfilled' ? 'coin' : 'tea');
        platform.audio.play(f.type === 'visitor.fulfilled' ? 'harvest' : 'talk');
      } else if (f.type.startsWith('match.') && f.type !== 'match.cast') {
        // 比鱼：气泡里是钓客的话，旁白和围观的人说的一句一句冒在画面上
        needSync = true;
        for (const note of d.notes || []) scene.deps.shell.toast(note, true);
        const w = walkers.get('match.' + d.host);
        if (w && d.result) showEmote(scene, w, d.result === 'lose' ? 'coin' : 'sweat');
        platform.audio.play(d.result === 'win' ? 'harvest' : 'talk');
      } else if (SAY.includes(f.type)) {
        // 院里的事（修院子、进院的客人、满院飘香）：旁白、门口的人说的一句一句冒在画面下方
        needSync = true;
        if (!IN_BUBBLE.includes(f.type) && d.line) scene.deps.shell.toast(d.line, true);
        for (const note of d.notes || []) scene.deps.shell.toast(note, true);
        const mark = DEBT_MARK[f.type] || (f.type === 'debt.done' ? DEBT_MARK[d.kind] : null);
        const who = scene.villagers?.find(v => v.id === (d.who || d.to));
        if (who?.sprite?.visible && (mark || f.type.startsWith('gossip.')))
          showEmote(scene, who, mark || 'whisper');
      } else if (f.type === 'match.visited' || f.type === 'crowd.gathered') {
        // 钓客上门、围过来看热闹：话冒在画面下方
        needSync = true;
        if (f.type === 'crowd.gathered') scene.deps.shell.toast(d.line, true);
        for (const note of d.notes || []) scene.deps.shell.toast(note, true);
        const w = walkers.get('visit.' + d.host);
        if (w) showEmote(scene, w, 'tea');
      } else if (f.type === 'passer.picked') {
        // 过客：气泡里是他的话，旁白、村民插的话一句一句冒在画面上
        needSync = true;
        const w = walkers.get(d.id);
        // 秋社过客用道谢和吃饭演出收尾，避免旧旁白抢在接碗前说他已经吃完。
        if (!(w && d.end && visitFeast.manages(w))) {
          for (const note of d.notes || []) scene.deps.shell.toast(note, true);
          if (w && d.end)
            showEmote(scene, w, d.end === 'ok' ? 'heart' : d.end === 'bad' ? 'sweat' : 'tea');
        }
        platform.audio.play(d.end === 'ok' ? 'harvest' : 'talk');
      } else if (
        'day.started action.performed meal.cooked tea.done market.bought time.passed match.cast prize.used gift.given decor.changed display.changed'
          .split(' ')
          .includes(f.type)
      ) {
        needSync = true;
      }
    }
    if (needSync) sync();
  }

  /** 每一帧：有动静的地方晃一晃，地上的野货闪一闪、踩上去就捡。 */
  function frame(delta) {
    const quiet = !!scene.feast?.quiet?.();
    if (quiet !== wasFeastQuiet) syncEventVisibility((wasFeastQuiet = quiet));
    stir.frame(delta);
    ground.frame(delta);
    visitFeast.frame(delta);
    stroll.frame(delta);
    chatter.frame(delta);
    crowd.frame(delta);
    wayfolk.frame(delta);
    stallOwners.frame(delta);
    signs.frame();
    tableDishes.frame();
  }

  function destroy() {
    stroll.destroy();
    ground.destroy();
    crowd.destroy();
    wayfolk.destroy();
    stallOwners.destroy();
    fixes.destroy();
    keepsakes.destroy();
    signs.destroy();
    held.destroy();
    carry.destroy();
    chatter.destroy();
    clearEvent();
    for (const w of walkers.values()) destroyWalker(w);
    walkers.clear();
  }

  return {
    sync,
    allWalkers: () => [...visibleWalkers(), ...stallOwners.walkers()],
    stallOwners,
    visitorAt,
    visitorNearPixel,
    eventAt,
    eventNearPixel,
    interactVisitor,
    interactEvent,
    onFacts,
    frame,
    destroy,
  };
}
