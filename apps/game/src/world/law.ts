/**
 * The law (docs/design/combat.md, stage 4; npcs.md, Reputation): crimes seen and told to the
 * watch, a record in each settlement, sentences by the place's laws, and the wanderer's standing
 * in each settlement.
 *
 * - **Crimes:** assault (striking someone who was not fighting you, or binding them), burglary
 *   (picking or forcing a lock in a house, or climbing in at its window: game/below/locks.ts), theft
 *   (robbing the fallen or yielded, or taking what is kept in a house: game/town/households.ts),
 *   trespass (in a house uninvited, among a people whose law forbids it), murder, killing someone's
 *   beast, resisting arrest. A crime counts only if it was seen (or the victim lives to tell it):
 *   those who saw it think the worse of the wanderer and cry for the watch.
 * - **The record:** each settlement keeps the crimes told to it, and whether the wanderer is
 *   wanted there. The watch who see a wanted wanderer may know them, and come to arrest them.
 * - **Sentences** (decided: full justice, by the culture's laws): a fine for assault and for
 *   theft (three times what was taken), days in the cells for what cannot be paid, the stocks for
 *   a brawler who will not learn, a brand on the hand for the thief taken again, and the rope for
 *   murder. A harsh people (Legalists, a warrior culture, the Insular toward strangers) punishes
 *   more; a cosmopolitan one less.
 * - **Standing:** a settlement's regard for the wanderer, from the deeds it has seen and heard of
 *   (a crime, robbers killed or handed over), fading back to nothing in time.
 *
 * Proposed numbers, to tune in play.
 */
import { CULTURES } from '@worldforge/core/names/cultures';
import { hashString } from '@worldforge/core/gen/rng';
import { CELL_DAYS, HANGS } from '../rules/piracy';

export type CrimeKind = 'assault' | 'theft' | 'murder' | 'livestock' | 'resisting' | 'debt' | 'burglary' | 'trespass' | 'smuggling' | 'desertion' | 'witchcraft' | 'sorcery' | 'unbranding' | 'poisoning' | 'poison_carried' | 'heresy' | 'arson' | 'escape' | 'indecency' | 'evasion' | 'piracy' | 'outlawry';
/** Whether a settlement forbids poison (Stage A3; two in three do, the same each time): carrying it is a crime there. */
export const forbidsPoison = (placeId: string): boolean => hashString(`poison-law|${placeId}`) % 3 !== 0;

export const CRIME_WORDS: Record<CrimeKind, string> = { assault: 'assault', theft: 'theft', murder: 'murder', livestock: 'killing another\'s beast', resisting: 'resisting arrest', debt: 'a debt unpaid', burglary: 'burglary', trespass: 'trespass', smuggling: 'smuggling', desertion: 'desertion from the army', witchcraft: 'witchcraft', sorcery: 'sorcery', unbranding: 'a brand taken off by magic', poisoning: 'poisoning', poison_carried: 'carrying poison', heresy: 'preaching a false faith', arson: 'fire-raising', escape: 'escaping from gaol', indecency: 'going naked in the streets', evasion: 'refusing the realm its tax', piracy: 'piracy', outlawry: 'riding with outlaws' };

export interface Crime {
  kind: CrimeKind;
  /** When (game seconds), against whom, how many saw it, and what was taken or lost (copper). */
  at: number;
  victim: string;
  witnesses: number;
  value?: number;
  /** Already punished. */
  served?: boolean;
}

export interface LawRecord {
  name: string;
  crimes: Crime[];
  /** Wanted: a crime not yet answered for. */
  wanted: boolean;
  /** Times punished here, by kind (a second theft brings the brand). */
  punished: Partial<Record<CrimeKind, number>>;
}

export interface Deed {
  why: string;
  value: number;
  t: number;
}

export interface Sentence {
  fine: number;
  days: number;
  stocks: boolean;
  brand: boolean;
  hang: boolean;
  /** For what, in words ("two assaults and a theft"). */
  for: string;
}

export interface LawData {
  records: Record<string, LawRecord>;
  standing: Record<string, { name: string; deeds: Deed[] }>;
}

/** Days for a deed's weight in a settlement's regard to fade by half. */
const DEED_HALF = 45;
/** Copper a day in the cells is worth against a fine. */
export const DAY_COPPER = 20;

/** How harsh a people's law is (1 the usual), from its traditions. */
/** Days added to the term left for escaping from gaol (by the law's harshness). */
export const ESCAPE_DAYS = 10;

export function harshness(culture: number | undefined): number {
  const t = culture === undefined ? [] : CULTURES[culture]?.traditions ?? [];
  let h = 1;
  if (t.includes('legalists')) h += 0.3;
  if (t.includes('warriorCulture')) h += 0.15;
  if (t.includes('xenophobe')) h += 0.2;
  if (t.includes('clanTies')) h += 0.1;
  if (t.includes('xenophile')) h -= 0.15;
  if (t.includes('merchantPrinces')) h -= 0.05;
  return Math.max(0.6, Math.min(1.7, h));
}


/**
 * The sentence for crimes not yet answered for, by what has been punished before and the place's
 * harshness (1 the usual): the wanderer's (`Law.sentence`), or one of the people's (game/law/folk-law.ts).
 */
export function sentenceFor(crimes: Crime[], punished: Partial<Record<CrimeKind, number>>, harsh: number): Sentence {
  const rec = { punished };
  const s: Sentence = { fine: 0, days: 0, stocks: false, brand: false, hang: false, for: '' };
  if (!crimes.length) return s;
  const count: Partial<Record<CrimeKind, number>> = {};
  for (const c of crimes) {
    count[c.kind] = (count[c.kind] ?? 0) + 1;
    switch (c.kind) {
      case 'murder':
        if (harsh >= 0.9) s.hang = true;
        else {
          s.days += 60;
          s.brand = true;
        }
        break;
      case 'assault':
        s.fine += Math.round(40 * harsh);
        break;
      case 'theft':
        s.fine += Math.round(Math.max(30, (c.value ?? 10) * 3) * harsh);
        if ((rec.punished.theft ?? 0) + (count.theft ?? 0) >= 2) s.brand = true;
        break;
      case 'burglary':
        // Breaking into a house (game/below/locks.ts): a fine, and days in the cells for a second.
        s.fine += Math.round(50 * harsh);
        if ((rec.punished.burglary ?? 0) + (count.burglary ?? 0) >= 2) s.days += Math.round(5 * harsh);
        break;
      case 'smuggling':
        // Contraband found by the watch (game/law/reputation.ts): a fine, twice what was carried.
        s.fine += Math.round(Math.max(30, (c.value ?? 20) * 2) * harsh);
        break;
      case 'trespass':
        // In a house uninvited, where the people's law forbids it (game/town/households.ts): a small fine, and a day in the cells for a third.
        s.fine += Math.round(15 * harsh);
        if ((rec.punished.trespass ?? 0) + (count.trespass ?? 0) >= 3) s.days += 1;
        break;
      case 'livestock':
        s.fine += Math.round(Math.max(40, (c.value ?? 30) * 2) * harsh);
        break;
      case 'resisting':
        s.days += Math.round(3 * harsh);
        break;
      case 'desertion':
        // A deserter (game/law/desertion.ts): weeks in the cells, and the rope where the law is harsh.
        if (harsh >= 1.3) s.hang = true;
        else s.days += Math.round(20 * harsh);
        break;
      case 'witchcraft':
      case 'sorcery':
        // Magic the place forbids (docs/design/magic.md, Stage M2): a fine and days in the cells; the
        // rope only where the law is harsh and the faith zealous (`value` 1 marks a zealous faith).
        if (harsh >= 1.3 && c.value === 1) s.hang = true;
        else {
          s.fine += Math.round(60 * harsh);
          s.days += Math.round(5 * harsh);
        }
        break;
      case 'arson':
        // A fire set in a town (docs/design/weather-and-world.md, X5b): a great fine and weeks in the cells, the rope where the law is harsh.
        if (harsh >= 1.3) s.hang = true;
        else {
          s.fine += Math.round(150 * harsh);
          s.days += Math.round(20 * harsh);
        }
        break;
      case 'escape':
        // Broken out of a gaol (docs/design/justice.md, J4): the term left (its value, in days) to serve
        // again, and more for the escape.
        s.days += (c.value ?? 0) + Math.round(ESCAPE_DAYS * harsh);
        break;
      case 'heresy':
        // Preaching a foreign faith where the people's own is zealous (docs/design/religion.md, R5): a fine and days in the cells.
        s.fine += Math.round(30 * harsh);
        s.days += Math.round(3 * harsh);
        break;
      case 'unbranding':
        // The law's mark taken off by magic (game/magic/body-magic.ts): a fine, days in the cells, and the brand again.
        s.fine += Math.round(40 * harsh);
        s.days += Math.round(5 * harsh);
        s.brand = true;
        break;
      case 'poisoning':
        // A person poisoned, seen (docs/design/alchemy.md, Stage A3): a fine and days in the cells (harshness doubles both where the law is harsh).
        s.fine += Math.round(60 * harsh);
        s.days += Math.round(6 * harsh);
        break;
      case 'poison_carried':
        // Poison found on the wanderer where the place forbids it (game/law/reputation.ts): a fine.
        s.fine += Math.round(25 * harsh);
        break;
      case 'evasion':
        // The tax on a homestead refused (game/home/home-world.ts): twice what was owed.
        s.fine += Math.round(Math.max(20, (c.value ?? 20) * 2) * harsh);
        break;
      case 'outlawry':
        // In the service of one who makes war on the town (game/story/service.ts): a fine, and weeks in the cells.
        s.fine += Math.round((c.value ?? 100) * harsh);
        s.days += Math.round(14 * harsh);
        break;
      case 'piracy':
        // Ships taken at sea (game/water/piracy.ts; `value` the price on the head): the rope for much of it, unless the law is mild; else long weeks in the cells.
        if (harsh >= 0.8 && (c.value ?? 0) >= HANGS) s.hang = true;
        else {
          s.fine += Math.round((c.value ?? 200) * harsh);
          s.days += Math.round(CELL_DAYS * harsh);
        }
        break;
      case 'indecency':
        // Naked in the streets where the people are strict (game/law/modesty.ts): a fine.
        s.fine += Math.round(15 * harsh);
        break;
      case 'debt':
        // The debt itself, and a fifth more for the court's trouble.
        s.fine += Math.round((c.value ?? 50) * 1.2);
        break;
    }
  }
  // A brawler who will not learn: a day in the stocks.
  if ((rec.punished.assault ?? 0) + (count.assault ?? 0) >= 3) s.stocks = true;
  s.for = (Object.entries(count) as [CrimeKind, number][]).map(([k, n]) => (n > 1 ? `${n} counts of ${CRIME_WORDS[k]}` : CRIME_WORDS[k])).join(', ');
  return s;
}

export class Law {
  private records = new Map<string, LawRecord>();
  private standings = new Map<string, { name: string; deeds: Deed[] }>();
  /**
   * Whom the law takes the wanderer for (docs/design/reputation.md, R2): 'self', or a disguise's
   * persona. A disguise's crimes and regard are kept apart (under "<place>~<persona>") until it is
   * seen through there (`merge`).
   */
  who: () => string = () => 'self';
  /** A settlement's key for whom the wanderer is taken for. */
  private key(id: string, who = this.who()): string {
    return who === 'self' ? id : `${id}~${who}`;
  }

  /** A disguise seen through in a settlement: its record and regard there become the wanderer's own. */
  merge(id: string, persona: string): void {
    const k = this.key(id, persona), r = this.records.get(k);
    if (r) {
      const own = this.records.get(id) ?? { name: r.name, crimes: [], wanted: false, punished: {} };
      own.crimes.push(...r.crimes);
      own.wanted ||= r.wanted;
      this.records.set(id, own);
      this.records.delete(k);
    }
    const st = this.standings.get(k);
    if (st) {
      const own = this.standings.get(id) ?? { name: st.name, deeds: [] };
      own.deeds.push(...st.deeds);
      own.deeds.sort((a, b) => a.t - b.t);
      this.standings.set(id, own);
      this.standings.delete(k);
    }
  }

  /** Told of every crime, seen or not (the quests' Clean mark, game/quests.ts). */
  onCrime: (kind: CrimeKind, witnesses: number) => void = () => {};

  /** A crime, seen by so many (0: unseen, and so unknown to the law). Returns whether it is on the record. */
  crime(place: { id: string; name: string }, kind: CrimeKind, victim: string, witnesses: number, t: number, value?: number): boolean {
    this.onCrime(kind, witnesses);
    if (witnesses <= 0) return false;
    // A debt is the wanderer's own, whatever they wore when they ran it up (from review, 10 December 2026).
    const who = kind === 'debt' ? 'self' : this.who();
    const rec = this.recordOf(place, who);
    rec.crimes.push({ kind, at: t, victim, witnesses, ...(value ? { value } : {}) });
    rec.wanted = true;
    this.deed(place, `${CRIME_WORDS[kind]} of ${victim}`, { assault: -10, theft: -15, murder: -40, livestock: -8, resisting: -10, debt: -12, burglary: -15, trespass: -6, smuggling: -8, desertion: -10, witchcraft: -12, sorcery: -12, unbranding: -10, poisoning: -25, poison_carried: -6, heresy: -10, arson: -40, escape: -15, indecency: -5, evasion: -8, piracy: -30, outlawry: -25 }[kind], t, who);
    return true;
  }

  /**
   * A witness forgets (Stage M15: Unwrite Memory): the crimes in a settlement since a time, not yet
   * answered for, have one witness fewer; one no one saw any longer is gone. Returns how many went.
   */
  unsee(id: string, since: number): number {
    const rec = this.records.get(this.key(id));
    if (!rec) return 0;
    for (const c of rec.crimes) if (!c.served && c.at >= since && c.kind !== 'debt') c.witnesses -= 1;
    const before = rec.crimes.length;
    rec.crimes = rec.crimes.filter((c) => c.witnesses > 0);
    const gone = before - rec.crimes.length;
    rec.wanted = rec.crimes.some((c) => !c.served);
    return gone;
  }

  /**
   * A charge laid against the wanderer's own name in a settlement, not a deed seen there (a deserter
   * posted in the towns of the realm they ran from: game/law/desertion.ts). Once per kind.
   */
  charge(place: { id: string; name: string }, kind: CrimeKind, victim: string, t: number, value?: number): void {
    const rec = this.recordOf(place, 'self');
    if (rec.crimes.some((c) => c.kind === kind && !c.served)) return;
    rec.crimes.push({ kind, at: t, victim, witnesses: 1, ...(value ? { value } : {}) });
    rec.wanted = true;
  }

  /** Whether a settlement has a charge of a kind against the wanderer, not yet answered. */
  charged(id: string, kind: CrimeKind): boolean {
    return !!this.records.get(id)?.crimes.some((c) => c.kind === kind && !c.served);
  }

  /** A charge of a kind answered everywhere (a pardon): no longer wanted for it. */
  pardon(kind: CrimeKind): void {
    for (const rec of this.records.values()) {
      let any = false;
      for (const c of rec.crimes) if (c.kind === kind && !c.served) {
        c.served = true;
        any = true;
      }
      if (any) rec.wanted = rec.crimes.some((c) => !c.served);
    }
  }

  /** A deed seen or told of in a settlement: its regard for the wanderer rises or falls. */
  deed(place: { id: string; name: string } | null, why: string, value: number, t: number, who = this.who()): void {
    if (!place) return;
    const k = this.key(place.id, who);
    const s = this.standings.get(k) ?? { name: place.name, deeds: [] };
    s.deeds.push({ why, value, t });
    if (s.deeds.length > 60) s.deeds.shift();
    this.standings.set(k, s);
  }

  private recordOf(place: { id: string; name: string }, who = this.who()): LawRecord {
    const k = this.key(place.id, who);
    let r = this.records.get(k);
    if (!r) {
      r = { name: place.name, crimes: [], wanted: false, punished: {} };
      this.records.set(k, r);
    }
    return r;
  }

  /** A settlement's regard for the wanderer now (-100 to 100). */
  standing(id: string, t: number, who = this.who()): number {
    const s = this.standings.get(this.key(id, who));
    if (!s) return 0;
    let v = 0;
    for (const d of s.deeds) v += d.value * Math.pow(0.5, Math.max(0, t - d.t) / (DEED_HALF * 86400));
    return Math.max(-100, Math.min(100, v));
  }

  wanted(id: string): boolean {
    return !!this.records.get(this.key(id))?.wanted;
  }

  /** The crimes not yet answered for in a settlement. */
  unserved(id: string): Crime[] {
    return this.records.get(this.key(id))?.crimes.filter((c) => !c.served) ?? [];
  }

  /** The sentence for the crimes not yet answered for, by the place's harshness (1 the usual). */
  sentence(id: string, harsh: number): Sentence {
    const rec = this.records.get(this.key(id));
    return sentenceFor(this.unserved(id), rec?.punished ?? {}, harsh);
  }

  /** The fine paid as far as the purse goes; the rest in days in the cells. Returns the copper paid and the days added. */
  static pay(fine: number, purse: number): { paid: number; days: number } {
    const paid = Math.min(fine, purse);
    return { paid, days: Math.ceil((fine - paid) / DAY_COPPER) };
  }

  /** The crimes answered for: the wanderer is no longer wanted there. */
  served(id: string): void {
    const rec = this.records.get(this.key(id));
    if (!rec) return;
    for (const c of rec.crimes) if (!c.served) {
      c.served = true;
      rec.punished[c.kind] = (rec.punished[c.kind] ?? 0) + 1;
    }
    rec.wanted = false;
  }

  /** Every settlement with a regard for the wanderer or a record of them: its name, regard in words, and what they are wanted for there. */
  places(t: number): { id: string; name: string; standing: number; words: string; wanted: string | null }[] {
    // (The wanderer's own name only: a disguise's are kept apart.)
    const ids = new Set([...this.standings.keys(), ...this.records.keys()].filter((k) => !k.includes('~')));
    const wanted = new Map(this.wantedIn().map((w) => [w.id, w.for]));
    return [...ids].map((id) => {
      const v = this.standing(id, t, 'self');
      return { id, name: this.standings.get(id)?.name ?? this.records.get(id)?.name ?? id, standing: Math.round(v), words: standingWords(v), wanted: wanted.get(id) ?? null };
    }).filter((p) => p.wanted || Math.abs(p.standing) >= 3).sort((a, b) => (a.name < b.name ? -1 : 1));
  }

  /** The records, for the journal and the character sheet: where the wanderer is wanted, and for what. */
  wantedIn(): { id: string; name: string; for: string }[] {
    // Each kind of charge once, with how many there are (from play, 15 December 2026: "witchcraft (3 counts)").
    const counted = (r: LawRecord): string => {
      const n = new Map<string, number>();
      for (const c of r.crimes) if (!c.served) n.set(CRIME_WORDS[c.kind], (n.get(CRIME_WORDS[c.kind]) ?? 0) + 1);
      return [...n].map(([w, k]) => (k > 1 ? `${w} (${k} counts)` : w)).join(', ');
    };
    return [...this.records].filter(([k, r]) => r.wanted && !k.includes('~')).map(([id, r]) => ({ id, name: r.name, for: counted(r) }));
  }

  export(): LawData {
    return {
      records: Object.fromEntries([...this.records].map(([k, r]) => [k, JSON.parse(JSON.stringify(r)) as LawRecord])),
      standing: Object.fromEntries([...this.standings].map(([k, s]) => [k, { name: s.name, deeds: s.deeds.map((d) => ({ ...d })) }])),
    };
  }

  import(d: LawData | undefined): void {
    this.records.clear();
    this.standings.clear();
    for (const [k, r] of Object.entries(d?.records ?? {})) if (r && Array.isArray(r.crimes)) this.records.set(k, { name: String(r.name ?? k), crimes: r.crimes.filter((c) => c && typeof c.at === 'number'), wanted: !!r.wanted, punished: r.punished ?? {} });
    for (const [k, s] of Object.entries(d?.standing ?? {})) if (s && Array.isArray(s.deeds)) this.standings.set(k, { name: String(s.name ?? k), deeds: s.deeds.filter((x) => x && typeof x.value === 'number' && typeof x.t === 'number') });
  }
}

/** A settlement's regard in words. */
export function standingWords(v: number): string {
  if (v >= 30) return 'well thought of';
  if (v >= 8) return 'known kindly';
  if (v > -8) return 'a stranger, or nearly';
  if (v > -30) return 'mistrusted';
  return 'hated';
}
