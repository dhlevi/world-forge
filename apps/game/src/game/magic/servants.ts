/**
 * The wanderer's servants (docs/design/magic.md, Stage M5): the dead raised, and beasts summoned.
 *
 * - **Raising** (Bind with Death, cast on a corpse or a carcass lying there): a person's body rises
 *   as one of the risen dead, a beast's as itself; timed, it serves the spell's time (ten minutes at
 *   least); lasting, it spends an anchor carried and serves until destroyed. One for each 30 of
 *   Necromancy, at most two.
 * - **Summoning** (Bind with Life and Spirit, cast on a beast in sight): the beast serves for the
 *   spell's time, if the spell is strong enough for its size; one at a time.
 * - **Serving:** each follows the wanderer (within two paces), or waits where it is told, and goes
 *   at those who fight the wanderer, near and in sight (beasts and people): its own blows, two in
 *   three landing; those it fights strike back, two in five. Destroyed, it falls. It goes along on
 *   the travel map, and comes in again beside the wanderer (one waiting stays where it was).
 * - **Commands:** right-click it: wait here, follow me, or be released.
 * - **Seen** in a settlement, a risen servant is regarded as necromancy is (game/magic/magic.ts,
 *   `regard`), once an hour.
 *
 * Proposed numbers, to tune in play.
 */
import { Health, type HealthData } from '../../actors/health';
import { Magic, Skills, type SpellData } from '../../actors/components/index';
import { defOf, itemName, type Item } from '../../actors/items/item';
import { Inventory } from '../../actors/items/inventory';
import { fightOf } from '../../rules/beasts';
import { SPECIES_BY_ID, type Species } from '@worldforge/core/local/fauna';
import { GROUND_TILES, OBJECT_TILES, objectId } from '@worldforge/core/local/tiles';
import { speciesOfCarcass } from '../../world/hunting';
import { healthOf } from '../../world/folk-fight';
import type { Animal } from '../../world/fauna';
import type { Resident } from '../../world/population';
import type { TileAction } from '../field/fieldcraft';
import type { PlaySession } from '../session';
import { cap, cheb } from '../../util';
// The elementals are known by id (Stage M15), as a servant is looked up when the game is loaded.
import '../../rules/elementals';

/** A servant as kept: what it is, how it came, until when it serves (-1 until destroyed), where it waits, and its body. */
export interface ServantRec {
  id: string;
  species: string;
  name: string;
  kind: 'raised' | 'summoned' | 'golem' | 'familiar' | 'called' | 'snake';
  /** A serpent's wood (Stage M15: Sticks to Snakes): the thing it was, laid down again when it ends. */
  back?: Item;
  /** A golem's stuff (Stage M10): what it falls back into when its binding ends. */
  stuff?: string;
  until: number;
  wait: [number, number, number | null] | null;
  health?: HealthData;
  /** Away on an errand until then (Stage M13: a familiar carrying a message). */
  away?: number;
  /** A familiar's errand (Stage M17): to scout a place or fetch a thing there; and whether it keeps watch. */
  errand?: { kind: 'scout' | 'fetch'; x: number; y: number; z: number | null; uid?: string };
  watch?: boolean;
}

/** The beasts a familiar may take the shape of (Stage M12): small, of any land; and how far it sees for one bonded to it (tiles). */
const FAMILIARS = ['cat', 'owl', 'raven', 'rat', 'fox', 'hawk', 'crow'];
export const BOND_SIGHT = 8;

/** A familiar's errands (Stage M17): the most it carries (kg), how far it looks about a place scouted, and seconds a pace each way. */
const FETCH_KG = 1, SCOUT_R = 8, ERRAND_S = 1.5;
/** How near a servant goes at a foe (tiles), how far it may fall behind before it is brought up, how often it is regarded. */
const FOE_NEAR = 8, CATCH_UP = 30, REGARD_S = 3600;
/** Its blows that land, and the blows of those it fights that land on it. */
const HIT = 2 / 3, STRUCK = 0.4;
/** The kinds of golem (Stage M10): the species, the power each wants, what it is made from, and what it leaves. */
type GolemKind = 'stone' | 'clay' | 'wood';
const GOLEMS: Record<GolemKind, { species: string; power: number; what: string; leaves: string }> = {
  stone: { species: 'stone_golem', power: 6, what: 'stone', leaves: 'rubble' },
  clay: { species: 'clay_golem', power: 4, what: 'earth', leaves: '' },
  wood: { species: 'wood_golem', power: 4, what: 'wood', leaves: 'logs' },
};
/** What can be animated: stone, wood, and bare earth underfoot. */
const GOLEM_STONE = new Set(['boulder', 'statue', 'rubble', 'stones', 'scree']);
const GOLEM_WOOD = new Set(['woodpile', 'logs', 'stump']);
const GOLEM_EARTH = /dirt|earth|mud|clay|soil|field|track|path|grass|meadow|road/;

/** The raising spell, as the world sees it (for `regard`). */
const RAISING: SpellData = { name: 'Raising the Dead', effect: 'bind', elements: ['death'], emit: 'touch', duration: 'lasting', power: 3, components: ['signs'] };

export class Servants {
  static readonly IDS = new Set(['serve-wait', 'serve-follow', 'serve-release', 'fam-scout', 'fam-fetch', 'fam-watch']);
  list: ServantRec[] = [];
  /** The animals on the map for them, by id. */
  private animals = new Map<string, Animal>();
  private regardAt = -1e9;
  private next = 1;

  constructor(private readonly s: PlaySession) {}

  private get g() {
    return this.s.game;
  }

  /** How many of the dead the wanderer can hold (one for each 30 of Necromancy, at most two). */
  maxRaised(): number {
    return Math.min(2, Math.floor((this.s.player?.get(Skills)?.level('spell.necromancy') ?? 0) / 30));
  }

  // ---- Raising and summoning --------------------------------------------------------------------

  /** How many golems the wanderer can hold (one for each 30 of Conjuration, at most two). */
  maxGolems(): number {
    return Math.min(2, Math.floor((this.s.player?.get(Skills)?.level('spell.conjuration') ?? 0) / 30));
  }

  /**
   * Animates what lies on a tile as a golem (docs/design/magic.md, Stage M10): Bind with Earth (stone
   * and earth) or Force (stone and wood). Returns the telling, or null when there is nothing there
   * the spell's elements can animate (the binding then works as on a creature).
   */
  animate(sp: SpellData, power: number, at: [number, number], lasts: number, props: Set<string>): string | null {
    const g = this.g, [x, y] = at;
    const on = OBJECT_TILES[g.map.objectAt(x, y, g.z)]?.name ?? 'none';
    const gr = GROUND_TILES[g.map.groundAt(x, y, g.z)]?.name ?? '';
    const earth = props.has('solid'), force = props.has('forceful');
    let kind: GolemKind | null = null;
    if (GOLEM_STONE.has(on) && (earth || force)) kind = 'stone';
    else if (GOLEM_WOOD.has(on) && force && !earth) kind = 'wood';
    else if ((on === 'none' || g.map.objectAt(x, y, g.z) === 0) && earth && GOLEM_EARTH.test(gr)) kind = 'clay';
    if (!kind) return null;
    const def = GOLEMS[kind];
    const sps = SPECIES_BY_ID.get(def.species);
    if (!sps) return null;
    const have = this.list.filter((r) => r.kind === 'golem').length;
    if (have >= this.maxGolems()) return `You cast ${sp.name}, but you cannot hold ${have ? 'another golem' : 'a golem'} to your will (Conjuration ${(have + 1) * 30}).`;
    if (power < def.power) return `You cast ${sp.name}: the ${def.what} stirs, and settles again; a ${sps.name} wants a power of ${def.power}.`;
    let until = g.time + Math.max(600, lasts), anchor = '';
    if (sp.duration === 'lasting') {
      const spent = this.s.placed.spendAnchor();
      if (!spent) return `You cast ${sp.name}, but with nothing to anchor it, the ${def.what} will not stay bound.`;
      until = -1;
      anchor = ` The ${spent} sinks into it.`;
    }
    if (kind !== 'clay') {
      g.map.setObjectAt(x, y, g.z, 0);
      g.refresh();
    }
    const rec: ServantRec = { id: `sv${this.next++}#${g.time}`, species: sps.id, name: `the ${sps.name}`, kind: 'golem', until, wait: null, stuff: def.leaves };
    this.list.push(rec);
    this.place(rec, x, y);
    return `You cast ${sp.name}: the ${def.what} heaves itself up into a ${sps.name}, and turns to you for its orders${until < 0 ? '' : ' for a time'}.${anchor}`;
  }

  /** Raises the dead lying on a tile. Returns the telling. */
  raise(sp: SpellData, power: number, at: [number, number], lasts: number): string {
    const g = this.g;
    const body = g.ground.at(at[0], at[1]).find((i) => i.def === 'corpse' || i.def === 'carcass');
    if (!body) return `You cast ${sp.name}, but there is no body there to raise.`;
    const raised = this.list.filter((x) => x.kind === 'raised').length;
    if (raised >= this.maxRaised()) return `You cast ${sp.name}, but you cannot hold ${raised ? 'another of the dead' : 'the dead'} to your will (Necromancy ${(raised + 1) * 30}).`;
    const sps = this.speciesOf(body);
    if (!sps) return `You cast ${sp.name}, but what lies there will not rise.`;
    let until = g.time + Math.max(600, lasts), anchor = '';
    if (sp.duration === 'lasting') {
      const spent = this.s.placed.spendAnchor();
      if (!spent) return `You cast ${sp.name}, but with nothing to anchor it, the dead will not stay risen.`;
      until = -1;
      anchor = ` The ${spent} crumbles to dust in your hand.`;
    }
    g.ground.take(at[0], at[1], body.uid);
    const name = body.def === 'corpse' ? `the risen ${(body.name ?? 'body').replace(/^body of /, '')}` : `the risen ${sps.name}`;
    const rec: ServantRec = { id: `sv${this.next++}#${g.time}`, species: sps.id, name, kind: 'raised', until, wait: null };
    this.list.push(rec);
    this.place(rec, at[0], at[1]);
    void power;
    return `You cast ${sp.name}: ${name} stirs, and rises to serve you${until < 0 ? '' : ' for a time'}.${anchor}`;
  }

  /** What a body rises as: a person's, one of the risen dead; a beast's, itself. */
  private speciesOf(body: Item): Species | undefined {
    return body.def === 'corpse' ? SPECIES_BY_ID.get('risen_dead') : speciesOfCarcass(body);
  }

  /** Binds a beast struck to serve for the spell's time. Returns the telling. */
  summon(sp: SpellData, power: number, struck: { kind: string; a?: Animal }[], lasts: number): string {
    const g = this.g, a = struck.find((x) => x.kind === 'beast')?.a;
    if (!a) return `You cast ${sp.name}, but there is no beast there to call.`;
    if (a.servant) return `You cast ${sp.name}, but it serves you already.`;
    if (this.list.some((x) => x.kind === 'summoned')) return `You cast ${sp.name}, but you can hold only one beast at a time.`;
    const size = { tiny: 0, small: 1, medium: 2, large: 3, huge: 4 }[a.s.size] ?? 2;
    if (power < size * 2 + (a.s.monster ? 3 : 0)) return `You cast ${sp.name}, but the ${a.s.name} is too strong for it, and shakes it off.`;
    // A beast tamed is a form known (game/magic/shapes.ts).
    this.s.shapes.learn(a.s.id, 'tamed');
    const rec: ServantRec = { id: `sv${this.next++}#${g.time}`, species: a.s.id, name: `the ${a.s.name}`, kind: 'summoned', until: g.time + Math.max(600, lasts), wait: null };
    this.s.fauna.remove(a, true);
    a.fight = null;
    a.spell = undefined;
    a.servant = rec.id;
    this.list.push(rec);
    this.animals.set(rec.id, a);
    this.s.fauna.adopt(a);
    return `You cast ${sp.name}: the ${a.s.name} stills, then comes to your side.`;
  }

  /**
   * A familiar called (Stage M12: Bind with Life and the Spirit, the focus a familiar): a small beast
   * struck becomes it, or one of the familiars' kinds comes to the caster's side; it stays until
   * dismissed, follows, and does not fight. One at a time.
   */
  familiar(sp: SpellData, power: number, struck: { kind: string; a?: Animal }[]): string {
    const g = this.g;
    if (this.list.some((x) => x.kind === 'familiar')) return `You cast ${sp.name}, but you have a familiar already.`;
    const a = struck.find((x) => x.kind === 'beast')?.a;
    if (a && !a.servant && ['tiny', 'small'].includes(a.s.size) && !a.s.monster) {
      const rec: ServantRec = { id: `sv${this.next++}#${g.time}`, species: a.s.id, name: `your ${a.s.name}`, kind: 'familiar', until: -1, wait: null };
      this.s.fauna.remove(a, true);
      a.fight = null;
      a.spell = undefined;
      a.servant = rec.id;
      this.list.push(rec);
      this.animals.set(rec.id, a);
      this.s.fauna.adopt(a);
      return `You cast ${sp.name}: something old looks out of the ${a.s.name}'s eyes, and it comes to you, your familiar.`;
    }
    if (a) return `You cast ${sp.name}, but the ${a.s.name} will not be a familiar.`;
    const species = FAMILIARS[(Math.floor(g.time) + power) % FAMILIARS.length];
    const s = SPECIES_BY_ID.get(species);
    if (!s) return `You cast ${sp.name}, but nothing comes.`;
    const rec: ServantRec = { id: `sv${this.next++}#${g.time}`, species, name: `your ${s.name}`, kind: 'familiar', until: -1, wait: null };
    this.list.push(rec);
    if (this.s.state.mode === 'local' && this.s.fauna.lv === g.z && !this.place(rec, g.px, g.py)) {
      this.list = this.list.filter((x) => x !== rec);
      return `You cast ${sp.name}, but there is no room for anything to come.`;
    }
    return `You cast ${sp.name}: ${s.name.startsWith('o') ? 'an' : 'a'} ${s.name} steps out of nowhere to your side, and looks up at you: your familiar.`;
  }

  /**
   * A servant come out of nowhere (Stage M15; game/magic/high-rank.ts): a beast or an elemental
   * called, or a serpent that was wood. Returns whether there was room for it beside the place.
   */
  call(species: string, name: string, kind: 'called' | 'snake', until: number, x: number, y: number, back?: Item): boolean {
    const g = this.g;
    const rec: ServantRec = { id: `sv${this.next++}#${g.time}`, species, name, kind, until, wait: null, ...(back ? { back } : {}) };
    this.list.push(rec);
    if (this.s.state.mode === 'local' && this.s.fauna.lv === g.z && this.place(rec, x, y)) return true;
    this.list = this.list.filter((r) => r !== rec);
    return false;
  }

  /** How many servants of a kind the wanderer holds. */
  count(kind: ServantRec['kind']): number {
    return this.list.filter((r) => r.kind === kind).length;
  }

  /** The servants (a familiar first) a bond may be laid on. */
  bondable(): ServantRec[] {
    return [...this.list].sort((a, b) => (a.kind === 'familiar' ? -1 : 0) - (b.kind === 'familiar' ? -1 : 0));
  }

  /** Where the servant bonded to the wanderer stands (Stage M12: A Beast's Eyes), to see from; null if none or not on this map. */
  bondEyes(): [number, number] | null {
    const st = this.s.player?.get(Magic)?.has('bond', this.g.time);
    const rec = st?.beast ? this.list.find((x) => x.id === st.beast) : undefined;
    const a = rec ? this.onMap(rec) : null;
    return a && this.g.z === this.s.fauna.lv ? [a.x, a.y] : null;
  }

  /** The species of the servant bonded to the wanderer (Stage M17: its nose and ears), if any. */
  bondSpecies(): Species | undefined {
    const st = this.s.player?.get(Magic)?.has('bond', this.g.time);
    const rec = st?.beast ? this.list.find((x) => x.id === st.beast) : undefined;
    return rec ? SPECIES_BY_ID.get(rec.species) : undefined;
  }

  /** Sends a servant away on an errand until a time (Stage M13: a message): off the map until then. */
  sendAway(rec: ServantRec, until: number): void {
    const a = this.onMap(rec);
    if (a) this.s.fauna.remove(a, false);
    rec.away = until;
  }

  /** The servant animal, if it is on the map now (for a message to be given it). */
  animalOf(rec: ServantRec): Animal | null {
    return this.onMap(rec);
  }

  /** A servant by its record's id, or the servant an animal is. */
  recOf(a: Animal): ServantRec | undefined {
    return this.list.find((x) => x.id === a.servant);
  }

  /** Puts a servant on the map at a tile (or the nearest free one). */
  private place(rec: ServantRec, x: number, y: number): Animal | null {
    const g = this.g, s = SPECIES_BY_ID.get(rec.species);
    if (!s) return null;
    const spot = this.freeNear(x, y);
    if (!spot) return null;
    let a = this.animals.get(rec.id);
    if (!a) {
      a = { id: rec.id, s, g: null as never, x: spot[0], y: spot[1], alt: 0, perched: false, facing: 's', state: 'idle', to: null, nextAt: g.time, ate: g.time, quarry: null, chase: 0, calledAt: g.time, threatAt: 0, noticed: -1, servant: rec.id };
      if (rec.health) {
        a.health = new Health(rec.health);
        a.health.setNow(g.time);
      }
      this.animals.set(rec.id, a);
    } else {
      a.x = spot[0];
      a.y = spot[1];
    }
    this.s.fauna.adopt(a);
    return a;
  }

  /** A free tile at or about one (none taken by a beast, a person or the wanderer). */
  private freeNear(x: number, y: number): [number, number] | null {
    for (let r = 0; r <= 3; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const tx = x + dx, ty = y + dy;
      if (this.free(tx, ty)) return [tx, ty];
    }
    return null;
  }

  private free(x: number, y: number, a?: Animal): boolean {
    const g = this.g;
    // A servant walking on water by magic (Stage M17) steps onto it too.
    const wet = !!a && (a.waterwalk ?? 0) > g.time && g.z === null && !!GROUND_TILES[g.map.groundAt(x, y, g.z)]?.water;
    return g.map.loaded(x, y) && (g.map.passableAt(x, y, g.z) || wet) && !this.s.fauna.at(x, y) && !this.s.people.at(x, y, g.z) && !(x === g.px && y === g.py);
  }

  // ---- Serving ----------------------------------------------------------------------------------

  /** The animal for a servant, if it is on the map now. */
  private onMap(rec: ServantRec): Animal | null {
    const a = this.animals.get(rec.id);
    return a && this.s.fauna.at(a.x, a.y) === a ? a : null;
  }

  /** Whether an animal is one of the wanderer's servants. */
  isServant(a: Animal): boolean {
    return !!a.servant;
  }

  /** Each turn: servants come in beside the wanderer, end their time, follow or wait, and fight. */
  tick(now: number): void {
    const g = this.g;
    for (const rec of [...this.list]) {
      if (rec.until >= 0 && rec.until <= now) {
        this.end(rec, rec.kind === 'raised' ? `${cap(rec.name)} sinks down, dead again.` : rec.kind === 'golem' ? `The binding runs out: ${rec.name} falls apart.` : rec.kind === 'snake' ? `${cap(rec.name)} stiffens, and is wood again.` : rec.kind === 'called' ? `The calling runs out: ${rec.name} is gone as if it had never been.` : `${cap(rec.name)} shakes itself, and goes its own way.`);
        continue;
      }
    }
    if (this.s.state.mode !== 'local' || this.s.fauna.lv !== g.z) return;
    for (const rec of this.list) {
      // Away on an errand (Stage M13): off the map until it comes back to the wanderer's side.
      if (rec.away !== undefined) {
        if (rec.away > now) continue;
        rec.away = undefined;
        rec.wait = null;
        // Back from an errand (Stage M17): what it saw, or what it brought.
        if (rec.errand) {
          const t = this.errandDone(rec, rec.errand);
          rec.errand = undefined;
          if (t) this.s.say(t);
        }
      }
      let a = this.onMap(rec);
      if (!a) {
        const [wx, wy, wz] = rec.wait ?? [g.px, g.py, g.z];
        if (wz !== g.z || cheb({ x: wx, y: wy }, g.px, g.py) > 40) continue;
        a = this.place(rec, wx, wy);
        if (!a) continue;
      }
      if (a.health?.dead) {
        this.end(rec, rec.kind === 'golem' ? `${cap(rec.name)} breaks apart.` : `${cap(rec.name)} falls, and does not rise.`);
        continue;
      }
      if (a.health) rec.health = a.health.d;
      if (a.spell && a.spell.until > now && (a.spell.kind === 'held' || a.spell.kind === 'asleep')) continue;
      // A familiar does not fight: it keeps by the wanderer, or where it was told to wait.
      const foe = rec.kind === 'familiar' ? null : this.foeNear(a);
      if (foe && cheb(a, foe.x, foe.y) <= 1) this.fight(rec, a, foe);
      else if (foe) this.step(a, foe.x, foe.y);
      else if (rec.wait) {
        if (a.x !== rec.wait[0] || a.y !== rec.wait[1]) this.step(a, rec.wait[0], rec.wait[1]);
      } else if (cheb(a, g.px, g.py) > CATCH_UP) {
        const spot = this.freeNear(g.px, g.py);
        if (spot) this.s.fauna.shoved(a, spot[0], spot[1]);
      } else if (cheb(a, g.px, g.py) > 2) this.step(a, g.px, g.py);
    }
    this.regard(now);
  }

  /** The nearest one fighting the wanderer, near and in sight of the servant. */
  private foeNear(a: Animal): { x: number; y: number; r?: Resident; b?: Animal } | null {
    const g = this.g;
    let best: { x: number; y: number; r?: Resident; b?: Animal } | null = null, bd = FOE_NEAR + 1;
    for (const r of this.s.people.all()) {
      if (r.fight?.foe !== 'player' || r.plight || r.z !== g.z) continue;
      const d = cheb(a, r.x, r.y);
      if (d < bd && g.isVisible(r.x, r.y)) [best, bd] = [{ x: r.x, y: r.y, r }, d];
    }
    for (const b of this.s.fauna.all()) {
      if (!b.fight || b.servant || b.health?.dead) continue;
      const d = cheb(a, b.x, b.y);
      if (d < bd && g.isVisible(b.x, b.y)) [best, bd] = [{ x: b.x, y: b.y, b }, d];
    }
    return best;
  }

  /** One step toward a tile (the free one that brings it nearest). */
  private step(a: Animal, x: number, y: number): void {
    let best: [number, number] | null = null, bd = cheb(a, x, y);
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]]) {
      const nx = a.x + dx, ny = a.y + dy, d = cheb({ x: nx, y: ny }, x, y);
      if (d < bd && this.free(nx, ny, a)) [best, bd] = [[nx, ny], d];
    }
    if (!best) return;
    a.facing = best[0] > a.x ? 'e' : best[0] < a.x ? 'w' : best[1] < a.y ? 'n' : 's';
    this.s.fauna.shoved(a, best[0], best[1]);
  }

  /** A servant's blow at a foe beside it; the foe's back at it. */
  private fight(rec: ServantRec, a: Animal, foe: { r?: Resident; b?: Animal }): void {
    const g = this.g, now = g.time, rnd = () => g.dice.random();
    const blow = fightOf(a.s).blows[0];
    const seen = g.isVisible(a.x, a.y);
    const them = foe.r ? (foe.r.p.female ? 'her' : 'him') : 'it';
    const theirName = foe.r ? foe.r.p.given : `the ${foe.b!.s.name}`;
    if (blow && rnd() < HIT) {
      const sev = blow.sev * (0.6 + rnd() * 0.6);
      const h = foe.r ? healthOf(foe.r, now) : this.s.fauna.healthOf(foe.b!, now);
      h.hurt({ kind: blow.kind, sev, cause: rec.name, deep: blow.deep, now });
      if (seen) this.s.say(`${cap(rec.name)} strikes ${theirName}.`);
      if (h.dead) this.s.fights.defeated(foe.r ? { kind: 'person', r: foe.r } : { kind: 'beast', s: foe.b!.s });
      if (foe.r && h.dead) this.s.justice.personDied(foe.r, `${cap(theirName)} falls dead, struck down by ${rec.name}.`);
    }
    if (rnd() < STRUCK) {
      const h = this.s.fauna.healthOf(a, now);
      h.hurt({ kind: 'cut', sev: 2 + rnd() * 3, cause: theirName, now });
      if (seen) this.s.say(`${cap(theirName)} strikes back at ${rec.name}.`);
      void them;
    }
  }

  /** A risen servant seen in a settlement is regarded as necromancy is (once an hour). */
  private regard(now: number): void {
    if (now - this.regardAt < REGARD_S || !this.s.justice.settlement()) return;
    const g = this.g;
    const near = this.list.some((rec) => rec.kind === 'raised' && (() => {
      const a = this.onMap(rec);
      return !!a && cheb(a, g.px, g.py) <= 6;
    })());
    if (!near || !this.s.justice.seers(g.px, g.py, g.z).length) return;
    this.regardAt = now;
    this.s.magic.regard(RAISING);
  }

  /** A servant's time is up, or it is destroyed or released. */
  private end(rec: ServantRec, text: string): void {
    const a = this.animals.get(rec.id), g = this.g;
    // A golem falls back into its stuff where it stands (rubble, firewood), if there is room (Stage M10).
    if (a && rec.stuff && this.s.fauna.at(a.x, a.y) === a && g.map.objectAt(a.x, a.y, g.z) === 0) {
      const id = objectId(rec.stuff);
      if (id !== undefined) g.map.setObjectAt(a.x, a.y, g.z, id);
    }
    // A serpent becomes the wood it was again (Stage M15), where it lies.
    const there = a && this.s.fauna.at(a.x, a.y) === a ? a : null;
    if (rec.back) g.ground.put(there ? there.x : g.px, there ? there.y : g.py, [rec.back]);
    if (a && this.s.fauna.at(a.x, a.y) === a) this.s.fauna.remove(a, true);
    this.animals.delete(rec.id);
    this.list = this.list.filter((x) => x !== rec);
    this.s.say(text);
  }

  // ---- Commands ---------------------------------------------------------------------------------

  /** The servant on a tile, if any. */
  private at(x: number, y: number): ServantRec | null {
    const a = this.s.fauna.at(x, y);
    return a?.servant ? this.list.find((r) => r.id === a.servant) ?? null : null;
  }

  actions(x: number, y: number): TileAction[] {
    const rec = this.at(x, y);
    if (!rec) return this.errands(x, y);
    return [
      ...(rec.kind === 'familiar' ? [{ id: 'fam-watch', label: rec.watch ? `Tell ${rec.name} to stop keeping watch` : `Tell ${rec.name} to keep watch while you sleep` }] : []),
      rec.wait ? { id: 'serve-follow', label: `Tell ${rec.name} to follow you` } : { id: 'serve-wait', label: `Tell ${rec.name} to wait here` },
      { id: 'serve-release', label: `Release ${rec.name}` },
    ];
  }

  async act(id: string, x: number, y: number): Promise<void> {
    if (id === 'fam-scout' || id === 'fam-fetch') return void this.sendOn(id === 'fam-scout' ? 'scout' : 'fetch', x, y);
    const rec = this.at(x, y), g = this.g;
    if (!rec) return;
    if (id === 'fam-watch') {
      rec.watch = !rec.watch;
      this.s.say(rec.watch ? `${cap(rec.name)} settles where it can see all about: it will wake you if anything comes while you sleep.` : `${cap(rec.name)} leaves off its watch.`);
      return;
    }
    if (id === 'serve-wait') {
      rec.wait = [x, y, g.z];
      this.s.say(`${cap(rec.name)} stands where it is, waiting.`);
    } else if (id === 'serve-follow') {
      rec.wait = null;
      this.s.say(`${cap(rec.name)} comes after you.`);
    } else if (id === 'serve-release') this.end(rec, rec.kind === 'raised' ? `You let ${rec.name} go: it sinks down, dead again.` : rec.kind === 'golem' ? `You loose the binding: ${rec.name} falls apart.` : rec.kind === 'familiar' ? `You let ${rec.name} go: it looks at you a moment longer, and is gone.` : rec.kind === 'snake' ? `You let ${rec.name} go: it stiffens, and is wood again.` : rec.kind === 'called' ? `You let ${rec.name} go, and it is gone.` : `You let ${rec.name} go, and it lopes away.`);
  }

  // ---- A familiar's errands (Stage M17) ------------------------------------------------------------

  /** The familiar, if it is on the map and not away. */
  private familiarHere(): { rec: ServantRec; a: Animal } | null {
    const rec = this.list.find((r) => r.kind === 'familiar' && r.away === undefined);
    const a = rec ? this.onMap(rec) : null;
    return rec && a ? { rec, a } : null;
  }

  /** Whether a familiar keeps watch over the wanderer's sleep. */
  watching(): boolean {
    return this.list.some((r) => r.kind === 'familiar' && r.watch && r.away === undefined);
  }

  /** The errands a familiar may be sent on to a tile: to scout it, or to fetch a small thing lying there. */
  private errands(x: number, y: number): TileAction[] {
    const f = this.familiarHere(), g = this.g;
    if (!f || (x === g.px && y === g.py) || !g.map.loaded(x, y)) return [];
    const out: TileAction[] = [];
    if (cheb({ x, y }, g.px, g.py) >= 4) out.push({ id: 'fam-scout', label: `Send ${f.rec.name} to scout there` });
    const small = g.isVisible(x, y) ? g.ground.at(x, y).find((i) => defOf(i).weight * i.qty <= FETCH_KG) : undefined;
    if (small) out.push({ id: 'fam-fetch', label: `Send ${f.rec.name} to fetch the ${itemName(small)}` });
    return out;
  }

  /** Sends the familiar off on an errand: there and back, a couple of seconds a pace. */
  private sendOn(kind: 'scout' | 'fetch', x: number, y: number): void {
    const f = this.familiarHere(), g = this.g;
    if (!f) return;
    const it = kind === 'fetch' ? g.ground.at(x, y).find((i) => defOf(i).weight * i.qty <= FETCH_KG) : undefined;
    f.rec.errand = { kind, x, y, z: g.z, ...(it ? { uid: it.uid } : {}) };
    this.sendAway(f.rec, g.time + 20 + cheb({ x, y }, g.px, g.py) * ERRAND_S * 2);
    this.s.say(`${cap(f.rec.name)} ${kind === 'scout' ? 'goes off to see what is there' : 'goes to fetch it'}.`);
  }

  /** What a familiar back from an errand tells or brings. */
  private errandDone(rec: ServantRec, e: NonNullable<ServantRec['errand']>): string | null {
    const g = this.g;
    if (e.z !== g.z) return `${cap(rec.name)} comes back, but could not find its way.`;
    if (e.kind === 'fetch') {
      const it = e.uid ? g.ground.at(e.x, e.y).find((i) => i.uid === e.uid) : undefined;
      if (!it) return `${cap(rec.name)} comes back with nothing: what it went for was gone.`;
      const tree = g.ground.take(e.x, e.y, it.uid);
      const inv = this.s.player?.get(Inventory);
      if (!inv || inv.stow(tree[0], tree.slice(1))) g.ground.put(g.px, g.py, tree);
      g.refresh();
      return `${cap(rec.name)} comes back with the ${itemName(it)}.`;
    }
    const seen: string[] = [];
    for (const r of this.s.people.all()) if (r.z === g.z && cheb(r, e.x, e.y) <= SCOUT_R) seen.push(`${r.p.given}${r.fight?.foe === 'player' ? ' (who means you harm)' : ''}, ${r.p.trade}`);
    if (g.z === this.s.fauna.lv) for (const a of this.s.fauna.all()) if (!a.servant && !a.health?.dead && cheb(a, e.x, e.y) <= SCOUT_R) seen.push(`a ${a.s.name}`);
    const things = [...new Set([...Array(SCOUT_R * 2 + 1).keys()].flatMap((dy) => [...Array(SCOUT_R * 2 + 1).keys()].flatMap((dx) => g.ground.at(e.x + dx - SCOUT_R, e.y + dy - SCOUT_R).map((i) => itemName(i)))))];
    return `${cap(rec.name)} comes back from scouting, and you know what it saw: ${seen.length ? seen.slice(0, 6).join('; ') : 'no one about'}${seen.length > 6 ? `, and ${seen.length - 6} more` : ''}${things.length ? `; lying there, ${things.slice(0, 4).join(', ')}${things.length > 4 ? ' and more' : ''}` : ''}.`;
  }

  /** Words for the servants, for the cast window. */
  words(): string[] {
    const now = this.g.time;
    return this.list.map((r) => `${cap(r.name)}${r.wait ? ' (waiting)' : ''}${r.until < 0 ? '' : `, for ${Math.max(1, Math.round((r.until - now) / 60))} more minutes`}`);
  }

  // ---- Saving -----------------------------------------------------------------------------------

  export(): ServantRec[] {
    for (const rec of this.list) {
      const a = this.animals.get(rec.id);
      if (a?.health) rec.health = a.health.d;
    }
    return this.list.map((r) => ({ ...r }));
  }

  import(d: ServantRec[] | undefined): void {
    this.list = (d ?? []).map((r) => ({ ...r }));
    this.animals.clear();
    this.next = this.list.length + 1;
  }
}
