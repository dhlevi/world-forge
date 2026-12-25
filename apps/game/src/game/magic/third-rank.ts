/**
 * The spells of the third rank (docs/design/magic.md, Stage M14): the works the parts did not yet
 * have, held by the casting (game/magic/magic.ts, `Spellcasting.third`).
 *
 * - **Before the parts' work** (`work`): being unseen (the focus), the sky turned (the focus), a
 *   Flicker (Flicker), Flight (Fly), Give of Life (Create with Blight), Daylight, Green Growth,
 *   Lightning from the Sky (held), Grasping Vines (Bind with Life, towards you), Hallucinations (Alter with
 *   the Illusion at another), Web (Bind with a Swarm over an area), walls of sand and of wind, and a
 *   servant laid seeming dead.
 * - **After it** (`after`): Life for Life, a wave (Great Wave), Breaking Note breaking what is brittle,
 *   the weather kept off and water breathed (Protect with Water or Wind), and fire burning webbing.
 * - **Hooks** for the rest of the game: unseen people and beasts (drawn, struck at, striking), the
 *   wanderer's flicker and the hallucinating's blows (game/combat/fights.ts), the sky turned
 *   (game/weather/weather.ts), missiles turned by a wall of wind (rules/ranged.ts).
 *
 * Proposed numbers, to tune in play.
 */
import { GROUND_TILES, OBJECT_TILES, objectId } from '@worldforge/core/local/tiles';
import type { Weather } from '@worldforge/core/weather/weather';
import { hashString } from '@worldforge/core/gen/rng';
import { Magic, type SpellData } from '../../actors/components/index';
import { Inventory } from '../../actors/items/inventory';
import { itemValue, makeItem } from '../../actors/items/item';
import { emit as emitDef } from '../../rules/magic';
import { thirdAfterOf, thirdWorkOf } from '../../rules/third-rank';
import { chebXY } from '../../util';
import type { Resident } from '../../world/population';
import type { Animal } from '../../world/fauna';
import type { Spellcasting } from './magic';
import type { PlaySession } from '../session';
import type { Struck } from '../combat/struck';

/** The sky turned by a spell (the focus the sky): where, when, and how. */
export interface SkyTurn {
  lon: number;
  lat: number;
  from: number;
  until: number;
  /** Rain begun (1) or stopped (-1); the wind raised (1) or calmed (-1); degrees warmer (or colder). */
  rain: number;
  wind: number;
  temp: number;
  power: number;
}

/** A place lit as by day (Daylight cast at a place). */
interface DayLight {
  x: number;
  y: number;
  z: number | null;
  r: number;
  until: number;
  power: number;
}

export interface ThirdRankSave {
  sky?: SkyTurn[];
  unseen?: [string, number][];
  days?: DayLight[];
}

/** How far a turned sky reaches (km), and what a point of power turns (degrees). */
export const SKY_KM = 6, SKY_DEG = 2;
/** A flicker turns a blow aside so often; Flight lasts at most so long (seconds), and so much more a point of power. */
export const FLICKER = 1 / 3, FLIGHT_S = 600, FLIGHT_PER = 300;
/** Daylight's reach (tiles) and the power it wants; Lightning from the Sky's bolt every so many seconds, and in a thunderstorm half as hard again. */
export const DAY_R = 8, BOLT_S = 6, STORM_K = 1.5;
/** An unseen foe is struck at so much the harder, and strikes so much the easier. */
export const UNSEEN_STRIKE = -30, UNSEEN_DEFEND = -15;
/** A hallucinating one's blow goes to nothing so often; a missile through a wall of wind is turned aside so often. */
export const HALLUCINATE = 0.5, WIND_TURNS = 0.75;
/** What a Breaking Note breaks, and what it leaves (null: nothing); a statue and a lock want this power. */
const BRITTLE: Record<string, string | null> = { window: null, urn: null, crate: null, barrel: null, ice_wall: null, snow_bridge: null, crystal: null };
const STRONG: Record<string, string> = { statue: 'rubble', door_locked: 'door' };
export const SHATTER_STRONG = 6;
/** Fragile things a Breaking Note may break in the packs of those struck (one in three). */
const FRAGILE = new Set(['vial', 'brew', 'potion', 'lantern', 'candle']);
/** Monsters that keep from daylight, and are burned in it. */
const NIGHT_KINDS = new Set(['undead', 'cursed']);
const NIGHT_IDS = new Set(['troll', 'ghoul', 'barrow_wight', 'wight', 'wraith', 'vampire']);

export class ThirdRank {
  /** The sky turned by spells (saved). */
  sky: SkyTurn[] = [];
  /** People made unseen (by their id, until when); and those shown for a while though unseen. */
  private unseenPeople = new Map<string, number>();
  private shown = new Map<string, number>();
  /** Places lit as by day. */
  private days: DayLight[] = [];
  private lastBolt = 0;
  /** Where Lightning from the Sky's bolts are sent (Stage M15: right-click a place), if anywhere. */
  private aim: [number, number] | null = null;
  private lastDay = 0;

  constructor(private readonly s: PlaySession, private readonly mc: Spellcasting) {}

  private get g() {
    return this.s.game;
  }

  private magic(): Magic | undefined {
    return this.s.player?.get(Magic);
  }

  // ---- Before the parts' work ----------------------------------------------------------------------

  /** A spell's own work of the third rank, before the parts' (null: none; the parts do it). */
  work(sp: SpellData, power: number, struck: Struck[], tiles: [number, number][], at: [number, number], props: Set<string>): string | null {
    const kind = emitDef(sp.emit)?.kind ?? 'target';
    const lasts = this.mc.lasts(sp);
    const others = struck.filter((x) => x.kind !== 'self');
    const area = tiles.length ? tiles : [at];
    switch (thirdWorkOf(sp, power)) {
      case 'unseen': return this.veil(sp, power, struck.length ? struck : [{ kind: 'self' }], lasts);
      case 'sky': return this.turnSky(sp, power, lasts);
      case 'flicker':
        this.mc.state({ kind: 'flicker', until: lasts < 0 ? -1 : this.g.time + Math.max(30, lasts), power, spell: sp.name });
        return `You cast ${sp.name}: the world thins about you, and you flicker in and out of it.`;
      case 'flight': {
        const most = FLIGHT_S + FLIGHT_PER * power;
        this.mc.state({ kind: 'flight', until: lasts < 0 ? this.g.time + most : this.g.time + Math.min(most, Math.max(60, lasts)), power, spell: sp.name });
        this.g.refresh();
        return `You cast ${sp.name}: the air takes you up, and you fly where you will.`;
      }
      case 'transfer': return others.length ? this.transfer(sp, power, others) : `You cast ${sp.name}, but there is no one there to give your life to.`;
      case 'daylight': return this.daylight(sp, power, kind === 'aura' ? [this.g.px, this.g.py] : at, lasts, kind === 'aura');
      case 'growth':
      case 'renew': return this.growth(sp, power, area, lasts);
      case 'calling': return this.callLightning(sp, power, struck, at);
      case 'vines': return others.length ? this.vines(sp, power, others) : null;
      case 'hallucinate': return others.length ? this.hallucinate(sp, power, others, lasts) : null;
      case 'web': return this.web(sp, power, area, lasts);
      case 'sandwall': return this.wall(sp, power, area, lasts, 'sandwall', 'a wall of whirling sand rises, hiding all behind it');
      case 'windwall': return this.wall(sp, power, area, lasts, 'windwall', 'a wall of roaring wind rises across the way');
    }
    // A willing servant laid seeming dead (Seeming Death on another).
    if ((sp.effect === 'shape' || sp.effect === 'alter') && sp.elements.length === 1 && props.has('dead') && others.length && others.every((x) => x.kind === 'beast' && x.a.servant)) {
      for (const x of others) if (x.kind === 'beast') {
        x.a.spell = { kind: 'held', until: this.g.time + Math.max(60, lasts) };
        x.a.fight = null;
        this.calmOn(x.a.id);
      }
      return `You cast ${sp.name}: ${others.map((x) => this.mc.nameOf(x)).join(' and ')} ${others.length > 1 ? 'lie' : 'lies'} as if dead, and foes turn from ${others.length > 1 ? 'them' : 'it'}.`;
    }
    return null;
  }

  /** Those fighting a creature (by its id) leave off. */
  private calmOn(id: string): void {
    for (const a of this.s.fauna.all()) if (a.fight && (a.fight as { foe?: string }).foe === id) a.fight = null;
  }

  /** The focus being unseen: on the caster, the veil; on a person or a beast, unseen for its time. */
  private veil(sp: SpellData, power: number, struck: Struck[], lasts: number): string {
    const g = this.g, until = lasts < 0 ? g.time + 3600 : g.time + Math.max(60, lasts);
    const told: string[] = [];
    for (const t of struck) {
      if (t.kind === 'self') {
        this.mc.state({ kind: 'unseen', until: lasts < 0 ? -1 : until, power, spell: sp.name });
        told.push('you fade from sight');
      } else if (t.kind === 'person') {
        this.unseenPeople.set(t.r.p.id, until);
        t.r.unseen = until;
        told.push(`${t.r.p.given} fades from sight`);
      } else {
        t.a.unseen = until;
        told.push(`the ${t.a.s.name} fades from sight`);
      }
    }
    return `You cast ${sp.name}: ${told.join('; ')}.`;
  }

  /** The focus the sky: the weather here turned for its time, from the next hour. */
  private turnSky(sp: SpellData, power: number, lasts: number): string {
    const g = this.g, [lon, lat] = this.s.party();
    const more = sp.dir === 'grow' ? 1 : -1;
    const el = new Set(sp.elements), frozen = el.has('water') && sp.form === 'frozen';
    const from = (Math.floor(g.time / 3600) + 1) * 3600, until = from + Math.min(86400, Math.max(3600, lasts < 0 ? 3600 * 4 : lasts));
    const turn: SkyTurn = {
      lon, lat, from, until, power,
      rain: el.has('water') && !frozen ? more : 0,
      wind: el.has('wind') ? more : 0,
      temp: (el.has('fire') ? 1 : frozen ? -1 : 0) * (sp.dir === 'shed' ? -1 : 1) * SKY_DEG * power,
    };
    this.sky = [...this.sky.filter((x) => x.until > g.time), turn];
    const bits = [...(turn.rain > 0 ? ['clouds to gather and rain to fall'] : turn.rain < 0 ? ['the rain to hold off and the clouds to part'] : []), ...(turn.wind > 0 ? ['the wind to rise'] : turn.wind < 0 ? ['the wind to fall still'] : []), ...(turn.temp ? [`the air to grow ${turn.temp > 0 ? 'warmer' : 'colder'}`] : [])];
    return `You cast ${sp.name}, calling the sky about you${bits.length ? `: ${bits.join(', ')}` : ''}, from the next hour, for ${Math.round((until - from) / 3600)} hours.`;
  }

  /** The weather here as the spells have turned it (game/weather/weather.ts calls it). */
  turnWeather(hour: number, w: Weather): Weather {
    if (!this.sky.length) return w;
    const t = hour * 3600, [lon, lat] = this.s.party();
    let out = w;
    for (const k of this.sky) {
      if (t < k.from || t >= k.until) continue;
      const km = Math.hypot((lon - k.lon) * 111 * Math.cos((lat * Math.PI) / 180), (lat - k.lat) * 111);
      if (km > SKY_KM) continue;
      out = { ...out };
      if (k.rain > 0) {
        out.cloud = Math.max(out.cloud, 0.85);
        out.rainMm = Math.max(out.rainMm, 0.5 + k.power * 0.4);
        if (out.kind === 'none' || !out.kind) out.kind = out.tempC <= 0 ? 'snow' as Weather['kind'] : 'rain' as Weather['kind'];
        out.thunder = out.thunder || k.power >= 8;
      } else if (k.rain < 0) {
        out.rainMm = 0;
        out.thunder = false;
        out.cloud = Math.min(out.cloud, Math.max(0, 0.6 - k.power * 0.06));
        out.fog = 0;
        out.kind = 'none' as Weather['kind'];
      }
      if (k.wind > 0) out.windMs = Math.max(out.windMs, 6 + k.power * 1.5);
      else if (k.wind < 0) out.windMs = Math.min(out.windMs, Math.max(0, 3 - k.power * 0.3));
      out.tempC += k.temp;
    }
    return out;
  }

  /** Flicker and Flight on the wanderer. */
  flickers(): boolean {
    return !!this.magic()?.has('flicker', this.g.time);
  }

  flying(): boolean {
    return !!this.magic()?.has('flight', this.g.time);
  }

  /** Give of Life: the caster takes a wound, the one touched is healed twice as much. */
  private transfer(sp: SpellData, power: number, others: Struck[]): string {
    const g = this.g, me = this.s.health();
    const sev = power * 1.5;
    if (me) me.hurt({ kind: 'bruise', sev, part: 'torso', cause: 'life given away', now: g.time });
    const told: string[] = [];
    for (const t of others) {
      const h = this.mc.healthOf(t);
      if (!h) continue;
      let left = sev * 2;
      for (const w of [...h.d.wounds].sort((a, b) => b.sev - a.sev)) {
        if (left <= 0) break;
        const take = Math.min(w.sev, left);
        w.sev -= take;
        left -= take;
      }
      h.d.wounds = h.d.wounds.filter((w) => w.sev > 0.2 || w.ruin);
      told.push(`${this.mc.nameOf(t)} is healed by what you give`);
    }
    this.s.player?.changed();
    return `You cast ${sp.name}: your own life ebbs (a wound of your own), and ${told.join('; ') || 'it finds no one to heal'}.`;
  }

  /** Daylight about the caster (a state that lights and burns night-loving monsters) or at a place. */
  private daylight(sp: SpellData, power: number, at: [number, number], lasts: number, onSelf: boolean): string {
    const g = this.g, until = lasts < 0 ? -1 : g.time + Math.max(60, lasts), r = DAY_R + power;
    if (onSelf) this.mc.state({ kind: 'daylight', until, power, spell: sp.name });
    else this.days.push({ x: at[0], y: at[1], z: g.z, r, until: until < 0 ? g.time + 3600 : until, power });
    const out = this.undark(at, r);
    this.dawnOn(at, r, power);
    g.refresh();
    return `You cast ${sp.name}: the light of day breaks ${onSelf ? 'about you' : 'over the place'}${out ? ', and the unnatural dark in it is gone' : ''}.`;
  }

  /** Unnatural darkness within a reach is put out; returns how many tiles. */
  private undark(at: [number, number], r: number): number {
    let n = 0;
    for (const m of [...this.mc.made]) if (m.zone?.id === 'dark' && chebXY(m.x, m.y, at[0], at[1]) <= r) {
      this.mc.unmake(m);
      n++;
    }
    return n;
  }

  /** Night-loving monsters in daylight: they flee it, and it sears them. */
  private dawnOn(at: [number, number], r: number, power: number): void {
    const g = this.g;
    if (g.z !== this.s.fauna.lv) return;
    for (const a of this.s.fauna.all()) {
      if (a.health?.dead || chebXY(a.x, a.y, at[0], at[1]) > r) continue;
      const m = a.s.monster;
      if (!m || !(NIGHT_KINDS.has(m.kind) || NIGHT_IDS.has(a.s.id))) continue;
      const h = this.s.fauna.healthOf(a, g.time);
      h.hurt({ kind: 'burn', sev: 1 + power * 0.4, cause: 'the light of day', now: g.time });
      this.mc.aftermath({ kind: 'beast', a }, false);
      if (!h.dead) this.s.fauna.scare(a, g);
    }
  }

  /** The light Daylight gives the wanderer (tiles; 0 if none). */
  daylightReach(): number {
    const st = this.magic()?.has('daylight', this.g.time);
    return st ? DAY_R + st.power : 0;
  }

  /** Green Growth: over an area for a time, an overgrowth that slows; at once, the herbs there renewed. */
  private growth(sp: SpellData, power: number, tiles: [number, number][], lasts: number): string {
    if (sp.duration !== 'instant') {
      const n = this.s.magic.fx.lay('overgrowth', tiles, power, Math.max(60, lasts));
      // The crops of a field grown too (Stage M17).
      const crops = this.s.magic.looseEnds.bless(sp, tiles);
      return `You cast ${sp.name}: growth bursts from the ground, thick and tangled, over ${n} paces${crops ? `; ${crops}` : ''}.`;
    }
    const crops = this.s.magic.looseEnds.bless(sp, tiles);
    let n = 0;
    for (const [x, y] of tiles) if (this.s.herbs.renew(x, y)) n++;
    if (crops) return `You cast ${sp.name}: ${n ? `the plants about you leaf and flower again (${n}), and ` : ''}${crops}.`;
    return n ? `You cast ${sp.name}: the plants about you leaf and flower again, ready to gather (${n}).` : `You cast ${sp.name}: the green things about you stir and thicken, but none was picked over to renew.`;
  }

  /** Lightning from the Sky: a bolt now, and each few seconds while it is held. */
  private callLightning(sp: SpellData, power: number, struck: Struck[], at: [number, number]): string {
    const g = this.g;
    if (this.s.indoors() || g.z !== null) return `You cast ${sp.name}, but there is no sky here to call a storm from.`;
    this.mc.state({ kind: 'calling', until: -1, power, spell: sp.name, props: [...this.mc.castProps] });
    this.aim = null;
    this.lastBolt = g.time;
    const first = this.bolt(power, struck.filter((x) => x.kind !== 'self'), at);
    return `You cast ${sp.name}: clouds boil overhead, and lightning answers your call.${first ? ` ${first}` : ''}`;
  }

  /** Sends Lightning from the Sky's bolts at a place (Stage M15): the one standing there, if any, else the nearest foe. */
  aimAt(x: number, y: number): void {
    this.aim = [x, y];
  }

  /** A bolt called down: at those struck, else the nearest foe, else the place; harder in a thunderstorm. */
  private bolt(power: number, struck: Struck[], at: [number, number]): string {
    const g = this.g;
    let on = struck;
    if (!on.length) {
      const foe = this.nearestFoe();
      if (foe) on = [foe];
    }
    if (!on.length) return '';
    const k = this.s.sky.w.thunder ? STORM_K : 1;
    const sp: SpellData = { name: 'lightning', effect: 'harm', elements: ['light', 'wind'], emit: 'target', duration: 'instant', power: Math.min(10, Math.round(power * k)), components: ['signs'] };
    void at;
    const text = this.mc.works.harm(sp, sp.power, on, new Set(['bright', 'forceful', 'hot']));
    g.effect({ kind: 'flash', x: on[0].kind === 'beast' ? on[0].a.x : on[0].kind === 'person' ? on[0].r.x : g.px, y: on[0].kind === 'beast' ? on[0].a.y : on[0].kind === 'person' ? on[0].r.y : g.py, color: 0xe0e8ff });
    this.s.people.hearPlayer(g, { x: g.px, y: g.py, z: g.z, loud: 110, kind: 'shout', what: 'a crack of thunder' });
    return text.replace(/^You cast [^:]+: ?/, 'A bolt strikes: ');
  }

  /** The nearest creature fighting the wanderer, in sight. */
  private nearestFoe(): Struck | null {
    const g = this.g;
    let best: Struck | null = null, bd = Infinity;
    for (const r of this.s.people.all()) if (r.fight?.foe === 'player' && r.z === g.z && g.isVisible(r.x, r.y)) {
      const d = chebXY(r.x, r.y, g.px, g.py);
      if (d < bd) [best, bd] = [{ kind: 'person', r }, d];
    }
    if (g.z === this.s.fauna.lv) for (const a of this.s.fauna.all()) if (a.fight && !a.health?.dead && !a.servant && g.isVisible(a.x, a.y)) {
      const d = chebXY(a.x, a.y, g.px, g.py);
      if (d < bd) [best, bd] = [{ kind: 'beast', a }, d];
    }
    return bd <= 15 ? best : null;
  }

  /** Grasping Vines: the struck dragged to the caster's side, then held. */
  private vines(sp: SpellData, power: number, others: Struck[]): string {
    const told: string[] = [];
    const was = this.mc.castToward;
    this.mc.castToward = true;
    for (const t of others) {
      if (this.mc.resists(t, power)) {
        told.push(`${this.mc.nameOf(t)} tears free of the vines`);
        continue;
      }
      const pulled = this.mc.push(t, 8);
      this.s.magic.fx.ride({ do: 'hold', s: 10 + power * 2 }, t, power, ['living']);
      told.push(`${this.mc.nameOf(t)} is ${pulled ? 'dragged to your side and ' : ''}held fast by vines`);
    }
    this.mc.castToward = was;
    return `You cast ${sp.name}: ${told.join('; ')}.`;
  }

  /** Hallucinations: people strike at phantoms; beasts bolt. */
  private hallucinate(sp: SpellData, power: number, others: Struck[], lasts: number): string {
    const g = this.g, until = g.time + Math.max(30, Math.min(600, lasts < 0 ? 120 : lasts));
    const told: string[] = [];
    for (const t of others) {
      if (this.mc.resists(t, power)) {
        told.push(`${this.mc.nameOf(t)} blinks, and sees true`);
        continue;
      }
      if (t.kind === 'person') {
        t.r.hallucinating = until;
        told.push(`${this.mc.nameOf(t)} stares at things that are not there`);
      } else if (t.kind === 'beast') {
        this.s.fauna.scare(t.a, g);
        told.push(`${this.mc.nameOf(t)} shies from phantoms and bolts`);
      }
      this.mc.aftermath(t, t.kind === 'person');
    }
    return `You cast ${sp.name}: ${told.join('; ')}.`;
  }

  /** Web: webbing over an area that catches and holds (fire burns it away). */
  private web(sp: SpellData, power: number, tiles: [number, number][], lasts: number): string {
    const n = this.s.magic.fx.lay('web', tiles, power, Math.max(60, lasts));
    return `You cast ${sp.name}: sticky webbing strings itself across ${n} paces.`;
  }

  /** A wall of sand or of wind. */
  private wall(sp: SpellData, power: number, tiles: [number, number][], lasts: number, id: 'sandwall' | 'windwall', words: string): string {
    const n = this.s.magic.fx.lay(id, tiles, power, Math.max(60, lasts));
    return `You cast ${sp.name}: ${words} (${n} paces).`;
  }

  // ---- After the parts' work -----------------------------------------------------------------------------

  /** What a spell of the third rank adds after the parts' work: lines to tell. */
  after(sp: SpellData, power: number, struck: Struck[], tiles: [number, number][], at: [number, number], props: Set<string>): string[] {
    const out: string[] = [];
    const adds = new Set(thirdAfterOf(sp));
    // Those struck; or, for a spell over tiles that strikes no one of itself (a wall), those standing on them.
    let others: Struck[] = struck.filter((x) => x.kind !== 'self');
    if (!others.length && tiles.length) others = tiles.map(([x, y]) => this.mc.foeAt(x, y)).filter((x): x is Struck => !!x && x.kind !== 'self');
    void props;
    // Life for Life: what the struck lose heals the caster and their servants within it.
    if (adds.has('bloom') && others.length) {
      const k = Math.min(others.length, 4) * power * 0.6;
      const mine: Struck[] = [{ kind: 'self' }, ...[...this.s.fauna.all()].filter((a) => a.servant && tiles.some(([x, y]) => chebXY(a.x, a.y, x, y) <= 1)).map((a) => ({ kind: 'beast' as const, a }))];
      for (const t of mine) {
        const h = this.mc.healthOf(t);
        const w = h?.d.wounds.filter((x) => !x.ruin).sort((a, b) => b.sev - a.sev)[0];
        if (h && w) {
          w.sev = Math.max(0, w.sev - k);
          h.d.wounds = h.d.wounds.filter((x) => x.sev > 0.2 || x.ruin);
        }
      }
      out.push('what withers in them blooms in you and yours');
    }
    // A wave: flowing water over a wall or a cone.
    if (adds.has('wave')) {
      const deep = tiles.some(([x, y]) => GROUND_TILES[this.g.map.ground(x, y)]?.water === 'deep');
      const n = deep ? 3 : 2;
      let thrown = 0;
      for (const t of others) {
        if (this.mc.push(t, n)) thrown++;
        if (power >= 4) this.s.magic.fx.ride({ do: 'knockdown', from: 0 }, t, power, ['forceful']);
        this.s.magic.fx.ride({ do: 'soak' }, t, power, ['liquid']);
      }
      let doused = 0;
      for (const [x, y] of tiles) if (this.mc.douse(x, y)) doused++;
      out.push(`a wave${deep ? ', drawn up from the deep water,' : ''} rolls over them${thrown ? `, and throws ${thrown > 1 ? `${thrown} of them` : 'one'} back` : ''}${doused ? ', drowning the fires' : ''}`);
    }
    // Breaking Note: what is brittle on its tiles, and what fragile is carried by those struck.
    if (adds.has('shatter')) {
      const broke = this.shatter(tiles.length ? tiles : [at], power, others);
      if (broke) out.push(broke);
    }
    // The weather kept off (Protect with Water or Wind); water breathed (Protect with flowing Water).
    if (adds.has('weather')) {
      const lasts = this.mc.lasts(sp), until = lasts < 0 ? -1 : this.g.time + Math.max(60, lasts);
      const onMe = struck.length === 0 || struck.some((x) => x.kind === 'self');
      if (onMe) {
        this.mc.state({ kind: 'weatherward', until, power, spell: sp.name });
        const breathe = adds.has('breath');
        if (breathe) this.mc.state({ kind: 'waterbreath', until, power, spell: sp.name });
        out.push(`rain and wind no longer touch you${breathe ? ', and you could breathe water as air' : ''}`);
      }
    }
    // A Sense of the Spirit shows those unseen near (Stage M14).
    if (adds.has('reveal')) {
      const g = this.g, r = 10 + power * 2;
      let n = 0;
      for (const p of this.s.people.all()) if (p.z === g.z && chebXY(p.x, p.y, g.px, g.py) <= r && this.unseen(p)) {
        this.reveal(p.p.id, 60 + power * 30);
        n++;
      }
      if (n) out.push(`${n > 1 ? `${n} who were unseen show` : 'one who was unseen shows'} plain to you`);
    }
    // Fire burns webbing away.
    if (adds.has('webfire')) {
      const burnt = this.burnWebs(tiles.length ? tiles : [at]);
      if (burnt) out.push('the webbing flares and burns away');
    }
    return out;
  }

  /** Breaks what is brittle on the tiles (and, from power 6, statues and locks); fragile things carried by those struck may break. */
  private shatter(tiles: [number, number][], power: number, others: Struck[]): string | null {
    const g = this.g, z = g.z, broken: string[] = [];
    let worth = 0;
    for (const [x, y] of tiles) {
      if (!g.map.loaded(x, y)) continue;
      const o = g.map.objectName(x, y, z);
      const to = o in BRITTLE ? BRITTLE[o] : power >= SHATTER_STRONG ? STRONG[o] : undefined;
      if (to === undefined) {
        // Thin ice on the water underfoot breaks.
        if (GROUND_TILES[g.map.ground(x, y)]?.name === 'ice_thin' && z === null) {
          const deep = GROUND_TILES.findIndex((t) => t.name === 'water_deep');
          if (deep >= 0 && g.map.setGroundAt(x, y, deep) >= 0) broken.push('thin ice');
        }
        continue;
      }
      // Ice walls made by magic come undone as made things do.
      const made = this.mc.made.find((m) => m.x === x && m.y === y && m.z === z);
      if (made) this.mc.unmake(made);
      else g.map.setObjectAt(x, y, z, to ? objectId(to) ?? 0 : 0);
      broken.push(o === 'door_locked' ? 'a lock' : OBJECT_TILES[objectId(o) ?? 0]?.look ?? o.replace(/_/g, ' '));
      if (['window', 'urn', 'crate', 'barrel', 'statue', 'door_locked'].includes(o)) worth += o === 'statue' ? 60 : o === 'window' ? 15 : o === 'door_locked' ? 10 : 6;
    }
    // Fragile things in the packs of those struck.
    let carried = 0;
    for (const t of others) {
      const inv = t.kind === 'person' ? t.r.actor.get(Inventory) : null;
      for (const it of [...(inv?.d.items ?? [])]) if (FRAGILE.has(it.def) && g.dice.random() < 1 / 3) {
        inv!.drop(it.uid);
        carried++;
        worth += itemValue(it);
      }
    }
    if (broken.length || carried) g.refresh();
    // Breaking others' things where it is seen, in a settlement: a crime (by their worth).
    const place = this.s.justice.settlement();
    if (worth && place) {
      const seen = this.s.justice.seers(g.px, g.py, z).length;
      if (seen) this.s.law.crime(place, 'theft', 'the town', seen, g.time, worth);
    }
    const things = [...new Set(broken)];
    const words = [...(things.length ? [`${things.slice(0, 4).join(', ')}${things.length > 4 ? ' and more' : ''} shatter${things.length === 1 && !/s$/.test(things[0]) ? 's' : ''}`] : []), ...(carried ? [`${carried} fragile thing${carried > 1 ? 's' : ''} carried by those struck break${carried > 1 ? '' : 's'}`] : [])];
    return words.length ? words.join('; ') : null;
  }

  /** Burns away webbing on or beside the tiles; returns how many. */
  private burnWebs(tiles: [number, number][]): number {
    let n = 0;
    for (const m of [...this.mc.made]) if (m.zone?.id === 'web' && tiles.some(([x, y]) => chebXY(m.x, m.y, x, y) <= 1)) {
      this.mc.unmake(m);
      n++;
    }
    return n;
  }

  // ---- Unseen people and beasts -------------------------------------------------------------------------

  /** Whether the wanderer sees the unseen (See the Unseen: the spirit sight). */
  seesUnseen(): boolean {
    return !!this.magic()?.has('spiritsight', this.g.time);
  }

  /** Whether a person is unseen now (and not shown). */
  unseen(r: Resident): boolean {
    const now = this.g.time;
    if ((this.shown.get(r.p.id) ?? 0) > now || this.seesUnseen()) return false;
    if ((r.unseen ?? 0) > now || (this.unseenPeople.get(r.p.id) ?? 0) > now) return true;
    // A thief's charm (an imbued ring of being unseen): unseen while about their work, not fighting or caught.
    return this.charmed(r) && !r.fight && !r.plight;
  }

  /** Whether a beast is unseen now. */
  unseenBeast(a: Animal): boolean {
    return (a.unseen ?? 0) > this.g.time && !this.seesUnseen();
  }

  /** Shows an unseen one for a while (a splash, a Sense of the Spirit). */
  reveal(id: string, seconds = 60): void {
    this.shown.set(id, this.g.time + seconds);
  }

  /** Whether a person bears a charm of being unseen (one cutpurse in four carries one). */
  private charmed(r: Resident): boolean {
    if (r.p.template !== 'thief' || hashString(`unseen-charm|${r.p.id}`) % 4 !== 0) return false;
    const inv = r.actor.get(Inventory);
    return !!inv?.d.items.some((i) => i.imbued?.spell.focus === 'unseen');
  }

  /** Gives the charmed thieves about their rings (once each). */
  private ringThieves(): void {
    for (const r of this.s.people.all()) {
      if (r.p.template !== 'thief' || hashString(`unseen-charm|${r.p.id}`) % 4 !== 0) continue;
      const inv = r.actor.get(Inventory);
      if (!inv || inv.d.items.some((i) => i.imbued?.spell.focus === 'unseen')) continue;
      const ring = makeItem('ring');
      ring.imbued = { spell: { name: 'Unseen', effect: 'alter', elements: ['light'], emit: 'self', duration: 'minutes', power: 3, components: ['signs'], focus: 'unseen' }, mode: 'use', anchor: 'gem', grade: 1, charges: 2, max: 3, maker: 'a thieves\' artificer' };
      ring.name = 'ring of the unseen';
      inv.d.items.push(ring);
    }
  }

  /** A person's blow at the wanderer: whether it goes to nothing (the wanderer flickers away, or the striker hallucinates), and the words. */
  blowAside(r: Resident | null): string | null {
    const g = this.g;
    if (r && (r.hallucinating ?? 0) > g.time && g.dice.random() < HALLUCINATE) return `${r.p.given} lashes out at a phantom beside you`;
    if (this.flickers() && g.dice.random() < FLICKER) {
      const to = this.mc.freeNear(g.px, g.py, 2);
      if (to) {
        g.px = to[0];
        g.py = to[1];
        g.refresh();
      }
      return 'you flicker out of the world as the blow comes, and back a pace away';
    }
    return null;
  }

  // ---- As time passes -----------------------------------------------------------------------------------

  tick(now: number): void {
    const g = this.g, m = this.magic();
    this.sky = this.sky.filter((k) => k.until > now);
    for (const [id, t] of [...this.unseenPeople]) if (t <= now) this.unseenPeople.delete(id);
    for (const [id, t] of [...this.shown]) if (t <= now) this.shown.delete(id);
    if (this.s.state.mode === 'local') this.ringThieves();
    // Lightning from the Sky: a bolt each few seconds while it is held (outdoors).
    const call = m?.has('calling', now);
    if (call && now - this.lastBolt >= BOLT_S) {
      this.lastBolt = now;
      if (this.s.indoors() || g.z !== null) {
        m!.end('calling');
        g.say('Under a roof, the storm you called cannot reach: it passes.');
      } else {
        const there = this.aim ? this.mc.foeAt(this.aim[0], this.aim[1]) : null;
        const t = this.bolt(call.power, there && there.kind !== 'self' ? [there] : [], [g.px, g.py]);
        if (t) g.say(t);
      }
    }
    // Daylight: every three seconds, the night-loving within it are seared and flee, and darkness goes.
    if (now - this.lastDay >= 3) {
      this.lastDay = now;
      const st = m?.has('daylight', now);
      if (st) {
        this.undark([g.px, g.py], DAY_R + st.power);
        this.dawnOn([g.px, g.py], DAY_R + st.power, st.power);
      }
      this.days = this.days.filter((d) => d.until > now);
      for (const d of this.days) if (d.z === g.z) {
        this.undark([d.x, d.y], d.r);
        this.dawnOn([d.x, d.y], d.r, d.power);
      }
    }
  }

  /** The light of daylights at places near the wanderer (tiles of reach, if they stand in one). */
  placeLight(): number {
    const g = this.g;
    return this.days.some((d) => d.z === g.z && chebXY(d.x, d.y, g.px, g.py) <= d.r) ? DAY_R : 0;
  }

  /** Whether a missile passing a tile is turned aside by a wall of wind there. */
  windAt(x: number, y: number): boolean {
    // And a prismatic wall (Stage M16).
    return this.mc.made.some((m) => (m.zone?.id === 'windwall' || m.zone?.id === 'prism') && m.x === x && m.y === y && m.z === this.g.z);
  }

  // ---- Saving -----------------------------------------------------------------------------------------

  export(): ThirdRankSave {
    return { ...(this.sky.length ? { sky: this.sky } : {}), ...(this.unseenPeople.size ? { unseen: [...this.unseenPeople] } : {}), ...(this.days.length ? { days: this.days } : {}) };
  }

  import(d: ThirdRankSave | undefined): void {
    this.sky = d?.sky ?? [];
    this.unseenPeople = new Map(d?.unseen ?? []);
    this.days = d?.days ?? [];
  }

}
