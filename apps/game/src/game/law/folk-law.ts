/**
 * The law for the people as for the wanderer (docs/design/justice.md, Stage J6; decided with the
 * user, 20 December 2026): a person who sets on another, out to kill or rob, or kills them, has a
 * record of their own; the watch who take them (yielded or fallen: world/strife.ts, `onTaken`) bring
 * them before the court, which sentences them by the place's law as it would the wanderer
 * (world/law.ts, `sentenceFor`).
 *
 * - **The record:** an assault for setting on another (the victim tells it, if no one saw); murder for
 *   one who dies of their wounds, if it was seen. A were in its frenzy has none (it is the beast).
 * - **The sentence:** the fine from their purse (days in the cells for what cannot be paid); days in
 *   the cells (gone from the world until then: `Population.isAway`); a day in the stocks after them,
 *   standing bound in the square (or where they were taken); the brand on the hand (it shows); the
 *   rope where murder hangs, and, where the law is harsh, cut down where they kneel.
 * - **Wanted:** one with a crime not yet answered for whom the watch see is taken.
 * - **Robbed** (J7): a robber over one who yielded or fell takes their purse, their jewellery and the
 *   weapon in their hand, as the wanderer is robbed, and makes off: theft on their record (its worth).
 *   Taken by the watch, what they still carry of it goes back to the one robbed (left with the court if
 *   they are dead), before the fine.
 * - **The stocks** (J7): set up in the square the first time the court sends someone to them there,
 *   and standing from then on (a stocks tile, kept in the save and laid again when the map is).
 *
 * Proposed numbers, to tune in play.
 */
import { Inventory } from '../../actors/items/inventory';
import { defOf, itemName, itemValue, type Item } from '../../actors/items/item';
import { OBJECT_TILES, objectId } from '@worldforge/core/local/tiles';
import { CUT_DOWN_MOST, CUT_DOWN_PER } from './court';
import { Law, sentenceFor, type Crime, type CrimeKind, type Sentence } from '../../world/law';
import { callName, isWatch } from '../../world/folk-fight';
import type { Resident } from '../../world/population';
import { tileKey } from '../../world/people-shared';
import { moneyWords } from '../quests/words';
import { cap, chebXY } from '../../util';
import type { PlaySession } from '../session';

/** How far the watch know a wanted person by sight (tiles), and how often they look (game seconds). */
const KNOW_R = 10, LOOK_S = 30;

/** A person's record before the law: their crimes, what has been punished, the brand, and the cells and the stocks. */
export interface FolkRecord {
  name: string;
  crimes: Crime[];
  punished: Partial<Record<CrimeKind, number>>;
  branded?: boolean;
  /** In the cells until then (game seconds). */
  away?: number;
  /** A day in the stocks, from and until, and where they stand. */
  stocks?: { from: number; until: number; x: number; y: number; z: number | null };
  /** Hanged (game seconds). */
  hanged?: number;
  /** What they took by robbery, not yet given back: from whom, the copper, and the things (by uid). */
  loot?: { from: string; copper: number; uids: string[] }[];
}

export interface FolkLawSave {
  records?: [string, FolkRecord][];
  /** The stocks set up in each settlement's square (by its id). */
  stocks?: [string, { x: number; y: number; z: number | null }][];
}

export class FolkLaw {
  private records = new Map<string, FolkRecord>();
  private stocksAt = new Map<string, { x: number; y: number; z: number | null }>();
  private lookedAt = -1e9;

  constructor(private readonly s: PlaySession) {}

  private get g() {
    return this.s.game;
  }

  record(id: string): FolkRecord | undefined {
    return this.records.get(id);
  }

  /** Whether a person is in the cells now (not brought into the bubble). */
  isAway(id: string, t: number): boolean {
    return (this.records.get(id)?.away ?? -1) > t;
  }

  /** Whether a person has a crime not yet answered for. */
  wanted(id: string): boolean {
    return !!this.records.get(id)?.crimes.some((c) => !c.served);
  }

  /** A crime of a person's, seen by so many (none: unknown to the law). */
  crime(id: string, name: string, kind: CrimeKind, victim: string, witnesses: number, value?: number): void {
    if (witnesses <= 0) return;
    const rec = this.records.get(id) ?? { name, crimes: [], punished: {} };
    rec.crimes.push({ kind, at: this.g.time, victim, witnesses, ...(value !== undefined ? { value } : {}) });
    this.records.set(id, rec);
  }

  /** One set on another (world/strife.ts, `onSetUpon`): an assault, told by the victim if no one saw it. Not a were in its frenzy. */
  setUpon(victim: Resident, by: Resident): void {
    if (this.s.magic.lycan.folk.frenzied(by) || isWatch(by)) return;
    this.crime(by.p.id, by.p.name, 'assault', victim.p.name, Math.max(1, this.s.justice.witnesses(victim).filter((w) => w !== by).length));
  }

  /** A person dead of wounds another gave them (game/law/justice.ts, `personDied`): murder, if it was seen. */
  died(r: Resident): void {
    const by = r.harmedBy;
    if (!by || by === 'player') return;
    const killer = this.s.people.person(by);
    if (killer && this.s.magic.lycan.folk.frenzied(killer)) return;
    // (A robber killed, or one slain at their own murder or robbery, is no murder.)
    if (r.p.template === 'bandit' || r.fight?.intent === 'kill' || r.fight?.intent === 'rob') return;
    const seen = this.s.justice.witnesses(r).filter((w) => w.p.id !== by).length;
    this.crime(by, killer?.p.name ?? this.records.get(by)?.name ?? 'someone', 'murder', r.p.name, seen);
  }

  /**
   * A robber over one who yielded or fell (world/strife.ts, `onRobFolk`): their purse, their jewellery
   * and the weapon in their hand, as the wanderer is robbed. Theft on the robber's record, its worth
   * (the one robbed tells it, if no one saw).
   */
  robbed(r: Resident, victim: Resident): void {
    const g = this.g, vinv = victim.actor.get(Inventory), theirs = r.actor.get(Inventory);
    if (!vinv) return;
    const copper = vinv.loseAll();
    theirs?.earn(copper, '?');
    const taken: Item[] = [];
    for (const it of [...vinv.d.items]) {
      const d = defOf(it);
      if (d.wear?.jewel || (d.melee && !taken.some((x) => defOf(x).melee) && it.loc?.at === 'hand')) {
        for (const x of vinv.drop(it.uid)) {
          x.loc = undefined;
          if (!theirs || theirs.stow(x)) g.ground.put(r.x, r.y, [x]);
        }
        taken.push(it);
      }
    }
    const worth = copper + taken.reduce((v, x) => v + itemValue(x), 0);
    if (!worth) return;
    const rec = this.records.get(r.p.id) ?? { name: r.p.name, crimes: [], punished: {} };
    this.records.set(r.p.id, rec);
    (rec.loot ??= []).push({ from: victim.p.id, copper, uids: taken.map((x) => x.uid) });
    this.crime(r.p.id, r.p.name, 'theft', victim.p.name, Math.max(1, this.s.justice.witnesses(victim).filter((w) => w !== r).length));
    const c = rec.crimes[rec.crimes.length - 1];
    if (c?.kind === 'theft') c.value = worth;
    if (g.isVisible(r.x, r.y) || g.isVisible(victim.x, victim.y)) {
      const pop = this.s.people.opinions;
      g.say(`${cap(callName(r, pop))} takes ${callName(victim, pop)}'s ${copper ? `purse (${copper} copper)` : 'empty purse'}${taken.length ? ` and ${taken.map((x) => itemName(x)).join(' and ')}` : ''}, and makes off.`, undefined, 'hurt');
    }
  }

  /** What a robber still carries of what they took goes back to those they robbed (kept by the court, for the dead). */
  private giveBack(r: Resident, rec: FolkRecord): void {
    const inv = r.actor.get(Inventory);
    if (inv) for (const l of rec.loot ?? []) {
      const to = this.s.people.dead.has(l.from) ? undefined : this.s.people.person(l.from)?.actor.get(Inventory);
      const back = Math.min(l.copper, inv.money());
      if (back) {
        inv.pay(back);
        to?.earn(back, '?');
      }
      for (const uid of l.uids) if (inv.d.items.some((x) => x.uid === uid)) for (const x of inv.drop(uid)) {
        x.loc = undefined;
        to?.stow(x);
      }
    }
    rec.loot = undefined;
  }

  /**
   * One of the watch takes a person who yielded or fell (world/strife.ts, `onTaken`): before the court
   * of the place, and sentenced by its law; or let go, with no court here or nothing seen against them.
   */
  taken(by: Resident, r: Resident): void {
    const s = this.s, g = this.g, pop = s.people;
    pop.release(by);
    pop.release(r);
    const seen = g.isVisible(r.x, r.y) || g.isVisible(by.x, by.y);
    const watch = cap(callName(by, pop.opinions)), them = callName(r, pop.opinions);
    const place = s.justice.settlement();
    const rec = this.records.get(r.p.id), crimes = rec?.crimes.filter((c) => !c.served) ?? [];
    if (!place || !rec || !crimes.length) {
      if (seen) g.say(`${watch} takes ${them} by the arm, then lets them go${place ? ': no one saw them do wrong' : ': there is no court here, only a warning'}.`);
      return;
    }
    const harsh = s.justice.harshness();
    const sen = sentenceFor(crimes, rec.punished, harsh);
    // Where the law is harsh, one the court would hang may be cut down where they kneel (as the wanderer).
    if (sen.hang && g.dice.random() < Math.min(CUT_DOWN_MOST, Math.max(0, (harsh - 0.9) * CUT_DOWN_PER))) {
      s.strife.start(by, 'kill', r.p.id, g.time);
      if (seen) g.say(`"No court for the likes of you," ${callName(by, pop.opinions)} says to ${them}, and raises a blade.`, undefined, 'hurt');
      return;
    }
    // What they took goes back first.
    this.giveBack(r, rec);
    for (const c of crimes) {
      c.served = true;
      rec.punished[c.kind] = (rec.punished[c.kind] ?? 0) + 1;
    }
    const inv = r.actor.get(Inventory), pay = Law.pay(sen.fine, inv?.money() ?? 0);
    if (pay.paid && inv) inv.pay(pay.paid);
    const days = sen.days + pay.days;
    if (sen.brand) rec.branded = true;
    const told = `${watch} binds ${them} and leads them away to the court of ${place.name}, for ${sen.for}`;
    if (sen.hang) {
      rec.hanged = g.time;
      pop.kill(r);
      // (Witchcraft and sorcery where the faith is zealous: the fire, not the rope.)
      if (seen) g.say(`${told}. ${crimes.some((c) => c.kind === 'witchcraft' || c.kind === 'sorcery') ? 'They are to be burned.' : 'They are to hang.'}`);
      return;
    }
    if (days > 0) rec.away = g.time + days * 86400;
    if (sen.stocks) {
      const from = rec.away ?? g.time, spot = this.stocksIn(place.id) ?? { x: r.x, y: r.y, z: r.z };
      rec.stocks = { from, until: from + 86400, ...spot };
    }
    if (days > 0) pop.drop(r);
    if (seen) g.say(`${told}: ${this.words(sen, pay.paid, days)}.`);
    this.tick(g.time);
  }

  /** The sentence in words. */
  private words(sen: Sentence, paid: number, days: number): string {
    const parts: string[] = [];
    if (sen.fine) parts.push(paid >= sen.fine ? `a fine of ${moneyWords(sen.fine)}, paid` : `a fine of ${moneyWords(sen.fine)}, ${paid ? `${moneyWords(paid)} of it paid` : 'none of it paid'}`);
    if (days) parts.push(`${days} day${days > 1 ? 's' : ''} in the cells`);
    if (sen.stocks) parts.push('a day in the stocks');
    if (sen.brand) parts.push('the brand on the hand');
    return parts.length ? parts.join(', ') : 'a warning';
  }

  /** The square of the place (where some of its people go of a day), for the stocks. */
  private square(): { x: number; y: number; z: number | null } | null {
    for (const r of this.s.people.all()) for (const st of r.p.plan) if (st.place === 'square' && st.at) return { x: st.at.x, y: st.at.y, z: st.at.z };
    return null;
  }

  /**
   * The stocks of a settlement: where they stand, or set up now in its square (a free open tile about
   * it; where the one sentenced was taken, if the square is not known), the first time they are wanted.
   */
  stocksIn(placeId: string, at?: { x: number; y: number; z: number | null }): { x: number; y: number; z: number | null } | null {
    const had = this.stocksAt.get(placeId);
    if (had) return had;
    const g = this.g, mid = this.square() ?? at ?? { x: g.px, y: g.py, z: g.z };
    const free = (x: number, y: number) => g.map.loaded(x, y) && g.map.passableAt(x, y, mid.z) && (OBJECT_TILES[g.map.objectAt(x, y, mid.z)]?.name ?? 'none') === 'none' && !this.s.people.byTile.has(tileKey(x, y, mid.z));
    for (let d = 0; d <= 4; d++) for (let dy = -d; dy <= d; dy++) for (let dx = -d; dx <= d; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== d || !free(mid.x + dx, mid.y + dy)) continue;
      const spot = { x: mid.x + dx, y: mid.y + dy, z: mid.z };
      this.stocksAt.set(placeId, spot);
      this.lay(spot);
      return spot;
    }
    return null;
  }

  /** The stocks laid on the map at their spot (when the map is there, and nothing else stands on it). */
  private lay(spot: { x: number; y: number; z: number | null }): void {
    const g = this.g, id = objectId('stocks');
    if (!id || !g.map.loaded(spot.x, spot.y)) return;
    const o = g.map.objectAt(spot.x, spot.y, spot.z);
    if (o === id || (OBJECT_TILES[o]?.name ?? 'none') !== 'none') return;
    g.map.setObjectAt(spot.x, spot.y, spot.z, id);
    g.refresh();
  }

  /** As time passes: the stocks stood in, and the wanted known by the watch. */
  tick(now: number): void {
    const s = this.s, g = this.g, pop = s.people;
    if (s.state.mode !== 'local') return;
    // The stocks of the place, laid again where the map is made afresh.
    const here = s.justice.settlement(), stocks = here ? this.stocksAt.get(here.id) : undefined;
    if (stocks) this.lay(stocks);
    for (const [id, rec] of this.records) {
      const st = rec.stocks;
      if (!st) continue;
      const r = pop.person(id);
      if (now >= st.until) {
        rec.stocks = undefined;
        if (r?.stocks) {
          r.stocks = false;
          pop.release(r);
        }
      } else if (now >= st.from && r?.present && !r.stocks) {
        pop.place(r, { x: st.x, y: st.y, z: st.z });
        r.path = null;
        r.fight = null;
        r.plight = 'bound';
        r.plightAt = now;
        r.stocks = true;
        if (g.isVisible(r.x, r.y)) g.say(`${cap(callName(r, pop.opinions))} stands in the stocks, jeered at and pelted with filth.`);
      }
    }
    // The watch know one wanted on sight, and take them (as they do the wanderer).
    if (now - this.lookedAt < LOOK_S) return;
    this.lookedAt = now;
    for (const r of pop.all()) {
      if (!r.present || r.fight || r.plight || isWatch(r) || !this.wanted(r.p.id)) continue;
      const w = [...pop.all()].find((x) => isWatch(x) && x.present && !x.fight && !x.plight && x.where !== 'asleep' && x.z === r.z && chebXY(x.x, x.y, r.x, r.y) <= KNOW_R);
      if (!w) continue;
      s.strife.start(w, 'arrest', r.p.id, now);
      if (g.isVisible(w.x, w.y)) g.say(`${cap(callName(w, pop.opinions))} knows ${callName(r, pop.opinions)} for one wanted, and comes to take them.`);
    }
  }

  /** The brand, as it shows on one looked at (game/town/person-card.ts). */
  brandLooks(id: string): string | null {
    const rec = this.records.get(id);
    return rec?.branded ? `The law's brand on the back of one hand${rec.crimes.some((c) => c.kind === 'theft') ? ', for theft' : ''}.` : null;
  }

  export(): FolkLawSave {
    return {
      ...(this.records.size ? { records: [...this.records].map(([k, v]) => [k, JSON.parse(JSON.stringify(v)) as FolkRecord] as [string, FolkRecord]) } : {}),
      ...(this.stocksAt.size ? { stocks: [...this.stocksAt].map(([k, v]) => [k, { ...v }] as [string, { x: number; y: number; z: number | null }]) } : {}),
    };
  }

  import(d: FolkLawSave | undefined): void {
    this.records = new Map(d?.records ?? []);
    this.stocksAt = new Map(d?.stocks ?? []);
    this.lookedAt = -1e9;
  }
}

