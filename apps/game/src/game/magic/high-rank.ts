/**
 * The spells of the fourth, fifth and sixth ranks (docs/design/magic.md, Stage M15): the works the
 * parts did not yet have, held by the casting (game/magic/magic.ts, `Spellcasting.high`), with the
 * far works (circles, the way, stone, lore) in game/magic/far-works.ts.
 *
 * - **Before the parts' work** (`work`): a calling (beasts and elementals from nowhere), Sticks to
 *   Snakes, Plague Touch, a whirlpool (Maelstrom), Unwrite Memory, Door in the Wall, Heave Earth, a lantern of
 *   moonlight, Walk Through Trees, Wave of Exhaustion, Wall of Blades, a grove, Evil Eye, Prison of the Mind, True
 *   Seeing, and a harming spell held (Shaft of Moonlight, Shaft of Sunlight: it strikes again).
 * - **After it** (`after`): what burns catching fire (Combustion), the unmaking (Unmake),
 *   craters smouldering (Starfall), armour that bites back, and those in another's shape called back.
 * - **Hooks:** whom a mass spell reaches (`only`), a weary one's blows, the armour's bite, the
 *   lantern's light, a held spell sent elsewhere (right-click).
 *
 * Proposed numbers, to tune in play.
 */
import { GROUND_TILES, OBJECT_TILES, objectId } from '@worldforge/core/local/tiles';
import { SPECIES_BY_ID, type Species } from '@worldforge/core/local/fauna';
import { Magic, Traits, type SpellData } from '../../actors/components/index';
import { Inventory } from '../../actors/items/inventory';
import { makeItem, type Item } from '../../actors/items/item';
import type { WoundKind } from '../../actors/health';
import { emit as emitDef } from '../../rules/magic';
import { ELEMENTAL_POWER, ELEMENTALS, highAfterOf, highWorkOf } from '../../rules/high-rank';
import { cap, chebXY } from '../../util';
import type { Resident } from '../../world/population';
import type { Animal } from '../../world/fauna';
import type { TileAction } from '../field/fieldcraft';
import { FarWorks, type FarWorksSave } from './far-works';
import type { Spellcasting, SpellTarget, Struck } from './magic';
import type { PlaySession } from '../session';

/** A whirlpool turning in water. */
interface Whirl {
  x: number;
  y: number;
  z: number | null;
  r: number;
  until: number;
  power: number;
}

/** A grove (Protect with Life over an area). */
interface Grove {
  x: number;
  y: number;
  z: number | null;
  r: number;
  /** -1: lasting. */
  until: number;
  power: number;
}

export interface HighRankSave {
  pools?: Whirl[];
  groves?: Grove[];
  far?: FarWorksSave;
}

/** Wood that turns to serpents (Sticks to Snakes), and the serpent it becomes. */
const STICKS = new Set(['staff', 'pole', 'pole_staff', 'stick', 'arrows', 'firewood']);
const SNAKE = 'viper';
/** A held spell strikes again every so many seconds; a gaze (Evil Eye) and a prison are tried as often. */
export const BEAM_S = 6;
/** A weary one's blows (the share of their wound that lands). */
export const WEARY = 0.6;
/** Ground a whirlpool turns in. */
const WATERY = /water|deep|shallow|river|lake|sea|pond|ford/;
/** Ground earth can be moved in. */
const EARTHY = /dirt|earth|mud|clay|soil|field|track|path|grass|meadow|road|sand|ditch|tundra|lawn|mound|scrub|heath|steppe/;
/** Walls a passage opens through. */
const WALL_GROUPS = new Set(['wall', 'rock', 'earth_wall']);
/** What an unmaking undoes on its line: doors and gates and bars always, stone walls from power 6. */
const UNMADE = new Set(['door', 'door_locked', 'door_secret', 'gate', 'portcullis', 'bars', 'barricade', 'palisade', 'fence', 'window']);
export const UNMAKE_WALLS = 6;
/** What goes off when its bearer catches fire (Combustion): a pot of fire and black powder's blast. */
const BLAZING: Record<string, string> = { fire_pot: 'fire_pot', grenade: 'grenade', black_powder: 'grenade' };

export class HighRank {
  readonly far: FarWorks;
  static readonly IDS = new Set(['held-here']);
  /** The destination chosen for a circle or the way (by its key), set by the casting. */
  dest: string | null = null;
  /** A held spell striking again (its own work is then the parts'). */
  private repeating = false;
  private pools: Whirl[] = [];
  private groves: Grove[] = [];
  /** Those worn out (Wave of Exhaustion), by key, until when. */
  private weary = new Map<string, number>();
  /** Minds shut in a prison (Prison of the Mind), by key: until when, and the power. */
  private prisons = new Map<string, { until: number; power: number }>();
  private last3 = 0;
  private last6 = 0;

  constructor(private readonly s: PlaySession, private readonly mc: Spellcasting) {
    this.far = new FarWorks(s, mc);
  }

  private get g() {
    return this.s.game;
  }

  private magic(): Magic | undefined {
    return this.s.player?.get(Magic);
  }

  // ---- Whom a spell reaches ---------------------------------------------------------------------

  /** Whether one struck is a foe of the wanderer: fighting them, or a wild monster. */
  hostile(t: Struck): boolean {
    if (t.kind === 'self') return false;
    if (t.kind === 'person') return t.r.fight?.foe === 'player';
    if (t.a.servant) return false;
    return !!t.a.fight || (!!t.a.s.monster && t.a.s.monster.kind !== 'elemental');
  }

  /** Those a spell reaches, as it is bidden (Stage M15: only allies, or only foes). */
  only(sp: SpellData, struck: Struck[]): Struck[] {
    if (!sp.only) return struck;
    return struck.filter((t) => (sp.only === 'foes' ? this.hostile(t) : !this.hostile(t)));
  }

  // ---- Before the parts' work ---------------------------------------------------------------------

  /** A spell's own work of the high ranks, before the parts' (null: none; the parts do it). */
  work(sp: SpellData, power: number, struck: Struck[], tiles: [number, number][], at: [number, number], props: Set<string>): string | null {
    if (this.repeating) return null;
    const lasts = this.mc.lasts(sp);
    const others = struck.filter((x) => x.kind !== 'self');
    const area = tiles.length ? tiles : [at];
    void props;
    switch (highWorkOf(sp, power)) {
      case 'calling': return this.calling(sp, power, at, lasts);
      case 'snakes': return this.snakes(sp, power, area, lasts);
      case 'contagion': return others.length ? this.contagion(sp, power, others) : null;
      case 'whirlpool': return this.whirlpool(sp, power, area, at, lasts);
      case 'memory': return others.length ? this.memory(sp, power, others) : null;
      case 'passwall': return this.passwall(sp, power, at, lasts);
      case 'moveearth': return this.moveEarth(sp, area, at, lasts);
      case 'lantern':
        this.mc.state({ kind: 'lantern', until: lasts < 0 ? -1 : this.g.time + Math.max(60, lasts), power, spell: sp.name });
        this.g.refresh();
        return `You cast ${sp.name}: a pale lantern of moonlight hangs about you, and the shadows give up what they hid.`;
      case 'circle': return sp.effect === 'create' ? this.far.drawCircle(sp, lasts) : this.far.stepTo(sp, this.dest);
      case 'treeway': return this.treeway(sp, at);
      case 'weary': return others.length ? this.wear(sp, power, others, lasts) : null;
      case 'blades': return `You cast ${sp.name}: blades of stone and iron rise whirling in the air (${this.s.magic.fx.lay('blades', area, power, Math.max(60, lasts))} paces).`;
      case 'grove': return this.grove(sp, power, area, at, lasts);
      case 'eyebite': return this.eyebite(sp, power, others);
      case 'way': return this.far.findWay(sp, power, this.dest, lasts);
      case 'stone': return this.far.stone(sp, power, struck, at, lasts);
      case 'prison': return others.length ? this.prison(sp, power, others, lasts) : null;
      case 'truesight': {
        const until = lasts < 0 ? -1 : this.g.time + Math.max(60, lasts);
        this.mc.state({ kind: 'truesight', until, power, spell: sp.name });
        this.mc.state({ kind: 'spiritsight', until, power, spell: sp.name });
        const n = this.s.state.mode === 'local' ? this.s.hidden.reveal(6) : 0;
        this.g.refresh();
        return `You cast ${sp.name}: the world stands plain before you, and nothing hidden stays hidden${n ? ` (${n} found)` : ''}.`;
      }
      case 'beam': {
        const foe = others[0];
        const id = foe ? (foe.kind === 'person' ? `p:${foe.r.p.id}` : foe.kind === 'beast' ? foe.a.id : undefined) : undefined;
        this.mc.state({ kind: 'beam', until: -1, power, spell: sp.name, beam: { sp: { ...sp }, x: at[0], y: at[1], z: this.g.z, ...(id ? { foe: id } : {}) } });
        this.last6 = this.g.time;
        return null;
      }
      case 'lore': return this.far.lore(sp, struck, at);
    }
    return null;
  }

  /** A beast of a kind known, or an elemental, called from nowhere. */
  private calling(sp: SpellData, power: number, at: [number, number], lasts: number): string {
    const g = this.g, sv = this.s.servants;
    if (sv.count('called')) return `You cast ${sp.name}, but you hold a called thing already.`;
    const el = new Set(sp.elements);
    const elem = sp.elements.find((e) => ELEMENTALS[e]);
    let sps: Species | undefined;
    if (elem && el.has('spirit') && !el.has('life')) {
      if (power < ELEMENTAL_POWER) return `You cast ${sp.name}: the ${elem === 'wind' ? 'air' : elem} stirs and is still; an elemental asks a power of ${ELEMENTAL_POWER}.`;
      sps = SPECIES_BY_ID.get(ELEMENTALS[elem]);
    } else {
      const size = { tiny: 0, small: 1, medium: 2, large: 3, huge: 4 } as Record<string, number>;
      const ids = new Set([...this.s.shapes.knownForms(), ...[...this.s.fauna.all()].filter((a) => !a.servant).map((a) => a.s.id)]);
      const can = [...ids].map((id) => SPECIES_BY_ID.get(id)).filter((x): x is Species => !!x && !x.monster && x.habitats.length > 0 && (size[x.size] ?? 2) * 2 <= power);
      sps = can.sort((a, b) => (size[b.size] ?? 2) - (size[a.size] ?? 2) || a.id.localeCompare(b.id))[0];
      if (!sps) return `You cast ${sp.name}, but you know no beast that answers a calling so weak.`;
    }
    if (!sps) return `You cast ${sp.name}, but nothing answers.`;
    let until = g.time + Math.max(600, lasts), anchor = '';
    if (sp.duration === 'lasting') {
      const spent = this.s.placed.spendAnchor();
      if (!spent) return `You cast ${sp.name}, but with nothing to anchor it, nothing will stay called.`;
      until = -1;
      anchor = ` The ${spent} crumbles in your hand.`;
    }
    const [x, y] = g.map.passable(at[0], at[1]) && !(at[0] === g.px && at[1] === g.py) ? at : [g.px, g.py];
    const a = /^[aeiou]/.test(sps.name) ? 'an' : 'a';
    if (!sv.call(sps.id, `the ${sps.name}`, 'called', until, x, y)) return `You cast ${sp.name}, but there is no room for anything to come.`;
    return `You cast ${sp.name}: ${a} ${sps.name} steps out of nowhere, and turns to you for its orders.${anchor}`;
  }

  /** Sticks to Snakes: the wood lying there becomes serpents that serve. Null if there is none. */
  private snakes(sp: SpellData, power: number, tiles: [number, number][], lasts: number): string | null {
    const g = this.g, most = Math.min(4, Math.max(1, Math.floor(power / 2)));
    const until = g.time + Math.max(60, lasts < 0 ? 600 : lasts);
    let n = 0;
    for (const [x, y] of tiles) {
      for (const it of [...g.ground.at(x, y)]) {
        while (n < most && STICKS.has(it.def) && it.qty > 0) {
          let back: Item;
          if (it.qty > 1) {
            it.qty -= 1;
            back = makeItem(it.def);
          } else back = g.ground.take(x, y, it.uid)[0];
          if (!this.s.servants.call(SNAKE, 'a serpent', 'snake', until, x, y, back)) {
            g.ground.put(x, y, [back]);
            break;
          }
          n++;
          if (it.qty <= 0 || back === it) break;
        }
      }
    }
    if (!n) return null;
    g.refresh();
    return `You cast ${sp.name}: ${n > 1 ? `${n} pieces of wood writhe and become serpents` : 'the wood writhes and becomes a serpent'}, ready to strike at your word.`;
  }

  /** Plague Touch: a real sickness laid on those touched. */
  private contagion(sp: SpellData, power: number, others: Struck[]): string {
    const g = this.g, ill = power >= 8 ? 'plague' : power >= 6 ? 'pox' : power >= 4 ? 'flux' : 'cold';
    const told: string[] = [];
    for (const t of others) {
      if (t.kind === 'self') continue;
      const con = t.kind === 'person' ? t.r.actor.get(Traits)?.get('constitution') ?? 10 : 10;
      const kept = t.kind === 'person' ? g.dice.random() < Math.max(0.05, Math.min(0.9, (con * 4 - power * 6) / 100)) : this.mc.resists(t, power);
      this.mc.aftermath(t, true);
      if (kept) {
        told.push(`${this.mc.nameOf(t)} shrugs off the sickness`);
        continue;
      }
      if (t.kind === 'person') {
        // Sick as any of the town is (game/sickness/epidemics.ts), and it may spread.
        this.s.epidemics.sick.set(t.r.p.id, { id: ill, since: g.time });
        this.s.epidemics.seed(this.s.epidemics.hereIndex(), ill, 0.001 * power);
        t.r.sick = { id: ill, stage: 1 };
      } else this.mc.healthOf(t)?.hurt({ kind: 'bruise', sev: 1 + power * 0.8, cause: 'a sickness', now: g.time });
      told.push(`${this.mc.nameOf(t)} sickens`);
    }
    return `You cast ${sp.name}: ${told.join('; ') || 'it finds no one to sicken'}.`;
  }

  /** A whirlpool in the water there. */
  private whirlpool(sp: SpellData, power: number, tiles: [number, number][], at: [number, number], lasts: number): string {
    const g = this.g;
    const wet = tiles.filter(([x, y]) => WATERY.test(GROUND_TILES[g.map.groundAt(x, y, g.z)]?.name ?? ''));
    if (!wet.length) return `You cast ${sp.name}, but there is no water there to turn.`;
    const r = Math.max(1, ...tiles.map(([x, y]) => chebXY(x, y, at[0], at[1])));
    this.pools.push({ x: at[0], y: at[1], z: g.z, r, until: g.time + Math.max(30, lasts < 0 ? 120 : lasts), power });
    g.effect({ kind: 'flash', x: at[0], y: at[1], color: 0x3a86c8 });
    return `You cast ${sp.name}: the water begins to turn, faster and faster, into a whirlpool ${r * 2 + 1} paces across.`;
  }

  /** Unwrite Memory: the last day forgotten, and the wanderer perhaps altogether. */
  private memory(sp: SpellData, power: number, others: Struck[]): string {
    const g = this.g, now = g.time, told: string[] = [];
    const town = this.s.justice.settlement();
    for (const t of others) {
      if (this.mc.resists(t, power)) {
        told.push(`${this.mc.nameOf(t)} holds on to what they know`);
        this.mc.aftermath(t, true);
        continue;
      }
      if (t.kind === 'beast') {
        t.a.fight = null;
        t.a.spell = { kind: 'calmed', until: now + 120 + power * 20 };
        told.push(`${this.mc.nameOf(t)} forgets its quarrel`);
        continue;
      }
      if (t.kind !== 'person') continue;
      const name = this.mc.nameOf(t);
      this.s.people.opinions.forget(t.r.p.id, now - 86400);
      t.r.fight = null;
      const all = g.dice.random() < power / 12;
      if (all) this.s.people.opinions.unmeet(t.r.p.id);
      const crimes = town ? this.s.law.unsee(town.id, now - 86400) : 0;
      told.push(`${name} forgets ${all ? 'you altogether' : 'what you did this last day'}${crimes ? ', and a crime of yours they saw goes out of mind' : ''}`);
    }
    return `You cast ${sp.name}: ${told.join('; ')}.`;
  }

  /** Door in the Wall: a passage opened through the wall touched. Null if it is no wall. */
  private passwall(sp: SpellData, power: number, at: [number, number], lasts: number): string | null {
    const g = this.g, [tx, ty] = at;
    const isWall = (x: number, y: number) => {
      const o = OBJECT_TILES[g.map.objectAt(x, y, g.z)];
      return !!o && !o.pass && WALL_GROUPS.has(o.group ?? '') && !/^door/.test(o.name);
    };
    if (!isWall(tx, ty)) return null;
    const dx = Math.sign(tx - g.px), dy = Math.sign(ty - g.py);
    const until = g.time + Math.max(60, lasts < 0 ? 300 : lasts), deep = 1 + Math.floor(power / 3);
    let n = 0;
    for (let i = 0; i < deep; i++) {
      const x = tx + dx * i, y = ty + dy * i;
      if (!isWall(x, y)) break;
      const was = g.map.objectAt(x, y, g.z);
      g.map.setObjectAt(x, y, g.z, 0);
      this.mc.made.push({ x, y, z: g.z, obj: 0, was, until, passage: true });
      n++;
    }
    g.refresh();
    return `You cast ${sp.name}: the wall softens and draws back from your hand, opening a passage ${n} pace${n > 1 ? 's' : ''} deep.`;
  }

  /** Heave Earth: a ditch dug at the heart of the area, a bank of earth heaped at its edge. */
  private moveEarth(sp: SpellData, tiles: [number, number][], at: [number, number], lasts: number): string {
    const g = this.g, z = g.z, lasting = sp.duration === 'lasting';
    const r = Math.max(1, ...tiles.map(([x, y]) => chebXY(x, y, at[0], at[1])));
    const until = g.time + Math.max(600, lasts < 0 ? 3600 : lasts);
    const ditch = GROUND_TILES.findIndex((t) => t.name === 'ditch'), bank = objectId('earth_wall')!;
    let dug = 0, heaped = 0;
    for (const [x, y] of tiles) {
      if (!g.map.loaded(x, y)) continue;
      const gr = g.map.groundAt(x, y, z), obj = g.map.objectAt(x, y, z), on = OBJECT_TILES[obj]?.name ?? 'none';
      if (!EARTHY.test(GROUND_TILES[gr]?.name ?? '')) continue;
      const d = chebXY(x, y, at[0], at[1]);
      if (d < r) {
        if (obj !== 0 && !['rubble', 'stones', 'scree'].includes(on)) continue;
        if (obj !== 0) g.map.setObjectAt(x, y, z, 0);
        if (g.map.setGroundAt(x, y, ditch) < 0) continue;
        if (!lasting) this.mc.softened.push({ x, y, was: gr, until });
        dug++;
      } else if (obj === 0 && g.map.passableAt(x, y, z) && !this.mc.foeAt(x, y)) {
        g.map.setObjectAt(x, y, z, bank);
        if (!lasting) this.mc.made.push({ x, y, z, obj: bank, was: 0, until });
        heaped++;
      }
    }
    if (!dug && !heaped) return `You cast ${sp.name}, but there is no earth there to move.`;
    g.refresh();
    return `You cast ${sp.name}: the ground heaves; ${dug ? `a ditch opens over ${dug} paces` : 'the heart of it will not give'}${heaped ? `, and the earth heaps into a bank about it (${heaped} paces)` : ''}${lasting ? '. It will stay so.' : '.'}`;
  }

  /** Walk Through Trees: into a tree beside the caster, and out of another. */
  private treeway(sp: SpellData, at: [number, number]): string {
    const g = this.g, tree = (x: number, y: number) => (OBJECT_TILES[g.map.objectAt(x, y, g.z)]?.name ?? '').startsWith('tree');
    let near = false;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && tree(g.px + dx, g.py + dy)) near = true;
    if (!near) return `You cast ${sp.name}, but there is no tree beside you to step into.`;
    if (!tree(at[0], at[1])) return `You cast ${sp.name}, but there is no tree there to step out of.`;
    for (const [dx, dy] of [[0, 1], [1, 0], [0, -1], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const x = at[0] + dx, y = at[1] + dy;
      if (g.map.passable(x, y) && !this.mc.foeAt(x, y)) {
        const paces = Math.round(Math.hypot(x - g.px, y - g.py));
        g.px = x;
        g.py = y;
        g.refresh();
        return `You cast ${sp.name}: you step into the bark as into water, and out of another tree ${paces} paces away.`;
      }
    }
    return `You cast ${sp.name}, but there is no room beside that tree to step out.`;
  }

  /** Wave of Exhaustion: those struck worn out for its time. */
  private wear(sp: SpellData, power: number, others: Struck[], lasts: number): string {
    const g = this.g, until = g.time + Math.max(30, Math.min(1800, lasts < 0 ? 120 : lasts)), told: string[] = [];
    for (const t of others) {
      this.mc.aftermath(t, true);
      if (this.mc.resists(t, power)) {
        told.push(`${this.mc.nameOf(t)} shakes off the weariness`);
        continue;
      }
      const key = t.kind === 'person' ? `p:${t.r.p.id}` : t.kind === 'beast' ? t.a.id : '';
      this.weary.set(key, until);
      this.mc.fx.ride({ do: 'slow', s: 20 }, t, power, ['dead']);
      told.push(`${this.mc.nameOf(t)} sags, worn out`);
    }
    return `You cast ${sp.name}: a grey weariness rolls out; ${told.join('; ')}.`;
  }

  /** The share of a blow that lands from one worn out (fights.ts asks). */
  weakness(kind: 'person' | 'beast', id: string): number {
    const until = this.weary.get(kind === 'person' ? `p:${id}` : id) ?? 0;
    return until > this.g.time ? WEARY : 1;
  }

  /** A grove: brambles catch foes who come in, and the wanderer and theirs heal there. */
  private grove(sp: SpellData, power: number, tiles: [number, number][], at: [number, number], lasts: number): string {
    const g = this.g;
    let until = g.time + Math.max(600, lasts < 0 ? 600 : lasts), anchor = '';
    if (sp.duration === 'lasting') {
      const spent = this.s.placed.spendAnchor();
      if (!spent) return `You cast ${sp.name}, but with nothing to anchor it, the grove will not take root.`;
      until = -1;
      anchor = ` The ${spent} sinks into the earth.`;
    }
    const r = Math.max(1, ...tiles.map(([x, y]) => chebXY(x, y, at[0], at[1])));
    this.groves.push({ x: at[0], y: at[1], z: g.z, r, until, power });
    return `You cast ${sp.name}: green things stir over ${r * 2 + 1} paces about, and the place knows you as its warden.${anchor}`;
  }

  /** Evil Eye: a gaze held; a foe falls asleep now and each few seconds. */
  private eyebite(sp: SpellData, power: number, others: Struck[]): string {
    this.mc.state({ kind: 'eyebite', until: -1, power, spell: sp.name });
    this.last6 = this.g.time;
    const first = this.gaze(power, others[0] ?? this.nearestFoe());
    return `You cast ${sp.name}: your eyes darken, and a curse looks out of them.${first ? ` ${first}` : ''}`;
  }

  /** One gaze of Evil Eye. */
  private gaze(power: number, t: Struck | null): string {
    if (!t || t.kind === 'self') return '';
    const g = this.g, until = g.time + 60 + power * 10;
    if (this.mc.resists(t, power)) {
      this.mc.aftermath(t, true);
      return `${cap(this.mc.nameOf(t))} meets your gaze, and looks away unharmed.`;
    }
    if (t.kind === 'person') {
      t.r.spellbound = { kind: 'asleep', until };
      t.r.fight = null;
    } else {
      t.a.spell = { kind: 'asleep', until };
      t.a.fight = null;
    }
    return `${cap(this.mc.nameOf(t))} meets your gaze, and falls down asleep.`;
  }

  /** The nearest one fighting the wanderer, in sight, within fifteen paces. */
  private nearestFoe(): Struck | null {
    const g = this.g;
    let best: Struck | null = null, bd = 16;
    for (const r of this.s.people.all()) if (r.fight?.foe === 'player' && r.z === g.z && g.isVisible(r.x, r.y) && r.spellbound?.kind !== 'asleep') {
      const d = chebXY(r.x, r.y, g.px, g.py);
      if (d < bd) [best, bd] = [{ kind: 'person', r }, d];
    }
    if (g.z === this.s.fauna.lv) for (const a of this.s.fauna.all()) if (a.fight && !a.health?.dead && !a.servant && g.isVisible(a.x, a.y) && a.spell?.kind !== 'asleep') {
      const d = chebXY(a.x, a.y, g.px, g.py);
      if (d < bd) [best, bd] = [{ kind: 'beast', a }, d];
    }
    return best;
  }

  /** Prison of the Mind: held in a cell of the mind; each fight free of it costs a wound of the mind. */
  private prison(sp: SpellData, power: number, others: Struck[], lasts: number): string {
    const g = this.g, until = g.time + Math.max(30, Math.min(1800, lasts < 0 ? 120 : lasts)), told: string[] = [];
    for (const t of others) {
      this.mc.aftermath(t, true);
      if (this.mc.resists(t, power)) {
        told.push(`${this.mc.nameOf(t)} sees the bars for what they are`);
        continue;
      }
      if (t.kind === 'person') {
        t.r.spellbound = { kind: 'held', until };
        t.r.fight = null;
        this.prisons.set(`p:${t.r.p.id}`, { until, power });
      } else if (t.kind === 'beast') {
        t.a.spell = { kind: 'held', until };
        this.prisons.set(t.a.id, { until, power });
      }
      told.push(`${this.mc.nameOf(t)} stands rigid, staring at walls that are not there`);
    }
    return `You cast ${sp.name}: ${told.join('; ')}.`;
  }

  // ---- After the parts' work ---------------------------------------------------------------------

  /** What a spell of the high ranks adds after the parts' work: lines to tell. */
  after(sp: SpellData, power: number, struck: Struck[], tiles: [number, number][], at: [number, number], props: Set<string>): string[] {
    const out: string[] = [];
    const adds = new Set(highAfterOf(sp));
    const others = struck.filter((x) => x.kind !== 'self');
    void props;
    if (highWorkOf(sp, power) === 'beam' && !this.repeating) out.push('you hold it, and it will strike again');
    if (adds.has('combust')) {
      const t = this.combust(sp.effect === 'alter', others, tiles.length ? tiles : [at]);
      if (t) out.push(t);
    }
    if (adds.has('unmake')) {
      const t = this.unmake(power, others, tiles.length ? tiles : [at]);
      if (t) out.push(t);
    }
    if (adds.has('craters') && !this.repeating) {
      const n = this.s.magic.fx.lay('flames', tiles.filter((_, i) => i % 3 === 0), power, 20);
      if (n) out.push('the ground smoulders where the stones fell');
    }
    if (adds.has('armour')) {
      const lasts = this.mc.lasts(sp);
      this.mc.state({ kind: 'armour', until: lasts < 0 ? -1 : this.g.time + Math.max(60, lasts), power, spell: sp.name });
      out.push('it will bite whoever strikes you');
    }
    if (adds.has('moon')) {
      const t = this.moon(tiles.length ? tiles : [at]);
      if (t) out.push(t);
    }
    return out;
  }

  /** Combustion: what blazes on those struck and on the ground there goes off. */
  private combust(sure: boolean, others: Struck[], tiles: [number, number][]): string | null {
    const g = this.g, told: string[] = [];
    const goOff = (def: string, at: [number, number], on: Struck | null) => {
      const t = this.s.oils.burst(makeItem(BLAZING[def]), at, on && on.kind !== 'self' ? on : null);
      if (t) told.push(t);
    };
    for (const t of others) {
      if (t.kind !== 'person') continue;
      const inv = t.r.actor.get(Inventory);
      for (const it of [...(inv?.d.items ?? [])]) if (BLAZING[it.def] && (sure || g.dice.random() < 1 / 3)) {
        inv!.drop(it.uid);
        goOff(it.def, [t.r.x, t.r.y], t);
      }
    }
    for (const [x, y] of tiles) for (const it of [...g.ground.at(x, y)]) if (BLAZING[it.def] && (sure || g.dice.random() < 1 / 3)) {
      g.ground.take(x, y, it.uid);
      goOff(it.def, [x, y], null);
    }
    return told.length ? told.join(' ') : null;
  }

  /** Unmake: the dead struck to dust, their gear falling; doors, barricades and made walls (stone from power 6) unmade. */
  private unmake(power: number, others: Struck[], tiles: [number, number][]): string | null {
    const g = this.g, z = g.z, bits: string[] = [];
    let dust = 0, worth = 0;
    for (const t of others) {
      const h = this.mc.healthOf(t);
      if (!h?.dead || t.kind === 'self') continue;
      const [x, y] = t.kind === 'person' ? [t.r.x, t.r.y] : [t.a.x, t.a.y];
      const body = g.ground.at(x, y).find((i) => i.def === 'corpse' || i.def === 'carcass');
      if (!body) continue;
      const [top, ...inner] = g.ground.take(x, y, body.uid);
      for (const c of inner.filter((i) => i.loc && 'parent' in i.loc && i.loc.parent === top.uid)) {
        const kids = inner.filter((i) => i !== c);
        g.ground.put(x, y, [c, ...kids.filter((k) => this.under(k, c.uid, inner))]);
      }
      dust++;
    }
    if (dust) bits.push(`${dust > 1 ? `${dust} of the dead crumble` : 'the dead crumbles'} to dust`);
    let gone = 0;
    for (const [x, y] of tiles) {
      if (!g.map.loaded(x, y)) continue;
      const made = this.mc.made.find((m) => m.x === x && m.y === y && m.z === z && !m.zone);
      if (made) {
        this.mc.unmake(made);
        gone++;
        continue;
      }
      const o = OBJECT_TILES[g.map.objectAt(x, y, z)];
      if (!o) continue;
      if (UNMADE.has(o.name)) {
        g.map.setObjectAt(x, y, z, 0);
        worth += o.name === 'window' ? 15 : 10;
        gone++;
      } else if (power >= UNMAKE_WALLS && !o.pass && (o.group === 'wall' || o.group === 'rock' || o.group === 'earth_wall')) {
        g.map.setObjectAt(x, y, z, objectId('rubble') ?? 0);
        worth += 20;
        gone++;
      }
    }
    if (gone) {
      bits.push(`what stood in its way (${gone}) is unmade`);
      g.refresh();
    }
    const place = this.s.justice.settlement();
    if (worth && place) {
      const seen = this.s.justice.seers(g.px, g.py, z).length;
      if (seen) this.s.law.crime(place, 'theft', 'the town', seen, g.time, worth);
    }
    return bits.length ? bits.join('; ') : null;
  }

  /** Whether a thing lies within another (by its parent's uid), among things taken up together. */
  private under(it: Item, uid: string, all: Item[]): boolean {
    let p = it.loc && 'parent' in it.loc ? it.loc.parent : undefined;
    for (let i = 0; p && i < 20; i++) {
      if (p === uid) return true;
      const up = all.find((x) => x.uid === p);
      p = up?.loc && 'parent' in up.loc ? up.loc.parent : undefined;
    }
    return false;
  }

  /** Moonlight: those in another's shape on its tiles are called back to their own. */
  private moon(tiles: [number, number][]): string | null {
    const g = this.g, on = (x: number, y: number) => tiles.some(([a, b]) => a === x && b === y);
    const bits: string[] = [];
    if (this.s.shapes.form() && on(g.px, g.py)) {
      const t = this.s.shapes.revert('dispel');
      if (t) bits.push('the moonlight calls you back to your own shape');
    }
    for (const r of this.s.people.all()) if (r.z === g.z && on(r.x, r.y) && this.s.shapes.personForm(r.p.id)) {
      this.s.shapes.restorePerson(r.p.id);
      bits.push(`${r.p.given} is called back to their own shape`);
    }
    if (bits.length) g.refresh();
    return bits.length ? bits.join('; ') : null;
  }

  // ---- Hooks ------------------------------------------------------------------------------------

  /** The armour's bite at one who struck the wanderer (game/fights.ts): the words, or null. */
  biteBack(from: { person?: Resident; beast?: Animal }): string | null {
    const st = this.magic()?.has('armour', this.g.time);
    if (!st) return null;
    const props = new Set(st.props ?? []);
    const kind: WoundKind = props.has('hot') || props.has('corrosive') ? 'burn' : props.has('cold') ? 'frostbite' : 'cut';
    const words = props.has('corrosive') ? 'acid' : props.has('hot') ? 'flame' : props.has('cold') ? 'frost' : 'thorns';
    const t: Struck | null = from.person ? { kind: 'person', r: from.person } : from.beast ? { kind: 'beast', a: from.beast } : null;
    if (!t) return null;
    this.mc.healthOf(t)?.hurt({ kind, sev: 1 + st.power * 0.6, cause: `armour of ${words}`, now: this.g.time });
    this.mc.aftermath(t, false);
    return `your armour of ${words} bites ${this.mc.nameOf(t)} in return`;
  }

  /** The light the lantern gives (tiles; 0 if none). */
  lanternReach(): number {
    const st = this.magic()?.has('lantern', this.g.time);
    return st ? 6 + Math.ceil(st.power / 2) : 0;
  }

  /** A held spell sent to a place (right-click): the actions. */
  actions(x: number, y: number): TileAction[] {
    const m = this.magic(), now = this.g.time;
    const held = m?.has('beam', now) ?? m?.has('calling', now);
    if (!held || (x === this.g.px && y === this.g.py)) return [];
    return [{ id: 'held-here', label: `Send your ${held.spell} here` }];
  }

  async act(id: string, x: number, y: number): Promise<void> {
    if (id !== 'held-here') return;
    const m = this.magic(), now = this.g.time;
    const beam = m?.has('beam', now);
    if (beam?.beam) {
      const t = this.mc.foeAt(x, y);
      beam.beam.x = x;
      beam.beam.y = y;
      beam.beam.z = this.g.z;
      beam.beam.foe = t && t.kind !== 'self' ? (t.kind === 'person' ? `p:${t.r.p.id}` : t.a.id) : undefined;
      this.s.say(`You turn your ${beam.spell} there.`);
      return;
    }
    if (m?.has('calling', now)) {
      this.mc.third.aimAt(x, y);
      this.s.say('You turn the storm\'s eye there.');
    }
  }

  // ---- As time passes -----------------------------------------------------------------------------

  tick(now: number): void {
    const g = this.g, m = this.magic();
    this.far.tick(now);
    // A passage closing: whoever is in it is pushed out.
    for (const p of this.mc.made) if (p.passage && p.until <= now && p.z === g.z) {
      if (p.x === g.px && p.y === g.py) {
        const to = this.mc.freeNear(g.px, g.py, 2);
        if (to) [g.px, g.py] = to;
        g.say('The wall closes, and pushes you out of it.');
      }
      const t = this.mc.foeAt(p.x, p.y);
      if (t && t.kind !== 'self') {
        const to = this.mc.freeNear(p.x, p.y, 2);
        if (to && t.kind === 'beast') this.s.fauna.shoved(t.a, to[0], to[1]);
        else if (to && t.kind === 'person') this.s.people.place(t.r, { x: to[0], y: to[1], z: g.z });
      }
    }
    for (const [k, t] of [...this.weary]) if (t <= now) this.weary.delete(k);
    if (now - this.last3 >= 3) {
      this.last3 = now;
      this.pools = this.pools.filter((p) => p.until > now);
      for (const p of this.pools) if (p.z === g.z) this.whirl(p);
      this.groves = this.groves.filter((p) => p.until < 0 || p.until > now);
      for (const p of this.groves) if (p.z === g.z) this.tend(p);
      const lan = m?.has('lantern', now);
      if (lan) this.lantern(lan.power);
      if (m?.has('truesight', now) && this.s.state.mode === 'local') this.s.hidden.reveal(6);
    }
    if (now - this.last6 >= BEAM_S) {
      this.last6 = now;
      const beam = m?.has('beam', now);
      if (beam?.beam) this.strike(beam.power, beam.spell, beam.beam);
      const eye = m?.has('eyebite', now);
      if (eye) {
        const t = this.gaze(eye.power, this.nearestFoe());
        if (t) g.say(t);
      }
      this.prisoners(now);
    }
  }

  /** A held spell strikes again: at the one it follows, or the place. */
  private strike(power: number, name: string, b: NonNullable<import('../../actors/components').SpellState['beam']>): void {
    const g = this.g;
    if (b.z !== g.z) return;
    let t: SpellTarget = { kind: 'tile', x: b.x, y: b.y };
    if (b.foe) {
      const r = b.foe.startsWith('p:') ? this.s.people.person(b.foe.slice(2)) : undefined;
      const a = r ? undefined : [...this.s.fauna.all()].find((x) => x.id === b.foe && !x.health?.dead);
      if (r && r.present && r.z === g.z && g.isVisible(r.x, r.y)) t = { kind: 'foe', f: { kind: 'person', r } };
      else if (a && g.isVisible(a.x, a.y)) t = { kind: 'foe', f: { kind: 'beast', a } };
      else b.foe = undefined;
      if (t.kind === 'foe') [b.x, b.y] = t.f.kind === 'person' ? [t.f.r.x, t.f.r.y] : [t.f.a.x, t.f.a.y];
    }
    const kind = emitDef(b.sp.emit)?.kind;
    if (t.kind === 'tile' && (kind === 'chain' || kind === 'touch')) return;
    const r = this.mc.reach(b.sp, t);
    if (r.why) return;
    this.repeating = true;
    try {
      const text = this.mc.apply(b.sp, power, r.struck, r.tiles, [b.x, b.y], 'success');
      g.say(text.replace(/^You cast [^:;.]+[:;.] ?/, `${name} strikes again: `));
    } finally {
      this.repeating = false;
    }
    g.effect({ kind: 'flash', x: b.x, y: b.y, color: 0xd8e0ff });
  }

  /** A whirlpool draws those in it towards its heart; at the heart they choke. */
  private whirl(p: Whirl): void {
    const g = this.g;
    const step = (x: number, y: number): [number, number] => [x + Math.sign(p.x - x), y + Math.sign(p.y - y)];
    const inIt = (x: number, y: number) => chebXY(x, y, p.x, p.y) <= p.r;
    if (inIt(g.px, g.py) && !this.mc.levitating()) {
      const [nx, ny] = step(g.px, g.py);
      if ((nx !== g.px || ny !== g.py) && g.map.passable(nx, ny) && !this.mc.foeAt(nx, ny)) {
        g.px = nx;
        g.py = ny;
        g.say('The whirlpool drags you towards its heart.');
      } else if (g.px === p.x && g.py === p.y) this.s.health()?.choke(0.15 + p.power * 0.02);
      g.refresh();
    }
    for (const r of [...this.s.people.all()]) if (r.z === g.z && inIt(r.x, r.y)) {
      const [nx, ny] = step(r.x, r.y);
      if ((nx !== r.x || ny !== r.y) && g.map.passable(nx, ny) && !this.mc.foeAt(nx, ny)) this.s.people.shoved(r, { x: nx, y: ny, z: g.z });
      else if (r.x === p.x && r.y === p.y) {
        this.mc.healthOf({ kind: 'person', r })?.hurt({ kind: 'bruise', sev: 1 + p.power * 0.3, cause: 'drowning', now: g.time });
        this.mc.aftermath({ kind: 'person', r }, true);
      }
    }
    if (g.z === this.s.fauna.lv) for (const a of [...this.s.fauna.all()]) if (!a.health?.dead && !a.s.fly && inIt(a.x, a.y)) {
      const [nx, ny] = step(a.x, a.y);
      if ((nx !== a.x || ny !== a.y) && g.map.passable(nx, ny) && !this.mc.foeAt(nx, ny)) this.s.fauna.shoved(a, nx, ny);
      else if (a.x === p.x && a.y === p.y) {
        this.s.fauna.healthOf(a, g.time).hurt({ kind: 'bruise', sev: 1 + p.power * 0.3, cause: 'drowning', now: g.time });
        this.mc.aftermath({ kind: 'beast', a }, false);
      }
    }
  }

  /** A grove tends its own: foes in it caught by brambles, the wanderer and theirs healed a little. */
  private tend(p: Grove): void {
    const g = this.g, inIt = (x: number, y: number) => chebXY(x, y, p.x, p.y) <= p.r;
    const mine: Struck[] = [];
    if (inIt(g.px, g.py)) mine.push({ kind: 'self' });
    for (const r of this.s.people.all()) if (r.z === g.z && inIt(r.x, r.y)) {
      const t: Struck = { kind: 'person', r };
      if (this.hostile(t)) this.mc.fx.ride({ do: 'hold', s: 3 }, t, p.power, ['living']);
    }
    if (g.z === this.s.fauna.lv) for (const a of this.s.fauna.all()) if (!a.health?.dead && inIt(a.x, a.y)) {
      const t: Struck = { kind: 'beast', a };
      if (a.servant) mine.push(t);
      else if (this.hostile(t)) this.mc.fx.ride({ do: 'hold', s: 3 }, t, p.power, ['living']);
    }
    for (const t of mine) {
      const h = this.mc.healthOf(t);
      if (!h) continue;
      for (const w of h.d.wounds) if (!w.ruin) w.sev = Math.max(0, w.sev - 0.05 * p.power);
      h.d.wounds = h.d.wounds.filter((w) => w.sev > 0.2 || w.ruin);
    }
  }

  /** The lantern: those unseen within its light shown; the undead keep from it. */
  private lantern(power: number): void {
    const g = this.g, r = 6 + Math.ceil(power / 2);
    for (const p of this.s.people.all()) if (p.z === g.z && chebXY(p.x, p.y, g.px, g.py) <= r && this.mc.third.unseen(p)) this.mc.third.reveal(p.p.id, 6);
    if (g.z === this.s.fauna.lv) for (const a of this.s.fauna.all()) if (!a.health?.dead && !a.servant && a.s.monster?.kind === 'undead' && chebXY(a.x, a.y, g.px, g.py) <= r) this.s.fauna.scare(a, g);
  }

  /** Those in a mind's prison try to fight free: a success frees them, at a wound of the mind. */
  private prisoners(now: number): void {
    const g = this.g;
    for (const [k, p] of [...this.prisons]) {
      if (p.until <= now) {
        this.prisons.delete(k);
        continue;
      }
      const r = k.startsWith('p:') ? this.s.people.person(k.slice(2)) : undefined;
      const a = r ? undefined : [...this.s.fauna.all()].find((x) => x.id === k && !x.health?.dead);
      const t: Struck | null = r && r.present ? { kind: 'person', r } : a ? { kind: 'beast', a } : null;
      if (!t || !this.mc.resists(t, p.power)) continue;
      this.prisons.delete(k);
      if (t.kind === 'person') t.r.spellbound = undefined;
      else if (t.kind === 'beast') t.a.spell = undefined;
      this.mc.healthOf(t)?.hurt({ kind: 'bruise', sev: 1 + p.power * 0.5, part: 'head', cause: 'a mind torn free', now });
      this.mc.aftermath(t, true);
      const [x, y] = t.kind === 'person' ? [t.r.x, t.r.y] : t.kind === 'beast' ? [t.a.x, t.a.y] : [g.px, g.py];
      if (g.isVisible(x, y)) g.say(`${cap(this.mc.nameOf(t))} tears free of the prison of their mind, and cries out with the pain of it.`);
    }
  }

  // ---- Saving -----------------------------------------------------------------------------------

  export(): HighRankSave {
    const far = this.far.export();
    return {
      ...(this.pools.length ? { pools: this.pools } : {}), ...(this.groves.length ? { groves: this.groves } : {}),
      ...(Object.keys(far).length ? { far } : {}),
    };
  }

  import(d: HighRankSave | undefined): void {
    this.pools = d?.pools ?? [];
    this.groves = d?.groves ?? [];
    this.weary.clear();
    this.prisons.clear();
    this.far.import(d?.far);
  }
}
