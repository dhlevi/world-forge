/**
 * The far works of the high ranks (docs/design/magic.md, Stage M15), held by `HighRank.far`: circles
 * of passage (Teleportation Circle) and the colleges' circles, the way found (Find the Path), flesh
 * turned to stone and back (the focus stone), and a lore of people and places.
 *
 * - **Circles:** Create with Space, the focus a circle, where the wanderer stands under the open sky:
 *   a circle kept for its time (lasting with an anchor). Shape with Space and the focus steps the
 *   wanderer, and the servants beside them, to one of their circles or to the circle of a college of
 *   which they are a member (learnt when a member of it is taught there).
 * - **The way:** Sense with the focus the way, at a known town or city: the journey there is set and
 *   planned on the travel map, and the party does not lose its way (the Endless Maze) while it lasts.
 * - **Stone:** grown, those struck slowly turn to stone (a failed resisting each six seconds; three
 *   and they are a statue, for its time or, lasting, until undone); shed, at a statue, one turned to
 *   stone comes back, or a statue in a ruin or below the ground that was a traveller long ago (one in
 *   four) wakes, gives the wanderer what they carried, and goes.
 * - **Lore:** at a person, who they are (their people, trade, household, faith, nature, the bonds they
 *   keep, the secret ones too, any curse or sickness); at a place, what it is.
 *
 * Proposed numbers, to tune in play.
 */
import { OBJECT_TILES, objectId } from '@worldforge/core/local/tiles';
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';
import { hashString } from '@worldforge/core/gen/rng';
import { TILE_M } from '@worldforge/core/local/chunk';
import { Magic, type SpellData } from '../../actors/components/index';
import { Inventory } from '../../actors/items/inventory';
import { ILLNESS_BY_ID } from '../../actors/illness';
import { cap } from '../../util';
import type { Animal } from '../../world/fauna';
import type { Resident } from '../../world/population';
import type { Spellcasting, Struck } from './magic';
import type { PlaySession } from '../session';

/** A circle of passage: the wanderer's own, or a college's. */
export interface Circle {
  id: string;
  name: string;
  lon: number;
  lat: number;
  /** Until when it holds (-1: lasting). A college's never ends. */
  until: number;
  college?: boolean;
}

/** One turned to stone: who (a person's id, or a beast's species), where, and until when (-1: until undone). */
export interface Stoned {
  kind: 'person' | 'beast';
  id: string;
  species?: string;
  x: number;
  y: number;
  z: number | null;
  /** What lay on the tile before the statue. */
  was: number;
  until: number;
}

/** One turning to stone: failures so far, the power, and when it is next tried. */
interface Stoning {
  kind: 'person' | 'beast';
  id: string;
  fails: number;
  power: number;
  next: number;
  until: number;
}

export interface FarWorksSave {
  circles?: Circle[];
  stoned?: Stoned[];
  woken?: string[];
}

/** How often a turning to stone is tried (seconds), and how many failures make a statue. */
export const STONE_S = 6, STONE_FAILS = 3;
/** One statue in so many in a ruin or below the ground was a traveller. */
const TRAVELLER = 4;
/** A held turning (Number.MAX_SAFE_INTEGER, kept in a save as it is). */
const EVER = Number.MAX_SAFE_INTEGER;

export class FarWorks {
  circles: Circle[] = [];
  stoned: Stoned[] = [];
  private stoning: Stoning[] = [];
  /** The statues already woken (by their tile's key). */
  private woken = new Set<string>();

  constructor(private readonly s: PlaySession, private readonly mc: Spellcasting) {}

  private get g() {
    return this.s.game;
  }

  // ---- Circles ------------------------------------------------------------------------------------

  /** A college's circle, learnt by a member taught there (game/magic/teaching.ts). */
  knowCollege(id: string, name: string, lon: number, lat: number): void {
    if (this.circles.some((c) => c.id === `college:${id}`)) return;
    this.circles.push({ id: `college:${id}`, name, lon, lat, until: -1, college: true });
  }

  /** The circles the wanderer may step to now. */
  live(): Circle[] {
    const now = this.g.time;
    return this.circles.filter((c) => c.until < 0 || c.until > now);
  }

  /** Draws a circle where the wanderer stands. */
  drawCircle(sp: SpellData, lasts: number): string {
    const g = this.g;
    if (g.z !== null || this.s.indoors()) return `You cast ${sp.name}, but a circle of passage wants the open sky over it.`;
    let until = g.time + Math.max(3600, lasts < 0 ? 3600 : lasts), anchor = '';
    if (sp.duration === 'lasting') {
      const spent = this.s.placed.spendAnchor();
      if (!spent) return `You cast ${sp.name}, but with nothing to anchor it, the circle fades as you draw it.`;
      until = -1;
      anchor = ` The ${spent} sinks into the ground at its heart.`;
    }
    const [lon, lat] = this.s.party();
    const where = this.s.justice.settlement()?.name ?? (this.s.travel.here() || 'the wild');
    const n = this.circles.filter((c) => !c.college).length + 1;
    this.circles.push({ id: `circle:${g.time}:${n}`, name: `your circle ${where.startsWith('in ') || where.startsWith('on ') ? where : `at ${where}`}`, lon, lat, until });
    return `You cast ${sp.name}: lines of light run out across the ground and close into a circle, and sink from sight.${anchor}`;
  }

  /** Steps the wanderer to a circle (by its id). */
  stepTo(sp: SpellData, key: string | null): string {
    const c = this.live().find((x) => x.id === key) ?? (key ? undefined : this.live()[0]);
    if (!c) return `You cast ${sp.name}, but you know no circle to step to.`;
    const g = this.g;
    if (this.s.state.mode !== 'local') return `You cast ${sp.name}, but you must stand on the ground to step through.`;
    if (g.z !== null) g.setFloor(null);
    this.s.toLocalAt(c.lon, c.lat);
    return `You cast ${sp.name}: the world folds about you, and you step out in ${c.name}.`;
  }

  // ---- The way ----------------------------------------------------------------------------------

  /** The towns and cities the wanderer knows of (discovered on the map). */
  knownTowns(): { id: string; name: string; tier: string; lon: number; lat: number }[] {
    const g = this.g, fr = this.s.travel.frame;
    return this.s.world.starts().filter((t) => {
      const q = fr.fromLL(t.lon, t.lat);
      return g.discovery.known(Math.floor(q[0] / TILE_M), Math.floor(-q[1] / TILE_M));
    });
  }

  /** Finds the way to a town (by its id): the journey set and planned. */
  findWay(sp: SpellData, power: number, key: string | null, lasts: number): string {
    const t = this.knownTowns().find((x) => x.id === key);
    if (!t) return `You cast ${sp.name}, but you name no place you know of to find the way to.`;
    void this.s.travel.setDest([t.lon, t.lat], t.name, { id: t.id, name: t.name, tier: t.tier, lon: t.lon, lat: t.lat });
    this.mc.state({ kind: 'pathfound', until: this.g.time + Math.max(3600, lasts < 0 ? 3600 * 6 : lasts), power, spell: sp.name });
    return `You cast ${sp.name}: you know the way to ${t.name} as if you had walked it all your life. It lies on your map.`;
  }

  /** Whether the way is known now (the party does not lose it). */
  pathFound(): boolean {
    return !!this.s.player?.get(Magic)?.has('pathfound', this.g.time);
  }

  // ---- Stone ------------------------------------------------------------------------------------

  /** Flesh to stone (grown) or stone to flesh (shed). */
  stone(sp: SpellData, power: number, struck: Struck[], at: [number, number], lasts: number): string {
    if (sp.dir === 'shed') return this.unstone(sp, at);
    const g = this.g, others = struck.filter((x) => x.kind !== 'self');
    if (!others.length) return `You cast ${sp.name}, but there is no one there to turn to stone.`;
    const until = sp.duration === 'lasting' ? -1 : g.time + Math.max(600, lasts);
    const told: string[] = [];
    for (const t of others) {
      const id = t.kind === 'person' ? t.r.p.id : t.kind === 'beast' ? t.a.id : '';
      if (t.kind === 'beast' && (t.a.servant || t.a.s.monster?.kind === 'construct' || t.a.s.monster?.kind === 'elemental')) {
        told.push(`${this.mc.nameOf(t)} is stone already, or nearly`);
        continue;
      }
      this.mc.aftermath(t, true);
      if (this.mc.resists(t, power)) {
        told.push(`${this.mc.nameOf(t)} shakes off the stiffness`);
        continue;
      }
      this.stoning = this.stoning.filter((x) => x.id !== id);
      this.stoning.push({ kind: t.kind as 'person' | 'beast', id, fails: 1, power, next: g.time + STONE_S, until });
      this.mc.fx.ride({ do: 'slow', s: 30 }, t, power, ['solid']);
      told.push(`${this.mc.nameOf(t)} stiffens, grey creeping over the skin`);
    }
    return `You cast ${sp.name}: ${told.join('; ')}.`;
  }

  /** Stone back to flesh, at a statue. */
  private unstone(sp: SpellData, at: [number, number]): string {
    const g = this.g, [x, y] = at;
    const rec = this.stoned.find((r) => r.x === x && r.y === y && r.z === g.z);
    if (rec) return `You cast ${sp.name}: ${this.restore(rec)}.`;
    if (OBJECT_TILES[g.map.objectAt(x, y, g.z)]?.name !== 'statue') return `You cast ${sp.name}, but there is no statue there.`;
    const key = `${x},${y},${g.z}`;
    const wild = g.z !== null || !this.s.justice.settlement();
    if (!wild || this.woken.has(key) || hashString(`statue|${key}`) % TRAVELLER !== 0) return `You cast ${sp.name}: the statue warms a moment under your hand, but it is only stone, and always was.`;
    this.woken.add(key);
    g.map.setObjectAt(x, y, g.z, 0);
    const purse = 20 + (hashString(`purse|${key}`) % 80);
    this.s.player?.get(Inventory)?.earn(purse);
    g.refresh();
    // The traveller stands there a while as one of the people about, then walks away (Stage M17).
    void this.s.events.folk('statue', 'traveller', { rough: true }).then((p) => {
      p.at = { x, y, z: g.z };
      p.home = p.at;
      const r = this.s.people.bring(p, g, { x, y, z: g.z }, 0, 1, () => g.dice.random());
      if (!r) return;
      this.s.people.opinions.add(p.id, p.name, 'woke them from the stone', 30, g.time, 60);
      // Away toward the light: a place some way off, out of the ruin.
      r.p.plan = [{ from: 0, to: 24, act: 'work', place: 'out', at: { x: x + 40, y, z: g.z } }];
    }).catch(() => undefined);
    return `You cast ${sp.name}: colour floods the statue, and it is a traveller, stiff and blinking, years lost to the stone. Weeping, they press their purse on you (${purse} copper) and stumble away toward the light`;
  }

  /** One turned to stone comes back. */
  private restore(rec: Stoned): string {
    const g = this.g;
    this.stoned = this.stoned.filter((r) => r !== rec);
    if (g.map.loaded(rec.x, rec.y) && OBJECT_TILES[g.map.objectAt(rec.x, rec.y, rec.z)]?.name === 'statue') g.map.setObjectAt(rec.x, rec.y, rec.z, rec.was);
    g.refresh();
    if (rec.kind === 'person') {
      const r = this.s.people.person(rec.id);
      if (r) r.spellbound = undefined;
      return `the stone softens, and ${r ? r.p.given : 'the one in it'} gasps and moves again`;
    }
    const sps = rec.species ? SPECIES_BY_ID.get(rec.species) : undefined;
    if (sps && g.z === this.s.fauna.lv && this.s.state.mode === 'local') {
      const a = { id: `stone#${rec.id}`, s: sps, g: null as never, x: rec.x, y: rec.y, alt: 0, perched: false, facing: 's', state: 'idle', to: null, nextAt: g.time, ate: g.time, quarry: null, chase: 0, calledAt: g.time, threatAt: 0, noticed: -1 } as unknown as Animal;
      if (!this.s.fauna.at(rec.x, rec.y)) {
        this.s.fauna.adopt(a);
        // Back to the wild (Stage M17): it wakes, and goes about as its kind does.
        a.g.planAt = g.time;
        a.g.home = { x: rec.x, y: rec.y, r: 12 };
      }
    }
    return `the stone softens, and the ${sps?.name ?? 'beast'} shakes itself, dazed`;
  }

  /** As time passes: the turning goes on; the stone holds those in it, and ends when its time is up. */
  tick(now: number): void {
    const g = this.g;
    for (const st of [...this.stoning]) {
      if (st.next > now) continue;
      const t = this.find(st);
      if (!t) {
        if (st.next + 600 < now) this.stoning = this.stoning.filter((x) => x !== st);
        continue;
      }
      st.next = now + STONE_S;
      if (this.mc.resists(t, st.power)) {
        this.stoning = this.stoning.filter((x) => x !== st);
        if (this.seen(t)) g.say(`${cap(this.mc.nameOf(t))} fights off the stone, and moves freely again.`);
        continue;
      }
      st.fails++;
      if (st.fails === 2) {
        if (t.kind === 'person') t.r.spellbound = { kind: 'held', until: now + STONE_S * 2 };
        else if (t.kind === 'beast') t.a.spell = { kind: 'held', until: now + STONE_S * 2 };
        if (this.seen(t)) g.say(`${cap(this.mc.nameOf(t))} can no longer move: the stone has their legs.`);
      } else if (st.fails >= STONE_FAILS) {
        this.stoning = this.stoning.filter((x) => x !== st);
        this.petrify(t, st.until);
      }
    }
    for (const rec of [...this.stoned]) {
      if (rec.until >= 0 && rec.until <= now) {
        const text = this.restore(rec);
        if (rec.z === g.z && g.isVisible(rec.x, rec.y)) g.say(`${cap(text)}.`);
        continue;
      }
      // A person in stone stays where they stand, held.
      if (rec.kind === 'person') {
        const r = this.s.people.person(rec.id);
        if (r && r.present) {
          r.spellbound = { kind: 'held', until: EVER };
          if (r.x !== rec.x || r.y !== rec.y) this.s.people.place(r, { x: rec.x, y: rec.y, z: rec.z });
          r.path = null;
        }
      }
    }
  }

  /** The one a turning is on, if they are here. */
  private find(st: Stoning): Struck | null {
    if (st.kind === 'person') {
      const r = this.s.people.person(st.id);
      return r && r.present && r.z === this.g.z ? { kind: 'person', r } : null;
    }
    const a = [...this.s.fauna.all()].find((b) => b.id === st.id && !b.health?.dead);
    return a ? { kind: 'beast', a } : null;
  }

  private seen(t: Struck): boolean {
    const p = t.kind === 'person' ? t.r : t.kind === 'beast' ? t.a : null;
    return !!p && this.g.isVisible(p.x, p.y);
  }

  /** Turned to stone: a statue where they stood. */
  private petrify(t: Struck, until: number): void {
    const g = this.g;
    if (t.kind === 'self') return;
    const x = t.kind === 'person' ? t.r.x : t.a.x, y = t.kind === 'person' ? t.r.y : t.a.y;
    const was = g.map.objectAt(x, y, g.z);
    const statue = objectId('statue')!;
    if (t.kind === 'person') {
      t.r.spellbound = { kind: 'held', until: EVER };
      t.r.fight = null;
      this.stoned.push({ kind: 'person', id: t.r.p.id, x, y, z: g.z, was, until });
    } else {
      this.s.fauna.remove(t.a, true);
      this.stoned.push({ kind: 'beast', id: t.a.id, species: t.a.s.id, x, y, z: g.z, was, until });
    }
    g.map.setObjectAt(x, y, g.z, statue);
    g.refresh();
    if (this.seen(t) || t.kind === 'beast') g.say(`${cap(this.mc.nameOf(t))} is stone: a statue stands where ${t.kind === 'person' ? (t.r.p.female ? 'she' : 'he') : 'it'} stood.`);
  }

  /** Whether a person is in stone now (not drawn: the statue is). */
  isStone(r: Resident): boolean {
    return this.stoned.some((x) => x.kind === 'person' && x.id === r.p.id);
  }

  // ---- Lore -------------------------------------------------------------------------------------

  /** A lore of a person struck, or of the place. Null when it is cast on a thing carried (the cantrips' lore). */
  lore(sp: SpellData, struck: Struck[], at: [number, number]): string | null {
    const g = this.g;
    const p = struck.find((x) => x.kind === 'person');
    if (p && p.kind === 'person') return `You cast ${sp.name} on ${p.r.p.given}: ${this.personLore(p.r)}.`;
    if (at[0] === g.px && at[1] === g.py) return null;
    const town = this.s.justice.settlement();
    const site = town ? this.s.world.starts().find((t) => t.id === town.id) : undefined;
    if (site) return `You cast ${sp.name}: this is ${site.name}, ${/^[aeiou]/.test(site.tier) ? 'an' : 'a'} ${site.tier} of some ${site.population} souls${site.realm ? ` in the realm of ${site.realm}` : ''}${site.culture ? `, its people ${site.culture}` : ''}.`;
    if (town) return `You cast ${sp.name}: this is ${town.name}.`;
    const here = this.s.travel.here();
    return `You cast ${sp.name}: ${g.z !== null ? `you stand ${g.z < 0 ? 'below the ground' : 'above it'}, in a place men made or found long ago` : `you stand ${here || 'in the open country'}`}; no tale of it reaches you.`;
  }

  private personLore(r: Resident): string {
    const p = r.p, bits: string[] = [];
    bits.push(`${p.name}, ${p.age} years of age, of ${p.people}`);
    bits.push(`${/^[aeiou]/.test(p.trade) ? 'an' : 'a'} ${p.trade} (${p.role} of ${p.household}), ${p.means}`);
    if (p.faith) bits.push(`of the faith of ${p.faith}`);
    if (p.traits.length) bits.push(`by nature ${p.traits.slice(0, 4).join(', ')}`);
    const bonds = this.s.factions.of(r).map((f) => f.name);
    if (bonds.length) bits.push(`bound to ${bonds.join(' and ')}`);
    if (r.cursed) bits.push(`under a curse (${r.cursed.replace(/-/g, ' ')})`);
    if (r.sick) bits.push(`sick with ${ILLNESS_BY_ID.get(r.sick.id)?.name ?? r.sick.id}`);
    return bits.join('; ');
  }

  // ---- Saving -----------------------------------------------------------------------------------

  export(): FarWorksSave {
    return { ...(this.circles.length ? { circles: this.circles } : {}), ...(this.stoned.length ? { stoned: this.stoned } : {}), ...(this.woken.size ? { woken: [...this.woken] } : {}) };
  }

  import(d: FarWorksSave | undefined): void {
    this.circles = d?.circles ?? [];
    this.stoned = d?.stoned ?? [];
    this.woken = new Set(d?.woken ?? []);
    this.stoning = [];
  }
}

