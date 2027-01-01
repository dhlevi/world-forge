/**
 * Who is hostile to whom, and whom each goes for (docs/design/party.md, P2): a trait of everyone in a fight,
 * robbers, the watch, townsfolk and beasts alike, and the wanderer's companions among them.
 *
 * - **Sides:** the wanderer, their companions and those come to their aid; a band of robbers; the watch; a pack or
 *   herd; else each for themselves.
 * - **Hostile:** the one they are fighting; whoever is at them; whoever is at one of their side; and, for those out
 *   to kill or rob, all of the side they set on that stand by, armed or not.
 * - **The choice** is the most immediate threat (rules/threat.ts), thought over every few seconds, and at once when
 *   struck by another. The watch holding someone for the law leave them only for one who attacks the watch, and then
 *   go back to it. Brawls and bouts are between two.
 */
import { armsOf } from '../../rules/combat';
import { LOOK_R, THINK_S, threatScore, worthInFight, type Mind } from '../../rules/threat';
import { Inventory } from '../../actors/items/inventory';
import { Health } from '../../actors/health';
import { cap, cheb } from '../../util';
import { folkSkills, isWatch } from '../../world/folk-fight';
import type { Resident } from '../../world/population';
import type { Animal } from '../../world/fauna';
import type { PlaySession } from '../session';

export interface Fighter {
  /** 'player', a person's id, or "b:" and a beast's. */
  id: string;
  x: number;
  y: number;
  side: string;
  /** Whom they are fighting, if anyone. */
  foe: string | null;
  helpless: boolean;
  danger: number;
  weak: boolean;
  r?: Resident;
  a?: Animal;
}

export class Threats {
  /** Who struck each last, and when. */
  private struck = new Map<string, { by: string; t: number }>();
  private thought = new Map<string, number>();

  constructor(private readonly s: PlaySession) {}

  /** One struck by another (by their ids), for whom they turn on. */
  hit(whom: string, by: string): void {
    this.struck.set(whom, { by, t: this.s.game.time });
    if (this.struck.size > 300) for (const [k, v] of this.struck) if (this.s.game.time - v.t > 60) this.struck.delete(k);
  }
  struckBy(whom: string): { by: string; t: number } | undefined {
    return this.struck.get(whom);
  }

  /** The blows of the last minute, for a save (game/scene.ts). */
  export(): [string, { by: string; t: number }][] {
    return [...this.struck].filter(([, v]) => this.s.game.time - v.t < 60);
  }
  import(d: [string, { by: string; t: number }][] | undefined): void {
    this.struck = new Map(d ?? []);
  }

  side(id: string): string {
    const s = this.s;
    if (id === 'player' || s.company.has(id)) return 'party';
    if (id.startsWith('b:')) {
      const a = [...s.fauna.all()].find((x) => `b:${x.id}` === id);
      return a ? `h:${a.g.members[0]?.id ?? a.id}` : id;
    }
    const r = s.people.person(id);
    return r ? this.sideOf(r) : id;
  }
  private sideOf(r: Resident): string {
    if (this.s.company.has(r.p.id) || this.s.deck.boarding.ours(r.p.id) || this.s.battles.ours(r.p.id)) return 'party';
    if (r.p.template === 'bandit') return `band:${r.p.homeId}`;
    if (isWatch(r)) return 'watch';
    const f = r.fight?.rescue;
    return f === 'player' ? 'party' : f ?? r.p.id;
  }

  /** How dangerous a person looks (0 to 1): their skill, and whether they are armed. */
  private danger(r: Resident): number {
    const inv = r.actor.get(Inventory), k = folkSkills(r);
    return Math.min(1, Math.max(k.weapon, k.unarmed) / 80 + (inv && armsOf(inv).weapon ? 0.25 : 0));
  }

  /** Everyone about on the wanderer's floor who could be gone for. */
  about(): Fighter[] {
    const s = this.s, g = s.game, out: Fighter[] = [];
    const me = s.health(), mine = this.playerFoe();
    if (!s.state.dead) out.push({ id: 'player', x: g.px, y: g.py, side: 'party', foe: mine, helpless: !!me?.senseless() || s.state.yielded, danger: 0.6, weak: (me?.capacities().moving ?? 1) < 0.7 });
    for (const r of s.people.all()) {
      if (!r.present || r.z !== g.z || s.strife.spared(r.p.id)) continue;
      const h = r.actor.get(Health);
      if (h?.dead) continue;
      out.push({ id: r.p.id, x: r.x, y: r.y, side: this.sideOf(r), foe: r.fight?.foe ?? null, helpless: !!r.plight || r.where === 'asleep' || !!h?.senseless(), danger: this.danger(r), weak: (h?.capacities().moving ?? 1) < 0.7 || r.p.age < 14, r });
    }
    if (g.z === s.fauna.lv) for (const a of s.fauna.all()) {
      if (a.health?.dead || a.alt > 0) continue;
      out.push({ id: `b:${a.id}`, x: a.x, y: a.y, side: `h:${a.g.members[0]?.id ?? a.id}`, foe: a.fight ? a.fight.foe ?? 'player' : null, helpless: !!a.health?.senseless(), danger: 0.5, weak: false, a });
    }
    return out;
  }
  /** Whom the wanderer struck last, within the last half minute. */
  private playerFoe(): string | null {
    let best: string | null = null, t = this.s.game.time - 30;
    for (const [id, v] of this.struck) if (v.by === 'player' && v.t >= t) [best, t] = [id, v.t];
    return best;
  }

  /** The best of some to go for, by one who weighs them; null for none worth it. */
  pick(id: string, at: { x: number; y: number }, current: string | null, list: Fighter[], mind: Mind): Fighter | null {
    const now = this.s.game.time, hit = this.struck.get(id);
    let best: Fighter | null = null, bv = -5;
    for (const e of list) {
      const v = threatScore({ dist: cheb(at, e.x, e.y), onMe: e.foe === id, struckAgo: hit?.by === e.id ? now - hit.t : Infinity, danger: e.danger, helpless: e.helpless, current: e.id === current, weak: e.weak, purse: e.id === 'player' }, mind);
      if (v > bv) [best, bv] = [e, v];
    }
    return best;
  }

  /** Those hostile to one in a fight, among those about. */
  private hostile(me: { id: string; x: number; y: number; side: string }, foe: string, wide: boolean, only: boolean, all: Fighter[], sides: Map<string, string>): Fighter[] {
    const fs = sides.get(foe) ?? this.side(foe);
    return all.filter((e) => {
      if (e.id === me.id || e.side === me.side) return false;
      if (e.id === foe) return true;
      if (cheb(me, e.x, e.y) > LOOK_R) return false;
      if (e.foe === me.id) return true;
      if (only) return false;
      // One at another of my side; or, to those out for blood or gold, anyone of the side they set on who stands by.
      return (!!e.foe && sides.get(e.foe) === me.side && me.side !== me.id) || (wide && e.side === fs && cheb(me, e.x, e.y) <= 7 && !(e.r && e.r.p.age < 14));
    });
  }

  /** Each turn on the local map: those in a fight think again whom they are at. */
  run(): void {
    const s = this.s, g = s.game;
    if (s.state.mode !== 'local') return;
    const folk = [...s.people.all()].filter((r) => r.present && r.fight && r.z === g.z && !r.plight && !s.company.has(r.p.id)), beasts = g.z === s.fauna.lv ? [...s.fauna.all()].filter((a) => a.fight && !a.health?.dead) : [];
    if (!folk.length && !beasts.length) {
      if (this.thought.size) this.thought.clear();
      return;
    }
    const all = this.about(), sides = new Map(all.map((e) => [e.id, e.side]));
    for (const r of folk) if (this.due(r.p.id, r.fight!.foe)) this.think(r, all, sides);
    for (const a of beasts) if (this.due(`b:${a.id}`, a.fight!.foe ?? 'player')) this.thinkBeast(a, all, sides);
  }

  /** Time for second thoughts: every few seconds, or struck by another than they are at. */
  private due(id: string, foe: string): boolean {
    const now = this.s.game.time, last = this.thought.get(id), hit = this.struck.get(id);
    if (last !== undefined && now - last < THINK_S && !(hit && hit.by !== foe && hit.t > last)) return false;
    this.thought.set(id, now);
    return true;
  }

  private choose(r: Resident, all: Fighter[], sides: Map<string, string>, not?: string): Fighter | null {
    const f = r.fight!, me = { id: r.p.id, x: r.x, y: r.y, side: this.sideOf(r) };
    const wide = (f.intent === 'kill' || f.intent === 'rob') && !isWatch(r);
    let list = this.hostile(me, f.foe, wide, f.intent === 'arrest', all, sides).filter((e) => e.id !== not);
    // (One who has lost sight of the wanderer searches for them, unless there is another at hand.)
    if (f.foe !== 'player') list = list.filter((e) => e.id !== 'player' || cheb(r, e.x, e.y) <= 14 * s0(this.s));
    // While any of the other side stands, the fallen and the yielded wait.
    const up = list.filter((e) => !e.helpless);
    return this.pick(r.p.id, r, not ? null : f.foe, up.length ? up : list, f.intent === 'rob' || r.p.template === 'bandit' ? 'robber' : 'person');
  }

  private think(r: Resident, all: Fighter[], sides: Map<string, string>): void {
    const f = r.fight!;
    if (f.intent === 'brawl' || f.intent === 'bout') return;
    const e = this.choose(r, all, sides);
    if (e && e.id !== f.foe) this.turn(r, e);
    // The watch, done with one who set on them, go back to the one they came for.
    else if (!e && f.first && f.first !== f.foe) this.s.strife.turnOn(r, f.first);
  }

  private turn(r: Resident, e: Fighter): void {
    const s = this.s, g = s.game, was = r.fight!.foe;
    s.strife.turnOn(r, e.id);
    if (r.fight?.foe !== e.id || (was !== 'player' && e.side !== 'party') || !g.isVisible(r.x, r.y)) return;
    const them = e.id === 'player' ? 'you' : e.r ? s.threats.name(e.r) : `the ${e.a?.s.name}`;
    g.say(`${cap(s.threats.name(r))} turns on ${them}!`);
  }

  private thinkBeast(a: Animal, all: Fighter[], sides: Map<string, string>, not?: string): boolean {
    const f = a.fight!, id = `b:${a.id}`, foe = f.foe ?? 'player';
    const hunts = f.intent === 'kill' && a.s.diet === 'predator';
    const list = this.hostile({ id, x: a.x, y: a.y, side: `h:${a.g.members[0]?.id ?? a.id}` }, foe, f.intent === 'kill', false, all, sides).filter((e) => e.id !== not && (!e.a || e.foe === id) && (!not || e.foe === id));
    const up = list.filter((e) => !e.helpless);
    const e = this.pick(id, a, not ? null : foe, hunts ? list : up.length ? up : list, hunts ? 'hunter' : 'beast');
    if (!e || e.id === foe || e.a) return false;
    if (e.id === 'player') delete f.foe;
    else f.foe = e.id;
    if (this.s.game.isVisible(a.x, a.y)) this.s.game.say(`The ${a.s.name} turns on ${e.id === 'player' ? 'you' : e.r ? this.name(e.r) : 'another'}!`);
    return true;
  }

  /** One whose foe is dead, fled or fallen: whom next (world/strife.ts, world/beast-fights.ts). Returns whether there was another. */
  next(r: Resident): boolean {
    const f = r.fight;
    if (!f || f.intent === 'brawl' || f.intent === 'bout' || this.s.company.has(r.p.id)) return false;
    const all = this.about(), sides = new Map(all.map((e) => [e.id, e.side]));
    const e = this.choose(r, all, sides, f.foe);
    if (e && (!e.helpless || f.intent === 'rob')) {
      this.turn(r, e);
      return true;
    }
    if (f.first && f.first !== f.foe && all.some((x) => x.id === f.first)) {
      this.s.strife.turnOn(r, f.first);
      return true;
    }
    return false;
  }
  nextOf(a: Animal): boolean {
    if (!a.fight || a.health?.senseless()) return false;
    const all = this.about();
    return this.thinkBeast(a, all, new Map(all.map((e) => [e.id, e.side])), a.fight.foe ?? 'player');
  }

  name(r: Resident): string {
    return this.s.fights.foeName({ kind: 'person', r });
  }

  /** The strength of the wanderer and those who follow, as robbers reckon it (rules/threat.ts, `dares`). */
  company(): number {
    const s = this.s;
    let n = 1;
    for (const c of s.company.following()) {
      const r = s.people.person(c.p.id);
      if (r?.plight || s.company.actor(c.p.id)?.get(Health)?.senseless()) continue;
      n += r ? worthInFight(folkSkills(r).weapon) : 1;
    }
    return n;
  }
}

/** How far the wanderer is seen, as a share of the usual. */
const s0 = (s: PlaySession): number => (s.game.sneaking ? 0.5 : 1) * s.magic.veil();
