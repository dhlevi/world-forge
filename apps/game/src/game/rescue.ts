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
 *   (game/justice.ts, `watchArrives`).
 * - **Against a person,** the helpers fight them as people fight one another (world/strife.ts,
 *   `fightOther`); **against a beast,** they close with it and strike it with what they hold, or
 *   fists and feet (`beastFight`), until it is dead or gone.
 *
 * Each attacker is answered once. Part of the session; it runs in the bubble's turn
 * (game/turn.ts). Proposed numbers, to tune in play.
 */
import { chanceOf } from '../actors/checks';
import { callName, courage, folkFight, healthOf, isWatch } from '../world/folk-fight';
import { NOTORIOUS } from './reputation';
import { morale } from '../rules/combat';
import { fightOf } from '../rules/beasts';
import type { PopulationView, Resident } from '../world/population';
import type { Animal } from '../world/fauna';
import { cap } from '../util';
import type { PlaySession } from './session';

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

  /** Each turn on the local map: those setting on the wanderer unprovoked are answered by those about. */
  run(): void {
    const s = this.s, g = s.game;
    if (s.state.mode !== 'local' || s.state.dead) return;
    // Beasts on the wanderer.
    if (g.z === s.fauna.lv) for (const a of s.fauna.all()) {
      if (!a.fight || a.health?.dead) continue;
      const id = beastFoe(a);
      if (this.answered.has(id) || Math.max(Math.abs(a.x - g.px), Math.abs(a.y - g.py)) > 3) continue;
      this.answered.add(id);
      this.answer(id, a, `the ${a.s.name}`, true);
    }
    // People on the wanderer who were not set on by them first, and not the law.
    for (const r of s.people.all()) {
      const f = r.fight;
      // Not the law, nor one the wanderer set on first, nor a bout in the arena (game/arena.ts: the crowd watches).
      if (!f || f.foe !== 'player' || f.rescue || f.intent === 'arrest' || f.intent === 'bout' || r.harmedBy === 'player' || isWatch(r)) continue;
      if (this.answered.has(r.p.id) || Math.max(Math.abs(r.x - g.px), Math.abs(r.y - g.py)) > 3) continue;
      this.answered.add(r.p.id);
      this.answer(r.p.id, r, callName(r, s.people.opinions), f.intent === 'kill' || f.intent === 'rob' || f.intent === 'defend');
    }
    if (this.answered.size > 200) this.answered.clear();
  }

  /** Those about see the wanderer set on: the watch and the bold come to help, children run, the rest cry for the watch. */
  private answer(foe: string, at: { x: number; y: number }, name: string, armed: boolean): void {
    const s = this.s, g = s.game;
    const seen = [...s.people.all()].filter((w) => w.p.id !== foe && !w.fight && !w.plight && w.where !== 'asleep' && w.z === g.z
      && Math.max(Math.abs(w.x - g.px), Math.abs(w.y - g.py)) <= SEEN && g.isVisible(w.x, w.y))
      .sort((a, b) => Math.max(Math.abs(a.x - at.x), Math.abs(a.y - at.y)) - Math.max(Math.abs(b.x - at.x), Math.abs(b.y - at.y)));
    const told: string[] = [];
    let helpers = 0, criers = 0;
    // The wanderer's name here (game/reputation.ts): the folk are readier to help a known hero, and
    // slower to help a known villain (from review, 10 December 2026).
    const k = s.reputation.knownAll(), lean = (k.hero - 1.5 * k.villainy) / 400;
    for (const w of seen) {
      const nm = callName(w, s.people.opinions), who = /^the (man|woman|boy|girl)$/.test(nm) ? `A ${nm.slice(4)}` : cap(nm);
      if (isWatch(w)) {
        this.join(w, foe);
        if (told.length < 3) told.push(`${who} draws and comes at ${name}!`);
        continue;
      }
      if (w.p.age < 14) {
        s.strife.flee(w, g, false);
        if (told.length < 3) told.push(`${who} runs off, wailing.`);
        continue;
      }
      const nerve = courage(w) - (w.p.traits.includes('Wrathful') ? 0.1 : 0);
      if (helpers < HELPERS && nerve <= (armed ? 0.35 : 0.45) + lean && morale(healthOf(w, g.time)) >= courage(w)) {
        this.join(w, foe);
        helpers++;
        if (told.length < 3) told.push(`${who} rushes to your aid!`);
        continue;
      }
      s.strife.flee(w, g, false);
      criers++;
      if (criers === 1 && told.length < 3) told.push(`${who} runs, crying for the watch.`);
    }
    if (criers > 1) told.push(criers > 3 ? 'People scatter on every side, crying for the watch.' : 'Others scatter, crying for the watch.');
    if (!helpers && criers && k.villainy >= NOTORIOUS && k.villainy > k.hero) told.push('No one is in a hurry to help one with your name.');
    for (const t of told) g.say(t);
    // At the cry, the watch come: those about, or more sent for.
    if (criers || helpers) {
      const watch = [...s.people.all()].filter((w) => isWatch(w) && !w.fight && !w.plight && w.where !== 'asleep' && w.z === g.z && Math.max(Math.abs(w.x - g.px), Math.abs(w.y - g.py)) <= CRY);
      for (const w of watch.slice(0, 2)) this.join(w, foe);
      if (watch.length && !seen.includes(watch[0]) && g.isVisible(watch[0].x, watch[0].y)) g.say(`${cap(callName(watch[0], s.people.opinions))} shouts and comes running.`);
      if (!watch.length && criers) s.justice.sendWatch(2, foe);
    }
  }

  /** One of the people takes up the fight against the wanderer's attacker (a person's id, or a beast's "b:" id). */
  join(w: Resident, foe: string): void {
    const g = this.s.game;
    this.s.strife.start(w, foe.startsWith('b:') ? 'defend' : isWatch(w) ? 'arrest' : 'defend', foe, g.time);
    if (w.fight) {
      w.fight.began = true;
      w.fight.rescue = 'player';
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
      s.people.release(r);
      return true;
    }
    const h = healthOf(r, g.time);
    if (morale(h) < courage(r) * 0.8) {
      s.strife.flee(r, g, false);
      return true;
    }
    let moved = false;
    for (let n = 0; n < 20 && r.nextAt <= g.time; n++) {
      const d = Math.max(Math.abs(r.x - a.x), Math.abs(r.y - a.y));
      const fight = folkFight(r, 'defend'), blow = fight.blows[0];
      if (d > (blow.reach ?? 1)) {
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
        continue;
      }
      const ah = s.fauna.healthOf(a, g.time);
      const sev = Math.max(0, blow.sev * (0.7 + gm.dice.random() * 0.6) - bf.hide * (blow.kind === 'cut' ? 1 : blow.kind === 'stab' ? 0.35 : 0.5) * (0.5 + gm.dice.random() * 0.5));
      if (sev > 0.3) ah.hurt({ kind: blow.kind, sev, cause: `${nm}'s ${blow.name}`, deep: blow.deep, now: g.time });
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
}
