/**
 * The vampires of the world (docs/design/vampirism.md, Stage V2; the user's design, 21 December 2026),
 * held by the wanderer's curse (game/magic/vampirism.ts, `Vampirism.folk`).
 *
 * - **Higher vampires** look as other folk do, only pale; they fight with the quickness of the dead
 *   and their fangs (world/folk-fight.ts, `setFolkFangs`), never yield, mend any wound but a burn,
 *   and are burned by silver. Their wounding bite passes the Red Thirst; slain within the month, the
 *   one that gave it lifts it (game/law/justice.ts, personDied). Clear Sight shows them.
 * - **Masters of towers:** one tower in four is kept by a vampire, in its topmost room, with two
 *   thralls. The master sleeps by day (helpless: the stake, or the knife) and wakes at dusk; by night it
 *   comes at any stranger in the tower, and its thralls with it.
 * - **Hidden in towns:** one grown townsman in two hundred and fifty. Each night one sleeper of the town
 *   wakes pale and weak; the talk of the town tells of it; the vampire hunters come. The wanderer,
 *   asleep in such a town, may be fed on (and bitten).
 * - **The drained rise:** one drained by the wanderer rises one time in ten at the next nightfall: most
 *   as a katakan, one in ten as a higher vampire who remembers who drank them dry.
 * - **One of the blood:** a vampire knows the wanderer for one of its own, and leaves them be.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';
import { CULTURES } from '@worldforge/core/names/cultures';
import { personName } from '@worldforge/core/lore/names';
import { OBJECT_TILES } from '@worldforge/core/local/tiles';
import { Magic, Traits } from '../../actors/components/index';
import { setCursePallor } from '../../actors/daylight';
import { Health } from '../../actors/health';
import { Inventory } from '../../actors/items/inventory';
import { isSilver, INFECT, FEED_SEEN, FED_ON, HIDDEN_ONE, HIGHER_HEAL, HIGHER_PALLOR, MASTER_R, PALE_LITRES, RISE, RISE_HIGHER, SILVER_SEV, THRALLS, TOWER_ONE } from '../../rules/vampirism';
import type { Item } from '../../actors/items/item';
import { cap, chebXY } from '../../util';
import { lookFor } from '../../worker/people';
import type { PlaceRoom, PlacedPerson, Spot } from '../../worker/protocol';
import type { Animal } from '../../world/fauna';
import { callName, healthOf, isWatch } from '../../world/folk-fight';
import type { Resident } from '../../world/population';
import type { Vampirism } from './vampirism';
import type { PlaySession } from '../session';

const DAY = 86400;
export const MASTER_TRADE = 'master of the tower', THRALL_TRADE = 'thrall';

/** One drained, to rise at nightfall (where their body lay), and as what. */
export interface Rising {
  id: string;
  x: number;
  y: number;
  z: number | null;
  at: number;
  as: 'katakan' | 'higher';
}

/** A sleeper fed on by a hidden vampire: who, in which town, when. */
export interface Pale {
  id: string;
  name: string;
  town: string;
  at: number;
}

export interface VampfolkSave {
  turned?: string[];
  bitten?: [string, number][];
  risings?: Rising[];
  towers?: [string, string][];
  pale?: Pale[];
  fedNight?: number;
  wandererNight?: number;
}

export class Vampfolk {
  /** People made vampires (risen, or bitten and taken at dawn). */
  private turned = new Set<string>();
  /** People bitten by the wanderer, and the dawn the curse takes them. */
  private bitten = new Map<string, number>();
  risings: Rising[] = [];
  /** A vampire tower's master's room, by the place (chosen when first near). */
  private towers = new Map<string, string>();
  pale: Pale[] = [];
  private fedNight = -1;
  private wandererNight = -1;
  /** Those Clear Sight has shown; those who have greeted the wanderer as kin; the last tick (not saved). */
  private shown = new Set<string>();
  private kin = new Set<string>();
  private lastAt = -1;
  private made = new Map<string, PlacedPerson[]>();

  constructor(private readonly s: PlaySession, private readonly vamp: Vampirism) {}

  private get g() {
    return this.s.game;
  }

  // ---- Who ------------------------------------------------------------------------------------------

  /** Whether a person is one hidden among the folk of a town (one in so many grown townsfolk, by their id). */
  hidden(r: Resident): boolean {
    const p = r.p;
    if (/^(ev:|r:)/.test(p.id) || p.age < 18 || ['guard', 'priest', 'bandit'].includes(p.template) || isWatch(r)) return false;
    if (/hunter|slayer|priest|monk|nun|abbot|abbess|bishop|friar|templar|chaplain/i.test(p.trade)) return false;
    return hashString(`vampire|${p.id}`) % HIDDEN_ONE === 0;
  }

  /** Whether a person is a higher vampire. */
  isVampire(r: Resident): boolean {
    return this.turned.has(r.p.id) || r.p.trade === MASTER_TRADE || this.hidden(r);
  }

  /** Whether the wanderer knows a person for a vampire: a tower's master, one risen, shown by Clear Sight, or met as kin. */
  known(r: Resident): boolean {
    return this.isVampire(r) && (r.p.trade === MASTER_TRADE || this.turned.has(r.p.id) || this.shown.has(r.p.id) || this.kin.has(r.p.id));
  }

  /** Why a sleeping vampire cannot be staked now, or null (the person's actions). */
  whyNoStake(r: Resident): string | null {
    if (r.where !== 'asleep') return 'They are awake.';
    return this.s.player?.get(Inventory)?.d.items.some((i) => i.def === 'stake') ? null : 'You need a stake (cut from a stick or a pole).';
  }

  /** A stake through a sleeping vampire's heart: the end of it (and the stake left in it). Returns the words. */
  stake(r: Resident): string {
    const g = this.g, inv = this.s.player?.get(Inventory), st = inv?.d.items.find((i) => i.def === 'stake');
    if (!st || !inv || r.where !== 'asleep') return this.whyNoStake(r) ?? '';
    if (st.qty > 1) st.qty--;
    else inv.drop(st.uid);
    const name = callName(r, this.s.people.opinions);
    g.time += 10;
    healthOf(r, g.time).die('a stake through the heart');
    r.harmedBy = 'player';
    this.s.justice.personDied(r, null);
    this.s.reputation.deed('hero', 3, 1, undefined, undefined, 'slew one of the dead that walk');
    return `You set the point of the stake over ${name}'s heart and drive it home. The eyes fly open, red; a scream, a long sigh of dust, and it is over.`;
  }

  /**
   * A person wounded by the wanderer's fangs, or drunk from (game/magic/vampirism.ts, game/fights.ts):
   * the curse may pass, as any vampire's bite passes it (Constitution resists), and takes them at the
   * next dawn. Returns whether it passed.
   */
  bite(r: Resident): boolean {
    if (this.isVampire(r) || this.bitten.has(r.p.id)) return false;
    const con = r.actor.get(Traits)?.get('constitution') ?? 10;
    if (this.g.dice.random() >= INFECT * Math.max(0.2, 1 - (con - 10) * 0.04)) return false;
    this.bitten.set(r.p.id, this.dawnAfter(this.g.time));
    return true;
  }

  /** Whether a person bears the curse from the wanderer's bite, not yet taken hold. */
  bittenBy(r: Resident): boolean {
    return this.bitten.has(r.p.id);
  }

  /** The next dawn after a time. */
  private dawnAfter(t: number): number {
    let x = t;
    while (x < t + 30 * 3600 && this.isNight(x)) x += 600;
    while (x < t + 30 * 3600 && !this.isNight(x)) x += 600;
    for (; x < t + 48 * 3600; x += 600) if (!this.isNight(x)) return x;
    return t + 12 * 3600;
  }

  /** By id (world/folk-fight.ts asks, for the fangs). */
  fangs(id: string): boolean {
    const r = this.s.people.person(id);
    return !!r && this.isVampire(r);
  }

  /** A silver blade's blow at a vampire (game/fights.ts): the wound burns. Returns the words, or null. */
  silver(r: Resident, weapon: Item | null): string | null {
    if (!weapon || !isSilver(weapon) || !this.isVampire(r)) return null;
    healthOf(r, this.g.time).hurt({ kind: 'burn', sev: SILVER_SEV, cause: 'silver', now: this.g.time });
    return `the silver sears ${r.p.given}'s flesh, and ${r.p.female ? 'she' : 'he'} hisses like a cat`;
  }

  // ---- Towers -----------------------------------------------------------------------------------------

  /** Whether a tower is kept by a vampire (one in four, by the place). */
  towerOf(place: string, kind: string): boolean {
    return kind === 'tower' && hashString(`vamp-tower|${this.s.o.settings.seed}|${place}`) % TOWER_ONE === 0;
  }

  private spots(r: PlaceRoom): Spot[] {
    const g = this.g, out: Spot[] = [];
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
      if (g.map.loaded(x, y) && g.map.passableAt(x, y, r.z) && OBJECT_TILES[g.map.objectAt(x, y, r.z)]?.name === 'none') out.push({ x, y, z: r.z });
    }
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    return out.sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy) || a.x - b.x || a.y - b.y);
  }

  /** The master and thralls of a vampire's tower room. */
  private make(r: PlaceRoom, key: string): PlacedPerson[] {
    const s = this.s, seed = s.o.settings.seed, tiles = this.spots(r);
    if (!tiles.length) return [];
    const ci = s.townCulture() ?? [...s.people.all()][0]?.p.culture ?? 0;
    const rnd = mulberry32(hashString(`${seed}#vamp-tower#${key}`));
    const out: PlacedPerson[] = [];
    for (let i = 0; i <= THRALLS; i++) {
      const master = i === 0, female = rnd() < 0.4, nm = personName(ci, female, rnd);
      const age = master ? 30 + Math.floor(rnd() * 30) : 18 + Math.floor(rnd() * 30);
      const at = tiles[(i * 2) % tiles.length], id = `${key}:${i}`;
      // The master sleeps the day through, and keeps the night; the thralls keep the room.
      const plan: PlacedPerson['plan'] = master
        ? [{ from: 0, to: 6, act: 'work', place: 'out', at }, { from: 6, to: 19, act: 'sleep', place: 'out', at }, { from: 19, to: 24, act: 'work', place: 'out', at }]
        : [{ from: 0, to: 24, act: 'work', place: 'out', at }];
      out.push({
        id, name: nm.full, given: nm.given, female, age, culture: ci, people: CULTURES[ci]?.people ?? 'the folk', trade: master ? MASTER_TRADE : THRALL_TRADE, role: master ? 'head' : 'member', traits: [],
        means: master ? 'rich' : 'poor', household: `the house of ${r.title}`, homeId: `dw:${key}`, homeName: r.title, ties: [], template: 'idle', day: 0,
        plan, home: at, at, facing: 's', look: lookFor(seed, ci, { female, age }, master ? 'fine' : 'plain', mulberry32(hashString(`${seed}#looks#${id}`))),
      } as PlacedPerson);
    }
    return out;
  }

  /** The people of the vampires' tower rooms about (game/below/dwellers.ts adds them in), but not the dead. */
  towerPeople(): PlacedPerson[] {
    const s = this.s, out: PlacedPerson[] = [];
    const rooms = s.below.roomsAbout().filter((r) => this.towerOf(r.place, r.kind));
    const places = new Set(rooms.map((r) => r.place));
    for (const place of places) {
      if (!this.towers.has(place)) {
        // The topmost room (the last of the highest floor).
        const top = rooms.filter((r) => r.place === place).sort((a, b) => (b.z ?? -1) - (a.z ?? -1) || b.n - a.n)[0];
        this.towers.set(place, `r:${place}:${top.z ?? 'g'}:${top.n}:v`);
      }
      const key = this.towers.get(place)!;
      const room = rooms.find((r) => `r:${r.place}:${r.z ?? 'g'}:${r.n}:v` === key);
      if (!room) continue;
      let list = this.made.get(key);
      if (!list) this.made.set(key, (list = this.make(room, key)));
      for (const p of list) if (!s.people.dead.has(p.id)) out.push(p);
    }
    return out;
  }

  // ---- As time passes -----------------------------------------------------------------------------

  private night(t: number): number {
    return Math.floor((t + 12 * 3600) / DAY);
  }

  private isNight(t = this.g.time): boolean {
    return this.s.weather.sky(t).sun.phase === 'night';
  }

  tick(now: number): void {
    const g = this.g, s = this.s;
    const dt = this.lastAt < 0 ? 0 : Math.max(0, Math.min(3600, now - this.lastAt));
    this.lastAt = now;
    this.pale = this.pale.filter((p) => now - p.at < 30 * DAY);
    // The bitten, at dawn: vampires from now on (and the one who bit them their sire).
    for (const [id, at] of [...this.bitten]) {
      if (at > now) continue;
      this.bitten.delete(id);
      this.turned.add(id);
      const r = s.people.person(id);
      if (r?.present && g.isVisible(r.x, r.y)) g.say(`${cap(callName(r, s.people.opinions))} shivers in the dawn light, white as chalk, and draws back from the sun: your bite has done its work.`);
    }
    if (s.state.mode !== 'local') return;
    this.rise(now);
    const night = this.isNight(now), sees = !!s.player?.get(Magic)?.has('truesight', now);
    const kin = this.vamp.vampire();
    const vamps: Resident[] = [];
    for (const r of s.people.all()) {
      if (!r.present || !this.isVampire(r)) continue;
      const h = healthOf(r, now);
      if (h.dead) continue;
      vamps.push(r);
      setCursePallor(r.actor, HIGHER_PALLOR);
      // Wounds close as they are cut, but a burn.
      if (dt) {
        for (const w of h.d.wounds) if (w.kind !== 'burn' && !w.ruin) w.sev = Math.max(0, w.sev - (dt / 3600) * HIGHER_HEAL);
        h.d.wounds = h.d.wounds.filter((w) => w.sev > 0.1 || w.ruin || w.kind === 'burn');
      }
      if (r.z !== g.z) continue;
      const visible = g.isVisible(r.x, r.y), d = chebXY(r.x, r.y, g.px, g.py);
      if (sees && visible && !this.shown.has(r.p.id)) {
        this.shown.add(r.p.id);
        g.say(`Your true sight shows ${callName(r, s.people.opinions)} for what ${r.p.female ? 'she' : 'he'} is: dead, and walking, and hungry.`);
      }
      if (kin && visible && d <= 6 && !this.kin.has(r.p.id)) {
        this.kin.add(r.p.id);
        s.people.opinions.add(r.p.id, r.p.name, 'one of the blood', 20, now, 120, false);
        if (r.where !== 'asleep') g.say(`${cap(callName(r, s.people.opinions))} looks at you a long moment, and smiles with too many teeth: one of the blood knows another.`);
      }
      // A tower's master, awake in the night: a stranger in the tower is prey.
      if (r.p.trade === MASTER_TRADE && night && !kin && r.where !== 'asleep' && !r.plight && r.fight?.foe !== 'player' && d <= MASTER_R && visible && !s.state.dead) {
        s.strife.start(r, 'kill', 'player', now);
        if (r.fight) g.say(`${cap(callName(r, s.people.opinions))} rises from the shadows, pale as a candle, and comes for you with a smile.`, undefined, 'hurt');
      }
    }
    // The thralls fight beside their master.
    for (const m of vamps) {
      if (m.p.trade !== MASTER_TRADE || m.fight?.foe !== 'player') continue;
      for (const r of s.people.all()) if (r.p.trade === THRALL_TRADE && r.p.homeId === m.p.homeId && r.present && !r.fight && !r.plight && !healthOf(r, now).dead) s.strife.start(r, 'kill', 'player', now);
    }
    // The hidden feed: one sleeper of the town a night.
    const town = s.justice.settlement();
    if (night && town && this.fedNight !== this.night(now)) {
      const hid = [...s.people.everyone()].filter((r) => this.isVampire(r) && !healthOf(r, now).dead && r.p.trade !== MASTER_TRADE);
      const sleepers = [...s.people.everyone()].filter((r) => r.where === 'asleep' && !this.isVampire(r) && r.p.age >= 12 && !healthOf(r, now).dead);
      if (hid.length && sleepers.length) {
        this.fedNight = this.night(now);
        const v = sleepers[Math.floor(g.dice.random() * sleepers.length)];
        const h = healthOf(v, now);
        h.d.blood = Math.max(0.5, h.d.blood - PALE_LITRES);
        this.pale.push({ id: v.p.id, name: v.p.name, town: town.id, at: now });
        // Now and then one of the household wakes, and sees who stoops over the sleeper (game/magic/sightings.ts).
        const by = hid[Math.floor(g.dice.random() * hid.length)];
        if (g.dice.random() < FEED_SEEN) s.magic.sightings.seen('vampire', by.p.id, true, by.p.name);
        else s.magic.sightings.seen('vampire', '', false);
      }
    }
  }

  /** The hidden vampires of the town about (not the dead). */
  private hiddenHere(): Resident[] {
    const now = this.g.time;
    return [...this.s.people.everyone()].filter((r) => this.isVampire(r) && r.p.trade !== MASTER_TRADE && !healthOf(r, now).dead);
  }

  /** The wanderer asleep (game/body-care.ts, each hour): fed on, a night now and then, in a town with a hidden vampire. Returns whether they woke. */
  sleeper(): boolean {
    const g = this.g, s = this.s, now = g.time;
    if (this.vamp.vampire() || !this.isNight(now) || !s.justice.settlement() || this.wandererNight === this.night(now)) return false;
    const hid = this.hiddenHere();
    if (!hid.length) return false;
    this.wandererNight = this.night(now);
    if (g.dice.random() >= FED_ON) return false;
    const v = hid[Math.floor(g.dice.random() * hid.length)];
    const h = s.player?.get(Health);
    if (h) h.d.blood = Math.max(h.d.blood * 0.6, h.d.blood - PALE_LITRES);
    s.player?.changed();
    g.say('You wake cold and weak, as if from a fever. There is a little blood on your pillow, and two small wounds at your throat.', undefined, 'hurt');
    this.vamp.bittenBy(`p:${v.p.id}`, v.p.name);
    s.magic.sightings.seen('vampire', '', false);
    return true;
  }

  /** What the town says (game/town/talking.ts): its pale sleepers. */
  rumours(): string[] {
    const town = this.s.justice.settlement(), now = this.g.time;
    if (!town) return [];
    const here = this.pale.filter((p) => p.town === town.id && now - p.at < 14 * DAY);
    if (!here.length) return [];
    const out = [`They say ${here[here.length - 1].name} woke pale and weak, with two small marks at the throat, and cannot get warm.`];
    if (here.length >= 3) out.push('Too many folk wake pale in this town of late. The old women hang garlic at the doors and say the dead are walking.');
    return out;
  }

  /** Whether the town about has its pale sleepers lately (the vampire hunters come for them: game/events/slayers.ts). */
  haunted(): boolean {
    const town = this.s.justice.settlement(), now = this.g.time;
    return !!town && this.pale.some((p) => p.town === town.id && now - p.at < 14 * DAY);
  }

  // ---- The drained rise ------------------------------------------------------------------------------

  /** The next nightfall after a time. */
  private nightfall(t: number): number {
    let x = t + 1800;
    while (x < t + 24 * 3600 && this.isNight(x)) x += 600;
    for (let i = 0; i < 200 && !this.isNight(x); i++) x += 600;
    return x;
  }

  /** One drained dry by the wanderer (game/magic/vampirism.ts): they may rise at nightfall. */
  drained(r: Resident): void {
    const g = this.g;
    if (g.dice.random() >= RISE) return;
    this.risings.push({ id: r.p.id, x: r.x, y: r.y, z: r.z, at: this.nightfall(g.time), as: g.dice.random() < RISE_HIGHER ? 'higher' : 'katakan' });
  }

  /** A katakan set down in the world (a vampire's end, one risen). */
  katakan(x: number, y: number, home = 20): Animal | null {
    const g = this.g, sp = SPECIES_BY_ID.get('katakan');
    if (!sp || this.s.state.mode !== 'local' || this.s.fauna.lv !== g.z) return null;
    const a = { id: `katakan#${Math.floor(g.time)}#${x},${y}`, s: sp, g: null as never, x, y, alt: 0, perched: false, facing: 's', state: 'idle', to: null, nextAt: g.time, ate: g.time, quarry: null, chase: 0, calledAt: g.time, threatAt: 0, noticed: -1 } as unknown as Animal;
    this.s.fauna.adopt(a);
    a.g.planAt = g.time;
    a.g.home = { x, y, r: home };
    return a;
  }

  /** The drained whose nightfall has come rise, where the body lies about and is loaded. */
  private rise(now: number): void {
    const g = this.g, s = this.s;
    for (const ri of [...this.risings]) {
      if (ri.at > now || ri.z !== g.z || !g.map.loaded(ri.x, ri.y)) continue;
      this.risings = this.risings.filter((x) => x !== ri);
      let body: { x: number; y: number; it: Item } | null = null;
      for (let dy = -2; dy <= 2 && !body; dy++) for (let dx = -2; dx <= 2 && !body; dx++) {
        const it = g.ground.at(ri.x + dx, ri.y + dy).find((i) => i.def === 'corpse' && i.dead?.id === ri.id);
        if (it) body = { x: ri.x + dx, y: ri.y + dy, it };
      }
      // Burned, buried, or carried off: it does not rise.
      if (!body) continue;
      const p = body.it.dead!.person as PlacedPerson | undefined;
      const [, ...things] = g.ground.take(body.x, body.y, body.it.uid);
      for (const it of things) g.ground.put(body.x, body.y, [{ ...it, loc: undefined }]);
      const seen = g.isVisible(body.x, body.y);
      if (ri.as === 'katakan' || !p) {
        this.katakan(body.x, body.y);
        if (seen) g.say('The drained body twitches, and its skin goes grey and tight; it rises on long arms, bat-faced and hungry. A katakan!', undefined, 'hurt');
        continue;
      }
      s.people.dead.delete(ri.id);
      const r = s.people.bring(p, g, { x: body.x, y: body.y, z: g.z }, 0, 2, () => g.dice.random());
      if (!r) continue;
      this.turned.add(r.p.id);
      s.people.opinions.add(r.p.id, r.p.name, 'drank me dry', -80, now, 365, false);
      if (seen) g.say(`${cap(r.p.given)} opens ${r.p.female ? 'her' : 'his'} eyes. They are red. ${r.p.female ? 'She' : 'He'} rises, white as bone, and smiles to show the fangs.`, undefined, 'hurt');
      if (!this.vamp.vampire() && chebXY(r.x, r.y, g.px, g.py) <= MASTER_R) s.strife.start(r, 'kill', 'player', now);
    }
  }

  // ---- Saving -----------------------------------------------------------------------------------

  export(): VampfolkSave {
    return {
      ...(this.turned.size ? { turned: [...this.turned] } : {}), ...(this.bitten.size ? { bitten: [...this.bitten] } : {}), ...(this.risings.length ? { risings: this.risings.map((x) => ({ ...x })) } : {}),
      ...(this.towers.size ? { towers: [...this.towers] } : {}), ...(this.pale.length ? { pale: this.pale.map((x) => ({ ...x })) } : {}),
      ...(this.fedNight >= 0 ? { fedNight: this.fedNight } : {}), ...(this.wandererNight >= 0 ? { wandererNight: this.wandererNight } : {}),
    };
  }

  import(d: VampfolkSave | undefined): void {
    this.turned = new Set(d?.turned ?? []);
    this.bitten = new Map(d?.bitten ?? []);
    this.risings = (d?.risings ?? []).map((x) => ({ ...x }));
    this.towers = new Map(d?.towers ?? []);
    this.pale = (d?.pale ?? []).map((x) => ({ ...x }));
    this.fedNight = d?.fedNight ?? -1;
    this.wandererNight = d?.wandererNight ?? -1;
    this.shown.clear();
    this.kin.clear();
    this.made.clear();
    this.lastAt = -1;
  }
}
