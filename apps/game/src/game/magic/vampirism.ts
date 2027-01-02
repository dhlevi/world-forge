/**
 * Vampirism on the wanderer (docs/design/vampirism.md, Stage V1; the user's design, 21 December 2026),
 * held by the casting (game/magic/magic.ts, `Spellcasting.vamp`).
 *
 * - **Caught** from the wounding bite of a katakan (or, in V2, a vampire): resisted by Constitution.
 *   It is a curse, "The Red Thirst", and it takes hold at the next dawn.
 * - **The body:** no hunger, no thirst for food or water (food tastes of ash), but tiring and sleep
 *   as ever; no ageing; silver cannot be worn or held, and a silver blade burns.
 * - **The thirst:** the days since the last full drink. The longer, the stronger (strength, agility,
 *   healing, sight in the dark; unseen at night when sneaking from Starved), but the more monstrous
 *   the look, the harder the sun (dazzled, then tiring, then burning), and, from Starved, those near
 *   know what the wanderer is and fear them; Ravenous, the watch come to kill. At 14 days the life
 *   ends: a katakan stands where the wanderer was.
 * - **Drinking**, from the helpless (yielded, fallen, bound or asleep) or the willing: a sip, a full
 *   drink (they faint), or draining them (they die). Seen, it is assault or murder, and those who saw
 *   know. A fresh-killed beast's blood holds the thirst off half a day. Blood is a craving
 *   (game/alchemy: dependence and withdrawal, as with drink).
 * - **Held off:** an amulet worn with Protect and Curse laid in it slows the thirst.
 * - **Cures:** Unbind with Curse at power 10; slaying the one that gave the bite within 30 days.
 *
 * Proposed numbers, to tune in play.
 */
import { Identity, Magic, Traits, type CurseOn } from '../../actors/components/index';
import { glare, setCursePallor, setSunSpec } from '../../actors/daylight';
import { Health } from '../../actors/health';
import { Inventory } from '../../actors/items/inventory';
import { defOf, itemName, type Item } from '../../actors/items/item';
import {
  AMULET_MOST, AMULET_PER, FANGS_SEV, BEAST_DAYS, CRAVE, CURE_POWER, DRAIN_SPARE, DRINKS, INFECT, isSilver, KNOWN_R, SILVER_SEV, SLAY_DAYS, stageAt, SUN_BURN,
  SUN_SKILL, SUN_TIRE, THE_END_DAYS, THIRST_STAGES, VAMPIRE_BEASTS, WILLING, type DrinkKind, type ThirstStage,
} from '../../rules/vampirism';
import { setBlowMore } from '../../rules/combat';
import { an, cap, chebXY, DAY } from '../../util';
import { callName, healthOf, isWatch } from '../../world/folk-fight';
import type { Resident } from '../../world/population';
import type { Animal } from '../../world/fauna';
import { Vampfolk, type VampfolkSave } from './vampfolk';
import type { PlaySession } from '../session';

const YEAR = 365 * DAY;
/** A carcass is fresh enough to drink from for so long (days of keeping: an hour or two). */
const FRESH_DAYS = 0.08;

/** The wanderer's curse: who gave the bite and when, when it takes hold, the thirst (days), and who knows. */
export interface VampState {
  by: string;
  byName: string;
  at: number;
  /** When the curse takes hold (the dawn after the bite), and whether it has. */
  holdAt: number;
  turned: boolean;
  /** Days of thirst (below 0: more than sated), and the time it was last counted. */
  thirst: number;
  lastAt: number;
  /** The stage last told. */
  told?: ThirstStage;
  /** The ids of those who know what the wanderer is. */
  known: string[];
  /** The sun's burning gathered toward a wound. */
  burn?: number;
}

export interface VampSave {
  me?: VampState;
  folk?: VampfolkSave;
}

export class Vampirism {
  me: VampState | null = null;
  /** Carcasses already drunk from (not saved: a carcass soon goes cold). */
  private drunkBeasts = new Set<string>();
  private lookedAt = 0;

  /** The vampires of the world (Stage V2). */
  readonly folk: Vampfolk;

  constructor(private readonly s: PlaySession) {
    this.folk = new Vampfolk(s, this);
    // The wanderer's fangs, unarmed, while the curse has them (rules/combat.ts).
    setBlowMore((inv) => (this.vampire() && inv === this.s.player?.get(Inventory) ? { id: 'natural:fangs', name: 'Bite with your fangs', kind: 'bite', sev: FANGS_SEV, seconds: 1.3, deep: 0.35, reach: 1, skill: 'unarmed', with: 'your fangs', verb: 'bite' } : null));
  }

  /** The wanderer's fangs have wounded a person (game/combat/fights.ts): the curse may pass. */
  onBite(r: Resident): void {
    if (this.vampire() && this.folk.bite(r) && this.g.isVisible(r.x, r.y)) this.g.say(`Your fangs find ${r.p.given}: the cold of the curse goes into the wound.`);
  }

  private get g() {
    return this.s.game;
  }

  private magic(): Magic | undefined {
    return this.s.player?.get(Magic);
  }

  /** Whether the curse has the wanderer (taken hold). */
  vampire(): boolean {
    return !!this.me?.turned;
  }

  /** Whether the wanderer bears the curse at all (taken hold or not). */
  cursed(): boolean {
    return !!this.me;
  }

  /** The thirst's stage now (null: no vampire). */
  stage(): (typeof THIRST_STAGES)[number] | null {
    return this.me?.turned ? stageAt(this.me.thirst) : null;
  }

  // ---- Caught ------------------------------------------------------------------------------------

  /** The next dawn after a time. */
  private dawnAfter(t: number): number {
    let x = t;
    // Out of the night first (a bite by day waits for the next dawn).
    while (x < t + 30 * 3600 && this.s.weather.sky(x).sun.phase !== 'night') x += 600;
    for (; x < t + 40 * 3600; x += 600) if (this.s.weather.sky(x).sun.phase !== 'night') return x;
    return t + 12 * 3600;
  }

  /** The wanderer is bitten by one who bears the thirst (game/combat/fights.ts): the curse may pass (Constitution). */
  bittenBy(by: string, byName: string): boolean {
    const a = this.s.player, m = this.magic();
    if (!a || !m || this.me) return false;
    const con = a.get(Traits)?.get('constitution') ?? 10;
    if (this.g.dice.random() >= INFECT * Math.max(0.2, 1 - (con - 10) * 0.04)) return false;
    const now = this.g.time;
    this.me = { by, byName, at: now, holdAt: this.dawnAfter(now), turned: false, thirst: 0, lastAt: now, known: [] };
    const c: CurseOn = { type: 'vampirism', lift: 'magic', by: byName, byId: by, at: now };
    m.d.curses = [...(m.d.curses ?? []), c];
    a.changed();
    this.g.say('The bite goes cold, then colder; a chill creeps from it into your blood.', undefined, 'hurt');
    return true;
  }

  /** A beast's bite, or a person's blow, has wounded the wanderer (game/combat/fights.ts). */
  onWounded(from: { beast?: Animal; person?: Resident }, weapon: Item | null): void {
    if (this.me?.turned && weapon && isSilver(weapon)) {
      this.s.health()?.hurt({ kind: 'burn', sev: SILVER_SEV, part: 'torso', cause: 'silver', now: this.g.time });
      this.g.say('The silver sears your flesh like a brand.', undefined, 'hurt');
    }
    if (from.beast && VAMPIRE_BEASTS.has(from.beast.s.id)) this.bittenBy(`b:${from.beast.id}`, `${an(from.beast.s.name)}`);
    // A higher vampire's fangs (Stage V2).
    if (from.person && this.folk.isVampire(from.person)) this.bittenBy(`p:${from.person.p.id}`, from.person.p.name);
  }

  /** The curse takes hold at dawn: the body changes. */
  private turn(): void {
    const me = this.me, a = this.s.player, g = this.g;
    if (!me || !a) return;
    me.turned = true;
    me.thirst = 0;
    me.lastAt = g.time;
    const id = a.get(Identity);
    if (id && id.d.agelessFrom === undefined) id.d.agelessFrom = g.time;
    // Silver worn or held is torn off and cast down.
    const inv = a.get(Inventory);
    const cast: string[] = [];
    for (const it of [...(inv?.d.items ?? [])]) {
      if ((it.loc?.at === 'worn' || it.loc?.at === 'hand') && isSilver(it)) {
        inv!.drop(it.uid);
        it.loc = undefined;
        g.ground.put(g.px, g.py, [it]);
        cast.push(itemName(it));
      }
    }
    this.refresh();
    a.changed();
    g.say(`The sun rises, and you feel it on your skin like a fever. Your heart beats slow, then hardly at all; your teeth ache, and the smell of food turns your stomach. You hunger for something else now.${cast.length ? ` The ${cast.join(' and the ')} burns you, and you tear ${cast.length > 1 ? 'them' : 'it'} off.` : ''}`, undefined, 'hurt');
  }

  // ---- The body -----------------------------------------------------------------------------------

  /** What the curse does to the body each moment: silver, the sun's spec, fed and watered. */
  private refresh(): void {
    const a = this.s.player, st = this.stage();
    const inv = a?.get(Inventory);
    if (inv) inv.silverBurns = !!st;
    if (a) setCursePallor(a, st?.pallor ?? 0);
    if (a) setSunSpec(a, st ? { skill: SUN_SKILL, sight: 0.25, tire: st.id === 'sated' ? 0 : SUN_TIRE, words: 'burned by the sun' } : null);
    const n = this.s.needs();
    if (st && n) {
      n.d.nourish = 100;
      n.d.hydrated = 100;
      n.d.reserveKcal = Math.max(n.d.reserveKcal, 1600);
      n.d.hydrationL = Math.max(n.d.hydrationL, 2);
    }
  }

  /** The traits the thirst raises (game/magic/cantrips.ts, refreshBody adds them in). */
  boost(): Record<string, number> {
    const st = this.stage();
    return st ? { strength: st.str, ...(st.agi ? { agility: st.agi } : {}) } : {};
  }

  /** How far the wanderer sees in the dark (game/magic/magic.ts, darkSight). */
  darkSight(): number {
    return this.stage()?.dark ?? 0;
  }

  /** How seen the wanderer is (game/magic/magic.ts, veil): from Starved, sneaking in the night, hardly at all. */
  veil(): number {
    const st = this.stage();
    if (!st || (st.id !== 'starved' && st.id !== 'ravenous') || !this.g.sneaking) return 1;
    return this.s.weather.sky(this.g.time).sun.phase === 'night' ? 0.25 : 1;
  }

  /** Why food will not do (screens/inventory.ts), or null. */
  whyNoFood(it: Item): string | null {
    if (!this.vampire()) return null;
    const f = defOf(it).food;
    return f && f.kcal > 0 ? `The ${itemName(it)} tastes of ash in your mouth, and you cannot keep it down. It is blood you want.` : null;
  }

  /** How the wanderer looks now (for looking at oneself, and others' seeing). */
  looks(): string {
    const st = this.stage();
    return st ? `You are ${st.looks}.` : '';
  }

  /** The amulet worn against the curse: how much it slows the thirst (0 to a half). */
  private amulet(): { name: string; slow: number } | null {
    const inv = this.s.player?.get(Inventory);
    const it = inv?.d.items.find((i) => i.loc?.at === 'worn' && i.imbued?.spell.effect === 'protect' && i.imbued.spell.elements.includes('curse'));
    return it ? { name: it.name ?? defOf(it).name, slow: Math.min(AMULET_MOST, (it.imbued!.spell.power ?? 1) * AMULET_PER) } : null;
  }

  // ---- As time passes -----------------------------------------------------------------------------

  tick(now: number): void {
    const me = this.me, m = this.magic(), g = this.g;
    this.folk.tick(now);
    if (!me || !m) return;
    // The curse lifted another way: it is gone.
    if (!(m.d.curses ?? []).some((c) => c.type === 'vampirism')) return this.cure(null);
    if (!me.turned) {
      if (now >= me.holdAt) this.turn();
      return;
    }
    this.mask(now);
    const dt = Math.max(0, now - me.lastAt);
    me.lastAt = now;
    const am = this.amulet();
    me.thirst += (dt / DAY) * (1 - (am?.slow ?? 0));
    if (me.thirst >= THE_END_DAYS) return this.end();
    const st = stageAt(me.thirst);
    this.refresh();
    if (st.id !== (me.told ?? 'sated')) {
      const up = THIRST_STAGES.findIndex((x) => x.id === st.id) > THIRST_STAGES.findIndex((x) => x.id === (me.told ?? 'sated'));
      me.told = st.id;
      this.s.player?.changed();
      if (up) {
        g.say(st.id === 'thirsting' ? 'The thirst is on you: your strength grows, your skin greys, and your eyes redden.'
          : st.id === 'starved' ? 'You are starved of blood. You are stronger and quicker than you have ever been, and wounds close as you watch, but the sun burns you now, and anyone who looks at you will know what you are.'
            : 'The hunger is all of you now: you are a monster to look at, the sun scorches you, and the watch will kill you on sight. Drink soon, or be lost.', undefined, 'hurt');
      } else g.say('The blood warms you: you look almost as you did, and the sun is only bright.');
    }
    // Healing: twice as fast and more as the thirst grows.
    const h = this.s.player?.get(Health);
    if (h && st.heal >= 2) {
      h.d.graceUntil = Math.max(h.d.graceUntil ?? 0, now + 600);
      if (st.heal > 2) {
        for (const w of h.d.wounds) if (!w.ruin) w.sev = Math.max(0, w.sev - (dt / 3600) * 0.3 * (st.heal - 2));
        h.d.wounds = h.d.wounds.filter((w) => w.sev > 0.1 || w.ruin);
      }
    }
    // The sun burns, from Starved.
    const a = this.s.player, gl = a ? glare(a) : 0;
    if (SUN_BURN[st.id] > 0 && gl > 0.3) {
      me.burn = (me.burn ?? 0) + (dt / 3600) * SUN_BURN[st.id] * gl;
      if (me.burn >= 1) {
        const sev = Math.floor(me.burn);
        me.burn -= sev;
        this.s.health()?.hurt({ kind: 'burn', sev, part: 'head', cause: 'the sun', now });
        g.say('The sun blisters your skin: get out of the light!', undefined, 'hurt');
      }
    } else me.burn = 0;
    // From Starved, those near see what the wanderer is.
    if ((st.id === 'starved' || st.id === 'ravenous') && now - this.lookedAt >= 30) {
      this.lookedAt = now;
      this.seen();
    }
  }

  /**
   * Monstrous (from Starved), the wanderer's face is not their own (a disguise: "the vampire of the
   * town", game/law/outfits.ts). Those who see it cry vampire and run, and the watch come to kill;
   * only one who has met the wanderer knows the face, and outs them (game/magic/sightings.ts).
   */
  private seen(): void {
    const g = this.g, me = this.me!, sg = this.s.magic.sightings;
    for (const r of this.s.justice.seers(g.px, g.py, g.z)) {
      if (chebXY(r.x, r.y, g.px, g.py) > KNOWN_R || r.plight || healthOf(r, g.time).dead || this.folk.isVampire(r)) continue;
      const fresh = !me.known.includes(r.p.id), knows = this.s.people.opinions.knows(r.p.id, 'self');
      if (fresh) me.known.push(r.p.id);
      if (knows) {
        if (fresh) this.s.people.opinions.add(r.p.id, r.p.name, 'saw what you are: a drinker of blood', -40, g.time, 120, false);
        sg.outWanderer('vampire', `${cap(callName(r, this.s.people.opinions))} knows your face, monstrous as it is`);
      } else sg.seen('vampire', '', false);
      if (isWatch(r)) {
        if (r.fight?.foe !== 'player') {
          this.s.strife.start(r, 'kill', 'player', g.time);
          if (r.fight && g.isVisible(r.x, r.y)) g.say(`"Monster!" ${callName(r, this.s.people.opinions)} cries, and comes at you to kill.`);
        }
      } else if (fresh && !r.fight) {
        this.s.strife.flee(r, g, true, { x: g.px, y: g.py });
        if (g.isVisible(r.x, r.y)) g.say(`${cap(callName(r, this.s.people.opinions))} sees your face, and runs.`);
      }
    }
  }

  /** Whether the wanderer's face is a monster's now (from Starved): a disguise of itself. */
  monstrous(): boolean {
    const st = this.stage();
    return !!st && (st.id === 'starved' || st.id === 'ravenous');
  }

  /** The monstrous face kept as a disguise while it lasts (game/law/outfits.ts, a glamour), and let go after. */
  private mask(now: number): void {
    const o = this.s.outfits, ours = !!o.glamour && o.glamour.name.startsWith('the vampire of');
    if (this.monstrous()) {
      if (!o.glamour || ours) o.glamour = { name: `the vampire of ${this.s.justice.settlement()?.name ?? 'the night'}`, quality: 90, until: now + 3600 };
    } else if (ours) o.glamour = null;
  }

  /** Those who saw the wanderer drink (or the one drunk from, awake): the face known, or only a monster's. */
  private sawDrink(seers: Resident[], victim: Resident | null): void {
    const sg = this.s.magic.sightings, all = victim ? [...seers, victim] : seers;
    if (!all.length) return;
    const knows = all.some((w) => this.s.people.opinions.knows(w.p.id, 'self'));
    if (this.monstrous() && !knows) sg.seen('vampire', '', false);
    else sg.outWanderer('vampire', 'You were seen at the blood');
  }

  /** The thirst is too long gone without: the life is over, and a katakan stands where the wanderer was. */
  private end(): void {
    const g = this.g;
    this.folk.katakan(g.px, g.py);
    g.say('The thirst takes you at last. What you were is gone; what is left is a katakan, and it goes out into the night to hunt.', undefined, 'hurt');
    this.s.player?.get(Health)?.die('lost to the thirst: a katakan now');
  }

  // ---- Drinking -----------------------------------------------------------------------------------

  /** Whether a person may be drunk from as they are: helpless (yielded, fallen, bound, asleep). */
  helpless(r: Resident): boolean {
    return r.plight === 'yielded' || r.plight === 'down' || r.plight === 'bound' || r.where === 'asleep';
  }

  /** The drinking a vampire may do of a helpless person (game/law/justice.ts, mercyOptions; the field's actions). */
  options(r: Resident): { act: DrinkKind; label: string; why: string | null }[] {
    if (!this.vampire()) return [];
    const blood = healthOf(r, this.g.time).d.blood;
    return (['sip', 'full', 'drain'] as DrinkKind[]).map((k) => ({ act: k, label: `${DRINKS[k].name}${k === 'drain' ? ' (they die)' : k === 'full' ? ' (they faint)' : ''}`, why: blood < 1 ? 'There is too little blood left in them.' : null }));
  }

  /** Drinks of a person. `willing`: they let the wanderer, and no crime is done. Returns the words. */
  drink(r: Resident, kind: DrinkKind, willing = false): string {
    const me = this.me, g = this.g;
    if (!me?.turned) return '';
    const h = healthOf(r, g.time), name = callName(r, this.s.people.opinions), d = DRINKS[kind];
    const asleep = r.where === 'asleep';
    g.time += d.s;
    h.d.blood = Math.max(0, h.d.blood - Math.min(d.litres, h.d.blood));
    me.thirst = kind === 'sip' ? Math.max(0, me.thirst - d.days) : kind === 'full' ? Math.min(me.thirst, 0) : -DRAIN_SPARE;
    me.lastAt = g.time;
    const craved = this.s.alchemy.takeSubstance('blood', CRAVE[kind]);
    this.tick(g.time);
    let text: string;
    if (kind === 'drain') {
      h.die('drained of blood');
      r.harmedBy = 'player';
      // The drained may rise (Stage V2).
      this.folk.drained(r);
      this.s.justice.personDied(r, null);
      text = `You drink ${name} dry. The warmth of it runs through you; ${r.p.female ? 'she' : 'he'} is cold and white when you let go.`;
    } else if (kind === 'full') {
      r.plight = 'down';
      r.plightAt = g.time;
      r.fight = null;
      text = `You drink deep of ${name}, until ${r.p.female ? 'she' : 'he'} goes limp and faint in your arms. You are sated.`;
    } else text = `You take a little of ${name}'s blood${asleep ? ', and they stir but do not wake' : ''}. It eases the thirst a while.`;
    // The bite may pass the curse to one who lives, as any vampire's does (taking hold at dawn).
    if (kind !== 'drain' && this.folk.bite(r)) text += ` The cold of the curse goes into ${r.p.female ? 'her' : 'his'} blood with your bite.`;
    // Not willing, and seen (or the victim awake to tell): a crime, and those who saw know.
    if (!willing) {
      const seen = this.s.justice.witnesses(r);
      for (const w of seen) if (!me.known.includes(w.p.id)) me.known.push(w.p.id);
      if (!asleep && kind !== 'drain' && !me.known.includes(r.p.id)) me.known.push(r.p.id);
      if (!asleep && kind !== 'drain') this.s.people.opinions.add(r.p.id, r.p.name, 'drank my blood', -60, g.time, 120, false);
      // (A drain is murder, and the law hears of it through the death: game/law/justice.ts, personDied.)
      if (kind !== 'drain' && (seen.length || !asleep)) this.s.justice.crime('assault', r);
      // Seen at it (or the one drunk from awake to tell): outed, or a monster only (game/magic/sightings.ts).
      this.sawDrink(seen, asleep || kind === 'drain' ? null : r);
    } else {
      if (!me.known.includes(r.p.id)) me.known.push(r.p.id);
      this.s.people.opinions.add(r.p.id, r.p.name, 'gave you their blood', 5, g.time, 30, false);
    }
    this.s.player?.changed();
    this.s.redraw();
    return `${text}${craved ? ` ${craved}` : ''}`;
  }

  /** Whether a person will let the wanderer drink, if asked (the field's actions): fond enough, not of the watch or the faith. */
  willing(r: Resident): string | null {
    if (!this.vampire()) return 'You have no need of blood.';
    if (r.where === 'asleep') return 'They are asleep.';
    if (r.fight || r.plight) return 'Not now.';
    return null;
  }

  /** Asks a person to let the wanderer drink: they let them (a full drink), or refuse, and now know. Returns the words. */
  ask(r: Resident): string {
    const me = this.me, g = this.g;
    if (!me?.turned) return '';
    const name = cap(callName(r, this.s.people.opinions));
    const fond = this.s.people.opinions.of(r.p.id, g.time);
    const holy = /priest|monk|nun|abbot|abbess|bishop|friar|templar/i.test(r.p.trade);
    if (fond >= WILLING && !isWatch(r) && !holy && r.p.age >= 16) return `${name} pales, but bares ${r.p.female ? 'her' : 'his'} throat to you. ${this.drink(r, 'full', true)}`;
    if (!me.known.includes(r.p.id)) me.known.push(r.p.id);
    this.s.people.opinions.add(r.p.id, r.p.name, 'asked to drink my blood', -30, g.time, 60, false);
    // They tell it about: here, the wanderer is known for what they are.
    this.s.magic.sightings.outWanderer('vampire', `${name} tells all who will listen what you asked`);
    if (isWatch(r)) {
      this.s.strife.start(r, 'kill', 'player', g.time);
      return `${name} draws back in horror, then reaches for a weapon: "Fiend!"`;
    }
    this.s.strife.flee(r, g, true);
    return `${name} stares at you, and backs away, then runs.`;
  }

  /** Why a carcass's blood is no good (a vampire's drinking), or null: only a fresh kill, once. */
  whyNoBeast(it: Item): string | null {
    if (!this.vampire()) return 'You have no need of blood.';
    if (it.def !== 'carcass' || it.skinned || (it.aged ?? 0) > FRESH_DAYS || this.drunkBeasts.has(it.uid)) return 'Its blood is cold and thick: no good to you.';
    return null;
  }

  /** A fresh-killed beast's blood (its carcass): half a day of thirst held off. Returns the words, or why not. */
  drinkBeast(it: Item): string {
    const me = this.me, g = this.g;
    const no = this.whyNoBeast(it);
    if (no || !me) return no ?? '';
    this.drunkBeasts.add(it.uid);
    g.time += 120;
    me.thirst = Math.max(0, me.thirst - BEAST_DAYS);
    me.lastAt = g.time;
    this.s.alchemy.takeSubstance('blood', CRAVE.sip / 2);
    this.tick(g.time);
    return `You drink from the ${itemName(it)}. Beast's blood is thin stuff, but it takes the edge off the thirst.`;
  }

  // ---- Cures ----------------------------------------------------------------------------------------

  /** The curse lifted. */
  cure(why: string | null): void {
    const m = this.magic(), a = this.s.player;
    if (m) m.d.curses = (m.d.curses ?? []).filter((c) => c.type !== 'vampirism');
    const was = this.me;
    this.me = null;
    // Cured: the town's tale of the wanderer is done with (and the monstrous face gone).
    if (was) this.s.magic.sightings.forget('wanderer', 'vampire');
    if (this.s.outfits.glamour?.name.startsWith('the vampire of')) this.s.outfits.glamour = null;
    if (a) {
      setSunSpec(a, null);
      setCursePallor(a, 0);
      const inv = a.get(Inventory);
      if (inv) inv.silverBurns = false;
      const id = a.get(Identity);
      // The years lost to the curse are not counted: ageing goes on from where it stopped.
      if (id?.d.agelessFrom !== undefined) {
        id.d.age -= Math.floor(this.g.time / YEAR) - Math.floor(id.d.agelessFrom / YEAR);
        delete id.d.agelessFrom;
      }
      a.changed();
    }
    if (why && was) this.g.say(`${why}: the Red Thirst is gone from your blood. Your heart beats strong again, and you are hungry for bread.`);
  }

  /** Unbind with Curse at a power (game/magic/cursing.ts asks): whether it is strong enough. */
  liftsAt(power: number): boolean {
    return power >= CURE_POWER;
  }

  /** One slain (a person by `p:` id, a beast by `b:` id): the one that gave the bite, within thirty days, lifts it. */
  slain(key: string): void {
    const me = this.me;
    if (!me || me.by !== key) return;
    if (this.g.time - me.at > SLAY_DAYS * DAY) {
      this.g.say('The one that bit you is dead, but too long has passed: the thirst is yours now.');
      return;
    }
    this.cure('The one that bit you is dead');
  }

  // ---- Saving -----------------------------------------------------------------------------------

  export(): VampSave {
    const folk = this.folk.export();
    return { ...(this.me ? { me: { ...this.me, known: [...this.me.known] } } : {}), ...(Object.keys(folk).length ? { folk } : {}) };
  }

  import(d: VampSave | undefined): void {
    this.me = d?.me ? { ...d.me, known: [...(d.me.known ?? [])] } : null;
    this.folk.import(d?.folk);
    this.lookedAt = 0;
    this.drunkBeasts.clear();
    if (this.me?.turned) this.refresh();
    else {
      const a = this.s.player;
      if (a) setSunSpec(a, null);
      if (a) setCursePallor(a, 0);
      const inv = a?.get(Inventory);
      if (inv) inv.silverBurns = false;
    }
  }
}
