/**
 * Alchemy's ingredients at play (docs/design/alchemy.md, Stage A1; rules/alchemy.ts):
 *
 * - **Gathering:** a forager with Herbalism finds handfuls of the plants that grow in the region
 *   about them and are in season (the worker's `flora`), the common more often than the rare.
 * - **Knowing:** Herbalism tells a plant's effects as it is looked at, Alchemy a mineral's or a
 *   part's (one at 10, two at 25, three at 45, all at 65); eating one tells the effect it gives.
 *   Kept on the wanderer (`Alchemy` component).
 * - **Eating raw:** one of its effects (a toxin first, else its strongest) at a fifth of its
 *   strength (dried, three quarters of that), and its toxicity.
 * - **Toxicity:** borne by the body, falling by a fifth an hour; past 30 the stomach turns, past 60
 *   sickness and weakness, past 90 senselessness, at 100 death (Constitution adds to what is borne).
 * - **The apothecary** sells minerals and dried herbs (`wares`), and potions of the day (`potionWares`, Stage A4b).
 */
import { Alchemy, dependenceWord, DRUNK, drunkWord, Identity, SUBSTANCES, WITHDRAWAL_MODS, withdrawalAt, Magic, Mood, Pools, Skills, Traits } from '../../actors/components/index';
import { chanceFor, check } from '../../actors/checks';
import { itemDef as itemDefOf } from '../../actors/items/defs';
import { usePortion } from '../../rules/tasks';
import { APPARATUS_F, brewDifficulty, brewFault, brewPotion, drawOut, type Apparatus, type BrewBase, type BrewIn } from '../../rules/brewing';
import { Health, type PoisonType } from '../../actors/health';
import { Illness } from '../../actors/illness';
import { makeItem, type Item, type PotionData } from '../../actors/items/item';
import { Needs } from '../../actors/needs';
import { ALCH_EFFECT, DRIED_SHARE, effectsKnownAt, INGREDIENT, INGREDIENT_OF_DEF, INGREDIENTS, plantIngredientId, type Ingredient } from '../../rules/alchemy';
import { WOLFSBANE_DRAUGHT } from '../../rules/oils';
import type { LocalPlant } from '../../worker/protocol';
import { cap } from '../../util';
import { hashString } from '@worldforge/core/gen/rng';
import { FieldWork } from '../field/fieldwork';

/** The minerals an apothecary has only now and then, the guild always (Stage A4b). */
export const RARE_MINERALS = new Set(['min:quicksilver', 'min:cinnabar', 'min:amber']);
/** The remedies made every day, and the rarer potions made now and then (Stage A4b). */
export const COMMON_REMEDIES = ['mend', 'staunch', 'ease', 'fever'];
export const RARER_REMEDIES = ['chest', 'gut', 'cleanse', 'antidote', 'warm', 'sleep', 'wake', 'calm', 'courage', 'wits', 'nightsight', 'strength', 'ward', 'visions'];

/** How often each plant is come on, by how it is found in the region. */
const FOUND_W: Record<LocalPlant['found'], number> = { everywhere: 6, common: 4, 'in places': 1.5, rare: 0.4 };
/** The share of its strength an ingredient gives eaten raw. */
const RAW_SHARE = 0.2;
/** Toxicity lost each hour (a share of what is borne). */
const TOX_FALL_H = 0.2;
/** Drunkenness lost each hour (Stage A2). */
const DRINK_FALL_H = 10;
/** The poison a point of a poison's strength carries, drunk (Stage A3). */
const POISON_DRUNK = 0.12;
/** Dependence gained for each point of drink taken, and lost each day while drinking and once a day has passed without. */
const DEP_GAIN = 0.12;
const DEP_FALL = 1;
const DEP_FALL_DRY = 2.5;
/** The drink in a draught of ale, a cup of wine, a swallow of spirits (Stage A2); a tavern's tankard is a draught of ale. */
export const DRINK_OF: Record<string, number> = { ale: 10, wine: 9, spirits: 16, mead: 12, cider: 9 };
/** Toxicity at which the stomach turns, sickness comes, the senses go, and the body dies (before Constitution). */
export const TOX = { turns: 30, sick: 60, senseless: 90, dies: 100 } as const;

export class Alchemist extends FieldWork {
  /** The local flora, by a rounded place (worker/lore.ts, `localFlora`). */
  private flora = new Map<string, LocalPlant[]>();
  private asked = new Set<string>();
  private lastTurn = 0;
  private sickAt = 0;

  /** The wanderer's knowledge of alchemy and their toxicity (made the first time asked). */
  mine(): Alchemy | undefined {
    const a = this.s.player;
    if (!a) return undefined;
    return a.get(Alchemy) ?? a.add(new Alchemy(Alchemy.empty()));
  }

  // ---- Ingredients as items ----------------------------------------------------------------------

  /** The ingredient an item is, if it is one. */
  ingredientOf(it: Item): Ingredient | null {
    const id = it.ing ?? INGREDIENT_OF_DEF.get(it.def);
    return id ? INGREDIENT.get(id) ?? null : null;
  }

  /** An ingredient as an item: a fresh or dried plant, a mineral, or the beast's part it already is. */
  make(id: string, qty = 1, dried = false): Item | null {
    const ing = INGREDIENT.get(id);
    if (!ing) return null;
    if (ing.item) return makeItem(ing.item, { qty });
    const def = ing.kind === 'mineral' ? 'mineral' : dried ? 'dried_ingredient' : 'ingredient';
    const it = makeItem(def, { qty });
    it.ing = ing.id;
    it.ingName = ing.name;
    it.ingValue = Math.max(1, Math.round(ing.value * (dried ? 1.2 : 1)));
    return it;
  }

  /** How strong an effect of an ingredient item is (dried, three quarters). */
  strength(it: Item, eff: string): number {
    const ing = this.ingredientOf(it);
    const e = ing?.effects.find((x) => x.id === eff);
    return e ? e.str * (it.def === 'dried_ingredient' ? DRIED_SHARE : 1) : 0;
  }

  // ---- The local flora, and gathering ------------------------------------------------------------

  /** The plants of the region about the party, if known yet (asked of the worker the first time). */
  localPlants(): LocalPlant[] | null {
    const [lon, lat] = this.s.travel.party();
    const key = `${Math.round(lon * 2) / 2},${Math.round(lat * 2) / 2}`;
    const got = this.flora.get(key);
    if (got) return got;
    if (!this.asked.has(key) && this.s.world.flora) {
      this.asked.add(key);
      void this.s.world.flora(lon, lat).then((p) => this.flora.set(key, p)).catch(() => this.flora.set(key, []));
    }
    return null;
  }

  /** For tests: the local flora set by hand. */
  setFlora(plants: LocalPlant[]): void {
    const [lon, lat] = this.s.travel.party();
    this.flora.set(`${Math.round(lon * 2) / 2},${Math.round(lat * 2) / 2}`, plants);
  }

  /**
   * What an hour's foraging with Herbalism finds of the plants about (game/camping/food.ts): a few
   * handfuls, by how common each is and whether it is in season, more and rarer with skill. Empty
   * where the flora is not known yet (the generic healing herbs then, as before).
   */
  gather(skill: number, season: string, grade: 'fine' | 'success' | 'near' | 'fail' | 'fumble', rnd: () => number): Item[] {
    const plants = (this.localPlants() ?? []).filter((p) => inSeason(p, season));
    if (!plants.length || skill < 5 || grade === 'fail' || grade === 'fumble') return [];
    const n = (grade === 'fine' ? 3 : grade === 'success' ? 2 : 1) + (skill >= 40 ? 1 : 0);
    // Skill finds the rarer: their weight grows with it.
    const w = (p: LocalPlant) => FOUND_W[p.found] * (p.found === 'rare' || p.found === 'in places' ? 1 + skill / 40 : 1);
    const total = plants.reduce((t, p) => t + w(p), 0);
    const got = new Map<string, number>();
    for (let i = 0; i < n; i++) {
      let x = rnd() * total;
      const p = plants.find((q) => (x -= w(q)) < 0) ?? plants[0];
      const id = plantIngredientId(p.name);
      got.set(id, (got.get(id) ?? 0) + 1);
    }
    const out: Item[] = [];
    for (const [id, q] of got) {
      const it = this.make(id, q);
      if (it) out.push(it);
    }
    for (const it of out) this.look(it);
    return out;
  }

  // ---- Knowing -------------------------------------------------------------------------------------

  /** Looks an ingredient over: Herbalism (a plant) or Alchemy (a mineral, a part) tells some of its effects. Returns those newly known. */
  look(it: Item): string[] {
    const ing = this.ingredientOf(it), m = this.mine(), sk = this.s.player?.get(Skills);
    if (!ing || !m || !sk) return [];
    const skill = sk.effective(ing.kind === 'plant' ? 'herbalism' : 'alchemy');
    const n = effectsKnownAt(skill);
    if (!n) return [];
    const order = ing.effects.map((e) => e.id);
    return m.learn(ing.id, order.slice(0, n), order);
  }

  /** What is known of an ingredient item, in lines (for the inventory). */
  lines(it: Item): string[] {
    const ing = this.ingredientOf(it);
    if (!ing) return [];
    this.look(it);
    const known = this.mine()?.knownOf(ing.id) ?? [];
    const all = ing.effects.length;
    const words = known.map((id) => {
      const e = ALCH_EFFECT.get(id), str = this.strength(it, id);
      return `${e?.name ?? id} (${strengthWord(str)})`;
    });
    const out = [words.length ? `Known effects: ${words.join(', ')}${words.length < all ? `; ${all - words.length} more not yet known` : ''}.` : `You do not know what ${ing.name} does (${ing.kind === 'plant' ? 'Herbalism' : 'Alchemy'} would tell you, or tasting it).`];
    if (it.def === 'ingredient') out.push('Fresh: it will spoil in a few days unless dried on a rack.');
    if (it.def === 'dried_ingredient') out.push('Dried: it keeps for months, at three quarters of its strength.');
    return out;
  }

  /** Everything known of every ingredient met (for the journal): name and effects. */
  journal(): { name: string; effects: string[]; of: number }[] {
    const m = this.mine();
    if (!m) return [];
    // Each effect with how it was learnt, where it was not by looking it over (Stage A4d).
    const how = (id: string, e: string) => {
      const h = m.howOf(id, e);
      return h === 'seen' ? '' : ` (${h})`;
    };
    return Object.entries(m.d.known).map(([id, effs]) => {
      const ing = INGREDIENT.get(id);
      return { name: ing ? ing.name : id, effects: effs.map((e) => `${ALCH_EFFECT.get(e)?.name ?? e}${how(id, e)}`), of: ing?.effects.length ?? effs.length };
    }).sort((a, b) => a.name.localeCompare(b.name));
  }

  // ---- Eating raw ----------------------------------------------------------------------------------

  /** Eats one of an ingredient raw: a little of one effect, and its toxicity; the effect is learnt. Returns the telling. */
  eatRaw(it: Item): string {
    const a = this.s.player, inv = this.inv, ing = this.ingredientOf(it), m = this.mine();
    if (!a || !inv || !ing || !m) return 'That is not something to eat raw.';
    const tox = ing.effects.find((e) => e.id === 'toxin');
    const e = tox ?? [...ing.effects].sort((x, y) => y.str - x.str)[0];
    const str = this.strength(it, e.id) * RAW_SHARE;
    if (it.qty > 1) it.qty -= 1;
    else inv.drop(it.uid);
    this.g.time += 60;
    const fresh = m.learn(ing.id, [e.id], ing.effects.map((x) => x.id), 'tasted');
    const felt = this.apply(e.id, str, ing.poison);
    const toxText = this.addTox(ing.tox * (it.def === 'dried_ingredient' ? DRIED_SHARE : 1) * 0.5);
    a.changed();
    return `You chew ${ing.name} and swallow it. ${cap(felt)}${fresh.length ? ` (It has ${ALCH_EFFECT.get(e.id)?.name ?? e.id} in it.)` : ''}${toxText ? ` ${toxText}` : ''}`;
  }

  // ---- Effects -------------------------------------------------------------------------------------

  /** An effect at a strength (a fifth of 1 to 5 raw; more in a potion, Stage A2) on the wanderer. Returns what is felt. */
  apply(id: string, str: number, poison?: PoisonType): string {
    const a = this.s.player, now = this.g.time;
    if (!a || str <= 0) return 'nothing comes of it.';
    const h = a.get(Health), n = a.get(Needs), P = a.get(Pools), mood = a.get(Mood);
    const moodlet = (mid: string, text: string, value: number, hours: number) => mood?.add({ id: `alch:${mid}`, text, value, until: now + hours * 3600 });
    const state = (kind: 'darksight' | 'warm' | 'slowed' | 'spellward', hours: number, props?: string[]) => {
      const mg = a.get(Magic) ?? a.add(new Magic(Magic.empty()));
      mg.add({ kind, until: now + hours * 3600, power: Math.max(1, Math.round(str * 2)), spell: ALCH_EFFECT.get(id)?.name ?? id, ...(props ? { props } : {}) });
    };
    switch (id) {
      case 'mend': {
        const w = h?.d.wounds.filter((x) => !x.ruin).sort((x, y) => y.sev - x.sev)[0];
        if (!h || !w) return 'it does nothing you can feel.';
        w.sev = Math.max(0, w.sev - str * 3);
        h.d.wounds = h.d.wounds.filter((x) => x.sev > 0.2 || x.ruin);
        return 'your worst wound feels a little easier.';
      }
      case 'staunch': {
        const open = h?.d.wounds.filter((w) => ['cut', 'stab', 'bite'].includes(w.kind) && !w.ruin) ?? [];
        for (const w of open) w.bandaged = Math.max(w.bandaged ?? 0, Math.min(1, str * 0.4));
        return open.length ? 'the bleeding slows.' : 'your mouth puckers; it would bind a wound.';
      }
      case 'ease':
        if (h) h.d.eased = Math.max(h.d.eased ?? 0, now + str * 2 * 3600);
        return 'a dullness spreads; pain matters less.';
      case 'fever':
      case 'chest':
      case 'gut': {
        const ill = a.get(Illness);
        if (ill?.cases.length) ill.treat(now + str * 6 * 3600);
        return ill?.cases.length ? 'something in you eases, and your body fights the sickness the better.' : id === 'gut' ? 'your stomach settles.' : 'it is bitter, and you feel no different.';
      }
      case 'purge':
        if (n) n.d.stomachKcal = Math.max(0, n.d.stomachKcal - str * 200);
        this.addTox(-str * 5);
        return 'your bowels loosen; you are emptied out.';
      case 'cleanse':
        for (const w of h?.d.wounds ?? []) if (w.infection) w.infection = Math.max(0, w.infection * (1 - 0.15 * str));
        return 'your wounds sting, and then feel cleaner.';
      case 'antidote':
        this.addTox(-str * 8);
        h?.drawPoison(str * 0.1);
        return 'a sour heat in the belly; it settles you.';
      case 'nourish':
        n?.eat(Math.round(str * 80));
        return 'it is something to eat, at least.';
      case 'warm':
        if (n) n.d.heat = Math.min(40, n.d.heat + str * 10);
        if (str >= 0.6) state('warm', str);
        return 'warmth spreads through you.';
      case 'cool':
        if (n) n.d.heat = Math.max(-40, n.d.heat - str * 10);
        return 'a coolness spreads through you.';
      case 'sleep':
        if (n) n.d.fatigue = Math.min(100, n.d.fatigue + str * 10);
        return 'your eyelids grow heavy.';
      case 'wake':
        if (n) n.d.fatigue = Math.max(0, n.d.fatigue - str * 10);
        if (P) P.d.physDay.value = Math.min(P.d.physDay.max, P.d.physDay.value + str * 5);
        return 'your tiredness lifts a little.';
      case 'calm':
        moodlet('calm', 'Calmed by herbs', Math.max(1, Math.round(str * 2)), 2);
        return 'a calm settles on you.';
      case 'courage':
        moodlet('courage', 'Heartened', Math.max(1, Math.round(str * 2)), 2);
        return 'your heart lifts.';
      case 'wits':
        moodlet('wits', 'Clear-headed', 1, 2);
        if (P) P.d.mentBurst.value = Math.min(P.d.mentBurst.max, P.d.mentBurst.value + str * 8);
        return 'your thoughts come quick and clear.';
      case 'nightsight':
        state('darksight', str);
        return 'the shadows grow less deep to your eyes.';
      case 'strength':
        if (P) P.d.physBurst.value = Math.min(P.d.physBurst.max, P.d.physBurst.value + str * 8);
        return 'strength comes into your limbs.';
      case 'visions':
        moodlet('visions', 'Seeing strange things', 0, 1);
        return 'the edges of things shimmer; you glimpse shapes that are not there.';
      case 'ward':
        state('spellward', str * 2, ['accursed']);
        return 'you feel guarded, as if by a charm.';
      case 'sicken':
        return this.vomit() ? 'your stomach heaves, and you are sick.' : 'you feel queasy.';
      case 'toxin':
        // The poison of its kind, as well as the harm (Stage A3): a strong dose can kill.
        h?.hurt({ kind: 'bruise', part: 'torso', sev: str * 2, cause: 'poison', now });
        if (poison) h?.poison(poison, str * POISON_DRUNK);
        return poison === 'nerve' ? 'your mouth tingles and goes numb, and your heart stumbles.' : poison === 'blood' ? 'a burning spreads through your veins.' : 'it burns in your belly, and cramps grip you.';
      case 'numb':
        state('slowed', str * 0.5);
        return 'your lips and fingers go numb, and your limbs are slow.';
      case 'blister':
        h?.hurt({ kind: 'burn', part: 'head', sev: str * 1.2, cause: 'a blistering sap', now });
        return 'it burns your mouth and lips raw.';
      case 'madness':
        moodlet('madness', 'Raving', -Math.max(1, Math.round(str * 3)), 2);
        return 'your thoughts slide sideways; you laugh at nothing.';
      case 'hex':
        moodlet('hex', 'A sour taste of ill fortune', -1, 6);
        return 'a chill passes over you, as if someone walked on your grave.';
    }
    return 'nothing comes of it.';
  }

  // ---- Toxicity ------------------------------------------------------------------------------------

  /** How much toxicity the wanderer bears before each threshold counts (Constitution adds). */
  private bears(): number {
    const con = this.s.player?.get(Traits)?.get('constitution') ?? 10;
    return 1 + (con - 10) * 0.04;
  }

  /** Adds toxicity (or takes it away); returns the telling if a threshold is crossed. */
  addTox(amount: number): string {
    const m = this.mine();
    if (!m || !amount) return '';
    this.decay();
    const was = m.d.tox;
    m.d.tox = Math.max(0, Math.min(150, m.d.tox + amount));
    m.d.toxAt = this.g.time;
    const k = this.bears();
    if (was < TOX.turns * k && m.d.tox >= TOX.turns * k) return 'Your stomach turns.';
    if (was < TOX.sick * k && m.d.tox >= TOX.sick * k) return 'A sick, weak feeling comes over you: you have taken too much.';
    return '';
  }

  /** Toxicity falls with time. */
  private decay(): void {
    const m = this.mine(), now = this.g.time;
    if (!m) return;
    const h = Math.max(0, now - m.d.toxAt) / 3600;
    if (h > 0 && m.d.tox > 0) m.d.tox *= Math.pow(1 - TOX_FALL_H, h);
    if (m.d.tox < 0.5) m.d.tox = 0;
    m.d.toxAt = now;
  }

  /** The toxicity borne now. */
  tox(): number {
    this.decay();
    return this.mine()?.d.tox ?? 0;
  }

  /** Drink wears off (ten an hour); very drunk, the stomach turns now and then; senseless, they sleep it off where they are. */
  private sober(m: Alchemy, now: number, dt: number): void {
    const d = m.drunk();
    if (d <= 0) return;
    m.d.drunk = Math.max(0, d - (dt / 3600) * DRINK_FALL_H * (2 - this.holdsDrink()));
    if (d >= DRUNK.senseless) {
      this.g.say('You fall senseless where you stand, and sleep it off.', undefined, 'hurt');
      const h = 3;
      m.d.drunk = Math.max(0, d - h * DRINK_FALL_H);
      this.g.time += h * 3600;
      this.lastTurn = this.g.time;
    } else if (d >= DRUNK.very && now - this.sickAt >= 900 && this.g.dice.random() < 0.25) {
      this.sickAt = now;
      if (this.vomit()) this.g.say('The world spins, and you are sick.');
    }
  }

  /**
   * Dependence wears off slowly (a point a day, two and a half once a day has passed without: six weeks or so to be free of the worst); going
   * without brings on withdrawal: a craving, then the shakes and a short temper, at worst sickness.
   */
  private habits(m: Alchemy, now: number, dt: number): void {
    for (const sub of Object.keys(m.d.dep ?? {})) {
      const dep = m.dependence(sub), since = (now - (m.d.usedAt?.[sub] ?? now)) / 3600;
      if (dep <= 0) continue;
      const left = Math.max(0, dep - (dt / 86400) * (since >= 24 ? DEP_FALL_DRY : DEP_FALL));
      m.d.dep = { ...m.d.dep, [sub]: left };
      const was = m.d.withdrawal?.[sub] ?? 0, level = withdrawalAt(left, since);
      const mood = this.s.player?.get(Mood), s = SUBSTANCES[sub];
      if (level !== was) {
        m.d.withdrawal = { ...(m.d.withdrawal ?? {}), [sub]: level };
        const thing = s?.thing ?? sub;
        if (level > was) this.g.say(level === 1 ? `You find yourself wanting ${s?.want ?? thing}.` : level === 2 ? `Your hands shake, and your temper is short: you need ${s?.want ?? thing}.` : `You sweat and shake, and your stomach knots: your body cries out for ${thing}.`, undefined, level >= 2 ? 'hurt' : undefined);
        else if (level === 0) this.g.say(`The craving for ${thing} has passed.`);
        if (mood) mood.moodlets = mood.moodlets.filter((x) => x.id !== `crave-${sub}`);
        if (mood && level) mood.add({ id: `crave-${sub}`, text: level >= 2 ? `Withdrawal from ${thing}` : (s?.crave ?? `Craving ${thing}`), value: WITHDRAWAL_MODS[level].mood });
      }
      if (level >= 3 && now - this.sickAt >= 1800 && this.g.dice.random() < 0.15) {
        this.sickAt = now;
        if (this.vomit()) this.g.say('A fit of the shakes; you retch.', undefined, 'hurt');
      }
    }
  }

  /** The stomach emptied; whether there was anything in it. */
  private vomit(): boolean {
    const n = this.s.player?.get(Needs);
    if (!n) return false;
    const had = n.d.stomachKcal > 50;
    n.d.stomachKcal = Math.max(0, n.d.stomachKcal * 0.2);
    n.d.stomachL = Math.max(0, n.d.stomachL * 0.3);
    return had;
  }

  /** As time passes: toxicity falls; while high, the stomach turns, sickness and weakness come, the senses go, and at its height it kills. */
  tick(now: number): void {
    const a = this.s.player, m = a?.get(Alchemy);
    const dt = now - this.lastTurn;
    if (!a || !m) return;
    // The first turn after starting or loading only sets the clock.
    if (dt > 0 && this.lastTurn > 0) {
      this.sober(m, now, Math.min(dt, 86400));
      this.habits(m, now, Math.min(dt, 86400));
    }
    if (m.d.tox <= 0) {
      this.lastTurn = now;
      return;
    }
    this.lastTurn = now;
    if (dt <= 0) return;
    this.decay();
    const t = m.d.tox, k = this.bears();
    const h = a.get(Health), P = a.get(Pools);
    if (t >= TOX.dies * k) {
      h?.hurt({ kind: 'bruise', part: 'torso', sev: 40, cause: 'poisoning', now });
      this.g.say('The poison in you is too much: your heart stutters, and stops.', undefined, 'hurt');
      return;
    }
    // Once in a while, while it is high (not every turn).
    if (now - this.sickAt < 600) return;
    if (t >= TOX.senseless * k) {
      this.sickAt = now;
      this.g.say('The world goes grey and tilts; you fall senseless for a time.', undefined, 'hurt');
      this.g.time += 1800;
    } else if (t >= TOX.sick * k) {
      this.sickAt = now;
      if (P) P.d.physBurst.value = Math.max(0, P.d.physBurst.value - 15);
      this.g.say(this.vomit() ? 'You are sick, and shaking, and weak.' : 'You shake and sweat, sick to the bone.', undefined, 'hurt');
    } else if (t >= TOX.turns * k && this.g.dice.random() < 0.3) {
      this.sickAt = now;
      if (this.vomit()) this.s.say('Your stomach heaves, and you are sick.');
    }
  }

  // ---- Brewing (Stage A2) -------------------------------------------------------------------------

  /** The apparatus at hand: the best of each kind carried, or the bench's (fine); the heated ones only with a fire. */
  apparatus(): Apparatus & { bench: boolean; fire: boolean; water: boolean } {
    const st = this.s.crafting.stock();
    const bench = st.benches.includes('alchemist');
    const best = (def: string): number | null => {
      const fs = (this.inv?.d.items ?? []).filter((i) => i.def === def).map((i) => APPARATUS_F[i.quality] ?? 1);
      const own = fs.length ? Math.max(...fs) : null;
      return bench ? Math.max(own ?? 0, APPARATUS_F.fine) : own;
    };
    const heat = (def: string) => (st.fire ? best(def) : null);
    return { mortar: best('mortar'), alembic: heat('alembic'), retort: heat('retort'), calcinator: heat('calcinator'), bench, fire: st.fire, water: st.water };
  }

  /** The ingredients carried that can go into a brew (one handful or pouch each). */
  brewables(): Item[] {
    return (this.inv?.d.items ?? []).filter((i) => this.ingredientOf(i));
  }

  /** A brew's ingredients, as the rules take them. */
  private brewIn(items: Item[]): BrewIn[] {
    return items.map((i) => ({ id: this.ingredientOf(i)!.id, ...(i.def === 'dried_ingredient' ? { dried: true } : {}) }));
  }

  /** Why a brew cannot be made now (null: it can). */
  whyNotBrew(items: Item[], base: BrewBase): string | null {
    const app = this.apparatus(), inv = this.inv;
    if (!inv) return 'There is no one to brew.';
    if (items.some((i) => !this.ingredientOf(i))) return 'Only ingredients go into a brew.';
    const fault = brewFault(this.brewIn(items), app);
    if (fault) return fault;
    if (!inv.d.items.some((i) => i.def === 'vial')) return 'You need an empty vial to put it in.';
    if (base === 'water' && !app.water) return 'You need water at hand: a waterskin, or water beside you.';
    if (base === 'spirits' && !inv.d.items.some((i) => i.def === 'spirits' && (i.uses ?? 1) > 0)) return 'You have no spirits for a tincture.';
    if (base === 'oil' && !inv.d.items.some((i) => i.def === 'lamp_oil')) return 'You have no lamp oil for an oil.';
    return null;
  }

  /** What the brew would draw out, as far as the wanderer knows the ingredients (the forecast): known shared effects, and how many unknown. */
  forecast(items: Item[]): { known: { id: string; name: string; str: number }[]; unknown: number; chance: number; difficulty: number } {
    for (const it of items) this.look(it);
    const ins = this.brewIn(items.filter((i) => this.ingredientOf(i)));
    const m = this.mine(), a = this.s.player;
    const out = drawOut(ins);
    const knownOf = (id: string) => ins.filter((x) => INGREDIENT.get(x.id)?.effects.some((e) => e.id === id)).every((x) => m?.knownOf(x.id).includes(id));
    const known = out.filter((e) => knownOf(e.id)).map((e) => ({ id: e.id, name: ALCH_EFFECT.get(e.id)?.name ?? e.id, str: Math.round(e.str * 10) / 10 }));
    const difficulty = ins.length >= 2 ? brewDifficulty(ins) : 0;
    const chance = a && difficulty ? chanceFor(a, 'alchemy', { difficulty }).chance : 0;
    return { known, unknown: out.length - known.length, chance, difficulty };
  }

  /** Brews a potion of these ingredients (one of each) in a base, into a vial. Returns the telling. */
  async brew(items: Item[], base: BrewBase): Promise<string> {
    const why = this.whyNotBrew(items, base);
    if (why) return why;
    const a = this.s.player!, inv = this.inv!, app = this.apparatus();
    const ins = this.brewIn(items);
    const seconds = Math.round(3600 * (app.bench ? 2 / 3 : 1));
    if (!(await this.spend(seconds, 'Brewing'))) return 'You leave the brew unfinished.';
    const r = check(a, 'alchemy', { difficulty: brewDifficulty(ins), now: this.g.time });
    // Used: one of each ingredient, the base, and (unless the brew is spoilt short of a fumble) the vial.
    for (const it of items) this.takeOne(it);
    if (base === 'spirits') usePortion(inv, inv.d.items.find((i) => i.def === 'spirits' && (i.uses ?? 1) > 0)!);
    else if (base === 'oil') this.takeOne(inv.d.items.find((i) => i.def === 'lamp_oil')!);
    else {
      const skin = inv.d.items.find((i) => i.def === 'waterskin' && (i.uses ?? 0) > 0);
      if (skin) skin.uses = (skin.uses ?? 1) - 1;
    }
    const p = brewPotion(ins, base, app, r.grade);
    if (r.grade === 'fumble') {
      this.takeOne(inv.d.items.find((i) => i.def === 'vial')!);
      a.changed();
      return `The brew boils over and cracks the vial: the ingredients are wasted. (Alchemy: rolled ${r.roll} against ${r.chance}.)`;
    }
    if (!p) {
      a.changed();
      return `The brew goes cloudy and smells of nothing: it has come to nothing. (Alchemy: rolled ${r.roll} against ${r.chance}.)`;
    }
    this.takeOne(inv.d.items.find((i) => i.def === 'vial')!);
    const pot = makeItem('brew');
    pot.potion = p;
    // Of the wanderer's own making (the guilds' work asks for it: docs/design/factions.md, Stage F3).
    const maker = a.get(Identity)?.name;
    if (maker) pot.maker = maker;
    this.stow([pot]);
    // What is drawn out is learnt of each ingredient that has it; the brew is kept, to be made again.
    const m = this.mine()!;
    for (const x of ins) {
      const ing = INGREDIENT.get(x.id)!;
      m.learn(x.id, p.effects.map((e) => e.id).filter((id) => ing.effects.some((e) => e.id === id)), ing.effects.map((e) => e.id), 'brewed');
    }
    const key = (b: { ins: BrewIn[]; base: string }) => `${b.base}|${b.ins.map((i) => `${i.id}${i.dried ? '~' : ''}`).sort().join(',')}`;
    const kept = { ins, base, name: p.name };
    m.d.brews = [...(m.d.brews ?? []).filter((b) => key(b) !== key(kept)), kept];
    a.changed();
    const fx = p.effects.map((e) => `${ALCH_EFFECT.get(e.id)?.name ?? e.id} (${strengthWord(e.str)})`).join(', ');
    return `You grind, steep and ${app.alembic ? 'distil' : 'boil'} them${app.bench ? ' at the bench' : ''}, and pour off a ${p.name}: ${fx}. (Alchemy: rolled ${r.roll} against ${r.chance}.)`;
  }

  /** The brews made before (to make again), with the ingredients for each carried or not. */
  brews(): { name: string; base: BrewBase; items: Item[] | null }[] {
    return (this.mine()?.d.brews ?? []).map((b) => {
      const items: Item[] = [];
      for (const x of b.ins) {
        const it = this.brewables().find((i) => this.ingredientOf(i)?.id === x.id && !items.includes(i) && (i.def === 'dried_ingredient') === !!x.dried) ?? this.brewables().find((i) => this.ingredientOf(i)?.id === x.id && !items.includes(i));
        if (it) items.push(it);
      }
      return { name: b.name, base: b.base, items: items.length === b.ins.length ? items : null };
    });
  }

  /** Takes one from a stack (or the thing). */
  private takeOne(it: Item): void {
    const inv = this.inv;
    if (!inv) return;
    if (it.qty > 1) it.qty -= 1;
    else inv.drop(it.uid);
  }

  /** Drinks a potion: each effect at its strength, its toxicity and drink; the empty vial kept. Returns the telling. */
  drinkPotion(it: Item): string {
    const a = this.s.player, p = it.potion;
    if (!a || !p) return 'That is not a potion.';
    if (p.base === 'oil') return 'It is an oil, not to be drunk: coat a weapon with it, or rub it on.';
    this.takeOne(it);
    this.stow([makeItem('vial')]);
    this.g.time += 30;
    const felt = p.effects.map((e) => this.apply(e.id, e.str, p.poison));
    const tox = this.addTox(p.tox);
    const drunk = p.drink ? this.addDrink(p.drink) : '';
    a.changed();
    // A wolfsbane draught (Stage L1): a cure of the beast's curse, perhaps.
    const cure = p.name === WOLFSBANE_DRAUGHT ? ` ${this.s.magic.lycan.draught()}` : '';
    return `You drink the ${p.name}. ${[...new Set(felt)].map(cap).join(' ')}${tox ? ` ${tox}` : ''}${drunk ? ` ${drunk}` : ''}${cure}`;
  }

  /** Spirits distilled from wine (an alembic over a fire, or the bench): a bottle of wine to a flask of spirits. Returns the telling. */
  async distil(): Promise<string> {
    const inv = this.inv, a = this.s.player, app = this.apparatus();
    const wine = inv?.d.items.find((i) => i.def === 'wine' && (i.uses ?? 1) >= (itemDefOf('wine').uses ?? 4));
    if (!inv || !a) return 'There is no one to distil.';
    if (!app.alembic) return app.fire ? 'You need an alembic to distil.' : 'You need an alembic, and a fire under it.';
    if (!wine) return 'You need a full bottle of wine to distil.';
    if (!(await this.spend(5400, 'Distilling spirits'))) return 'You leave the still.';
    this.takeOne(wine);
    this.stow([makeItem('spirits')]);
    a.changed();
    return 'You distil the bottle of wine down, drop by drop, to a flask of clear, burning spirits.';
  }

  // ---- Drink (Stage A2) ---------------------------------------------------------------------------

  /** Drink taken (a draught of ale, a cup of wine, a swallow of spirits, a tavern's tankard); returns the telling if a stage is crossed. */
  addDrink(amount: number): string {
    const m = this.mine();
    if (!m) return '';
    const was = m.drunk();
    // A strong constitution holds its drink (five in a hundred less for each point over 10, more under it).
    m.d.drunk = Math.max(0, Math.min(100, was + amount * this.holdsDrink()));
    const habit = this.takeSubstance('alcohol', amount, was);
    const now = drunkWord(m.d.drunk);
    const said = now === drunkWord(was) ? '' : now === 'tipsy' ? 'A pleasant warmth: you feel bolder.' : now === 'drunk' ? 'The floor is not quite where you left it: you are drunk.' : now === 'very drunk' ? 'You are very drunk; the world sways.' : now === 'senseless' ? 'Too much: your knees fold.' : '';
    return [said, habit].filter(Boolean).join(' ');
  }

  /** How much of the drink taken goes to the head: Constitution 10 all of it, 16 seven tenths, 4 thirteen tenths (half to half again). */
  holdsDrink(): number {
    const con = this.s.player?.get(Traits)?.get('constitution') ?? 10;
    return Math.max(0.5, Math.min(1.5, 1 - 0.05 * (con - 10)));
  }

  /**
   * A habit-forming substance taken (docs/design/alchemy.md, dependence): the dependence grows (half
   * again as fast when already drunk), the craving is eased, and any withdrawal ends. Returns the
   * telling when the dependence reaches a new stage.
   */
  takeSubstance(sub: string, amount: number, drunkBefore = 0): string {
    const m = this.mine();
    if (!m) return '';
    const was = m.dependence(sub);
    const gain = amount * DEP_GAIN * (drunkBefore >= DRUNK.drunk ? 1.5 : 1);
    m.d.dep = { ...(m.d.dep ?? {}), [sub]: Math.min(100, was + gain) };
    m.d.usedAt = { ...(m.d.usedAt ?? {}), [sub]: this.g.time };
    const eased = (m.d.withdrawal?.[sub] ?? 0) > 0;
    m.d.withdrawal = { ...(m.d.withdrawal ?? {}), [sub]: 0 };
    const mood = this.s.player?.get(Mood);
    if (mood) mood.moodlets = mood.moodlets.filter((x) => x.id !== `crave-${sub}`);
    const now = dependenceWord(m.dependence(sub)), thing = SUBSTANCES[sub]?.thing ?? sub;
    const stage = now === dependenceWord(was) ? '' : now === 'a taste for it' ? `You are getting a taste for ${thing}.` : now === 'dependent' ? `You have come to depend on ${thing}: go without, and you will feel it.` : now === 'addicted' ? `You cannot do without ${thing} now.` : '';
    return [eased ? 'The craving eases.' : '', stage].filter(Boolean).join(' ');
  }

  /** The state of the body for drink, poisons and habits, in words (for the health window). */
  bodyLines(): string[] {
    const m = this.s.player?.get(Alchemy);
    if (!m) return [];
    const out: string[] = [];
    const d = drunkWord(m.drunk());
    if (d) out.push(`You are ${d}.`);
    const t = this.tox(), b = this.bears();
    if (t >= 10) out.push(t >= TOX.sick * b ? 'Poison sits heavy in you: you are sick with it.' : t >= TOX.turns * b ? 'Your stomach is uneasy from what you have taken.' : 'Something you took still lingers in you.');
    for (const sub of Object.keys(m.d.dep ?? {})) {
      const w = dependenceWord(m.dependence(sub)), thing = SUBSTANCES[sub]?.thing ?? sub, lv = m.d.withdrawal?.[sub] ?? 0;
      if (w) out.push(`${w === 'a taste for it' ? `You have a taste for ${thing}` : w === 'dependent' ? `You depend on ${thing}` : `You are addicted to ${thing}`}${lv >= 3 ? ', and are in the grip of withdrawal' : lv === 2 ? ', and are in withdrawal' : lv === 1 ? ', and crave it' : ''}.`);
    }
    return out;
  }

  /** How much slower the wanderer moves for drink (1: not at all). */
  slow(): number {
    const d = this.mine()?.drunk() ?? 0;
    return d >= DRUNK.very ? 1.4 : d >= DRUNK.drunk ? 1.15 : 1;
  }

  /** A drink of an item (ale, wine, spirits) taken from the inventory: the drink, and its food and water. Returns the telling, or null if it is not drink. */
  drinkFrom(it: Item): string | null {
    const per = DRINK_OF[it.def], n = this.s.player?.get(Needs), inv = this.inv;
    const food = itemDefOf(it.def).food;
    if (per === undefined || !n || !inv || !food) return null;
    if ((it.uses ?? 1) <= 0) return 'It is empty.';
    n.drink(food.water ?? 0);
    n.eat(food.kcal);
    usePortion(inv, it);
    this.g.time += 60;
    const said = this.addDrink(per);
    return `You ${food.verb}.${said ? ` ${said}` : ''}`;
  }

  // ---- The apothecary ------------------------------------------------------------------------------

  /**
   * What an apothecary (or a witch) has of ingredients today: minerals, and dried herbs of the world.
   * The rare minerals (quicksilver, cinnabar, amber) an apothecary has only now and then; the guild of
   * alchemists always (Stage A4b).
   */
  wares(rnd: () => number, guild = false): Item[] {
    const out: Item[] = [];
    for (const ing of INGREDIENTS) {
      if (ing.item) continue;
      const rare = RARE_MINERALS.has(ing.id);
      const want = ing.kind === 'mineral' ? (rare ? (guild ? 1 : 0.15) : guild ? 0.9 : 0.6) : ing.kind === 'plant' && ing.effects.some((e) => e.str >= 3) ? (guild ? 0.4 : 0.25) : 0;
      if (rnd() >= want) continue;
      const it = this.make(ing.id, ing.kind === 'mineral' ? 2 : 3, ing.kind === 'plant');
      if (it) out.push(it);
    }
    return out;
  }

  /**
   * The potions an apothecary, the guild or a witch has made today (Stage A4b): two to five (the
   * guild four to seven), a common remedy first (mending, staunching, easing, cooling fever) and now
   * and then a rarer one (the guild more often), each brewed in water from two of the region's own
   * plants that share its effect (where they are known; else from the field guide at large). A witch
   * who trusts the wanderer has a poison too.
   */
  potionWares(rnd: () => number, where: 'apothecary' | 'guild' | 'witch', trusted = false): Item[] {
    const n = where === 'guild' ? 4 + Math.floor(rnd() * 4) : 2 + Math.floor(rnd() * 4);
    const rareP = where === 'guild' ? 0.5 : where === 'witch' ? 0.4 : 0.25;
    const local = new Set((this.localPlants() ?? []).map((p) => plantIngredientId(p.name)));
    const wanted: string[] = [];
    for (let i = 0; i < n; i++) {
      const list = i > 0 && rnd() < rareP ? RARER_REMEDIES : COMMON_REMEDIES;
      wanted.push(list[Math.floor(rnd() * list.length)]);
    }
    if (where === 'witch' && trusted) wanted.push('toxin');
    const out: Item[] = [];
    const seen = new Set<string>();
    for (const fx of wanted) {
      if (seen.has(fx)) continue;
      seen.add(fx);
      const p = this.shopBrew(fx, local, rnd);
      if (!p) continue;
      const pot = makeItem('brew', { qty: 1 });
      pot.potion = p;
      out.push(pot);
    }
    return out;
  }

  /** A potion of one effect as an alchemist would make it: two plants that share the effect, the region's own if it has them, brewed in water on fair apparatus. */
  shopBrew(fx: string, local: Set<string>, rnd: () => number): PotionData | null {
    return this.shopRecipe(fx, local, rnd)?.p ?? null;
  }

  /** The same, with the two plants it is made of (Stage A4d: a brew taught, or written in a book). */
  shopRecipe(fx: string, local: Set<string>, rnd: () => number): { ins: BrewIn[]; p: PotionData } | null {
    // (A remedy only from plants with no poison in them, so that a shop's remedy is never a poison.)
    const has = (i: Ingredient) => i.kind === 'plant' && (i.effects.find((e) => e.id === fx)?.str ?? 0) >= 2 && (fx === 'toxin' || !i.effects.some((e) => e.id === 'toxin'));
    const mine = INGREDIENTS.filter((i) => has(i) && local.has(i.id));
    const pool = mine.length >= 2 ? mine : INGREDIENTS.filter(has);
    if (pool.length < 2) return null;
    const a = pool[Math.floor(rnd() * pool.length)];
    const rest = pool.filter((i) => i !== a);
    const b = rest[Math.floor(rnd() * rest.length)];
    const ins = [{ id: a.id }, { id: b.id }];
    const p = brewPotion(ins, 'water', { mortar: 1, alembic: fx === 'toxin' ? null : 1, retort: null, calcinator: null }, 'success');
    return p && p.effects.some((e) => e.id === fx) ? { ins, p } : null;
  }

  // ---- Teaching and books (Stage A4d) ----------------------------------------------------------------

  /** Learns every effect of an ingredient, as a teacher or a book tells it. Returns those newly learnt. */
  teachIngredient(id: string, how: 'taught' | 'read' = 'taught', most = 4): string[] {
    const ing = INGREDIENT.get(id), m = this.mine();
    if (!ing || !m) return [];
    const order = ing.effects.map((e) => e.id);
    return m.learn(id, order.slice(0, most), order, how);
  }

  /** Learns a brew (its ingredients and base), kept to be made again, and the effect they share. Returns whether it was new. */
  learnBrew(ins: BrewIn[], base: BrewBase, name: string, fx: string, how: 'taught' | 'read' = 'taught'): boolean {
    const m = this.mine();
    if (!m) return false;
    const key = (b: { ins: BrewIn[]; base: string }) => `${b.base}|${b.ins.map((i) => `${i.id}${i.dried ? '~' : ''}`).sort().join(',')}`;
    const kept = { ins, base, name };
    const fresh = !(m.d.brews ?? []).some((b) => key(b) === key(kept));
    if (fresh) m.d.brews = [...(m.d.brews ?? []), kept];
    for (const x of ins) {
      const ing = INGREDIENT.get(x.id);
      if (ing?.effects.some((e) => e.id === fx)) m.learn(x.id, [fx], ing.effects.map((e) => e.id), how);
    }
    this.s.player?.changed();
    return fresh;
  }

  /** The brews written in a book of alchemy: the same four in every copy. */
  static readonly BOOK_BREWS = ['mend', 'staunch', 'fever', 'ward'];

  /**
   * What a book of herbs or of alchemy teaches of alchemy's ingredients, the first time it is read
   * (Stage A4d): an herbal the two strongest effects of each plant of the region it was bought in
   * (`herbs`, kept on it; else the region about); a book of alchemy every effect of every mineral, and
   * four brews. Returns the telling, or null where it has nothing more (or cannot be read).
   */
  bookLore(it: Item): string | null {
    if (it.lore || (it.def !== 'herbal' && it.def !== 'alchemy_book') || !this.s.player?.get(Skills)?.literate()) return null;
    let n = 0;
    if (it.def === 'herbal') {
      const ids = it.herbs ?? (this.localPlants() ?? []).filter((p) => p.kind !== 'tree').map((p) => plantIngredientId(p.name));
      if (!ids.length) return null;
      for (const id of ids) n += this.teachIngredient(id, 'read', 2).length;
      it.lore = true;
      return n ? ` Its pages on the plants of its country tell you ${n} things of their virtues you did not know.` : ' Its pages on the plants of its country tell you nothing you did not know.';
    }
    for (const ing of INGREDIENTS) if (ing.kind === 'mineral') n += this.teachIngredient(ing.id, 'read').length;
    let k = hashString('alchemy_book');
    const rnd = () => ((k = (Math.imul(k, 1103515245) + 12345) >>> 0) / 4294967296);
    let brews = 0;
    for (const fx of Alchemist.BOOK_BREWS) {
      const r = this.shopRecipe(fx, new Set(), rnd);
      if (r && this.learnBrew(r.ins, 'water', r.p.name, fx, 'read')) brews++;
    }
    it.lore = true;
    return ` It sets out the virtues of the minerals and salts (${n} new to you), and ${brews ? `${brews} brews you did not know` : 'brews you knew already'}.`;
  }
}

/** Whether a plant can be gathered in a season ("spring", "late summer and autumn"; none: any but winter). */
export function inSeason(p: Pick<LocalPlant, 'season' | 'kind'>, season: string): boolean {
  if (!p.season) return season !== 'winter' || p.kind === 'tree' || p.kind === 'fungus';
  if (p.season === 'after the first frost') return season === 'autumn' || season === 'winter';
  if (p.season === 'full moon') return season !== 'winter';
  return p.season.includes(season);
}

/** A strength in words. */
export function strengthWord(s: number): string {
  return s >= 4.5 ? 'very strong' : s >= 3.5 ? 'strong' : s >= 2.5 ? 'fair' : s >= 1.5 ? 'weak' : 'faint';
}
