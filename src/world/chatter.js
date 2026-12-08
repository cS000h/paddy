// 村里的人碰在一处说两句：乡邻和乡邻、乡邻和站着的外乡过客。你在附近才听得见，话从画面下方冒出来，
// 说话的人转过身、头顶冒个记号。只是画面上的热闹，规则不知道（话在 content/barks.js）。
import { showEmote } from './emotes.js';
import { dirTo } from './logic.js';
import { PEOPLE } from '../content/people.js';
import { captionDuration } from '../shell/words.js';
import { dateOf } from '../content/calendar.js';
import { FEASTS } from '../content/almanac.js';
import { BANTER_ROUNDS } from '../content/banter.js';
import { walking } from './carry-actors.js';
import { banterLine, greetLine, keyHash, lineText } from './banter.js';
import {
  CHAT_RULES as R,
  OPEN,
  REPLY,
  PAIRS,
  TO_STRANGER,
  STRANGER_REPLY,
  GOSSIP,
} from '../content/barks.js';

const pick = list => list[Math.floor(Math.random() * list.length)];
/** @param {number[]} range */
const rand = ([a, b]) => a + Math.random() * (b - a);
const apart = (a, b) => Math.max(Math.abs(a.tile.x - b.tile.x), Math.abs(a.tile.y - b.tile.y));
const fillT = (s, t) => s.replace('{t}', t);
const lineBy = (name, text) => `${name}：“${text}”`;
const isIdle = v => v.present && !v.commuting && !v.path.length;

const feastMemories = new WeakMap();
function memoryOf(game) {
  if (!feastMemories.has(game))
    feastMemories.set(game, { day: 0, pairs: new Map(), greeted: new Set() });
  return feastMemories.get(game);
}

/**
 * @param {import("./scene.js").VillageScene} scene 村庄场景
 * @param {() => object[]} strangers 这张图上站着的过客小人（有 visitor.title、visitor.name）
 * @param {ReturnType<typeof import("./carry-actors.js").createCarryActors>} carry 乡邻带菜的状态
 */
export function createChatter(scene, strangers, carry) {
  const { game, shell } = scene.deps;
  const memory = memoryOf(game);
  let festive, day, roadAt;
  function sync() {
    day = game.ask('clock').day;
    const { season, dayOfSeason } = dateOf(day);
    const festival = FEASTS.qiushe;
    festive = season === festival.season && [festival.day - 1, festival.day].includes(dayOfSeason);
    if (memory.day !== day) {
      memory.day = day;
      memory.pairs.clear();
      memory.greeted.clear();
    }
  }
  sync();
  const off = game.onCommit(sync);
  let wait = rand(R.every) / 2; // 刚到一张图，早一点听见有人说话
  const lastPair = new Map(); // 'a|b' → 说过的时刻（秒）
  let clock = 0;
  let reply = null;

  // 站在原地、没在赶路的乡邻
  const idle = v => isIdle(v) && v !== scene.approaching && !scene.feast?.seated(v);

  function say(actor, text, emote) {
    showEmote(scene, actor, emote);
    shell.toast(text);
  }

  function face(a, b, hold) {
    if (a.turnTo) {
      a.turnTo(b);
      a.work.wait = Math.max(a.work.wait || 0, hold);
    } else {
      a.feastWait = Math.max(a.feastWait || 0, hold);
      a.face(dirTo(a.tile, b.tile));
    }
  }

  /** 挑一对能说上话的：先找乡邻和乡邻，再找乡邻和过客；都在你听得见的地方，最近没说过。 */
  function choose() {
    const me = scene.player;
    const fresh = (a, b) => clock - (lastPair.get(a.id + '|' + b.id) ?? -1e9) > R.rest;
    const people = scene.villagers.filter(v => idle(v) && apart(v, me) <= R.hear);
    const pairs = [];
    for (const a of people)
      for (const b of people)
        if (a !== b && apart(a, b) <= R.near && fresh(a, b)) pairs.push([a, b]);
    for (const b of strangers())
      if (!b.path.length && b !== scene.approaching && apart(b, me) <= R.hear)
        for (const a of people) if (apart(a, b) <= R.near && fresh(a, b)) pairs.push([a, b]);
    return pairs.length ? pick(pairs) : null;
  }

  /** 两句话：先说的一句、接的一句（说话人的名字由 say 加）。 */
  function lines(a, b) {
    if (b.visitor) {
      const t = b.visitor.title || b.visitor.name;
      return [fillT(pick(TO_STRANGER[a.id]), t), pick(STRANGER_REPLY), b.visitor.name];
    }
    const known = PAIRS[a.id + '.' + b.id];
    if (known && Math.random() < 0.6) return [...pick(known), PEOPLE[b.id].name];
    const guest = strangers()[0];
    if (guest && Math.random() < 0.4) {
      const t = guest.visitor.title || guest.visitor.name;
      return [fillT(pick(GOSSIP.open), t), pick(GOSSIP.reply), PEOPLE[b.id].name];
    }
    return [pick(OPEN[a.id]), pick(REPLY[b.id]), PEOPLE[b.id].name];
  }

  const pairKey = (a, b) => [a.id, b.id].sort().join('|');
  const time = () => scene.game.loop.now / 1000;
  const audible = v => v.sprite?.active && v.sprite.visible && apart(v, scene.player) <= R.hear;
  const enRoute = v => walking(v) && !scene.feast?.seated(v);

  function roadPair() {
    const walkers = scene.villagers.filter(v => enRoute(v) && audible(v));
    for (const [i, a] of walkers.entries()) {
      const b = walkers.slice(i + 1).find(v => {
        const prev = memory.pairs.get(pairKey(a, v));
        return apart(a, v) <= 2 && time() - (prev?.at ?? -Infinity) >= R.rest;
      });
      if (b) return [a, b];
    }
    return null;
  }

  function feastLines(a, b) {
    const pair = pairKey(a, b);
    const turn = memory.pairs.get(pair)?.turn ?? 0;
    const n = BANTER_ROUNDS[turn];
    memory.pairs.set(pair, { turn: (turn + 1) % BANTER_ROUNDS.length, at: time() });
    if (keyHash(pair + ':' + day + ':' + n + ':topic') % 10 >= 7) return null;
    const firstDish = carry.dish(a.id);
    const secondDish = carry.dish(b.id);
    const topics = ['prep', 'rice', 'fresh'];
    if (firstDish && secondDish) topics.push('dish');
    const topic = topics[keyHash(pair + ':' + day + ':' + n + ':kind') % topics.length];
    const input = { day, a: a.id, b: b.id, n, topic };
    return [
      lineText(scene, banterLine({ ...input, dish: firstDish })),
      lineText(scene, banterLine({ ...input, answer: true, dish: secondDish })),
    ];
  }

  function greetRoad() {
    if (clock < (roadAt ?? 0)) return;
    const actor = scene.villagers.find(
      v =>
        !memory.greeted.has(v.id) && enRoute(v) && carry.carrying(v) && apart(v, scene.player) <= 3,
    );
    if (!actor) return;
    memory.greeted.add(actor.id);
    roadAt = clock + 1.8;
    const item = greetLine(day, actor.id, 'road', carry.dish(actor.id));
    shell.toast(lineText(scene, item), false, false, actor.id);
  }

  /** @param {Array<{id: string, visitor?: {title?: string, name: string}}>} pair */
  function talk([a, b], onRoad = false) {
    lastPair.set(a.id + '|' + b.id, clock);
    lastPair.set(b.id + '|' + a.id, clock);
    const official = festive && !b.visitor ? feastLines(a, b) : null;
    if (onRoad || official) {
      const [first, second] = official ?? lines(a, b);
      if (!onRoad) {
        face(a, b, R.reply);
        face(b, a, R.reply);
      }
      shell.toast(first, false, false, a.id);
      reply = { a, b, text: second, at: clock + (onRoad ? 0.75 : R.reply), onRoad, named: true };
      return;
    }
    const [first, second, bName] = lines(a, b);
    const opening = lineBy(PEOPLE[a.id].name, first);
    const answering = lineBy(bName, second);
    // 没有头顶位置时短句也走底栏，按底栏时长留足读字的时间。
    const openingSec = Math.max(R.reply, captionDuration(opening) / 1000);
    const totalSec = openingSec + captionDuration(answering) / 1000;
    face(a, b, totalSec);
    face(b, a, totalSec);
    say(a, opening, 'note');
    reply = { a, b, text: answering, at: clock + openingSec };
  }

  function advanceReply() {
    const { a, b, text, at, onRoad, named } = reply;
    const available = onRoad ? enRoute(a) && enRoute(b) : idle(a) && (b.visitor || idle(b));
    if (!audible(a) || !audible(b) || !available) {
      reply = null;
      return;
    }
    if (clock < at) return;
    reply = null;
    if (named) {
      shell.toast(text, false, false, b.id);
      if (onRoad) roadAt = clock + captionDuration(text, true) / 1000;
    } else say(b, text, b.visitor ? 'dots' : 'note');
  }

  return {
    destroy: off,
    frame(delta) {
      const dt = delta / 1000;
      clock += dt;
      if (scene.map.indoor || scene.busy || scene.deps.shell.paused() || scene.feast?.quiet?.()) {
        reply = null;
        return;
      }
      if (reply) {
        advanceReply();
        return;
      }
      if (festive) {
        const road = roadPair();
        if (road) {
          talk(road, true);
          return;
        }
        greetRoad();
      }
      wait -= dt;
      if (wait > 0) return;
      wait = rand(R.every);
      const pair = choose();
      if (pair) talk(pair);
    },
  };
}
