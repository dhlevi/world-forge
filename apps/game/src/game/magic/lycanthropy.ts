/**
 * Lycanthropy on the wanderer (docs/design/magic.md, Stage L1; the user's design, 20 December 2026),
 * held by the casting (game/magic/magic.ts, `Spellcasting.lycan`), with the weres of the world in
 * `Lycanthropy.folk` (game/magic/werefolk.ts).
 *
 * - **Caught** from the wounding blow of a were (a person in the beast's shape, or the werewolf of the
 *   wild): resisted by Constitution. It is a curse, "The Wolf's Bite", of the kind that bit.
 * - **The change** comes on the nights of the full moon, until dawn: all that is carried falls, and
 *   what is worn of clothes is torn to rags; the beast heals its wounds as it goes. An amulet worn with
 *   Protect and Curse laid in it may hold the change off (a tenth a point of power). Out of the beast's
 *   shape, wounds still heal twice as fast; silver burns the cursed always.
 * - **The frenzy:** at first the beast is its own master: it hunts the nearest person or beast, kills,
 *   and eats, and the wanderer's keys do nothing (screens/play.ts). Each change survived, and Willpower,
 *   build mastery: every minute of a change the wanderer may take the beast in hand, for the rest of
 *   the night.
 * - **Seen or not:** a change no one sees makes the beast a stranger (a disguise: game/law/outfits.ts),
 *   its deeds not the wanderer's; one seen, and those who saw it know.
 * - **Cures:** Unbind with Curse at power 9; slaying the were that gave the bite before the third full
 *   moon; a wolfsbane draught (game/alchemy: a poison, and only sure before the first change); and a
 *   great temple's rite (game/town/conversation.ts).
 *
 * Proposed numbers, to tune in play.
 */
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';
import { Magic, Traits, type CurseOn } from '../../actors/components/index';
import { Health } from '../../actors/health';
import { Inventory } from '../../actors/items/inventory';
import { defOf, type Item } from '../../actors/items/item';
import {
  AMULET_PER, CONTROL_TRY_S, controlChance, CURE_POWER, DRAUGHT_CURE, FRENZY_MS, FRENZY_R, fullMoon, INFECT, MASTERY_STEP, RITE_DAYS, RITE_FEE, RITE_PIETY,
  SILVER_SEV, SLAY_MOONS, WERE, type WereKind,
} from '../../rules/lycanthropy';
import { an, chebXY } from '../../util';
import type { Resident } from '../../world/population';
import type { Animal } from '../../world/fauna';
import { foeXY, type Foe } from '../combat/foes';
import { Werefolk, type WerefolkSave } from './werefolk';
import type { Spellcasting } from './magic';
import type { PlaySession } from '../session';

/** The wanderer's curse: its kind, who gave it (by key) and when, the changes survived, mastery, and the full moons since. */
export interface LycanState {
  kind: WereKind;
  by: string;
  byName: string;
  at: number;
  changes: number;
  mastery: number;
  moons: number;
  /** The day of the last full moon counted. */
  moonDay?: number;
  /** In the beast's shape now: until dawn, whether the beast is its own master, and the night it began. */
  changed?: { until: number; frenzy: boolean; nextTry: number; seen: boolean };
  /** The night the change was last held off (by an amulet). */
  heldOff?: number;
}

export interface LycanSave {
  me?: LycanState;
  folk?: WerefolkSave;
}

export class Lycanthropy {
  readonly folk: Werefolk;
  me: LycanState | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastNo = 0;

  constructor(private readonly s: PlaySession, mc: Spellcasting) {
    this.folk = new Werefolk(s, mc);
  }

  private get g() {
    return this.s.game;
  }

  private magic(): Magic | undefined {
    return this.s.player?.get(Magic);
  }

  // ---- Caught ------------------------------------------------------------------------------------

  /** The wanderer is wounded by a were (game/combat/fights.ts): the curse may pass (Constitution). Returns whether it did. */
  woundedBy(kind: WereKind, by: string, byName: string): boolean {
    const a = this.s.player, m = this.magic();
    if (!a || !m || this.me) return false;
    const con = a.get(Traits)?.get('constitution') ?? 10;
    if (this.g.dice.random() >= INFECT * Math.max(0.2, 1 - (con - 10) * 0.04)) return false;
    this.me = { kind, by, byName, at: this.g.time, changes: 0, mastery: 0, moons: 0 };
    const c: CurseOn = { type: 'lycanthropy', lift: 'magic', by: byName, byId: by, at: this.g.time };
    m.d.curses = [...(m.d.curses ?? []), c];
    a.changed();
    this.g.say('The wound burns as no wound should, and a fever runs through your blood.', undefined, 'hurt');
    return true;
  }

  /** The kind of were a beast is (the werewolf of the wild), if any. */
  beastKind(a: Animal): WereKind | null {
    return a.s.id === 'werewolf' ? 'wolf' : null;
  }

  /** A person's blow, or a beast's bite, at the wanderer has wounded them (game/combat/fights.ts). */
  onWounded(from: { person?: Resident; beast?: Animal }, weapon: Item | null): void {
    const g = this.g;
    // Silver burns the cursed.
    if (this.me && weapon?.stuff === 'silver') {
      // The beast's hide turns no silver: the form's share of wounds is set aside for it.
      const m = this.magic(), share = m?.formShare;
      if (m) m.formShare = undefined;
      this.s.health()?.hurt({ kind: 'burn', sev: SILVER_SEV, part: 'torso', cause: 'silver', now: g.time });
      if (m) m.formShare = share;
      g.say('The silver burns you like fire.', undefined, 'hurt');
    }
    if (from.person) {
      const r = from.person, k = this.folk.kindOf(r);
      if (k && this.folk.changed(r)) this.woundedBy(k, `p:${r.p.id}`, r.p.name);
    } else if (from.beast) {
      const k = this.beastKind(from.beast);
      if (k) this.woundedBy(k, `b:${from.beast.id}`, `${an(from.beast.s.name)}`);
    }
  }

  /** The wanderer's blow in the beast's shape has wounded one (game/combat/fights.ts): a person may be bitten. */
  onBite(f: Foe): void {
    if (!this.me?.changed || f.kind !== 'person') return;
    if (this.folk.bite(f.r, this.me.kind) && this.g.isVisible(f.r.x, f.r.y)) this.g.say(`Your teeth find ${f.r.p.given}: the curse goes into the wound.`);
  }

  /** Whether the wanderer bears the curse. */
  cursed(): boolean {
    return !!this.me;
  }

  // ---- The change ----------------------------------------------------------------------------------

  /** Whether the beast has the wanderer now (no keys heeded). */
  frenzied(): boolean {
    return !!this.me?.changed?.frenzy;
  }

  /** The next dawn after a time (the end of the night). */
  private dawnAfter(t: number): number {
    for (let x = t; x < t + 20 * 3600; x += 600) if (this.s.weather.sky(x).sun.phase !== 'night') return x;
    return t + 8 * 3600;
  }

  /** An amulet worn against the curse (Protect with Curse laid in it): its chance to hold the change off. */
  private amulet(): { name: string; p: number } | null {
    const inv = this.s.player?.get(Inventory);
    const it = inv?.d.items.find((i) => i.loc?.at === 'worn' && i.imbued?.spell.effect === 'protect' && i.imbued.spell.elements.includes('curse'));
    return it ? { name: it.name ?? defOf(it).name, p: Math.min(0.9, (it.imbued!.spell.power ?? 1) * AMULET_PER) } : null;
  }

  /** The change comes: all carried falls, clothes are torn, and the beast stands there until dawn. */
  change(): string {
    const me = this.me, a = this.s.player, m = this.magic(), g = this.g;
    if (!me || !a || !m) return '';
    const sp = SPECIES_BY_ID.get(WERE[me.kind].species);
    if (!sp) return '';
    if (m.d.shape) this.s.shapes.revert('again');
    const inv = a.get(Inventory);
    const fell: Item[] = [];
    let torn = 0;
    for (const it of [...(inv?.d.items ?? [])]) {
      if (!it.loc || it.loc.at === 'in' || it.loc.at === 'strap') continue;
      const worn = it.loc.at === 'worn';
      const tree = inv!.drop(it.uid);
      // What is worn of clothes is torn to rags; the rest falls.
      if (worn && defOf(it).kind === 'clothing') {
        torn++;
        fell.push(...tree.slice(1));
      } else fell.push(...tree);
    }
    if (fell.length) g.ground.put(g.px, g.py, fell);
    const until = this.dawnAfter(g.time);
    m.d.shape = { species: sp.id, since: g.time, until, power: 10, meld: 'none', spell: 'the curse of the beast', lockedUntil: until, ...(fell.length ? { dropped: { x: g.px, y: g.py, z: g.z, n: fell.length } } : {}) };
    // Seen, or not: unseen, the beast is a stranger (a disguise); seen, they know it is you.
    const seers = this.s.justice.seers(g.px, g.py, g.z);
    const seen = seers.length > 0;
    if (!seen) this.s.outfits.glamour = { name: `the ${WERE[me.kind].beast} of ${this.s.justice.settlement()?.name ?? 'the wild'}`, quality: 90, until: until + 600 };
    else {
      for (const r of seers) this.s.people.opinions.add(r.p.id, r.p.name, 'saw them become a beast', -40, g.time, 120);
      // Known by face for a were in this town from now on (game/magic/sightings.ts).
      this.s.magic.sightings.outWanderer('were', 'They saw you become the beast');
    }
    const frenzy = g.dice.random() >= controlChance(me.mastery, a.get(Traits)?.get('willpower') ?? 10);
    me.changed = { until, frenzy, nextTry: g.time + CONTROL_TRY_S, seen };
    a.changed();
    g.refresh();
    this.startFrenzy();
    return `The full moon rises, and the curse takes you: your bones crack and lengthen, ${torn ? 'your clothes tear away, ' : ''}and you are ${an(sp.name)}${fell.length ? ', all you carried fallen about you' : ''}${seen ? ', and they saw it' : ''}.${frenzy ? ' The beast has you: you cannot master it.' : ' You hold the beast in hand, barely.'}`;
  }

  /** Dawn: the wanderer is themself again, naked and spent. */
  private end(): void {
    const me = this.me, g = this.g, a = this.s.player;
    if (!me?.changed) return;
    const seen = me.changed.seen;
    me.changed = undefined;
    me.changes++;
    me.mastery = Math.min(1, me.mastery + MASTERY_STEP + Math.max(0, ((a?.get(Traits)?.get('willpower') ?? 10) - 10) * 0.01));
    if (this.s.outfits.glamour?.name.startsWith('the ')) this.s.outfits.glamour = null;
    this.stopFrenzy();
    g.say(`Dawn: the beast lets you go, and you wake as yourself, naked and aching${seen ? '' : ', with no one the wiser'}. You remember a little more of the night than the last time.`, undefined, 'hurt');
  }

  // ---- The frenzy -----------------------------------------------------------------------------------

  private startFrenzy(): void {
    if (this.timer || typeof window === 'undefined') return;
    this.timer = setInterval(() => {
      if (this.s.state.dead || !this.frenzied()) return this.stopFrenzy();
      if (this.s.state.mode !== 'local') return;
      this.beastTurn();
      this.s.redraw();
    }, FRENZY_MS);
  }

  /** Stops the frenzy's driving (the change over, or the game closed). */
  stopFrenzy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** The beast acts on its own: eats what lies dead beside it, else goes at the nearest living thing. Returns what it did. */
  beastTurn(): 'eat' | 'attack' | 'step' | 'none' {
    const g = this.g;
    if (!this.frenzied()) return 'none';
    // What lies dead at hand: eaten.
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = g.px + dx, y = g.py + dy, body = g.ground.at(x, y).find((i) => i.def === 'carcass' || i.def === 'corpse');
      if (!body || (this.s.needs()?.bars().hunger ?? 0) > 0.95) continue;
      const [top, ...inner] = g.ground.take(x, y, body.uid);
      for (const c of inner) if (c.loc && 'parent' in c.loc && c.loc.parent === top.uid) g.ground.put(x, y, [c]);
      this.s.needs()?.eat(1500);
      g.time += 120;
      const seen = this.s.justice.seers(g.px, g.py, g.z).length;
      if (top.def === 'corpse' && seen) this.s.law.crime(this.s.justice.settlement() ?? { id: 'wild', name: 'the wild' }, 'murder', 'the dead', seen, g.time);
      g.say(`The beast tears into the ${top.def === 'corpse' ? 'body' : 'carcass'} and feeds.`, undefined, 'hurt');
      g.refresh();
      return 'eat';
    }
    // The nearest living thing in sight.
    let best: Foe | null = null, bd = FRENZY_R + 1;
    for (const r of this.s.people.all()) if (r.present && r.z === g.z && g.isVisible(r.x, r.y) && !this.s.shapes.hides(r)) {
      const d = chebXY(r.x, r.y, g.px, g.py);
      if (d < bd) [best, bd] = [{ kind: 'person', r }, d];
    }
    if (g.z === this.s.fauna.lv) for (const a of this.s.fauna.all()) if (!a.health?.dead && g.isVisible(a.x, a.y)) {
      const d = chebXY(a.x, a.y, g.px, g.py);
      if (d < bd) [best, bd] = [{ kind: 'beast', a }, d];
    }
    if (best && bd <= 1) {
      this.s.fights.attack(best);
      g.refresh();
      return 'attack';
    }
    const at = best ? foeXY(best) : null;
    const dx = at ? Math.sign(at.x - g.px) : Math.round(g.dice.random() * 2 - 1), dy = at ? Math.sign(at.y - g.py) : Math.round(g.dice.random() * 2 - 1);
    if ((dx || dy) && g.move(dx, dy, true)) {
      g.refresh();
      return 'step';
    }
    g.wait();
    g.refresh();
    return 'none';
  }

  /** A key pressed while the beast has the wanderer (screens/play.ts): nothing is done; now and then, said so. */
  refuse(): void {
    if (performance.now() - this.lastNo < 3000) return;
    this.lastNo = performance.now();
    this.g.say('The beast does not heed you. (Your Willpower may win it back; or wait for dawn.)');
  }

  // ---- As time passes -----------------------------------------------------------------------------

  tick(now: number): void {
    const g = this.g, me = this.me, m = this.magic();
    this.folk.tick(now);
    if (!me || !m) return;
    // The curse lifted another way (a wish, a blessing of some power): it is gone.
    if (!(m.d.curses ?? []).some((c) => c.type === 'lycanthropy')) return this.cure(null);
    const sky = this.s.weather.sky(now), full = fullMoon(sky.moon.phase);
    // The full moons since the bite (for slaying the one who gave it).
    const day = Math.floor(now / 86400);
    if (full && (me.moonDay === undefined || day - me.moonDay > 5)) {
      me.moonDay = day;
      me.moons++;
    }
    if (me.changed) {
      // The change over (dawn, or Moonlight called the wanderer back).
      if (!m.d.shape) return this.end();
      // The beast seen about: a were, folk say; who, only if they saw the change.
      if (this.s.justice.seers(g.px, g.py, g.z).length) this.s.magic.sightings.seen('were', me.changed.seen ? 'wanderer' : '', me.changed.seen);
      // The beast mends its wounds.
      const h = this.s.health();
      for (const w of h?.d.wounds ?? []) if (!w.ruin) w.sev = Math.max(0, w.sev - 0.2);
      if (h) h.d.wounds = h.d.wounds.filter((w) => w.sev > 0.2 || w.ruin);
      // A try at mastering the beast.
      if (me.changed.frenzy && now >= me.changed.nextTry) {
        me.changed.nextTry = now + CONTROL_TRY_S;
        if (g.dice.random() < controlChance(me.mastery, this.s.player?.get(Traits)?.get('willpower') ?? 10)) {
          me.changed.frenzy = false;
          this.stopFrenzy();
          g.say('You take hold of the beast: it is still the beast\'s body, but your will moves it now, until dawn.');
        }
      }
      return;
    }
    // Wounds heal twice as fast in the cursed (as grace does).
    const h = this.s.player?.get(Health);
    if (h) h.d.graceUntil = Math.max(h.d.graceUntil ?? 0, now + 600);
    // The full moon's night: the change, unless an amulet holds it off.
    if (full && sky.sun.phase === 'night' && this.s.state.mode === 'local' && me.heldOff !== day) {
      const am = this.amulet();
      if (am && g.dice.random() < am.p) {
        me.heldOff = day;
        g.say(`The full moon pulls at your blood, but your ${am.name} burns cold against your skin, and holds the beast down.`);
        return;
      }
      g.say(this.change(), undefined, 'hurt');
    }
  }

  /** Whether the change is upon the wanderer now (game/wanderer/body-care.ts wakes them for it). */
  stirs(): boolean {
    const me = this.me, now = this.g.time;
    if (!me || me.changed || me.heldOff === Math.floor(now / 86400)) return false;
    const sky = this.s.weather.sky(now);
    return fullMoon(sky.moon.phase) && sky.sun.phase === 'night';
  }

  // ---- Cures ----------------------------------------------------------------------------------------

  /** The curse lifted. Returns the words. */
  cure(why: string | null): void {
    const m = this.magic();
    if (m) m.d.curses = (m.d.curses ?? []).filter((c) => c.type !== 'lycanthropy');
    const was = this.me;
    this.me = null;
    // Cured: the towns' tales of the wanderer as a were are let go (game/magic/sightings.ts).
    if (was) this.s.magic.sightings.forget('wanderer', 'were');
    this.stopFrenzy();
    if (was?.changed && m?.d.shape) this.s.shapes.revert('dispel');
    this.s.player?.changed();
    if (why) this.g.say(`${why}: the curse of the beast is gone from your blood.`);
  }

  /** Unbind with Curse at a power (game/magic/cursing.ts asks): whether it is strong enough. */
  liftsAt(power: number): boolean {
    return power >= CURE_POWER;
  }

  /** One slain (a person by `p:` id, a beast by `b:` id): the were that gave the bite, before the third full moon, lifts it. */
  slain(key: string): void {
    const me = this.me;
    if (!me || me.by !== key) return;
    if (me.moons >= SLAY_MOONS) {
      this.g.say('The one who gave you the bite is dead, but too many full moons have passed: the curse is yours now.');
      return;
    }
    this.cure('The one who gave you the bite is dead');
  }

  /** A wolfsbane draught drunk (game/alchemy/alchemy.ts): a cure, more surely before the first change. Returns the words. */
  draught(): string {
    const me = this.me;
    if (!me) return '';
    const p = me.changes ? DRAUGHT_CURE.after : DRAUGHT_CURE.before;
    if (this.g.dice.random() < p) {
      this.cure(null);
      return 'The bitter draught burns through your blood, and something in it dies: the curse of the beast is gone.';
    }
    return 'The bitter draught burns through your blood, but the beast in it does not die.';
  }

  /** A great temple's rite (game/town/conversation.ts): the option a priest gives, if any. */
  riteOffer(r: Resident): { label: string; why: string | null } | null {
    if (!this.me || !/priest|abbot|abbess|bishop/i.test(r.p.trade)) return null;
    const site = this.s.settlementSite();
    const money = this.s.player?.get(Inventory)?.money() ?? 0;
    const why = site?.tier !== 'city' ? 'Only a great temple of a city can work that rite.'
      : this.s.devotion.clergyRefuse() ?? (this.s.devotion.piety() < RITE_PIETY ? 'They will not work it for one so slight in the faith.' : money < RITE_FEE ? 'You have not the offering.' : null);
    return { label: `Will you work the great rite against the curse of the beast? (${RITE_FEE} copper, and ${RITE_DAYS} days of prayer and fasting)`, why };
  }

  /** The great rite: the offering, the days, and the curse gone. Returns the words. */
  rite(): string {
    const inv = this.s.player?.get(Inventory);
    if (!this.me || !inv?.pay(RITE_FEE)) return 'You have not the offering.';
    this.g.time += RITE_DAYS * 86400;
    const n = this.s.needs();
    if (n) {
      n.d.stomachKcal = 0;
      n.d.reserveKcal = Math.min(n.d.reserveKcal, 300);
    }
    this.cure(null);
    this.g.updateHud();
    return `For ${RITE_DAYS} days you pray and fast in the temple while the priests chant over you. On the last night the full weight of the god falls on you, and the beast in your blood howls and is gone.`;
  }

  // ---- Saving -----------------------------------------------------------------------------------

  export(): LycanSave {
    const folk = this.folk.export();
    return { ...(this.me ? { me: { ...this.me } } : {}), ...(Object.keys(folk).length ? { folk } : {}) };
  }

  import(d: LycanSave | undefined): void {
    this.stopFrenzy();
    this.me = d?.me ? { ...d.me } : null;
    this.folk.import(d?.folk);
    if (this.me?.changed?.frenzy) this.startFrenzy();
  }
}

