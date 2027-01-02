/**
 * Help for the wanderer (from play, 8 December 2026): a wanderer set on by a beast (a rabid dog in
 * the street) or by someone who means them harm (robbers, a drunk, men come to collect a debt), who
 * did nothing to bring it on, is helped by the people about, as a person the wanderer sets on is
 * (world/strife.ts, `witnessed`):
 *
 * - **Who sees it:** the people about, awake and in sight, within 14 tiles.
 * - **The watch** among them come to the wanderer's aid; the bold (two at most; it takes more nerve
 *   against a beast or a blade) do too. Children run. The rest scatter, crying for the watch: those
 *   of the watch within a long street come running, and where none are about, more are sent for
 *   (game/law/justice.ts, `watchArrives`).
 * - **Against a person,** the helpers fight them as people fight one another (world/strife.ts,
 *   `fightOther`); **against a beast,** they close with it and strike it with what they hold, or
 *   fists and feet (`beastFight`), until it is dead or gone.
 *
 * Each attacker is answered once. Part of the session; it runs in the bubble's turn
 * (game/turn.ts). Proposed numbers, to tune in play.
 */
import { chanceOf } from '../../actors/checks';
import { callName, courage, steadied, folkFight, healthOf, isWatch } from '../../world/folk-fight';
import { NOTORIOUS } from './reputation';
import { armourOn, morale } from '../../rules/combat';
import { Health } from '../../actors/health';
import { Inventory } from '../../actors/items/inventory';
import { fightOf, type NaturalBlow } from '../../rules/beasts';
import { GROUND_TILES } from '@worldforge/core/local/tiles';
import { spellbound, type PopulationView, type Resident } from '../../world/population';
import type { Animal, FolkNear } from '../../world/fauna';
import { an, cap, chebXY } from '../../util';
import type { PlaySession } from '../session';

/** How far onlookers are (tiles), and how far the watch hear a cry. */
const SEEN = 14, CRY = 50;
/** The most who come to help, besides the watch. */
const HELPERS = 2;
/** A beast's foe id among the people's fights ("b:" and the beast's id). */
export const beastFoe = (a: Animal) => `b:${a.id}`;

export class Rescue {
  /** Attackers already answered (a beast's "b:" id, or a person's id). */
  private answered = new Set<string>();

  constructor(private readonly s: PlaySession) {}

  /** Those answered already, for a save (game/scene.ts): nobody cries out twice at one attacker. */
  export(): string[] {
    return [...this.answered];
  }
  import(d: string[] | undefined): void {
    this.answered = new Set(d ?? []);
  }

  /** Each turn on the local map: those setting on the wanderer unprovoked are answered by those about. */
  run(): void {
    const s = this.s, g = s.game;
    // (Pirates on a ship's deck: all hands are at them already, game/water/boarding.ts.)
    if (s.state.mode !== 'local' || s.state.dead || s.deck.boarding.fighting || s.battles.fighting) return;
    // Beasts on the wanderer.
    if (g.z === s.fauna.lv) for (const a of s.fauna.all()) {
      if (!a.fight || a.health?.dead) continue;
      const id = beastFoe(a);
      if (this.answered.has(id) || chebXY(a.x, a.y, g.px, g.py) > 3) continue;
      this.answered.add(id);
      this.answer(id, a, `the ${a.s.name}`, true);
    }
    // People on the wanderer who were not set on by them first, and not the law.
    for (const r of s.people.all()) {
      const f = r.fight;
      // Not the law, nor one the wanderer set on first, nor a bout in the arena (game/below/arena.ts: the crowd watches).
      if (!f || f.foe !== 'player' || f.rescue || f.intent === 'arrest' || f.intent === 'bout' || r.harmedBy === 'player' || isWatch(r)) continue;
      if (this.answered.has(r.p.id) || chebXY(r.x, r.y, g.px, g.py) > 3) continue;
      this.answered.add(r.p.id);
      this.answer(r.p.id, r, callName(r, s.people.opinions), f.intent === 'kill' || f.intent === 'rob' || f.intent === 'defend');
    }
    if (this.answered.size > 200) this.answered.clear();
  }

  /** Who or what sets on the wanderer unprovoked, near: for those woken by the noise of it (game/town/sleepers.ts). */
  setOnBy(): { id: string; at: { x: number; y: number } } | null {
    const s = this.s, g = s.game;
    if (g.z === s.fauna.lv) for (const a of s.fauna.all()) if (a.fight && !a.health?.dead && chebXY(a.x, a.y, g.px, g.py) <= 6 && this.answered.has(beastFoe(a))) return { id: beastFoe(a), at: a };
    for (const r of s.people.all()) if (r.fight?.foe === 'player' && !r.plight && this.answered.has(r.p.id) && !isWatch(r) && r.harmedBy !== 'player' && !r.fight.rescue && chebXY(r.x, r.y, g.px, g.py) <= 6) return { id: r.p.id, at: r };
    return null;
  }

  /** Whom people cry out for: there is no watch at sea. */
  private whom(): string {
    return this.s.deck.on ? 'the master' : 'the watch';
  }

  /** Those about see the wanderer set on: the watch and the bold come to help, children run, the rest cry for the watch. */
  private answer(foe: string, at: { x: number; y: number }, name: string, armed: boolean): void {
    this.answerFor(null, foe, at, name, armed);
  }

  /**
   * A person of the place set on (by another, out to kill or rob, or by a beast: Stage J6), as the
   * wanderer is: they fight back if they have the nerve, else run crying for the watch; those about
   * who see it come to help, or run crying for the watch; the watch come (those near, or more sent
   * for). Against a were in its frenzy the watch come to kill it; against one who can yield, to take
   * them for the law.
   */
  setUpon(victim: Resident, foe: string, at: { x: number; y: number }, name: string, armed: boolean): void {
    const s = this.s, g = s.game;
    if (s.deck.boarding.fighting || s.battles.fighting) return;
    // The victim: fights back, or runs crying for the watch (a hushed voice carries no cry).
    const hushed = (victim.hushed ?? 0) > g.time || s.magic.fx.hushedAt(victim.x, victim.y);
    if (!victim.fight && !victim.plight && victim.where !== 'asleep') {
      const h = healthOf(victim, g.time);
      const brave = victim.p.age >= 14 && (courage(victim) < 0.5 || victim.p.traits.includes('Wrathful') || isWatch(victim)) && morale(h) >= courage(victim);
      if (brave) s.strife.start(victim, 'defend', foe, g.time);
      else s.strife.flee(victim, g, false, at);
    }
    if (!hushed && g.isVisible(victim.x, victim.y)) g.say(`${cap(callName(victim, s.people.opinions))} cries out for ${this.whom()}!`, undefined, 'hurt');
    this.answerFor(victim, foe, at, name, armed, hushed ? 0 : 1);
  }

  /** Those about who see one set on (the wanderer, or a person: `victim`) answer it. `cried`: the victim's own cry. */
  private answerFor(victim: Resident | null, foe: string, at: { x: number; y: number }, name: string, armed: boolean, cried = 0): void {
    const s = this.s, g = s.game, mid = victim ?? { x: g.px, y: g.py, z: g.z };
    const seen = [...s.people.all()].filter((w) => w.p.id !== foe && w !== victim && !this.s.company.has(w.p.id) && !w.fight && !w.plight && w.where !== 'asleep' && w.z === mid.z
      && chebXY(w.x, w.y, mid.x, mid.y) <= SEEN && (victim ? !this.s.magic.lycan.folk.changed(w) : g.isVisible(w.x, w.y)))
      .sort((a, b) => chebXY(a.x, a.y, at.x, at.y) - chebXY(b.x, b.y, at.x, at.y));
    const told: string[] = [];
    let helpers = 0, criers = cried;
    // The wanderer's name here (game/law/reputation.ts): the folk are readier to help a known hero, and
    // slower to help a known villain (from review, 10 December 2026).
    const k = s.reputation.knownAll(), lean = victim ? 0 : (k.hero - 1.5 * k.villainy) / 400;
    const whom = victim ? `${callName(victim, s.people.opinions)}'s` : 'your';
    for (const w of seen) {
      const nm = callName(w, s.people.opinions), who = /^the (man|woman|boy|girl)$/.test(nm) ? `A ${nm.slice(4)}` : cap(nm);
      const shown = !victim || g.isVisible(w.x, w.y);
      if (isWatch(w)) {
        this.join(w, foe, victim?.p.id);
        if (told.length < 3 && shown) told.push(`${who} draws and comes at ${name}!`);
        continue;
      }
      if (w.p.age < 14) {
        s.strife.flee(w, g, false, victim ? at : undefined);
        if (told.length < 3 && shown) told.push(`${who} runs off, wailing.`);
        continue;
      }
      const nerve = courage(w) - (w.p.traits.includes('Wrathful') ? 0.1 : 0);
      if (helpers < HELPERS && nerve <= (armed ? 0.35 : 0.45) + lean && morale(healthOf(w, g.time)) >= courage(w)) {
        this.join(w, foe, victim?.p.id);
        helpers++;
        if (told.length < 3 && shown) told.push(`${who} rushes to ${whom} aid!`);
        continue;
      }
      s.strife.flee(w, g, false, victim ? at : undefined);
      criers++;
      if (criers === 1 + cried && told.length < 3 && shown) told.push(`${who} runs, crying for ${this.whom()}.`);
    }
    if (criers - cried > 1 && (!victim || g.isVisible(mid.x, mid.y))) told.push(criers - cried > 3 ? `People scatter on every side, crying for ${this.whom()}.` : `Others scatter, crying for ${this.whom()}.`);
    if (!victim && !helpers && criers && k.villainy >= NOTORIOUS && k.villainy > k.hero) told.push('No one is in a hurry to help one with your name.');
    for (const t of told) g.say(t);
    // At the cry, the watch come: those about, or more sent for.
    if (criers || helpers) {
      const already = victim ? [...s.people.all()].filter((w) => isWatch(w) && w.fight?.foe === foe).length : 0;
      const watch = [...s.people.all()].filter((w) => isWatch(w) && !w.fight && !w.plight && w.where !== 'asleep' && w.z === mid.z && chebXY(w.x, w.y, mid.x, mid.y) <= CRY);
      const go = watch.slice(0, Math.max(0, 2 - already));
      for (const w of go) this.join(w, foe, victim?.p.id);
      if (go.length && !seen.includes(go[0]) && g.isVisible(go[0].x, go[0].y)) g.say(`${cap(callName(go[0], s.people.opinions))} shouts and comes running.`);
      if (!go.length && !already && criers) s.justice.sendWatch(2, foe, victim ? 'upon' : 'against');
    }
  }

  /**
   * One of the people takes up the fight against an attacker (a person's id, or a beast's "b:" id), to
   * the wanderer's aid or a person's (`rescue`: their id). The watch against a person: to kill a were in its
   * frenzy, else to take them for the law.
   */
  join(w: Resident, foe: string, rescue = 'player'): void {
    const g = this.s.game;
    const were = !foe.startsWith('b:') && !!this.s.people.person(foe) && this.s.magic.lycan.folk.frenzied(this.s.people.person(foe)!);
    this.s.strife.start(w, foe.startsWith('b:') ? 'defend' : isWatch(w) ? (were ? 'kill' : 'arrest') : 'defend', foe, g.time);
    if (w.fight) {
      w.fight.began = true;
      w.fight.rescue = rescue;
    }
  }

  /**
   * A person against a beast (world/strife.ts calls it for a fight whose foe is a beast): closes
   * with it, and strikes with what they hold (or fists and feet). Returns whether anything shown changed.
   */
  beastFight(r: Resident, g: PopulationView): boolean {
    const s = this.s, f = r.fight!, gm = s.game;
    const a = [...s.fauna.all()].find((x) => beastFoe(x) === f.foe);
    if (!a || a.health?.dead || r.z !== s.fauna.lv) {
      if (s.threats.next(r)) return true;
      s.people.release(r);
      return true;
    }
    const h = healthOf(r, g.time);
    // (A were in its frenzy does not break: Stage L1.)
    if (morale(h) < courage(r) * steadied(r, g.time) * 0.8 && s.company.fight.breaks(r)) return true;
    if (f.intent !== 'kill' && morale(h) < courage(r) * steadied(r, g.time) * 0.8) {
      s.strife.flee(r, g, false);
      return true;
    }
    let moved = false;
    for (let n = 0; n < 20 && r.nextAt <= g.time; n++) {
      const d = chebXY(r.x, r.y, a.x, a.y);
      const fight = folkFight(r, 'defend'), blow = fight.blows[0];
      const shot = s.mishaps.shoot(r, { id: f.foe, x: a.x, y: a.y });
      if (shot !== null) {
        r.nextAt += shot;
        moved = true;
        if (a.health?.dead) break;
        continue;
      }
      if (d > (blow.reach ?? 1)) {
        if (f.still) {
          r.nextAt += 1;
          continue;
        }
        if (s.people.chase(r, g, { x: a.x, y: a.y, z: r.z })) moved = true;
        else r.nextAt += 0.6;
        r.nextAt += 0.9 / Math.max(0.2, h.capacities().moving);
        continue;
      }
      r.facing = Math.abs(a.x - r.x) >= Math.abs(a.y - r.y) ? (a.x > r.x ? 'e' : 'w') : a.y > r.y ? 's' : 'n';
      const bf = fightOf(a.s), roll = Math.floor(gm.dice.random() * 100) + 1;
      const chance = chanceOf(fight.attack, bf.dodge);
      r.nextAt += blow.seconds;
      const nm = cap(callName(r, s.people.opinions));
      if (roll > chance) {
        if (gm.isVisible(r.x, r.y) && gm.dice.random() < 0.4) gm.say(`${nm} strikes at the ${a.s.name}, and misses.`);
        s.mishaps.wide(r.p.id, r, a, blow, fight.attack);
        continue;
      }
      const ah = s.fauna.healthOf(a, g.time);
      const sev = Math.max(0, blow.sev * (0.7 + gm.dice.random() * 0.6) - bf.hide * (blow.kind === 'cut' ? 1 : blow.kind === 'stab' ? 0.35 : 0.5) * (0.5 + gm.dice.random() * 0.5));
      if (sev > 0.3) ah.hurt({ kind: blow.kind, sev, cause: `${nm}'s ${blow.name}`, deep: blow.deep, now: g.time });
      s.threats.hit(f.foe, r.p.id);
      // Struck, it fights back, stands at bay or runs, as from the wanderer (Stage J6).
      if (!a.fight && !ah.dead) s.fauna.provoke(a, gm, this.folkView(r));
      if (gm.isVisible(r.x, r.y)) gm.say(sev > 0.3 ? `${nm} ${blow.name === 'fist' || blow.name === 'foot' ? 'strikes' : `strikes with the ${blow.name} at`} the ${a.s.name}.` : `${nm} hits the ${a.s.name}, to no harm.`);
      if (ah.dead || ah.senseless()) {
        s.fights.carcass(a.s, a.x, a.y, `The ${a.s.name} falls dead.`, a);
        s.people.release(r);
        return true;
      }
      moved = true;
    }
    return moved;
  }

  // ---- Beasts that set on the people (Stage J6: as on the wanderer) ----------------------------------

  /** A person as a beast senses them: where, called what, helpless, hurt or slow, or at the water. */
  folkView(r: Resident): FolkNear {
    const g = this.s.game, h = healthOf(r, g.time), caps = h.capacities();
    const wet = (x: number, y: number) => !!GROUND_TILES[g.map.ground(x, y)]?.water;
    let water = false;
    if (r.z === null) for (let dy = -1; dy <= 1 && !water; dy++) for (let dx = -1; dx <= 1; dx++) if (wet(r.x + dx, r.y + dy)) water = true;
    return {
      id: r.p.id, x: r.x, y: r.y, name: callName(r, this.s.people.opinions),
      helpless: r.where === 'asleep' || r.plight === 'down' || r.plight === 'bound' || spellbound(r, g.time) || h.senseless(),
      weak: caps.moving < 0.8 || h.bleeding() > 100 || h.bloodShare() < 0.85, water,
    };
  }

  /** The people about a beast within a reach (not the dead, those in a beast's shape, nor children where the game spares them). */
  folkNear(a: Animal, reach: number): FolkNear[] {
    const s = this.s, out: FolkNear[] = [];
    for (const r of s.people.all()) {
      if (!r.present || r.z !== s.fauna.lv || chebXY(r.x, r.y, a.x, a.y) > reach || s.strife.spared(r.p.id) || s.shapes.personForm(r.p.id) || s.cataclysm.master.isMaster(r.p.id) || s.fey.isFey(r.p.id) || r.actor.get(Health)?.dead) continue;
      out.push(this.folkView(r));
    }
    return out;
  }

  /** One person a beast is fighting, as it senses them now: dead, gone (null), or there. */
  folkAt(id: string): FolkNear | 'dead' | null {
    const s = this.s, r = s.people.person(id);
    if (s.people.dead.has(id) || r?.actor.get(Health)?.dead) return 'dead';
    return r && r.present && r.z === s.fauna.lv ? this.folkView(r) : null;
  }

  /** A beast sets on a person: they, and those about, answer it as they would for the wanderer. */
  beastSetOn(a: Animal, id: string): void {
    const r = this.s.people.person(id);
    if (r) this.setUpon(r, `b:${a.id}`, { x: a.x, y: a.y }, `the ${a.s.name}`, true);
  }

  /** A beast's blow at a person: their dodging and armour, the wound, and death or a fall. */
  beastBlow(a: Animal, id: string, blow: NaturalBlow): void {
    const s = this.s, g = s.game, r = s.people.person(id);
    if (!r || !r.present) return;
    const h = healthOf(r, g.time), bf = fightOf(a.s), them = callName(r, s.people.opinions);
    const helpless = r.where === 'asleep' || r.plight === 'down' || r.plight === 'bound' || h.senseless();
    const shown = g.isVisible(a.x, a.y) || g.isVisible(r.x, r.y);
    if (r.where === 'asleep') r.where = 'home';
    if (g.dice.random() * 100 > (helpless ? 95 : chanceOf(bf.attack, folkFight(r, r.fight?.intent ?? 'defend').dodge))) {
      if (shown && g.dice.random() < 0.3) g.say(`The ${a.s.name} goes at ${them}, and misses.`);
      s.mishaps.wide(`b:${a.id}`, a, r, blow, bf.attack);
      return;
    }
    const goes = blow.goes ?? ['torso'], region = goes[Math.floor(g.dice.random() * goes.length)];
    const armour = armourOn(r.actor.get(Inventory), region).points;
    const sev = Math.max(0, blow.sev * (0.7 + g.dice.random() * 0.6) - armour * (blow.kind === 'cut' || blow.kind === 'bite' ? 1 : blow.kind === 'stab' ? 0.35 : 0.5) * (0.5 + g.dice.random() * 0.5));
    if (sev <= 0.3) {
      if (shown && g.dice.random() < 0.3) g.say(`The ${a.s.name}'s ${blow.name} glance off ${them}'s ${region === 'head' ? 'cap' : 'clothes'}.`);
      return;
    }
    h.hurt({ kind: blow.kind, sev, cause: `${an(a.s.name)}'s ${blow.name}`, deep: blow.deep, now: g.time });
    r.harmedBy = undefined;
    s.threats.hit(id, `b:${a.id}`);
    // The werewolf of the wild: its bite may pass the curse (Stage L1).
    if (a.s.id === 'werewolf') s.magic.lycan.folk.bite(r, 'wolf');
    if (shown && g.dice.random() < 0.6) g.say(`The ${a.s.name} ${blow.verb.replace('your {part}', them)}.`, undefined, 'hurt');
    if (h.dead) {
      s.justice.personDied(r, shown ? `${cap(them)} dies.` : null);
      return;
    }
    if (h.senseless() && r.plight !== 'down') {
      r.fight = null;
      r.plight = 'down';
      r.plightAt = g.time;
      r.where = 'down';
      if (shown) g.say(`${cap(them)} falls, and lies still.`);
    }
  }
}
