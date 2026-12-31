/**
 * What some monsters do past their blows (backlog N59; docs/design/monsters.md, More monsters): each has one thing of its own, and a way to
 * meet it.
 *
 * - **Wendigo:** calls from the dark in the voice of someone known; the sight of it, close, shakes the arm.
 * - **Banshee:** wails; those who do not stand it lose their strength for a while.
 * - **Leshen:** bids roots take hold of one's legs (cut free the sooner with a blade), and calls the wolves about, or a pair of its own.
 * - **Owlbear:** hugs, and holds while it squeezes. **Griffon, treant:** a heavy blow bowls one over.
 * - **Bog hag:** hexes, and throws mud in the eyes.
 * - **Cockatrice:** its touch stiffens; **basilisk:** its gaze does (eyes kept low, in a defensive stance, or the dark, are the answer).
 *   The stiffness is the body's own paralysis, and passes.
 * - **Slime:** eats what is worn where it strikes, and the blade that cuts it; cut, it parts in two.
 * - **Bugbear:** strikes first from hiding. **Treant and leshen:** come for one who fells a tree in their hearing.
 */
import type { Mod } from '../../actors/checks';
import { Magic, Skills, Traits } from '../../actors/components';
import { Health } from '../../actors/health';
import { Inventory } from '../../actors/items/inventory';
import { type Item, itemName } from '../../actors/items/item';
import type { NaturalBlow } from '../../rules/beasts';
import type { WoundKind } from '../../actors/health';
import { armourOn, wearDown } from '../../rules/combat';
import type { Animal } from '../../world/fauna';
import { chebXY } from '../../util';
import type { PlaySession } from '../session';

/** How often each may use its power (s), and how near it must be (tiles). */
const EVERY: Record<string, [number, number]> = { banshee: [30, 12], leshen: [25, 10], bog_hag: [16, 9], basilisk: [6, 7] };
/** A share of the body's stiffening at a touch, and at a look; and how much of a thing the slime eats. */
const TOUCH = 0.17, GAZE = 0.2, EATEN_WORN = 9, EATEN_BLADE = 6;
const VOICE_EVERY_S = 900, VOICE_R = 40, HEARS_AXE = 25;

export class MonsterPowers {
  /** What weighs on the wanderer now, and until when. */
  private weighs = new Map<string, { until: number; value: number }>();
  /** When each last used its power; those that have done a thing they do but once. */
  private last = new Map<string, number>();
  private once = new Set<string>();

  constructor(private readonly s: PlaySession) {}

  /** What dread and hexes take from the wanderer's blows and guard. */
  mods(): Mod[] {
    const t = this.s.game.time, out: Mod[] = [];
    for (const [why, w] of this.weighs) if (w.until > t) out.push({ why, value: w.value });
    return out;
  }

  /** What makes one beast's blow the harder to turn: the first, from hiding. */
  against(a: Animal): Mod[] {
    return a.s.id === 'bugbear' && a.fight && !a.fight.hits ? [{ why: 'out of nowhere', value: -30 }] : [];
  }

  private lay(why: string, seconds: number, value: number): void {
    this.weighs.set(why, { until: this.s.game.time + seconds, value });
  }

  /** Whether the wanderer keeps their nerve (their will, and a ward on the mind). */
  private stands(hard: number): boolean {
    const p = this.s.player, will = p?.get(Traits)?.get('willpower') ?? 10;
    if (p?.get(Magic)?.has('mindward', this.s.game.time)) return true;
    return this.s.game.dice.random() < Math.max(0.05, Math.min(0.95, 0.5 + (will - 10) * 0.05 - hard));
  }

  /** Whether the wanderer is quick enough on their feet (their agility, and what they know of dodging). */
  private nimble(): boolean {
    const p = this.s.player, agility = p?.get(Traits)?.get('agility') ?? 10;
    return this.s.game.dice.random() < Math.max(0.1, Math.min(0.9, 0.35 + (agility - 10) * 0.05 + (p?.get(Skills)?.effective('dodge') ?? 0) / 200));
  }

  private stiffen(share: number, how: string): void {
    const h = this.s.health(), g = this.s.game;
    if (!h || h.dead || h.poison('paralysing', share) <= 0) return;
    const now = h.d.cond.paralysis ?? 0;
    g.say(`${how} ${now > 0.75 ? 'You can hardly move: your limbs are all but stone.' : now > 0.45 ? 'Your limbs drag, grey and heavy.' : 'A numb stiffness spreads through you, like cold clay.'}`, undefined, 'hurt');
  }

  /** Each turn: those fighting the wanderer near by use what they have. */
  run(): void {
    const s = this.s, g = s.game;
    if (s.state.mode !== 'local' || s.state.dead || g.z !== s.fauna.lv) return;
    for (const a of [...s.fauna.all()]) {
      if (!a.s.monster || a.health?.dead || a.servant) continue;
      const d = chebXY(a.x, a.y, g.px, g.py);
      if (a.s.id === 'wendigo') this.wendigo(a, d);
      const e = EVERY[a.s.id];
      if (!e || !a.fight || a.fight.foe || d > e[1] || a.health?.senseless()) continue;
      const was = this.last.get(a.id) ?? a.fight.since - e[0] * 0.7;
      if (g.time - was < e[0]) continue;
      this.last.set(a.id, g.time);
      if (a.s.id === 'banshee') this.wail(a, d);
      else if (a.s.id === 'leshen') this.woods(a, d);
      else if (a.s.id === 'bog_hag') this.hag(a);
      else this.gaze(a);
    }
    if (this.last.size > 200) this.last.clear();
  }

  private wendigo(a: Animal, d: number): void {
    const g = this.s.game;
    if (a.fight && !a.fight.foe && d <= 8 && g.isVisible(a.x, a.y) && !this.once.has(a.id)) {
      this.once.add(a.id);
      if (this.stands(0.15)) g.say('It is a dead thing\'s face, and hungry. You make yourself look at it.');
      else {
        this.lay('dread', 90, -12);
        g.say('It turns its lipless face to you, and every part of you wants to run. Your hands shake.', undefined, 'hurt');
      }
    }
    if (a.fight || a.state === 'sleep' || d > VOICE_R || d < 6 || g.isVisible(a.x, a.y) || g.time - (this.last.get(a.id) ?? -Infinity) < VOICE_EVERY_S) return;
    this.last.set(a.id, g.time);
    const known = this.s.company.list[0]?.p.given;
    const way = Math.abs(a.x - g.px) > Math.abs(a.y - g.py) ? (a.x > g.px ? 'east' : 'west') : a.y > g.py ? 'south' : 'north';
    g.say(known ? `From the dark to the ${way} ${known}'s voice calls your name. But ${known} is not over there.` : `From the dark to the ${way} someone calls your name, in a voice you know from long ago.`);
  }

  private wail(a: Animal, d: number): void {
    const g = this.s.game;
    g.effect({ kind: 'float', x: a.x, y: a.y, text: 'Wails', color: 0xb8d0e0 });
    if (this.stands(d <= 4 ? 0.25 : 0.1)) {
      this.lay('the wail', 15, -5);
      g.say('The banshee wails. It goes through you like a wire, but you keep your feet.');
      return;
    }
    this.lay('the wail', 60, -18);
    g.time += 2;
    g.say('The banshee opens her mouth and wails. The strength runs out of your arms, and for a moment you know nothing but grief.', undefined, 'hurt');
  }

  private woods(a: Animal, d: number): void {
    const s = this.s, g = s.game, p = s.player;
    if (!this.once.has(a.id)) {
      this.once.add(a.id);
      this.wolves(a);
      return;
    }
    if (!p || d < 2 || s.footholds.holding() || g.z !== null) return;
    if (this.nimble()) return g.say('The ground heaves, and roots snatch at your feet; you leap clear of them.');
    s.footholds.seize('roots', a.id);
    g.say('Roots burst from the ground and wind about your legs. You are held fast.', undefined, 'hurt');
  }

  /** A leshen's call: the wolves about come, or a pair that were not there before. */
  private wolves(a: Animal): void {
    const s = this.s, g = s.game;
    const near = [...s.fauna.all()].filter((x) => x.s.id === 'wolf' && !x.health?.dead && !x.servant && !x.own && chebXY(x.x, x.y, a.x, a.y) <= 45);
    if (!near.length) {
      const spots: { x: number; y: number; z: number | null }[] = [];
      for (let t = 0; t < 80 && spots.length < 2; t++) {
        const w = g.dice.random() * Math.PI * 2, r = 12 + g.dice.random() * 8, x = Math.round(a.x + Math.cos(w) * r), y = Math.round(a.y + Math.sin(w) * r);
        if (g.map.loaded(x, y) && g.map.passableAt(x, y, g.z) && !g.isVisible(x, y) && !spots.some((q) => q.x === x && q.y === y)) spots.push({ x, y, z: g.z });
      }
      const id = `call:${a.id}`;
      if (spots.length) s.fauna.pin({ id, species: 'wolf', members: spots, home: { x: a.x, y: a.y, r: 20 }, water: null }, g);
      near.push(...[...s.fauna.all()].filter((x) => x.g.id === id));
    }
    for (const w of near) if (!w.fight) s.fauna.fights.startFight(w, 'kill', g);
    g.say(near.length ? 'The leshen lifts its skull and calls, and the wolves of the wood answer.' : 'The leshen lifts its skull and calls. Nothing answers.', undefined, near.length ? 'hurt' : undefined);
  }

  private hag(a: Animal): void {
    const g = this.s.game, m = this.s.magic.magic();
    if (g.dice.random() < 0.45 && m && !m.has('blinded', g.time)) {
      if (this.nimble()) return g.say('The hag flings a handful of black mud at your eyes; you turn your face in time.');
      m.add({ kind: 'blinded', until: g.time + 9, power: 2, spell: 'The mud in your eyes', props: [], since: g.time });
      return g.say('The hag flings a handful of black mud, and it takes you full in the eyes. You cannot see!', undefined, 'hurt');
    }
    if (this.stands(0.1)) return g.say(`The ${a.s.name} spits a curse at you. It slides off.`);
    this.lay('a hex', 75, -12);
    g.say(`The ${a.s.name} crooks a finger and says your name wrong. Your feet and your hands forget each other.`, undefined, 'hurt');
  }

  private gaze(a: Animal): void {
    const s = this.s, g = s.game;
    if (!g.isVisible(a.x, a.y) || s.player?.get(Magic)?.has('blinded', g.time)) return;
    const low = s.state.fight.stance === 'defensive';
    // Eyes on its feet, or little light to see it by.
    const met = 0.75 - (low ? 0.5 : 0) - (s.skyNow.light < 0.3 && !s.heldLight() ? 0.35 : 0);
    if (g.dice.random() >= met) {
      if (low && !this.once.has(a.id)) {
        this.once.add(a.id);
        g.say('You keep your eyes on its feet, and off its face.');
      }
      return;
    }
    this.stiffen(GAZE, 'The basilisk\'s pale eyes open, and you look into them.');
  }

  /** A blow of one has wounded the wanderer (on a part of the body). */
  landed(a: Animal, blow: NaturalBlow, part: string): void {
    const s = this.s, g = s.game, p = s.player, h = p?.get(Health);
    if (!p || !h || h.dead) return;
    switch (a.s.id) {
      case 'cockatrice': return this.stiffen(TOUCH, 'Where it struck you, the skin goes grey.');
      case 'owlbear':
        if (blow.name !== 'hug' || s.footholds.holding()) return;
        s.footholds.seize('hug', a.id);
        return g.say('It has you in its arms, and does not let go.', undefined, 'hurt');
      case 'griffon': case 'treant':
        if (blow.name !== 'stoop' && blow.name !== 'bough') return;
        if (this.nimble()) return;
        g.time += 2.5;
        return g.say('The weight of it bowls you over, and you scramble up again.', undefined, 'hurt');
      case 'slime': {
        const region = h.partOf(part)?.region, worn = armourOn(p.get(Inventory), region).items;
        for (const it of worn) wearDown(it, EATEN_WORN);
        if (worn[0]) g.say(`The slime hisses on your ${itemName(worn[0])}, and eats into it.`, undefined, 'hurt');
      }
    }
  }

  /** The wanderer has wounded one, with a weapon in hand or without. */
  struck(a: Animal, weapon: Item | null | undefined, kind: WoundKind, baned: boolean): void {
    const s = this.s, g = s.game;
    if (a.s.id !== 'slime') return;
    if (weapon && !baned) {
      wearDown(weapon, EATEN_BLADE);
      if (!this.once.has(`wear:${a.id}`)) g.say(`Your ${itemName(weapon)} comes away smoking.`);
      this.once.add(`wear:${a.id}`);
    }
    // Cut, it parts in two: once, and not its halves.
    if (kind !== 'cut' || baned || a.health?.dead || a.id.startsWith('split:') || this.once.has(a.id)) return;
    const at = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].map(([x, y]) => ({ x: a.x + x, y: a.y + y, z: g.z }))
      .find((q) => (q.x !== g.px || q.y !== g.py) && g.map.passableAt(q.x, q.y, g.z) && !s.fauna.at(q.x, q.y) && !s.people.at(q.x, q.y, g.z));
    if (!at) return;
    this.once.add(a.id);
    const id = `split:${a.id}`;
    s.fauna.pin({ id, species: 'slime', members: [at], home: { x: at.x, y: at.y, r: 6 }, water: null }, g);
    const half = s.fauna.at(at.x, at.y);
    if (!half) return;
    s.fauna.fights.startFight(half, 'kill', g);
    g.say('The cut runs right through it, and there are two of them.', undefined, 'hurt');
  }

  /** A tree felled at a tile: the wood's own hear the axe. */
  felled(x: number, y: number): void {
    const s = this.s, g = s.game;
    for (const a of [...s.fauna.all()]) {
      if ((a.s.id !== 'treant' && a.s.id !== 'leshen') || a.fight || a.health?.dead || a.servant || a.own || chebXY(a.x, a.y, x, y) > HEARS_AXE) continue;
      if (a.state === 'sleep') a.state = 'idle';
      s.fauna.fights.startFight(a, 'kill', g);
      g.say(a.s.id === 'treant' ? 'Close by, one of the trees turns round. It has seen what you did.' : 'Something in the wood has heard your axe.', undefined, 'hurt');
    }
  }
}
