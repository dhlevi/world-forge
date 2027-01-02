/**
 * Outfits and disguises (docs/design/reputation.md, stage R2).
 *
 * - **Outfits:** a named set of worn things, kept with the wanderer's belongings
 *   (`InventoryData.outfits`). Putting one on takes off what is worn and not in it (into the pack,
 *   where there is room), then puts on what of it is carried, taking the time each change takes;
 *   what is missing is said.
 * - **A disguise** is an outfit marked as one, with the name of the persona it makes the wanderer
 *   out to be ("the grey friar"), and a trade it claims. It holds while all of its things are worn.
 *   Put on, its quality is a Disguise check: a face kept hidden (a hood, a veil, a scarf), a
 *   disguise kit carried, and clothes that fit help; a body hard to hide (very tall or very short),
 *   a stranger's people where the folk are of one, a scar on the face, and a name already well known
 *   here hinder.
 * - **While it holds**, deeds are the persona's (game/law/reputation.ts), and the law keeps its crimes
 *   apart (world/law.ts, `who`). It is tested: each witness of a crime in it (up to six), and each
 *   person who talks with the wanderer (once a wearing; more readily one who has met them, and most
 *   of all one of their own people). Arrest, or being knocked senseless where people are, always
 *   gives it away.
 * - **Seen through** in a place: its reputation there joins the wanderer's own (that city, its
 *   region, its kingdom and the world), its record of crimes there becomes theirs, and it is burnt
 *   there: later deeds in it there are the wanderer's own.
 *
 * Proposed numbers, to tune in play.
 */
import { check, DC, type Grade, type Mod } from '../../actors/checks';
import { Body } from '../../actors/components/index';
import { Identity } from '../../actors/components/index';
import { Inventory, type Outfit } from '../../actors/items/inventory';
import { itemName, type Item } from '../../actors/items/item';
import type { Resident } from '../../world/population';
import { callName } from '../../world/folk-fight';
import { SELF } from '../../world/reputation';
import type { PlaySession } from '../session';
import { an, cap } from '../../util';

/** A disguise's quality (0 to 100) by the grade of its Disguise check. */
const QUALITY: Record<Grade, number> = { fine: 90, success: 75, near: 55, fail: 35, fumble: 15 };
/** Things worn that hide the face. */
const FACE = new Set(['hood', 'veil', 'scarf']);
/** Witnesses of a crime who test a disguise, at most. */
const TESTERS = 6;

/**
 * A face of magic (docs/design/magic.md, Stage M6; game/magic/body-magic.ts): a persona named for the
 * spell, as good as the spell made it, until a time. It holds whatever is worn, and is tested and
 * seen through as a disguise of clothes is (a mage the more readily); Undoing ends it.
 */
export interface Glamour {
  name: string;
  quality: number;
  until: number;
}

/** A disguise worn now: the outfit, its persona's id, and how good it is. */
export interface Wearing {
  outfit: string;
  quality: number;
}

/** What is kept in the save: the disguise worn, and where each persona has been seen through. */
export interface DisguiseData {
  wearing?: Wearing;
  glamour?: Glamour;
  burnt?: Record<string, string[]>;
}

export class Outfits {
  /** The disguise worn, if any. */
  wearing: Wearing | null = null;
  /** A face of magic, if any (it comes before a disguise of clothes). */
  glamour: Glamour | null = null;
  /** Where each persona has been seen through: city ids (or region ids, out in the country). */
  private burnt = new Map<string, Set<string>>();
  /** Those who have looked the wanderer over at close quarters in this wearing (by person id). */
  private looked = new Set<string>();

  constructor(private readonly s: PlaySession) {}

  private get inv(): Inventory | undefined {
    return this.s.player?.get(Inventory);
  }

  list(): Outfit[] {
    return this.inv?.d.outfits ?? [];
  }

  /** A persona's id for an outfit. */
  static persona(o: Outfit): string {
    return `d:${o.id}`;
  }

  /** Keeps what is worn now as an outfit (a disguise, with a persona's name). Returns it, or why not. */
  save(name: string, disguise?: { persona: string; claims?: string }): Outfit | string {
    const inv = this.inv;
    if (!inv) return 'You have nothing.';
    const worn = inv.worn();
    if (!worn.length) return 'You are wearing nothing to keep as an outfit.';
    const nm = name.trim() || `Outfit ${this.list().length + 1}`;
    if (disguise && !disguise.persona.trim()) return 'A disguise needs a name for whom it makes you out to be.';
    const o: Outfit = { id: `o${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`, name: nm, items: worn.map((i) => i.uid), ...(disguise ? { disguise: { persona: disguise.persona.trim(), ...(disguise.claims?.trim() ? { claims: disguise.claims.trim() } : {}) } } : {}) };
    (inv.d.outfits ??= []).push(o);
    this.s.player?.changed();
    // A disguise kept from what is worn is a disguise worn: tested now.
    if (o.disguise) this.begin(o);
    return o;
  }

  /** Forgets an outfit (the things stay). */
  remove(id: string): void {
    const inv = this.inv;
    if (!inv?.d.outfits) return;
    inv.d.outfits = inv.d.outfits.filter((o) => o.id !== id);
    if (this.wearing?.outfit === id) this.end(false);
    this.s.player?.changed();
  }

  /** What of an outfit is missing (not carried), and what is not worn now. */
  state(o: Outfit): { missing: string[]; off: Item[] } {
    const inv = this.inv;
    const missing: string[] = [], off: Item[] = [];
    for (const uid of o.items) {
      const it = inv?.get(uid);
      if (!it) missing.push(uid);
      else if (it.loc?.at !== 'worn') off.push(it);
    }
    return { missing, off };
  }

  /**
   * Puts an outfit on: what is worn and not in it comes off into the pack (where there is room),
   * then what of it is carried goes on. Returns what was said.
   */
  wear(id: string): string {
    const inv = this.inv, o = this.list().find((x) => x.id === id);
    if (!inv || !o) return '';
    const keep = new Set(o.items);
    let secs = 0;
    const kept: string[] = [];
    // Off, what is not in the outfit (outer layers first: as many rounds as it takes).
    let left = inv.worn().filter((it) => !keep.has(it.uid));
    for (let round = 0; round < 6 && left.length; round++) {
      const next: Item[] = [];
      for (const it of left) {
        const to = inv.bestPlace(it);
        const pre = { ...(it.loc ?? {}) };
        if (!to || inv.put(it, to)) next.push(it);
        else secs += inv.seconds({ ...it, loc: pre as Item['loc'] }, to);
      }
      if (next.length === left.length) break;
      left = next;
    }
    for (const it of left) kept.push(itemName(it));
    // On, what of it is carried (inner layers first: as many rounds as it takes).
    const { missing, off } = this.state(o);
    let todo = off;
    for (let round = 0; round < 6 && todo.length; round++) {
      const next: Item[] = [];
      for (const it of todo) {
        if (inv.put(it, { at: 'worn' })) next.push(it);
        else secs += inv.seconds(it, { at: 'worn' });
      }
      if (next.length === todo.length) break;
      todo = next;
    }
    const failed = todo.map((it) => itemName(it));
    this.s.player?.changed();
    if (secs) this.s.advance(secs);
    const parts = [`You change into ${o.name}.`];
    if (missing.length) parts.push(`${missing.length === 1 ? 'One thing' : `${missing.length} things`} of it you no longer have.`);
    if (failed.length) parts.push(`You cannot put on ${failed.join(', ')}.`);
    if (kept.length) parts.push(`You have no room to take off ${kept.join(', ')}.`);
    const text = parts.join(' ');
    this.s.game.say(text);
    // A disguise: whole, it is tested now; anything less is no disguise.
    if (o.disguise && !missing.length && !failed.length) this.begin(o);
    else if (this.wearing) this.end(true);
    return text;
  }

  /** The mods on putting on a disguise (and their words, for the screen). */
  mods(): Mod[] {
    const a = this.s.player, inv = this.inv, out: Mod[] = [];
    if (!a || !inv) return out;
    if (inv.worn().some((i) => FACE.has(i.def))) out.push({ why: 'your face hidden', value: 10 });
    if (inv.d.items.some((i) => i.def === 'disguise_kit')) out.push({ why: 'your disguise kit', value: 15 });
    const body = a.get(Body)?.d;
    if (body && (body.heightCm >= 195 || body.heightCm <= 150)) out.push({ why: 'a height hard to hide', value: -10 });
    if (body?.wounds.some((w) => w.scar && /face|head|eye|nose|cheek|jaw/.test(w.part))) out.push({ why: 'a scar on your face', value: -10 });
    const ci = this.s.townCulture(), mine = a.get(Identity)?.d.culture;
    if (ci !== null && mine !== undefined && ci !== mine) out.push({ why: 'a stranger\'s looks here', value: -10 });
    const k = this.s.reputation.store.knownAll(SELF, this.s.reputation.here(), this.s.game.time);
    if (Math.max(...Object.values(k)) >= 60) out.push({ why: 'a face well known here', value: -10 });
    return out;
  }

  /** A disguise put on: its Disguise check sets how good it is. */
  private begin(o: Outfit): void {
    const a = this.s.player;
    if (!a || !o.disguise) return;
    const r = check(a, 'disguise', { difficulty: DC.routine, mods: this.mods(), now: this.s.game.time });
    this.wearing = { outfit: o.id, quality: QUALITY[r.grade] };
    this.looked.clear();
    const word = qualityWord(this.wearing.quality);
    this.s.game.say(`You are ${o.disguise.persona}${o.disguise.claims ? `, ${o.disguise.claims}` : ''}, to anyone who does not look too closely (${an(word)} disguise).`);
  }

  /** The disguise ends (taken off, or spoilt). */
  private end(say: boolean): void {
    const o = this.worn();
    this.wearing = null;
    this.looked.clear();
    if (say && o?.disguise) this.s.game.say(`You are no longer ${o.disguise.persona}.`);
  }

  /** The disguise outfit worn now, if any. */
  worn(): Outfit | null {
    return this.wearing ? this.list().find((o) => o.id === this.wearing!.outfit) ?? null : null;
  }

  /** A glamour's persona id. */
  static glamourId(g: Glamour): string {
    return `m:${g.name}`;
  }

  /** Each turn: a disguise holds only while all of it is worn; a glamour until its time. */
  run(): void {
    if (this.glamour && this.glamour.until <= this.s.game.time) {
      this.glamour = null;
      this.looked.clear();
      this.s.game.say('Your borrowed face slips away: you are yourself again.');
    }
    const o = this.worn();
    if (this.wearing && (!o || this.state(o).off.length || this.state(o).missing.length)) this.end(true);
  }

  /** Where a persona is burnt, as the key for the wanderer's place (the city, or out in the country the region). */
  private placeKey(): string | null {
    const h = this.s.reputation.here();
    return h.city?.id ?? h.region?.id ?? null;
  }

  /** Whom the wanderer is taken for here: a disguise's persona while it holds and is not burnt here, else their own name. */
  persona(): string {
    if (this.glamour) {
      const p = Outfits.glamourId(this.glamour), k = this.placeKey();
      if (!(k && this.burnt.get(p)?.has(k))) return p;
    }
    const o = this.worn();
    if (!o?.disguise) return SELF;
    const p = Outfits.persona(o), k = this.placeKey();
    return k && this.burnt.get(p)?.has(k) ? SELF : p;
  }

  /** The disguise's quality now (0: none). */
  quality(): number {
    const p = this.persona();
    if (p === SELF) return 0;
    return this.glamour && p === Outfits.glamourId(this.glamour) ? this.glamour.quality : this.wearing?.quality ?? 0;
  }

  /**
   * Seen through: the persona's reputation here joins the wanderer's, its record of crimes here
   * becomes theirs, and it is burnt here.
   */
  expose(by: string): void {
    const o = this.worn(), p = this.persona();
    const glam = this.glamour && p === Outfits.glamourId(this.glamour) ? this.glamour : null;
    if ((!o?.disguise && !glam) || p === SELF) return;
    const g = this.s.game, rep = this.s.reputation, scope = rep.here(), k = this.placeKey();
    rep.store.merge(p, SELF, scope, g.time);
    const town = this.s.justice.settlement();
    if (town) this.s.law.merge(town.id, p);
    // Those about know it too: what they thought of the disguise is what they think of the wanderer.
    this.s.people.opinions.merge([...this.s.people.all()].map((r) => r.p.id), p);
    if (k) (this.burnt.get(p) ?? this.burnt.set(p, new Set()).get(p)!).add(k);
    g.say(`${by} sees through your disguise: ${glam ? glam.name : o!.disguise!.persona} is you${scope.city ? `, and soon all ${scope.city.name} will know it` : ''}.`);
  }

  /**
   * A crime seen in a disguise (game/law/reputation.ts): each witness (up to six) may see through it, by
   * how good it is. Returns whether it was seen through.
   */
  witnessed(witnesses: number): boolean {
    const q = this.quality();
    if (!q || witnesses <= 0) return false;
    const p = Math.max(0.03, Math.min(0.6, (70 - q) / 100));
    for (let i = 0; i < Math.min(TESTERS, witnesses); i++) {
      if (this.s.game.dice.random() < p) {
        this.expose('One who saw it');
        return true;
      }
    }
    return false;
  }

  /** A person talks with the wanderer at close quarters: once a wearing, they may see through it (one who knows them the more readily). */
  closeLook(r: Resident, keen = 0): boolean {
    // A mage sees a face of magic the more readily.
    if (this.glamour && /mage|witch|sorcer/.test(r.p.trade.toLowerCase())) keen += 0.3;
    return this.lookOver(r.p.id, cap(callName(r, this.s.people.opinions)), this.s.people.opinions.knows(r.p.id, SELF), !!r.p.tie, keen);
  }

  /**
   * Dealt with face to face at a place opened from the city view (a shop, an inn, a tavern, lessons:
   * from review, 10 December 2026): whoever keeps it looks the wanderer over, once a wearing.
   */
  closeLookAt(placeId: string, who: string): boolean {
    return this.lookOver(`place:${placeId}`, who, false, false);
  }

  /** A close look by someone (once a wearing): they may see through the disguise, the more readily if they have met the wanderer, and most of all if they are one of the wanderer's own. */
  private lookOver(key: string, who: string, met: boolean, kin: boolean, keen = 0): boolean {
    const q = this.quality();
    if (!q || this.looked.has(key)) return false;
    this.looked.add(key);
    let p = Math.max(0.02, Math.min(0.5, (60 - q) / 100)) + keen;
    if (met) p *= 2;
    if (kin) p += 0.4;
    if (this.s.game.dice.random() < Math.min(0.9, p)) {
      this.expose(who);
      return true;
    }
    return false;
  }

  /** Arrested, or knocked senseless where people are: the disguise is given away. */
  givenAway(how: string): void {
    if (this.quality()) this.expose(how);
  }

  /** A persona's name, by its id (for the character sheet). */
  personaName(p: string): string | null {
    if (p.startsWith('m:')) return p.slice(2);
    const o = this.list().find((x) => Outfits.persona(x) === p);
    return o?.disguise?.persona ?? null;
  }

  export(): DisguiseData {
    return { ...(this.glamour ? { glamour: { ...this.glamour } } : {}), ...(this.wearing ? { wearing: { ...this.wearing } } : {}), ...(this.burnt.size ? { burnt: Object.fromEntries([...this.burnt].map(([p, s]) => [p, [...s]])) } : {}) };
  }

  import(d: DisguiseData | undefined): void {
    this.wearing = d?.wearing ? { ...d.wearing } : null;
    this.glamour = d?.glamour ? { ...d.glamour } : null;
    this.burnt = new Map(Object.entries(d?.burnt ?? {}).map(([p, s]) => [p, new Set(s)]));
    this.looked.clear();
  }
}

/** A disguise's quality in a word. */
export function qualityWord(q: number): string {
  return q >= 85 ? 'masterly' : q >= 70 ? 'good' : q >= 50 ? 'fair' : q >= 30 ? 'thin' : 'poor';
}
