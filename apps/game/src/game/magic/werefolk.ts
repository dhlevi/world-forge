/**
 * Werefolk among the people (docs/design/magic.md, Stage L1: lycanthropy, the user's design): the
 * weres of the world, born so (one in two hundred, never the watch) or bitten, held by
 * `Spellcasting.lycan.folk` (the wanderer's own curse is game/magic/lycanthropy.ts).
 *
 * - **Kinds:** a werewolf, werebear, wereboar, wererat or weretiger (rules/lycanthropy.ts): in a town
 *   most are rats; in the wild, wolves most, tigers only in warm lands.
 * - **The change:** on a night of the full moon a were is the beast (drawn as it: game/magic/shapes.ts
 *   asks), and fights with its claws and teeth (world/folk-fight.ts, `setFolkForm`).
 * - **The frenzy:** at the change a were tries its Willpower, as the wanderer does
 *   (`controlChance`, by its mastery): failing, the beast is its own master, and goes at the nearest
 *   living thing within sixteen paces (a person, a beast or the wanderer), and eats what it kills. A
 *   try at mastering it each minute; each night survived adds mastery. Mastered, it keeps to itself.
 * - **The bite:** a were's wounding blow (a person in the beast's shape, or the werewolf of the wild)
 *   may pass the curse to the wanderer (game/magic/lycanthropy.ts); the wanderer's, in the beast's shape,
 *   to a person, who is a were from then on.
 * - **Against them:** Moonlight calls one back to their own shape until the night is over; Clear Sight
 *   shows a were for what they are; a silver blade burns them.
 */
import { SPECIES_BY_ID, type Species } from '@worldforge/core/local/fauna';
import { hashString } from '@worldforge/core/gen/rng';
import { Magic, Traits } from '../../actors/components/index';
import { Health } from '../../actors/health';
import { callName } from '../../world/folk-fight';
import type { Item } from '../../actors/items/item';
import { CONTROL_TRY_S, controlChance, FRENZY_R, fullMoon, INFECT, kindFor, MASTERY_STEP, SILVER_SEV, WERE, WERE_ONE, type WereKind } from '../../rules/lycanthropy';
import { an, cap, chebXY } from '../../util';
import type { Resident } from '../../world/population';
import type { Spellcasting } from './magic';
import type { PlaySession } from '../session';

export interface WerefolkSave {
  forced?: [string, number][];
  bitten?: [string, WereKind][];
  mastery?: [string, number][];
}

/** A were's mind this night: the beast its own master or not, the next try at mastering it, and feeding until. */
interface WereMind {
  frenzy: boolean;
  nextTry: number;
  feeding?: number;
}

export class Werefolk {
  /** Called back to their own shape (by Moonlight), until then. */
  private forced = new Map<string, number>();
  /** People bitten (by the wanderer, in the beast's shape): their kind. */
  private bitten = new Map<string, WereKind>();
  /** Whether the wanderer knows a were for one (shown by Clear Sight). */
  known(r: Resident): boolean {
    return this.shown.has(r.p.id) && this.isWere(r);
  }

  /** Mastery of the beast, for those whose own is not the born's (bitten, or grown with the nights survived). */
  private mastery = new Map<string, number>();
  /** The weres changed this night: their minds. */
  private minds = new Map<string, WereMind>();
  /** Those Clear Sight has shown. */
  private shown = new Set<string>();
  private night = -1;

  constructor(private readonly s: PlaySession, private readonly mc: Spellcasting) {}

  private get g() {
    return this.s.game;
  }

  /** The kind of were a person is, if they are one: bitten, or born so. */
  kindOf(r: Resident): WereKind | null {
    const b = this.bitten.get(r.p.id);
    if (b) return b;
    if (r.p.template === 'guard' || hashString(`were|${r.p.id}`) % WERE_ONE !== 0) return null;
    const [, lat] = this.s.party();
    return kindFor((hashString(`were-kind|${r.p.id}`) % 1000) / 1000, !!this.s.justice.settlement(), Math.abs(lat) < 30);
  }

  isWere(r: Resident): boolean {
    return this.kindOf(r) !== null;
  }

  /** The beast a were becomes. */
  beastOf(r: Resident): Species | undefined {
    const k = this.kindOf(r);
    return k ? SPECIES_BY_ID.get(WERE[k].species) : undefined;
  }

  /** Whether it is a night of the full moon. */
  moonNight(now = this.g.time): boolean {
    const sky = this.s.weather.sky(now);
    return sky.sun.phase === 'night' && fullMoon(sky.moon.phase);
  }

  /** Whether a were is in the beast's shape now. */
  changed(r: Resident): boolean {
    return this.isWere(r) && this.moonNight() && (this.forced.get(r.p.id) ?? 0) <= this.g.time;
  }

  /** The shape a person is in as a were now (game/magic/shapes.ts asks), if they are. */
  formOf(id: string): Species | undefined {
    const r = this.s.people.person(id);
    return r && r.present && this.changed(r) ? this.beastOf(r) : undefined;
  }

  /** Moonlight calls a were back to their own shape, until the night is over. Returns whether they were one. */
  forceBack(id: string): boolean {
    const r = this.s.people.person(id);
    if (!r || !this.changed(r)) return false;
    this.forced.set(id, this.g.time + 12 * 3600);
    r.fight = null;
    return true;
  }

  /** A silver blade's blow at a were (game/combat/fights.ts): their wound the deeper. Returns the words, or null. */
  silver(r: Resident, weapon: Item | null): string | null {
    if (!weapon || weapon.stuff !== 'silver' || !this.isWere(r)) return null;
    this.mc.healthOf({ kind: 'person', r })?.hurt({ kind: 'burn', sev: SILVER_SEV, cause: 'silver', now: this.g.time });
    return `the silver burns ${r.p.given} like fire`;
  }

  /** A person wounded by the wanderer in the beast's shape: the curse may pass to them (Constitution). Returns whether it did. */
  bite(r: Resident, kind: WereKind): boolean {
    if (this.isWere(r)) return false;
    const con = r.actor.get(Traits)?.get('constitution') ?? 10;
    if (this.g.dice.random() >= INFECT * Math.max(0.2, 1 - (con - 10) * 0.04)) return false;
    this.bitten.set(r.p.id, kind);
    return true;
  }

  /** A were's mastery of the beast: the born have lived with it (none to most), the bitten begin with none. */
  masteryOf(r: Resident): number {
    return this.mastery.get(r.p.id) ?? (this.bitten.has(r.p.id) ? 0 : (hashString(`were-mastery|${r.p.id}`) % 900) / 1000);
  }

  /** Whether a were is in the beast's shape and the beast its own master now. */
  frenzied(r: Resident): boolean {
    return this.changed(r) && !!this.minds.get(r.p.id)?.frenzy;
  }

  /** One person's wounding blow at another (world/strife.ts): a were's, in the beast's shape, may pass the curse. */
  struck(r: Resident, o: Resident): void {
    const k = this.kindOf(r);
    if (k && this.changed(r)) this.bite(o, k);
  }

  private willOf(r: Resident): number {
    return r.actor.get(Traits)?.get('willpower') ?? 10;
  }

  tick(now: number): void {
    const g = this.g;
    const day = Math.floor((now + 12 * 3600) / 86400);
    if (day !== this.night) {
      // A night survived in the beast's shape: a little more mastery, the more for Willpower.
      if (this.night >= 0) for (const id of this.minds.keys()) {
        const r = this.s.people.person(id);
        if (r) this.mastery.set(id, Math.min(1, this.masteryOf(r) + MASTERY_STEP + Math.max(0, (this.willOf(r) - 10) * 0.01)));
      }
      this.night = day;
      this.minds.clear();
    }
    for (const [id, t] of [...this.forced]) if (t <= now) this.forced.delete(id);
    if (this.s.state.mode !== 'local') return;
    const sees = !!this.s.player?.get(Magic)?.has('truesight', now);
    for (const r of this.s.people.all()) {
      if (!r.present || r.z !== g.z) continue;
      const k = this.kindOf(r);
      if (!k) continue;
      const visible = g.isVisible(r.x, r.y);
      if (sees && visible && !this.shown.has(r.p.id)) {
        this.shown.add(r.p.id);
        g.say(`Your true sight shows the beast inside ${r.p.given}: ${an(WERE[k].name)}.`);
      }
      const mind = this.minds.get(r.p.id);
      if (!this.changed(r)) {
        // Dawn, or Moonlight: the hunt is over.
        if (mind?.frenzy) {
          mind.frenzy = false;
          if (r.fight?.intent === 'kill') this.s.people.release(r);
        }
        continue;
      }
      if (!mind) {
        // The change: a try of Willpower against the beast.
        const frenzy = g.dice.random() >= controlChance(this.masteryOf(r), this.willOf(r));
        this.minds.set(r.p.id, { frenzy, nextTry: now + CONTROL_TRY_S });
        // Seen by the folk changing: known by face for a were from now on.
        if (this.s.justice.witnesses(r).length) this.s.magic.sightings.out(r, 'were', 'changes into a beast before their eyes');
        if (visible) g.say(`${cap(r.p.given)} throws back their head under the full moon, and becomes ${an(this.beastOf(r)?.name ?? 'beast')}${frenzy ? ', wild-eyed and slavering' : ', and slinks away'}!`, undefined, frenzy ? 'hurt' : undefined);
        if (!frenzy) continue;
      } else if (!mind.frenzy) continue;
      else if (now >= mind.nextTry) {
        // A try at mastering the beast.
        mind.nextTry = now + CONTROL_TRY_S;
        if (g.dice.random() < controlChance(this.masteryOf(r), this.willOf(r))) {
          mind.frenzy = false;
          if (r.fight?.intent === 'kill') this.s.people.release(r);
          if (visible) g.say(`The ${this.beastOf(r)?.name ?? 'beast'} shudders, and its eyes clear: it turns away from the hunt.`);
          continue;
        }
      }
      // The beast seen about: a were, folk say (not who).
      if (this.s.justice.witnesses(r).length) this.s.magic.sightings.seen('were', this.s.magic.sightings.outed(r.p.id, 'were') ? r.p.id : '', false);
      this.hunt(r, this.minds.get(r.p.id)!, now, visible);
    }
  }

  /** A were in its frenzy: feeding, or after the nearest living thing, or eating what lies dead beside it. */
  private hunt(r: Resident, mind: WereMind, now: number, visible: boolean): void {
    const g = this.g, s = this.s;
    // The beast cannot yield nor flee: come round, or broken, it hunts on (Stage L1: a fight to the death).
    if (r.plight === 'yielded' || r.plight === 'fleeing') this.s.people.release(r);
    if (r.plight || r.fight || (mind.feeding ?? 0) > now) return;
    const name = this.beastOf(r)?.name ?? 'beast';
    // What lies dead at hand: eaten.
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = r.x + dx, y = r.y + dy, body = g.ground.at(x, y).find((i) => i.def === 'carcass' || i.def === 'corpse');
      if (!body) continue;
      const [top, ...inner] = g.ground.take(x, y, body.uid);
      for (const c of inner) if (c.loc && 'parent' in c.loc && c.loc.parent === top.uid) g.ground.put(x, y, [c]);
      mind.feeding = now + 120;
      r.nextAt = Math.max(r.nextAt, now + 120);
      if (visible) g.say(`The ${name} tears into the ${top.def === 'corpse' ? 'body' : 'carcass'} and feeds.`, undefined, 'hurt');
      g.refresh();
      return;
    }
    // The nearest living thing: a person, a beast, or the wanderer.
    let best: { foe: string; o?: Resident; d: number } | null = null;
    if (!s.state.dead && g.z === r.z) {
      const d = chebXY(r.x, r.y, g.px, g.py);
      if (d <= FRENZY_R) best = { foe: 'player', d };
    }
    for (const o of s.people.all()) {
      if (o === r || !o.present || o.z !== r.z || this.changed(o) || s.strife.spared(o.p.id) || o.actor.get(Health)?.dead) continue;
      const d = chebXY(r.x, r.y, o.x, o.y);
      if (d <= FRENZY_R && (!best || d < best.d)) best = { foe: o.p.id, o, d };
    }
    if (r.z === s.fauna.lv) for (const a of s.fauna.all()) {
      if (a.health?.dead) continue;
      const d = chebXY(r.x, r.y, a.x, a.y);
      if (d <= FRENZY_R && (!best || d < best.d)) best = { foe: `b:${a.id}`, d };
    }
    if (!best) return;
    s.strife.start(r, 'kill', best.foe, now);
    if (!r.fight) return;
    if (best.foe === 'player') {
      if (visible) g.say(`The ${name} catches your scent, and comes at you!`, undefined, 'hurt');
      return;
    }
    // The one set on, and those about, answer it as for the wanderer (game/law/rescue.ts, `setUpon`).
    const o = best.o;
    if (visible || (o && g.isVisible(o.x, o.y))) g.say(`The ${name} springs at ${o ? callName(o, s.people.opinions) : 'a beast'}!`, undefined, 'hurt');
  }

  export(): WerefolkSave {
    return { ...(this.forced.size ? { forced: [...this.forced] } : {}), ...(this.bitten.size ? { bitten: [...this.bitten] } : {}), ...(this.mastery.size ? { mastery: [...this.mastery] } : {}) };
  }

  import(d: WerefolkSave | undefined): void {
    this.forced = new Map(d?.forced ?? []);
    this.bitten = new Map(d?.bitten ?? []);
    this.mastery = new Map(d?.mastery ?? []);
    this.minds.clear();
    this.shown.clear();
  }
}
