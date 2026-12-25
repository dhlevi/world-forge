/**
 * Keeping the company (docs/design/party.md, P3): food, nursing, watches, and what each is good at.
 *
 * - **Food:** each carries three days' of their own, and looks after themselves in a settlement (a friend or kin at the
 *   wanderer's cost). On the road, their own gone, they eat of the wanderer's, if it is shared, all but a day's of it; and
 *   those who know the wild find some for all. Hunger tells first on what they think, then on how they fight.
 * - **Nursing:** whoever knows Medicine best cleans, binds and splints the others' wounds, the wanderer's too, a wound an
 *   hour, and brings the sick through the sooner.
 * - **Watches** at night are shared among them: what comes is met awake, and the wanderer sleeps.
 * - **Skill:** one beside the wanderer who knows the work lends a hand in the wanderer's own checks (actors/checks.ts), and
 *   an eye to tracks.
 */
import { Skills } from '../../actors/components/index';
import { Health } from '../../actors/health';
import { Inventory } from '../../actors/items/inventory';
import { defOf, itemName, type Item } from '../../actors/items/item';
import { spoilStage } from '../../actors/items/spoil';
import { DAY_KCAL, EATS_AT, FAMISHED, HUNGRY, hungerWord, KEEP_COPPER, KEPT_KCAL, KNOWS, lends, LENDS, LENT_EYES, MOST_HUNGER, OWN_KCAL, quietly, SOFTLY, tradeKnows, weary } from '../../rules/party-keep';
import { SORTS, type HireSort } from '../../rules/party';
import { unsuited } from '../../rules/treatment';
import { hashString } from '@worldforge/core/gen/rng';
import type { Mod } from '../../actors/checks';
import { cheb, listAnd, DAY } from '../../util';
import type { Companion, Party } from './party';
import type { PlaySession } from '../session';

/** Tiles within which one can lend a hand. */
const BESIDE = 12;

export class PartyKeep {
  /** Whether the wanderer's food is shared with the company (saved). */
  share = true;
  /** Coin spent on the keep of friends since the last week's reckoning, and what part of a copper is over. */
  spent = 0;
  private over = 0;
  /** What was eaten of the wanderer's food today, to be told once. */
  private ate = new Map<string, number>();
  private toldDay = -1;
  private foragedDay = -1;

  constructor(private readonly s: PlaySession, private readonly party: Party) {}

  private get g() {
    return this.s.game;
  }

  // ---- What they know -------------------------------------------------------------------------------

  /** One's skill at something besides fighting (0 to 100). */
  skill(c: Companion, id: string): number {
    const base = (c.sort in SORTS ? KNOWS[c.sort as HireSort] : tradeKnows(c.p.trade))[id] ?? 0;
    return base ? Math.max(0, base - 8 + (hashString(`${c.p.id}#knows#${id}`) % 17)) : 0;
  }
  /** What one is good at, best first, in words. */
  knows(c: Companion): { id: string; n: number }[] {
    return Object.keys(c.sort in SORTS ? KNOWS[c.sort as HireSort] : tradeKnows(c.p.trade)).map((id) => ({ id, n: this.skill(c, id) })).filter((x) => x.n >= 20).sort((a, b) => b.n - a.n);
  }

  /** Those with the wanderer now, on their feet: beside them on the local map, or on the road together. */
  by(within = BESIDE, fighting = false): Companion[] {
    const s = this.s, g = this.g, local = s.state.mode === 'local';
    return this.party.following().filter((c) => {
      if (this.party.actor(c.p.id)?.get(Health)?.senseless()) return false;
      if (!local) return true;
      const r = s.people.person(c.p.id);
      return !!r?.present && r.z === g.z && !r.plight && (fighting || !r.fight) && cheb(r, g.px, g.py) <= within;
    });
  }
  best(id: string): { c: Companion; n: number } | null {
    let out: { c: Companion; n: number } | null = null;
    for (const c of this.by()) {
      const n = this.skill(c, id);
      if (n > (out?.n ?? 0)) out = { c, n };
    }
    return out;
  }
  /** What a companion adds to one of the wanderer's checks, or null (actors/checks.ts, `setHelp`). */
  help(skill: string): Mod | null {
    if (!this.party.list.length || !LENDS.has(skill)) return null;
    const b = this.best(skill), v = b ? lends(b.n, this.s.player?.get(Skills)?.effective(skill) ?? 0) : 0;
    return b && v ? { why: `${b.c.p.given}'s help`, value: v } : null;
  }
  /** The wanderer's own skill, or a companion's eyes if they are the better. */
  eyes(skill: string, mine: number): number {
    return this.party.list.length ? Math.max(mine, Math.round((this.best(skill)?.n ?? 0) * LENT_EYES)) : mine;
  }
  /** Hands to share a piece of work. */
  hands(): number {
    return this.by().length;
  }

  // ---- Going quietly --------------------------------------------------------------------------------

  /** The wanderer's Sneak, with the company about them (game/wanderer/senses.ts); null: one of them goes loudly, and there is no hiding. */
  sneak(mine: number): number | null {
    const near = this.party.following().filter((c) => {
      const r = this.s.people.person(c.p.id);
      return !!r?.present && r.z === this.g.z && cheb(r, this.g.px, this.g.py) <= 8;
    });
    if (near.some((c) => c.order !== 'quiet' && c.order !== 'hold')) return null;
    return quietly(mine, near.filter((c) => c.order === 'quiet').map((c) => {
      // (Mail and plate ring; the light of foot do better.)
      const heavy = this.party.actor(c.p.id)?.get(Inventory)?.worn().some((i) => /mail|plate|chain/.test(i.def));
      return (SOFTLY[c.sort] ?? 20) - (heavy ? 15 : 0);
    }));
  }

  // ---- Each hour ------------------------------------------------------------------------------------

  settled(): boolean {
    return !!(this.s.hereSite() ?? this.s.justice.settlement());
  }

  hour(h: number, now: number): void {
    const s = this.s, home = this.settled(), local = s.state.mode === 'local';
    for (const c of this.party.list) {
      const alone = c.mode === 'wait' && !(local && s.people.person(c.p.id)?.present);
      c.hunger = Math.min(MOST_HUNGER, (c.hunger ?? 0) + (DAY_KCAL / 24) * h);
      if (home || (alone && c.home)) {
        c.hunger = 0;
        c.own = OWN_KCAL;
        if (c.mode === 'follow' && c.terms === 'own') this.keep(h);
      } else if (c.hunger >= EATS_AT) {
        const own = Math.min(c.own ?? OWN_KCAL, c.hunger);
        c.own = (c.own ?? OWN_KCAL) - own;
        c.hunger -= own;
        if (c.hunger >= EATS_AT && this.share && c.mode === 'follow') c.hunger -= this.fromStore(c.hunger);
      }
      if (c.hunger < HUNGRY / 2 && c.notice === 'hunger') c.notice = undefined;
      const sick = this.illness(c, h, now);
      const r = s.people.person(c.p.id);
      if (r) r.weary = weary(c.hunger, sick) === 1 ? undefined : weary(c.hunger, sick);
    }
    this.forage(now, home);
    this.grumbles(now);
    if (!s.pursuer()) this.nurse(Math.max(1, Math.floor(h)), now);
  }

  /** A friend's keep in a settlement, from the wanderer's purse. */
  private keep(h: number): void {
    const inv = this.s.player?.get(Inventory);
    this.over += (KEEP_COPPER * h) / 24;
    const n = Math.floor(this.over);
    if (n < 1 || !inv) return;
    this.over -= n;
    if (inv.pay(Math.min(n, inv.money()))) this.spent += n;
  }

  /** The wanderer's food that is shared: what keeps, ready to eat first, the cheapest first; carried, and on the pack beasts. */
  store(): { it: Item; kcal: number; take: () => void }[] {
    const inv = this.s.player?.get(Inventory), out: { it: Item; kcal: number; take: () => void }[] = [];
    const one = (it: Item, gone: () => void) => {
      const d = defOf(it);
      if (!d.food?.kcal || d.kind === 'drink' || spoilStage(it.def, it.aged) === 'rotten') return;
      out.push({ it, kcal: d.food.kcal, take: () => {
        if (d.uses) {
          it.uses = (it.uses ?? d.uses) - 1;
          if (it.uses > 0) return;
          it.uses = d.uses;
        }
        if (it.qty > 1) it.qty--;
        else gone();
      } });
    };
    for (const it of inv?.d.items ?? []) one(it, () => inv!.drop(it.uid));
    for (const b of this.s.train.beasts) for (const it of b.store.all(0, 0)) one(it, () => b.store.take(0, 0, it.uid));
    return out.sort((a, b) => Number(!!defOf(a.it).food!.raw) - Number(!!defOf(b.it).food!.raw) || defOf(a.it).value - defOf(b.it).value);
  }
  /** All of it (kcal), and the days it would keep the wanderer and the company. */
  stock(): { kcal: number; days: number } {
    const kcal = this.store().reduce((t, x) => t + x.kcal * ((defOf(x.it).uses ? (x.it.uses ?? defOf(x.it).uses!) + (x.it.qty - 1) * defOf(x.it).uses! : x.it.qty)), 0);
    return { kcal, days: kcal / (DAY_KCAL * (1 + this.party.following().length)) };
  }

  /** So much eaten of the wanderer's food, a day's kept back. Returns what was had (kcal). */
  private fromStore(want: number): number {
    let had = 0, left = this.stock().kcal;
    for (let i = 0; i < 40 && had < want - 100 && left > KEPT_KCAL; i++) {
      const x = this.store()[0];
      if (!x) break;
      const name = itemName({ ...x.it, qty: 1 });
      x.take();
      had += x.kcal;
      left -= x.kcal;
      this.ate.set(name, (this.ate.get(name) ?? 0) + 1);
    }
    if (had) this.s.player?.changed();
    return Math.min(want, had);
  }

  /** Once a day in the wild, one who knows it finds something for the pot. */
  private forage(now: number, home: boolean): void {
    const day = Math.floor(now / DAY), s = this.s;
    if (day === this.foragedDay) return;
    this.foragedDay = day;
    if (home || s.voyages.active || s.state.mode === 'deep' || s.belowLand()) return;
    const b = this.best('survival');
    if (!b || b.n < 25) return;
    const season = s.sky.snowCm >= 10 ? 0.15 : ({ spring: 0.6, summer: 1, autumn: 1.2, winter: 0.25 } as Record<string, number>)[s.sky.season] ?? 0.6;
    let kcal = DAY_KCAL * (b.n / 40) * season * (0.4 + s.game.dice.random());
    const mouths = this.party.following().filter((c) => (c.hunger ?? 0) > 0).sort((x, y) => (y.hunger ?? 0) - (x.hunger ?? 0)), all = kcal;
    for (const c of mouths) {
      const n = Math.min(kcal, c.hunger ?? 0);
      c.hunger = (c.hunger ?? 0) - n;
      kcal -= n;
    }
    // (What is over spares their own packs.)
    for (const c of this.party.following()) {
      const n = Math.min(kcal, OWN_KCAL - (c.own ?? OWN_KCAL));
      c.own = (c.own ?? OWN_KCAL) + n;
      kcal -= n;
    }
    if (all > DAY_KCAL * 0.4) this.party.mind.saw('forage');
    if (all > DAY_KCAL * 0.4 && s.state.mode === 'local') this.g.say(`${b.c.p.given} comes back with something for the pot.`);
  }

  private grumbles(now: number): void {
    const day = Math.floor(now / DAY), ops = this.s.people.opinions, g = this.g;
    if (day === this.toldDay) return;
    this.toldDay = day;
    if (this.ate.size) {
      g.say(`Your company has eaten of your food: ${listAnd([...this.ate].map(([n, k]) => (k > 1 ? `${n} (${k} portions)` : n)))}.`);
      this.ate.clear();
    }
    for (const c of this.party.list) {
      const h = c.hunger ?? 0;
      if (h < HUNGRY || c.mode !== 'follow') continue;
      ops.add(c.p.id, c.p.name, 'let me go hungry', h >= FAMISHED ? -8 : -4, now, 30);
      if (h >= FAMISHED && !c.notice) {
        c.notice = 'hunger';
        g.say(`${c.p.given} is famished, and will not go on like this: ${c.p.female ? 'she' : 'he'} means to leave you at the next settlement, unless there is food.`);
      } else g.say(`${c.p.given}: "${h >= FAMISHED ? 'I can hardly stand for hunger.' : 'My belly is empty. When do we eat?'}"`);
    }
  }

  /** A hot supper at the camp's fire, for all: of the wanderer's food, better for the cooking. Returns whether there was one. */
  supper(): boolean {
    const mouths = this.by().filter((c) => (c.hunger ?? 0) > 300);
    if (!mouths.length || !this.share) return false;
    let fed = 0;
    const cook = this.best('cooking'), k = 1.1 + (cook && cook.n >= 35 ? 0.15 : 0);
    for (const c of mouths) {
      const had = this.fromStore((c.hunger ?? 0) / k) * k;
      if (!had) break;
      c.hunger = Math.max(0, (c.hunger ?? 0) - had);
      this.s.people.opinions.add(c.p.id, c.p.name, 'shared a hot supper', 2, this.g.time, 10);
      fed++;
    }
    if (fed) this.party.mind.saw('table', 0.5);
    if (fed) this.g.say(`${cook && cook.n >= 20 ? `${cook.c.p.given} cooks` : 'You cook'} for the company, and ${fed > 1 ? 'they eat' : `${mouths[0].p.given} eats`} hot by the fire.`);
    return fed > 0;
  }

  /** A meal stood them at an inn's table: fed, and pleased (once a day). */
  treat(): void {
    this.party.mind.saw('table');
    for (const c of this.party.following()) {
      c.hunger = 0;
      const day = Math.floor(this.g.time / DAY);
      if (c.treated === day) continue;
      c.treated = day;
      this.s.people.opinions.add(c.p.id, c.p.name, 'stood me a meal', 3, this.g.time, 14);
    }
  }

  // ---- Wounds and sickness --------------------------------------------------------------------------

  /** One's sickness, kept once caught (game/sickness/epidemics.ts): its stage (0: well). A good nurse brings them through sooner. */
  private illness(c: Companion, h: number, now: number): number {
    const s = this.s, r = s.people.person(c.p.id), ep = s.epidemics;
    if (r?.present && !ep.sick.has(c.p.id)) {
      const sk = ep.sickOf(r);
      if (sk) ep.sick.set(c.p.id, { id: sk.id, since: now });
    }
    const own = ep.sick.get(c.p.id);
    if (!own) return 0;
    const b = this.best('medicine');
    if (b && b.n >= 25 && b.c !== c) own.since -= 1800 * h * (b.n / 50);
    const stage = ep.course(c.p.id)?.stage ?? 0;
    if (stage >= 2 && (c.sickTold ?? -1e9) < own.since) {
      c.sickTold = now;
      this.g.say(`${c.p.given} has fallen sick, and is the weaker for it.`);
    }
    return stage;
  }
  sick(c: Companion): number {
    return this.s.epidemics.course(c.p.id)?.stage ?? 0;
  }

  /** Whoever knows Medicine best sees to a wound an hour: cleaned, bound, or splinted. */
  private nurse(n: number, now: number): void {
    const s = this.s, b = this.best('medicine');
    if (!b || b.n < 15) return;
    const q = Math.min(0.9, 0.35 + b.n / 100), local = s.state.mode === 'local', done: string[] = [];
    const all = [{ name: 'you', whose: 'your', h: s.health() }, ...this.by().concat(this.party.following().filter((c) => !local || !!s.people.person(c.p.id)?.present)).filter((c, i, l) => l.indexOf(c) === i).map((c) => ({ name: c.p.given, whose: `${c.p.given}'s`, h: this.party.actor(c.p.id)?.get(Health) }))];
    for (let i = 0; i < Math.min(n, 8); i++) {
      let did = false;
      for (const p of all) {
        if (!p.h || p.h.dead) continue;
        const w = p.h.d.wounds.find((x) => (x.bandaged === undefined && !unsuited(x, 'bandage')) || (x.cleaned === undefined && !unsuited(x, 'clean')) || (b.n >= 30 && x.splinted === undefined && !unsuited(x, 'splint')));
        if (!w) continue;
        if (w.cleaned === undefined && !unsuited(w, 'clean')) w.cleaned = q;
        if (w.bandaged === undefined && !unsuited(w, 'bandage')) w.bandaged = q;
        if (b.n >= 30 && w.splinted === undefined && !unsuited(w, 'splint')) w.splinted = q;
        if (!done.includes(p.whose)) done.push(p.whose);
        did = true;
        break;
      }
      if (!did) break;
    }
    if (done.length) {
      this.g.say(`${b.c.p.given} sees to ${listAnd(done.map((d) => (d === `${b.c.p.given}'s` ? `${b.c.p.female ? 'her' : 'his'} own` : d)))} wounds.`);
      s.player?.changed();
    }
    void now;
  }

  // ---- The night ------------------------------------------------------------------------------------

  /** Those fit to keep watch while the wanderer sleeps. */
  watchers(): Companion[] {
    return this.by().filter((c) => this.sick(c) < 3 && (c.hunger ?? 0) < FAMISHED);
  }
  /** Whether what comes in the night is met awake: always with two to share it, with one more often than not. */
  watched(): boolean {
    const n = this.watchers().length;
    return n >= 2 || (n === 1 && this.g.dice.random() < 0.6);
  }
  watchWords(): string | null {
    const w = this.watchers();
    return !w.length ? null : w.length === 1 ? `${w[0].p.given} watches through half the night.` : `${listAnd(w.map((c) => c.p.given))} share the watch.`;
  }

  /** The seconds a hurt companion adds to a step of the road (they go at the slowest one's pace). */
  slow(minutes: number): number {
    let worst = 1;
    for (const c of this.party.following()) worst = Math.min(worst, this.party.actor(c.p.id)?.get(Health)?.capacities().moving ?? 1);
    return worst >= 0.85 ? 0 : minutes * 60 * Math.min(1.5, 1 / Math.max(0.4, worst) - 1);
  }

  /** How one does, besides wounds and orders, in a word. */
  words(c: Companion): string {
    return [this.sick(c) >= 2 ? 'sick' : '', hungerWord(c.hunger ?? 0)].filter(Boolean).join(', ');
  }
}
