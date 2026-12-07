// 拿在手里的东西画在人身上：提着鱼、端着碗、拎着篮子，下雨下雪在外头撑着伞（晴天收着拎在手上）。
// 底栏选了哪一格（shell 的 held），这里就照那一格画一个小图，跟着人走、跟着朝向换手。
// 只是画面：拿着什么、能做什么，都还是规则那边说了算（world/interactions.js 的 heldHint、heldGift）。
import * as art from '../art/index.js';
import { ITEMS } from '../content/items.js';
import { wareOf } from '../content/table.js';
import { gridToCanvas } from './textures.js';

// 手的位置：相对人脚下那一点（人物原点）。朝上时东西在身前，被身子挡住，画在人后面。
const HAND = {
  down: { x: 5, y: -9, behind: false },
  up: { x: -5, y: -9, behind: true },
  left: { x: -6, y: -9, behind: false },
  right: { x: 6, y: -9, behind: false },
};

function iconOf(id) {
  const item = ITEMS[id];
  if (item?.prize) return art.prizeIcon(item.prize);
  if (item?.fine) return art.fineItemIcon(item.fine);
  return art.itemIcon(id);
}

/** 这一格画成什么：贴图名和怎么摆。没得画（找不到图）的返回 null。 */
function lookOf(slot) {
  // 端着的海碗、浅盘，抱着的一摞脏碗盘（A-40 照实际大小画）
  if (slot.slot === 'dish')
    return { key: 'held:' + slot.ware, make: () => art.wareArt(slot.ware).grid, scale: 1 };
  // 鱼篓提出来的是最大的那条鱼，竹篮就是篮子本身
  const id =
    slot.slot === 'creel'
      ? [...slot.members].sort((a, b) => (b.sell || 0) - (a.sell || 0))[0]?.id
      : slot.slot === 'basket'
        ? 'basket'
        : slot.id;
  if (!id || !art.ITEM_ICONS.includes(ITEMS[id]?.fine || id)) return null;
  if (id === 'umbrella')
    return { key: 'held:umbrella', make: () => iconOf(id), scale: 1, over: true };
  return { key: 'held:' + id, make: () => iconOf(id), scale: 0.5 };
}

export class HeldItem {
  constructor(scene) {
    this.scene = scene;
    this.key = null;
    this.look = null;
    this.carrying = false;
    this.body = scene.add
      .image(0, 0, '__DEFAULT')
      .setOrigin(0.5, 30 / 32)
      .setVisible(false);
    this.hands = scene.add
      .image(0, 0, '__DEFAULT')
      .setOrigin(0.5, 30 / 32)
      .setVisible(false);
    this.sprite = scene.add.image(0, 0, '__DEFAULT').setOrigin(0.5, 1).setVisible(false);
    // 人物的位置和走路帧都更新后，再把器皿与手贴回同一帧。
    this.draw = () => scene.guard(() => this.frame());
    scene.events.on('postupdate', this.draw);
  }

  carry(player) {
    const scene = this.scene;
    const sprite = player.sprite;
    const pose = art.POSES[Number(sprite.frame.name) % art.POSES.length] ?? 'stand';
    const key = ['carry', player.look, player.dir, pose].join(':');
    if (!scene.textures.exists(key + ':body')) {
      const { body, hands } = art.carryFrame(player.look, player.dir, pose);
      scene.textures.addCanvas(key + ':body', gridToCanvas(body));
      scene.textures.addCanvas(key + ':hands', gridToCanvas(hands));
    }
    this.carrying = true;
    sprite.setAlpha(0);
    this.body
      .setTexture(key + ':body')
      .setPosition(sprite.x, sprite.y)
      .setDepth(player.py)
      .setVisible(true);
    this.hands
      .setTexture(key + ':hands')
      .setPosition(sprite.x, sprite.y)
      .setDepth(player.py + 0.5)
      .setVisible(player.dir !== 'up');
    const { x, y } = art.carryWareOffset(player.dir, pose, this.sprite.width);
    this.sprite
      .setScale(1)
      .setOrigin(0, 0)
      .setPosition(sprite.x - 8 + x, sprite.y - 30 + y)
      .setDepth(player.py + (player.dir === 'up' ? -0.25 : 0.25))
      .setVisible(true);
  }

  clearCarry(player) {
    if (!this.carrying) return;
    this.carrying = false;
    if (!this.scene.performer.active) player.sprite.setAlpha(1);
    this.body.setVisible(false);
    this.hands.setVisible(false);
    this.sprite.setOrigin(0.5, 1);
  }

  /** 每一帧调用：照底栏选中的那一格换图，摆到人手上。 */
  frame() {
    const { game, shell } = this.scene.deps;
    const player = this.scene.player;
    // 手上端着热菜时，双手捧着那一碗，底栏选了什么都先不画
    const t = game.ask('table');
    // 端着菜画那只碗或盘，抱着脏碗画一摞
    // 连锅端着的画那口锅：几份的大铁锅、一份的小砂锅
    const pot = t.hands.filter(d => d.whole);
    const ware = pot.length
      ? (pot.length > 1 ? 'wok' : 'claypot') + '_held'
      : t.hands.length
        ? (wareOf(t.hands[0]) || 'plate') + '_held'
        : t.ware.stack.bowl + t.ware.stack.plate > 0
          ? 'dirty_stack'
          : null;
    const held = ware ? 'hands:' + ware : shell.get().held;
    if (held !== this.key) {
      this.key = held;
      const slot = ware
        ? { slot: 'dish', ware }
        : held && game.ask('pack', this.scene.at()).slots.find(s => s.key === held);
      this.look = slot ? lookOf(slot) : null;
      if (this.look) {
        const { key, make, scale } = this.look;
        if (!this.scene.textures.exists(key))
          this.scene.textures.addCanvas(key, gridToCanvas(make()));
        this.sprite.setTexture(key).setScale(scale);
      }
    }
    const busy = this.scene.performer.active || player.pose || !player.sprite.visible;
    if (ware && this.look && !busy) return this.carry(player);
    this.clearCarry(player);
    if (!this.look || busy) return this.sprite.setVisible(false);
    const s = player.sprite;
    // 走路时手跟着一上一下
    const bob = player.moving ? Math.round(Math.sin(this.scene.time.now / 90)) : 0;
    const wet = ['snow', 'drizzle', 'rain', 'storm'].includes(this.scene.weather?.code);
    const over = this.look.over && wet && !this.scene.map.indoor;
    this.sprite.setScale(this.look.over && !over ? 0.5 : this.look.scale);
    if (over) {
      this.sprite.setPosition(s.x, s.y - 26).setDepth(player.py + 1);
    } else {
      const hand = HAND[player.dir] || HAND.down;
      this.sprite
        .setPosition(s.x + hand.x, s.y + hand.y + 4 + bob)
        .setDepth(player.py + (hand.behind ? -0.25 : 0.25));
    }
    this.sprite.setVisible(true);
  }

  /** 东西的数目变了（吃掉一个、送出去一条），下一帧重新挑图。 */
  refresh() {
    this.key = undefined;
  }

  destroy() {
    this.scene.events.off('postupdate', this.draw);
    this.clearCarry(this.scene.player);
    this.body.destroy();
    this.hands.destroy();
    this.sprite.destroy();
  }
}
