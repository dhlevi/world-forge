/**
 * Other people's houses (from play, 10 December 2026; docs/design/npcs.md, Homes and households):
 * whose house a tile is in, leave to be in it, its doors locked and knocked at, what is kept in it,
 * and what comes of walking in uninvited or taking what is theirs.
 *
 * - **Whose house:** a building's roof (core local/roofs.ts) carries the building's id, as do its
 *   residents (`homeId`). A home (a cottage, a mansion, a hovel, a witch's or a mage's) is private
 *   at all hours; a workshop or tavern, and a home that keeps a shop, is open on its ground floor by
 *   day; inns, temples, halls and the like are open to all.
 * - **Leave:** given by knocking and being let in, by work for one of the household (a quest's giver
 *   or one it names), by being one of the wanderer's own people (a tie, not a feud or a rival), or
 *   by being well liked by one of them who is at home. It holds while the wanderer is inside, and a
 *   little while after they step out.
 * - **Locked doors:** an outer door of a private house is barred by night nearly always, and mostly
 *   when no one is at home (more in a city than in a village); seldom by day with someone in. A lock
 *   is picked or forced as any other (game/below/locks.ts), and that is burglary if seen. From within, the
 *   bar is simply drawn back.
 * - **Doors shut behind the wanderer** (from play, 15 December 2026): an outer door of a private
 *   house the wanderer opened (or was let in at, or picked the lock of) is shut again by the
 *   household, a minute after the wanderer is out of the house and away from it, if one of them is
 *   at home and awake; a lock that was picked is barred again then. A forced lock stays broken until
 *   it is mended.
 * - **A door forced with the household at home:** the crash rouses them at once, asleep or not. Where
 *   the law makes it a crime the household cries for the watch, and it is burglary; elsewhere the
 *   head of the house comes at the wanderer; with no one grown at home, a cry of thieves.
 * - **Knocking** (the context menu, on an outer door): someone at home answers (a sleeper may wake),
 *   and lets the wanderer in or not, by Persuasion, by what they think of the wanderer, and by the
 *   hour. No one at home: no answer.
 * - **Found inside without leave:** the first of the household to see the wanderer orders them out
 *   (and thinks the worse of them). Still inside half a minute on, or at once by night, they cry out:
 *   among a people whose law makes trespass a crime (Legalists, a warrior culture, the Insular) they
 *   cry for the watch; elsewhere the household deals with it themselves, and the head of the house
 *   comes at the wanderer with fists to put them out.
 * - **What is kept:** the chests, wardrobes, shelves, barrels and crates of a house are stocked the
 *   first time the wanderer comes near, by the household's means. All of it is theirs (`owner`);
 *   taking it is theft, if anyone sees, and the watch are called. What the wanderer puts down there
 *   themselves stays theirs to take up again.
 *
 * Proposed numbers, to tune in play.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { objectId } from '@worldforge/core/local/tiles';
import type { Roof } from '@worldforge/core/local/roofs';
import { TILE_M } from '@worldforge/core/local/chunk';
import { CULTURES } from '@worldforge/core/names/cultures';
import { LOUD } from '../../world/senses';
import { check, DC, type Mod } from '../../actors/checks';
import { Inventory } from '../../actors/items/inventory';
import { coinsOf } from '../../actors/items/coin';
import { defOf, itemName, makeItem, type Item } from '../../actors/items/item';
import { callName, isWatch } from '../../world/folk-fight';
import type { Resident } from '../../world/population';
import type { TileAction } from '../field/fieldcraft';
import { storageAt } from '../ground';
import type { PlaySession } from '../session';
import { tileKey } from '../below/sites';
import { cap, cheb } from '../../util';

/** Homes: private at every hour. */
const PRIVATE = new Set(['home', 'mansion', 'slum', 'witch', 'tower']);
/** Places of note that make a building open to all at every hour. */
const PUBLIC_HOUSES = new Set(['inn', 'tavern', 'den']);
/** Hours a workshop or tavern, and a home's shop, is open on its ground floor. */
const OPEN = { trade: [6, 22], shop: [7, 19] } as const;
/** Night, when doors are barred and an intruder is cried at once. */
const isNight = (hod: number) => hod >= 22 || hod < 6;
/** In a hundred: an outer door barred by night; with no one at home, by the settlement's size; by day with someone in. */
const BARRED = { night: 90, empty: { city: 85, town: 75, village: 35, other: 50 } as Record<string, number>, home: 10 };
/** Seconds leave lasts after the wanderer steps out (and, once let in, to come in). */
const LEAVE_AFTER = 120, LEAVE_COME = 600;
/** Seconds an intruder told to go has to go before the household cries out. */
const GRACE = 30;
/** What one of the household must think of the wanderer to let them be, walked in on. */
const WELCOME = 30;
/** The furniture that is stocked, and how near the wanderer must come (tiles). */
const STOCKED = new Set(['chest', 'wardrobe', 'shelf', 'barrel', 'crate']);
const STOCK_NEAR = 6;
/** Days a lock picked, and a lock forced, leaves a door unbarred (until it is mended). */
const UNBARRED_DAYS = { picked: 1, forced: 7 };
/** Seconds after the wanderer is out and away before a household shuts a door left open. */
const SHUT_AFTER = 60;

/** The household's means, as a rung (0 the destitute to 4 the rich). */
const MEANS = ['destitute', 'poor', 'middling', 'comfortable', 'rich'];

/** What is kept in each kind of furniture: [item, the least means, chance in 100, the most of it]. */
const KEPT: Record<string, [string, number, number, number][]> = {
  wardrobe: [['shirt', 0, 50, 2], ['tunic', 0, 45, 1], ['dress', 1, 35, 1], ['trousers', 1, 35, 1], ['skirt', 1, 25, 1], ['hose', 1, 25, 1], ['cloak', 1, 40, 1], ['hood', 0, 30, 1],
    ['cap', 0, 25, 1], ['shoes', 1, 30, 1], ['scarf', 1, 25, 1], ['gloves', 2, 25, 1], ['coat', 2, 30, 1], ['doublet', 3, 40, 1], ['silk_cloak', 4, 40, 1], ['blanket', 0, 40, 1]],
  chest: [['blanket', 0, 55, 2], ['candle', 0, 50, 4], ['sewing_kit', 1, 30, 1], ['prayer_beads', 0, 15, 1], ['trinket', 2, 30, 1], ['book', 3, 25, 1], ['ring', 3, 20, 1],
    ['necklace', 3, 15, 1], ['brooch', 3, 15, 1], ['earrings', 4, 20, 1], ['ledger', 3, 20, 1], ['writing_kit', 3, 20, 1], ['knife', 0, 25, 1]],
  shelf: [['bread', 0, 55, 2], ['cheese', 1, 40, 1], ['apple', 0, 40, 3], ['salt', 1, 30, 1], ['dried_meat', 1, 30, 2], ['smoked_fish', 1, 25, 2], ['nuts', 0, 25, 2],
    ['herbs', 0, 25, 1], ['candle', 0, 35, 2], ['soap', 1, 25, 1], ['book', 3, 20, 1], ['trinket', 3, 20, 1]],
  barrel: [['apple', 0, 50, 6], ['salt_fish', 1, 40, 4], ['salt_meat', 1, 40, 4], ['roots', 0, 40, 5], ['nuts', 1, 25, 4]],
  crate: [['firewood', 0, 55, 6], ['supplies', 1, 35, 2], ['roots', 0, 35, 4], ['apple', 0, 30, 4], ['candle', 1, 25, 4]],
};
/** Coin kept in a chest, by means: [chance in 100, least, most] (copper). */
const COIN: [number, number, number][] = [[10, 1, 6], [35, 2, 20], [55, 10, 70], [70, 40, 220], [85, 120, 600]];

/** What is kept in the save. */
export interface HouseholdsData {
  leave: [string, number][];
  unbarred: [string, number][];
  stocked: string[];
}

export class Households {
  static readonly IDS = new Set(['knock']);
  /** Leave to be in a house, by building, until when. */
  private leave = new Map<string, number>();
  /** Doors whose locks were picked or forced, by tile, until when they are mended. */
  private unbarred = new Map<string, number>();
  /** Furniture stocked, by tile. */
  private stocked = new Set<string>();
  /** Outer doors of private houses left open by the wanderer, by tile: the house, and when. */
  private ajar = new Map<string, { bid: string; x: number; y: number; at: number }>();
  /** An intrusion under way: the house, when told to go, and whether the household has cried out. */
  private intrusion: { bid: string; warned: number; cried: boolean } | null = null;

  constructor(private readonly s: PlaySession) {}

  private get g() {
    return this.s.game;
  }

  /** The hour of the day. */
  private hod(): number {
    return ((this.g.time / 3600) % 24 + 24) % 24;
  }

  // ---- Whose house ----------------------------------------------------------------------------

  /** Whether a roof covers a tile. */
  private covers(r: Roof, x: number, y: number): boolean {
    return x >= r.x0 && y >= r.y0 && x < r.x0 + r.w && y < r.y0 + r.h && !!r.cover[(y - r.y0) * r.w + (x - r.x0)];
  }

  /** The building a tile is a floor of (its roof), on the ground or a storey above it. */
  roofAt(x: number, y: number, z: number | null): Roof | null {
    const g = this.g;
    if (z === null ? !g.map.groundName(x, y, null).startsWith('floor_') : z < g.map.level(x, y)) return null;
    for (const r of g.map.roofsIn(x, y, x, y)) if (this.covers(r, x, y)) return r;
    return null;
  }

  /** The building the wanderer is in, if any. */
  here(): string | null {
    const g = this.g;
    return this.s.state.mode === 'local' ? this.roofAt(g.px, g.py, g.z)?.id ?? null : null;
  }

  /** The household of a building, as far as it is known (those placed about the wanderer). */
  members(bid: string): Resident[] {
    const out: Resident[] = [];
    for (const r of this.s.people.everyone()) if (r.p.homeId === bid) out.push(r);
    return out;
  }

  /** Those of a household in their house now (on any floor of it). */
  private inside(bid: string): Resident[] {
    return this.members(bid).filter((r) => r.present && this.roofAt(r.x, r.y, r.z)?.id === bid);
  }

  /** Whether a building is private now (a home; a workshop or shop out of its hours, or above its ground floor). */
  isPrivate(bid: string, z: number | null = this.g.z): boolean {
    const m = this.members(bid)[0];
    if (!m) return false;
    const kind = m.p.homeKind ?? 'home';
    // A tavern, an inn or a den kept in it: open to all, at every hour.
    if (this.publicHouse(bid)) return false;
    const hod = this.hod();
    if (kind === 'home' && m.p.shop) return z !== null || hod < OPEN.shop[0] || hod >= OPEN.shop[1];
    if (PRIVATE.has(kind)) return true;
    if (kind === 'trade') return z !== null || hod < OPEN.trade[0] || hod >= OPEN.trade[1];
    return false;
  }

  /** Whether a building houses a tavern, an inn, or a gaming den or bawdy house (a place of note at it). */
  private publicHouse(bid: string): boolean {
    const r = this.g.map.roofs.get(bid);
    if (!r) return false;
    const reach = (Math.max(r.w, r.h) / 2 + 4) * TILE_M;
    return this.s.placesNear(r.x0 + r.w / 2, r.y0 + r.h / 2, reach).some((p) => PUBLIC_HOUSES.has(p.kind));
  }

  /** The people of the wanderer's work (a quest's giver, and the people it names), by id. */
  private questFolk(): Set<string> {
    const out = new Set<string>();
    for (const q of this.s.quests.active()) {
      if (q.giver.kind === 'person') out.add(q.giver.id);
      for (const r of Object.values(q.roles)) if (r?.kind === 'person') out.add(r.id);
    }
    return out;
  }

  /** Why the wanderer may be in a house, or null if they may not. */
  why(bid: string): string | null {
    if ((this.leave.get(bid) ?? -1) >= this.g.time) return 'let in';
    const folk = this.members(bid), work = this.questFolk();
    if (folk.some((r) => work.has(r.p.id))) return 'work';
    if (this.s.marriage.door(folk)) return 'kin';
    if (folk.some((r) => r.p.tie && r.p.tie !== 'feud' && r.p.tie !== 'rival')) return 'kin';
    return null;
  }

  /** Whether the wanderer may be in a house now. */
  permitted(bid: string): boolean {
    return this.why(bid) !== null;
  }

  // ---- Doors ----------------------------------------------------------------------------------

  /** The building an outer door opens into (a door with a floor of the building on one side and the open on another). */
  outerDoor(x: number, y: number): string | null {
    const g = this.g;
    const name = g.map.objectName(x, y, null);
    if (name !== 'door' && name !== 'door_open') return null;
    let bid: string | null = null, out = false;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const r = this.roofAt(x + dx, y + dy, null);
      if (r) bid = r.id;
      else if (g.map.passableAt(x + dx, y + dy, null)) out = true;
    }
    return bid && out ? bid : null;
  }

  /** Whether an outer door of a private house is barred against the wanderer (who is outside it). */
  lockedDoor(x: number, y: number, z: number | null): boolean {
    const g = this.g;
    if (z !== null || g.map.objectName(x, y, null) !== 'door') return false;
    const bid = this.outerDoor(x, y);
    if (!bid || this.here() === bid || !this.isPrivate(bid, null) || this.permitted(bid)) return false;
    if ((this.unbarred.get(tileKey(x, y, null)) ?? -1) >= g.time) return false;
    const day = Math.floor(g.time / 86400), night = isNight(this.hod());
    const awake = this.inside(bid).some((r) => r.where !== 'asleep');
    const phase = night ? 'night' : awake ? 'home' : 'empty';
    const pct = night ? BARRED.night : awake ? BARRED.home : BARRED.empty[g.hud.settlement?.tier ?? 'other'] ?? BARRED.empty.other;
    return hashString(`bar#${bid}#${day}#${phase}`) % 100 < pct;
  }

  /** A door's lock picked or forced (game/below/locks.ts): it stays unbarred until it is mended. */
  undone(x: number, y: number, forced: boolean): boolean {
    this.unbarred.set(tileKey(x, y, null), this.g.time + (forced ? UNBARRED_DAYS.forced : UNBARRED_DAYS.picked) * 86400);
    this.ajar.set(tileKey(x, y, null), { bid: this.outerDoor(x, y) ?? '', x, y, at: this.g.time });
    return forced ? this.forced(x, y) : false;
  }

  /** A door opened or shut by the wanderer (game/session.ts, the noise of it): an outer door of a private house, kept in mind to shut again. */
  touched(x: number, y: number): void {
    const bid = this.outerDoor(x, y);
    if (bid && this.isPrivate(bid, null)) this.ajar.set(tileKey(x, y, null), { bid, x, y, at: this.g.time });
  }

  /** The household shuts (and bars again, a picked lock) a door left open, once the wanderer is out of the house and away from it. */
  private shutBehind(): void {
    const g = this.g, here = this.here();
    for (const [k, d] of this.ajar) {
      if (here === d.bid || cheb(d, g.px, g.py) <= 1 || g.time - d.at < SHUT_AFTER) continue;
      const awake = this.inside(d.bid).filter((r) => r.where !== 'asleep' && !r.fight && !r.plight && r.p.age >= 10);
      if (!awake.length) continue;
      this.ajar.delete(k);
      if (g.map.objectName(d.x, d.y, null) === 'door_open') g.map.setObjectAt(d.x, d.y, null, objectId('door')!);
      // A picked lock is barred again; a forced one stays broken until it is mended.
      const until = this.unbarred.get(k);
      if (until !== undefined && until - g.time <= UNBARRED_DAYS.picked * 86400) this.unbarred.delete(k);
      this.leave.delete(d.bid);
      if (g.isVisible(d.x, d.y)) g.say(`Someone shuts the door of the house${until !== undefined ? ', and you hear the bar drop' : ''}.`);
    }
  }

  /** A house's door forced (game/below/locks.ts): the household at home roused at once, and their answer. Returns whether anyone was home to hear it. */
  forced(x: number, y: number): boolean {
    const g = this.g, bid = this.outerDoor(x, y);
    if (!bid || !this.isPrivate(bid, null)) return false;
    const home = this.inside(bid).filter((r) => !r.fight && !r.plight);
    if (!home.length) return false;
    this.ajar.set(tileKey(x, y, null), { bid, x, y, at: g.time });
    for (const w of home) this.s.people.opinions.add(w.p.id, w.p.name, 'broke down my door', -40, g.time, 120, false);
    this.intrusion = { bid, warned: g.time, cried: true };
    const head = home.find((r) => r.p.role === 'head') ?? home.find((r) => r.p.age >= 16) ?? home[0];
    const name = cap(callName(head, this.s.people.opinions));
    const place = this.s.justice.settlement();
    if (place && this.trespassLaw()) {
      g.say(this.s.people.voice(head, 'Thieves! Watch! They are breaking in!', name));
      this.s.justice.brokenIn(head, home.length);
      return true;
    }
    const bold = home.filter((r) => r.p.age >= 16 && !isWatch(r) && !this.s.spared(r)).sort((p, q) => Number(q.p.role === 'head') - Number(p.p.role === 'head'))[0];
    if (bold) {
      this.s.strife.start(bold, 'defend', 'player', g.time);
      bold.fight!.began = true;
      g.say(`From within, a shout: ${this.s.people.voice(bold, 'Who is there? Come in here and I will break your head!', cap(callName(bold, this.s.people.opinions)))}`);
    } else g.say(`From within, a cry: ${this.s.people.voice(head, 'Thieves! Help! Thieves!', name)}`);
    if (place) this.s.justice.brokenIn(head, home.length, false);
    return true;
  }

  /** Walking into a barred door (game/game.ts, `barred`): the words, or null if it is not barred. */
  bump(x: number, y: number): string | null {
    if (!this.lockedDoor(x, y, this.g.z)) return null;
    return 'The door is locked. Right-click it to knock, or to pick or force the lock.';
  }

  actions(x: number, y: number): TileAction[] {
    const g = this.g;
    if (g.z !== null) return [];
    const bid = this.outerDoor(x, y);
    if (!bid || this.here() === bid || !this.isPrivate(bid, null)) return [];
    return [{ id: 'knock', label: 'Knock, and ask to come in', why: cheb({ x, y }, g.px, g.py) > 1 ? 'Go to the door first.' : null }];
  }

  async act(id: string, x: number, y: number): Promise<void> {
    if (id === 'knock') this.knock(x, y);
  }

  /** Knocks at an outer door: someone at home answers (a sleeper may wake), and lets the wanderer in or not. */
  knock(x: number, y: number): void {
    const g = this.g, a = this.s.player, bid = this.outerDoor(x, y);
    if (!bid || !a) return;
    g.time += 30;
    const night = isNight(this.hod());
    const home = this.inside(bid).filter((r) => !r.fight && !r.plight);
    let door = home.filter((r) => r.where !== 'asleep' && r.p.age >= 12).sort((p, q) => Number(q.p.role === 'head') - Number(p.p.role === 'head'))[0];
    // A sleeper may wake at the knocking (and is the less pleased for it).
    const woken = !door && home.length > 0 && g.dice.random() < 0.5;
    if (woken) door = home.find((r) => r.p.age >= 16) ?? home[0];
    if (!door) {
      g.say('You knock. No one answers.');
      this.s.advance(0);
      return;
    }
    const name = cap(callName(door, this.s.people.opinions));
    const like = this.s.people.opinions.of(door.p.id, g.time);
    // Leave already (work for them, kin), or one who thinks well of the wanderer: let in.
    if (this.why(bid) || (like >= WELCOME && !night)) {
      this.letIn(bid, x, y);
      g.say(`${this.s.people.voice(door, 'Come in.', name)} ${door.p.female ? 'She' : 'He'} opens the door to you.`);
      this.s.advance(0);
      return;
    }
    const place = this.s.justice.settlement();
    const mods: Mod[] = [{ why: 'what they think of you', value: Math.round(like / 2) }];
    if (night) mods.push({ why: 'the hour', value: -25 });
    if (woken) mods.push({ why: 'woken by you', value: -15 });
    if (place && this.s.law.wanted(place.id)) mods.push({ why: 'wanted here', value: -25 });
    if (door.p.traits.includes('Suspicious') || door.p.traits.includes('Wrathful')) mods.push({ why: 'their temper', value: -10 });
    // What the wanderer is known for here (game/law/reputation.ts).
    const known = this.s.reputation.doorMod() + Math.round(this.s.factions.view(door).value / 3);
    if (known) mods.push({ why: 'your name here', value: known });
    const r = check(a, 'persuasion', { difficulty: DC.routine, mods, now: g.time });
    if (r.ok) {
      this.letIn(bid, x, y);
      g.say(`${this.s.people.voice(door, night ? 'At this hour? Well, come in, then, and be quick.' : 'Come in, then.', name)} ${door.p.female ? 'She' : 'He'} opens the door to you.`);
    } else {
      if (night || woken) this.s.people.opinions.add(door.p.id, door.p.name, 'knocked at my door at night', -3, g.time, 7, false);
      g.say(this.s.people.voice(door, night ? 'Not at this hour. Be off with you.' : 'We want no callers. Be on your way.', name));
    }
    this.s.advance(0);
  }

  /** Leave given at the door: the door opened, and time to come in. */
  private letIn(bid: string, x: number, y: number): void {
    const g = this.g;
    this.leave.set(bid, g.time + LEAVE_COME);
    this.ajar.set(tileKey(x, y, null), { bid, x, y, at: g.time });
    if (g.map.objectName(x, y, null) === 'door') g.map.setObjectAt(x, y, null, objectId('door_open')!);
    g.refresh();
  }

  // ---- Each turn ------------------------------------------------------------------------------

  /** Each turn on the local map: leave kept while inside, an intruder seen, furniture stocked, theft noticed. */
  run(): void {
    if (this.s.state.mode !== 'local') return;
    this.stock();
    this.theft();
    this.trespass();
    this.shutBehind();
  }

  /** Whether trespass is a crime by the law of the people here (Legalists, a warrior culture, the Insular). */
  trespassLaw(): boolean {
    const ci = this.s.townCulture();
    const t = ci === null ? [] : CULTURES[ci]?.traditions ?? [];
    return t.includes('legalists') || t.includes('warriorCulture') || t.includes('xenophobe');
  }

  /** The wanderer in a house: leave kept while they are inside; without it, the household's answer. */
  private trespass(): void {
    const g = this.g, bid = this.here();
    if (!bid || !this.isPrivate(bid)) {
      this.intrusion = null;
      return;
    }
    if (this.permitted(bid)) {
      if (this.leave.has(bid)) this.leave.set(bid, Math.max(this.leave.get(bid)!, g.time + LEAVE_AFTER));
      this.intrusion = null;
      return;
    }
    if (this.intrusion?.bid !== bid) this.intrusion = { bid, warned: -1, cried: false };
    const it = this.intrusion;
    const seen = this.s.justice.seers(g.px, g.py, g.z).filter((r) => r.p.homeId === bid && !r.fight && !r.plight);
    if (!seen.length || it.cried) return;
    // One of them who thinks well of the wanderer lets them be.
    const friend = seen.find((r) => this.s.people.opinions.of(r.p.id, g.time) >= WELCOME);
    if (friend) {
      this.leave.set(bid, g.time + LEAVE_AFTER);
      g.say(`${this.s.people.voice(friend, 'Oh, it is you. Come in, then.', cap(callName(friend, this.s.people.opinions)))}`);
      this.intrusion = null;
      return;
    }
    const r = seen.find((x) => x.p.role === 'head') ?? seen.find((x) => x.p.age >= 16) ?? seen[0];
    const name = cap(callName(r, this.s.people.opinions)), night = isNight(this.hod());
    if (it.warned < 0) {
      it.warned = g.time;
      for (const w of seen) this.s.people.opinions.add(w.p.id, w.p.name, 'walked into my house', -15, g.time, 30, false);
      if (!night) {
        g.say(`${this.s.people.voice(r, 'What are you doing in my house? Get out!', name)} (Leave, or knock and ask.)`);
        return;
      }
    }
    if (night || g.time - it.warned >= GRACE) this.cry(r, seen);
  }

  /** The household cries out at an intruder: for the watch, where the law makes trespass a crime; else they put them out themselves. */
  private cry(r: Resident, seen: Resident[]): void {
    const g = this.g, it = this.intrusion!;
    it.cried = true;
    // The cry wakes the rest of the house, and may the neighbours.
    this.s.people.hearPlayer(g, { x: r.x, y: r.y, z: r.z, loud: LOUD.shout, kind: 'shout', what: 'a shout' });
    const name = cap(callName(r, this.s.people.opinions));
    for (const w of seen) this.s.people.opinions.add(w.p.id, w.p.name, 'found you in my house', -15, g.time, 30, false);
    const place = this.s.justice.settlement();
    if (place && this.trespassLaw()) {
      g.say(this.s.people.voice(r, 'Watch! Watch! There is a stranger in the house!', name));
      this.s.justice.trespass(r, seen.length);
      return;
    }
    // The household's own answer: the head of the house (or the boldest grown one) puts them out.
    const bold = seen.filter((x) => x.p.age >= 16 && !isWatch(x) && !this.s.spared(x)).sort((p, q) => Number(q.p.role === 'head') - Number(p.p.role === 'head'))[0];
    if (bold) {
      this.s.strife.start(bold, 'brawl', 'player', g.time);
      bold.fight!.began = true;
      g.say(`${this.s.people.voice(bold, 'Out! Get out of my house!', cap(callName(bold, this.s.people.opinions)))} ${bold.p.female ? 'She' : 'He'} comes at you.`);
    } else g.say(`${this.s.people.voice(r, 'Thief! Help! Thief!', name)}`);
  }

  // ---- What is kept, and taken ----------------------------------------------------------------

  /** Stocks the furniture of private houses about the wanderer, the first time they come near. */
  private stock(): void {
    const g = this.g, z = g.z;
    if (z !== null && z < g.map.level(g.px, g.py)) return;
    const seed = this.s.o.settings.seed;
    for (const roof of g.map.roofsIn(g.px - STOCK_NEAR, g.py - STOCK_NEAR, g.px + STOCK_NEAR, g.py + STOCK_NEAR)) {
      const folk = this.members(roof.id);
      if (!folk.length) continue;
      const kind = folk[0].p.homeKind ?? 'home';
      if (!PRIVATE.has(kind) && kind !== 'trade') continue;
      for (let y = g.py - STOCK_NEAR; y <= g.py + STOCK_NEAR; y++) for (let x = g.px - STOCK_NEAR; x <= g.px + STOCK_NEAR; x++) {
        if (!this.covers(roof, x, y)) continue;
        const o = g.map.objectName(x, y, z);
        if (!o || !STOCKED.has(o)) continue;
        const k = tileKey(x, y, z);
        if (this.stocked.has(k)) continue;
        this.stocked.add(k);
        const st = storageAt(g.map, x, y);
        const things = keptIn(o, folk[0].p.means, mulberry32(hashString(`${seed}#kept#${k}`)), st?.litres ?? 40);
        for (const it of things) {
          it.owner = roof.id;
          g.ground.put(x, y, [it]);
        }
      }
    }
  }

  /** Things of a household's taken up by the wanderer (found in their pack): theft, if anyone sees. */
  private theft(): void {
    const inv = this.s.player?.get(Inventory);
    if (!inv) return;
    const taken = inv.d.items.filter((i) => i.owner);
    if (!taken.length) return;
    const by = new Map<string, Item[]>();
    for (const it of taken) by.set(it.owner!, [...(by.get(it.owner!) ?? []), it]);
    for (const [bid, items] of by) {
      const folk = this.members(bid), house = folk[0]?.p.household ?? 'a household';
      for (const it of items) {
        delete it.owner;
        it.stolen = house;
        // Where it was taken: its merchants know it (screens/shop.ts).
        const town = this.s.justice.settlement();
        if (town) it.stolenAt = town.id;
      }
      const value = items.reduce((n, i) => n + worth(i), 0);
      this.s.justice.theftFrom(house, value, items.length === 1 ? itemName(items[0], true) : 'their things', folk);
    }
    this.s.player?.changed();
  }

  /** Whether a thing lying somewhere is another's (for the inventory screen's words). */
  static theirs(it: Item): boolean {
    return !!it.owner;
  }

  export(): HouseholdsData {
    const t = this.g.time;
    return {
      leave: [...this.leave].filter(([, u]) => u >= t),
      unbarred: [...this.unbarred].filter(([, u]) => u >= t),
      stocked: [...this.stocked],
    };
  }

  import(d: HouseholdsData | undefined): void {
    this.leave = new Map(d?.leave ?? []);
    this.unbarred = new Map(d?.unbarred ?? []);
    this.stocked = new Set(d?.stocked ?? []);
    this.intrusion = null;
  }
}

/** A thing's worth (copper). */
function worth(i: Item): number {
  return i.def === 'coins' ? i.qty : defOf(i).value * i.qty;
}

/** What a household of some means keeps in a piece of furniture (seeded by its tile). */
export function keptIn(furniture: string, means: string, r: () => number, litres: number): Item[] {
  const rung = Math.max(0, MEANS.indexOf(means));
  const out: Item[] = [];
  // The poorest keep little, and often nothing.
  if (rung === 0 && r() < 0.5) return out;
  let room = litres;
  for (const [def, least, pct, most] of KEPT[furniture] ?? []) {
    if (rung < least || r() * 100 >= pct + (rung - least) * 5) continue;
    const it = makeItem(def, { qty: 1 + Math.floor(r() * most), quality: rung >= 4 && r() < 0.4 ? 'fine' : rung <= 1 && r() < 0.4 ? 'poor' : 'common' });
    const bulk = defOf(it).bulk * it.qty;
    if (bulk > room) continue;
    room -= bulk;
    out.push(it);
  }
  if (furniture === 'chest') {
    const [pct, lo, hi] = COIN[rung];
    if (r() * 100 < pct) out.push(...coinsOf(lo + Math.floor(r() * (hi - lo + 1)), { how: 'purse' }));
  }
  return out;
}
