/**
 * Beasts that fight (docs/design/fieldcraft.md, stage 3; monsters.md): when one stands its ground or
 * is cornered, a fight begun and broken off, a lair's leash, a threat, a predator's hunt, and its
 * blows and choices once fighting. Split from the animals' days (world/fauna.ts, `Fauna`), which
 * calls these (architecture review, 18 December 2026).
 */
import { type Facing } from '@worldforge/core/local/tiles';
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { morale } from '../rules/combat';
import { fightOf } from '../rules/beasts';
import { an, cheb } from '../util';
import type { Animal, BeastFightState, Fauna, FaunaView, FolkNear, Presence } from './fauna';

/** At most this many steps an animal takes per action (a long wait is acted in part). */
export const MAX_STEPS = 60;
/** Tiles past its lair's bounds a beast that keeps to its lair will follow (a horror of the deep: U5). */
export const LAIR_LEASH = 20;
/** Tiles past its lair's bounds a beast that keeps to its lair notices the wanderer and comes at them. */
export const LAIR_ROUSE = 3;
/** Hours a predator goes between meals before it hunts again; steps it chases before giving up. */
export const MEAL_H = 8, CHASE = 25;
/** The eight ways about a tile. */
export const DIRS8: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]];
/** The way faced, moving by a step. */
export const facingOf = (dx: number, dy: number): Facing => (Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'e' : 'w') : dy < 0 ? 'n' : 's');

/**
 * How soon a beast frightened or set to fight acts (from play, 18 December 2026): at once, whatever
 * it was about (a hare at rest, its next move two minutes off, sat out blow after blow), so that it
 * bolts as the blow lands; no sooner than a second ago (no running for time past). STARTLE_S is the
 * reaction's delay after now.
 */
export const STARTLE_S = 0;
export const startled = (nextAt: number, now: number): number => Math.min(Math.max(nextAt, now - 1), now + STARTLE_S);

export class BeastFights {
  constructor(private readonly f: Fauna) {}

  /** Hemmed in: fewer than two ways open to it that lead away from the wanderer. */
  cornered(a: Animal, g: FaunaView): boolean {
    let ways = 0;
    const d0 = Math.hypot(a.x - g.px, a.y - g.py);
    for (const [dx, dy] of DIRS8) {
      const x = a.x + dx, y = a.y + dy;
      if (this.f.free(x, y, g, a) && this.f.canStand(a, x, y, g) && Math.hypot(x - g.px, y - g.py) > d0) ways++;
    }
    return ways < 2;
  }

  /** A fight begun: with the wanderer, or with a person (`foe`, their id: Stage J6). */
  startFight(a: Animal, intent: BeastFightState['intent'], g: FaunaView, foe?: string): void {
    this.f.healthOf(a, g.time);
    a.fight = { intent, since: g.time, hits: 0, stance: intent === 'kill' ? 'aggressive' : intent === 'defend' ? 'defensive' : 'balanced', ...(foe ? { foe } : {}) };
    a.state = 'attack';
    a.to = null;
    a.nextAt = startled(a.nextAt, g.time);
  }

  /**
   * Whether a spot is beyond what a beast that keeps to its lair (a horror of the deep: U5) will
   * leave it for: so far from its lair's middle it turns back.
   */
  strayed(a: Animal, x: number, y: number, reach = LAIR_LEASH): boolean {
    const h = a.g.home;
    return !!a.s.lair && Math.hypot(x - h.x, y - h.y) > h.r + reach;
  }

  /** Ends a fight: broken off and run, backed off, or turned home; `from`: the person it fought (Stage J6), not the wanderer. */
  endFight(a: Animal, g: FaunaView, broke: boolean, home = false, from?: FolkNear): void {
    a.fight = null;
    const at = from ?? { x: g.px, y: g.py }, whom = from ? from.name : 'you';
    const seen = g.isVisible(a.x, a.y);
    if (home) {
      // Lured too far from its lair: it turns back to it, and lets the wanderer be.
      a.state = 'walk';
      a.to = { x: a.g.home.x, y: a.g.home.y, z: this.f.lv };
      if (a === a.g.members[0]) a.g.members[0].to = a.to;
      if (seen) this.f.onSee(`The ${a.s.name} stops, and turns back into the dark toward its lair.`);
      return;
    }
    if (broke) {
      this.f.frighten(a.g, { x: at.x, y: at.y, z: this.f.lv }, g);
      if (seen) this.f.onSee(`The ${a.s.name} breaks off and runs${(a.health?.bleeding() ?? 0) > 40 ? ', bleeding' : ''}${(a.health?.capacities().moving ?? 1) < 0.7 ? ', limping' : ''}.`);
    } else {
      a.state = 'idle';
      a.g.fearUntil = g.time + 20;
      a.g.fearFrom = { x: at.x, y: at.y, z: this.f.lv };
      if (seen) this.f.onSee(`The ${a.s.name} backs away from ${whom}.`);
    }
  }

  /** A bold beast threatens the wanderer: a growl, a short charge, then it backs off. */
  threaten(a: Animal, g: FaunaView): void {
    a.threatAt = g.time;
    a.state = 'threaten';
    for (let i = 0; i < 2; i++) this.f.step(a, { x: g.px, y: g.py, z: this.f.lv }, g);
    this.f.noise(a, 'shout', 65, `${a.s.call ?? `${an(a.s.name)}`}, close and angry`);
    if (g.isVisible(a.x, a.y)) {
      const words: Record<string, string> = {
        predator: `The ${a.s.name} bares its teeth and lunges at you, then springs back.`,
        omnivore: `The ${a.s.name} snorts and charges, then wheels away.`, grazer: `The ${a.s.name} lowers its head and stamps at you.`,
      };
      this.f.onSee(a.s.plan === 'serpent' ? `The ${a.s.name} rears and hisses at you.` : a.s.plan === 'bird' ? `The ${a.s.name} hisses and flaps at you.` : words[a.s.diet] ?? `The ${a.s.name} threatens you.`);
    }
    // Back off a little after the bluff.
    for (let i = 0; i < 3; i++) this.f.step(a, { x: g.px, y: g.py, z: this.f.lv }, g, true);
    a.nextAt = g.time + 10;
  }

  /**
   * A predator hunts: it picks the nearest prey it can see (of the sizes it takes), stalks it, chases
   * it when close, catches it when beside it, and gives up when it has run its chase out. Returns
   * whether it moved.
   */
  hunt(a: Animal, g: FaunaView): boolean {
    let q = a.quarry;
    if (!q || !q.g.members.includes(q)) {
      q = null;
      let bd = Infinity;
      for (const h of this.f.herds.values()) {
        if (h === a.g || !a.s.prey!.includes(h.s.size) || h.s.diet === 'predator' && h.s.size !== 'tiny') continue;
        for (const m of h.members) {
          const d = Math.hypot(m.x - a.x, m.y - a.y);
          if (d < bd && d <= a.s.sight && m.alt === 0) {
            bd = d;
            q = m;
          }
        }
      }
      a.quarry = q;
      a.chase = CHASE;
      if (!q) return false;
    }
    const d = cheb(a, q.x, q.y);
    if (d <= 1) {
      // Caught.
      this.f.remove(q);
      a.quarry = null;
      a.ate = g.time;
      a.state = 'eat';
      a.nextAt += 60;
      if (g.isVisible(a.x, a.y)) this.f.onSee(`The ${a.s.name} catches ${q.s.size === 'tiny' ? 'a' : 'a'} ${q.s.name}.`);
      return true;
    }
    // The prey sees it coming when it is near.
    if (d <= Math.min(q.s.flee, q.s.sight) * 0.7 && q.g.fearUntil <= g.time) this.f.frighten(q.g, { x: a.x, y: a.y, z: this.f.lv }, g);
    a.state = d <= 5 ? 'chase' : 'stalk';
    const ok = this.f.step(a, { x: q.x, y: q.y, z: this.f.lv }, g);
    a.nextAt += a.state === 'chase' ? a.s.step / 2 : a.s.step * 1.5;
    if (a.state === 'chase' && --a.chase <= 0) {
      a.quarry = null;
      a.ate = g.time - (MEAL_H - 2) * 3600;
      a.state = 'idle';
    }
    if (ok) this.f.tracked(a, g);
    return ok;
  }

  /**
   * A beast in a fight with the wanderer: it breaks off when its courage runs out (or, driving off,
   * once it has made its point), closes in, and strikes when beside them, at most twice for each of
   * the wanderer's actions (once, for the lesser monsters and small beasts).
   */
  fightAct(a: Animal, g: FaunaView, who: Presence): boolean {
    const f = a.fight!, body = this.f.healthOf(a, g.time), fight = fightOf(a.s);
    // Set on a person (Stage J6): after them; gone or dead, a hunter that killed feeds by the body.
    const at = f.foe ? this.f.folkAt(f.foe) : null, p = at === 'dead' ? null : at;
    if (f.foe && !p) {
      // Another at hand who is hostile: at them (game/combat/threats.ts).
      if (this.f.onNextFoe(a)) return true;
      const fed = at === 'dead' && f.intent === 'kill' && a.s.diet === 'predator' && !body.senseless();
      a.fight = null;
      if (fed) {
        a.state = 'eat';
        a.ate = g.time;
        a.nextAt = g.time + 60;
        if (g.isVisible(a.x, a.y)) this.f.onSee(`The ${a.s.name} stands over its kill, and feeds.`);
      } else a.state = 'idle';
      return true;
    }
    const tx = p ? p.x : g.px, ty = p ? p.y : g.py, helpless = p ? p.helpless : who.helpless;
    let moved = false;
    for (let n = 0; n < MAX_STEPS && a.nextAt <= g.time; n++) {
      const d = cheb(a, tx, ty);
      const broke = morale(body) < fight.breaks;
      // (A beast that only means to drive the wanderer off, and is no hunter, breaks off once it has landed a blow: from play, 4 December 2026.)
      const enough = fight.blows.some((b) => b.venom) || a.s.diet !== 'predator' ? 1 : 2;
      const done = f.intent !== 'kill' && (f.hits >= enough || (d > 4 && g.time - f.since > 20) || helpless);
      // One that keeps to its lair goes no farther from it than so far, and turns back.
      if (!broke && !body.senseless() && (this.strayed(a, a.x, a.y) || this.strayed(a, tx, ty))) {
        this.endFight(a, g, false, true, p ?? undefined);
        return true;
      }
      if (broke || done || (!p && g.z !== this.f.lv) || d > 25 || body.senseless()) {
        this.endFight(a, g, broke || body.senseless(), false, p ?? undefined);
        return true;
      }
      a.state = 'attack';
      if (d <= 1 && a.alt === 0) {
        // (The lesser monsters, and small beasts, strike once for each of the wanderer's actions, the
        // rest at most twice: from play, 9 December 2026, when a pair of kobolds outfought a spearman.)
        const used = this.f.blows.get(a) ?? 0;
        if (used >= ((a.s.monster?.tier ?? 3) <= 2 || a.s.size === 'small' || a.s.size === 'tiny' ? 1 : 2)) {
          a.nextAt = g.time + 0.5;
          break;
        }
        this.f.blows.set(a, used + 1);
        const r = mulberry32(hashString(`${a.id}#blow#${Math.floor(g.time * 10)}`))();
        const blow = fight.blows[Math.floor(r * fight.blows.length)];
        a.facing = facingOf(tx - a.x, ty - a.y);
        const before = a.fight;
        if (p) this.f.onStrikeFolk(a, p.id, blow);
        else this.f.onStrike(a, blow);
        if (a.fight === before && a.fight) a.fight.hits++;
        a.nextAt += blow.seconds / Math.max(0.4, Math.min(1, body.capacities().moving + 0.3));
        continue;
      }
      // Close in: at a run, as fast as its legs let it.
      const ok = this.f.step(a, { x: tx, y: ty, z: this.f.lv }, g);
      a.nextAt += (a.s.step / 2) / Math.max(0.15, body.capacities().moving);
      if (ok) {
        moved = true;
        this.f.tracked(a, g);
      } else a.nextAt += a.s.step;
    }
    return moved;
  }

  /**
   * Whether a beast that has just noticed the wanderer sets on them, by its way (world/beasts.ts,
   * Attacks): realistic, so seldom. `before`: when it last noticed them (to know a surprise).
   */
  decideAttack(a: Animal, g: FaunaView, who: Presence, d: number, before: number, on?: FolkNear): boolean {
    const f = fightOf(a.s), whom = on ? on.name : 'you';
    // Mad with the biting madness: it comes for whoever is near, whatever it is.
    if (a.alt === 0 && (on || g.z === this.f.lv) && d <= 10 && this.f.rabid(a)) {
      this.startFight(a, 'kill', g, on?.id);
      if (on) this.f.onSetOnFolk(a, on.id);
      if (g.isVisible(a.x, a.y)) this.f.onSee(`The ${a.s.name} comes at ${whom}, foaming at the mouth!`);
      return true;
    }
    if (!f.attacks?.length || a.alt > 0 || (!on && g.z !== this.f.lv)) return false;
    // One that keeps to its lair is roused only by those who come into it (or harm it).
    if (this.strayed(a, on ? on.x : g.px, on ? on.y : g.py, LAIR_ROUSE)) return false;
    const roll = (hashString(`${a.id}#atk#${Math.floor(g.time / 600)}`) % 1000) / 1000;
    const hungry = g.time - a.ate > MEAL_H * 3600;
    const dark = who.light < 0.35;
    for (const way of f.attacks) {
      let go: BeastFightState['intent'] | null = null;
      if (way === 'pack' && a.g.members.length >= 3 && hungry && (who.winter || dark) && d <= 12 && roll < 0.6) go = 'kill';
      else if (way === 'surprised' && ((d <= 3 && g.time - before > 600 && roll < 0.6) || (a.g.members.length > 1 && d <= 6 && roll < 0.8))) go = 'drive';
      else if (way === 'stalks' && (dark || who.helpless) && (who.weak || who.helpless) && d <= 14 && roll < 0.5) go = 'kill';
      else if (way === 'water' && who.water && d <= 3 && roll < 0.7) go = 'kill';
      else if (way === 'trodden' && d <= 1 && roll < 0.7) go = 'drive';
      else if (way === 'pressed' && d <= Math.max(2, Math.round(a.s.flee * 0.4)) && roll < 0.25) go = 'drive';
      else if (way === 'sight' && d <= (f.near ?? 14)) go = 'kill';
      if (!go) continue;
      this.startFight(a, go, g, on?.id);
      if (way === 'sight') for (const m of a.g.members) if (m !== a && !m.fight) this.startFight(m, go, g, on?.id);
      if (way === 'pack') for (const m of a.g.members) if (m !== a && !m.fight) this.startFight(m, go, g, on?.id);
      if (g.isVisible(a.x, a.y)) {
        const words: Record<string, string> = {
          pack: `The ${a.s.plural} close in on ${whom}.`, surprised: `The ${a.s.name} rears up and comes for ${whom}!`, stalks: `The ${a.s.name} springs at ${whom} out of the dark!`,
          water: `The ${a.s.name} lunges from the water${on ? ` at ${whom}` : ''}!`, trodden: `The ${a.s.name} strikes${on ? ` at ${whom}` : ''}!`, pressed: `The ${a.s.name} lowers its head and charges${on ? ` at ${whom}` : ''}!`,
          sight: `The ${a.s.name} ${f.near === 3 ? 'is upon' : 'comes at'} ${whom}!`,
        };
        if (on || way !== 'sight' || f.near) this.f.onSee(words[way]);
      }
      // The one set on, and those about, answer it (game/law/rescue.ts).
      if (on) this.f.onSetOnFolk(a, on.id);
      return true;
    }
    return false;
  }
}
