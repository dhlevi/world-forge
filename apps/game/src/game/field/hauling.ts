/**
 * Hauling (docs/design/crafting.md, Hauling; from play, 22 December 2026): a heavy thing on the ground
 * (a log, a block of stone, a carcass) taken hold of and moved without being lifted.
 *
 * - **Taking hold:** of a thing of 15 kg or more, underfoot or beside. What one can move goes by
 *   Strength, the body's weight and a little by Athletics; a rope carried, those who follow the
 *   wanderer and a mule beside (with a rope) add to it, and the ground helps or hinders. Up to half of
 *   it comes easily; past that a try of Strength gets it moving, or does not.
 * - **Pulling and pushing:** walk, and it is pulled along behind; walk into it, and it is pushed ahead
 *   (where there is room). It goes slowly, the more so the heavier, and it is hard work.
 * - **Letting go:** from the skill menu, or of itself: on coming to the site of a building being built
 *   (game/homestead.ts), on ground it bogs down in, or when the wanderer leaves it behind (a leap, a
 *   climb, a stair, the road).
 *
 * - **What stands on the map** (from play, 22 December 2026) is moved the same way: furniture, barrels and
 *   crates (with what they hold), and boulders, which roll. One that blocks the way is shoved ahead by
 *   walking at it, if there is open ground behind it; a thing is drawn through an open door, not left
 *   in it. What stands in a town or in another's house is theirs, and is let be.
 * - **Loading:** a thing too heavy to lift can be rolled onto a sledge or a handcart beside (game/economy/train.ts),
 *   with the same strength as gets it moving; and the load tipped out where it is wanted.
 *
 * Not saved: a game loaded, it lies where it was.
 */
import { GROUND_TILES, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { Body, Skills, Traits } from '../../actors/components/index';
import { Health } from '../../actors/health';
import { itemName, ownWeight, type Item } from '../../actors/items/item';
import { dragKg, FLATTENED, HAUL_MIN_KG, haulChance, haulSlow, HELPING, MOST, MOVABLE, MULE_KG, ROPE, slides } from '../../rules/hauling';
import { chebXY } from '../../util';
import { tileKey } from '../below/sites';
import { townAt } from '../camp';
import { BEASTS, type Beast } from '../economy/train';
import { storageAt } from '../ground';
import { stepBetween } from '../levels';
import type { TileAction } from './fieldcraft';
import { FieldWork } from './fieldwork';

/** A thing that can be hauled: one lying on the ground, or one that stands on the map. */
type Load = { it: Item } | { obj: string };

interface Hold {
  /** The item's id; or, for what stands on the map, its tile's name. */
  uid?: string;
  obj?: string;
  x: number;
  y: number;
  z: number | null;
  /** What is felt of its weight (kg). */
  kg: number;
  /** Where the wanderer last stood. */
  me: [number, number];
  /** Shoved ahead in the step now being taken: not to be drawn back by it. */
  shoved?: boolean;
}

export class Hauling extends FieldWork {
  static readonly IDS = new Set(['haul:take', 'haul:drop', 'haul:load', 'haul:tip']);
  private hold: Hold | null = null;

  private on(x: number, y: number, z: number | null): string {
    return OBJECT_TILES[this.g.map.objectAt(x, y, z)]?.name ?? 'none';
  }

  /** A load's name ("log", "chest"). */
  private name(o: Load): string {
    return 'it' in o ? itemName(o.it) : (OBJECT_TILES.find((t) => t.name === o.obj)?.look ?? o.obj).replace(/^(an?|the) /, '');
  }

  /** The thing of a hold, where it is, or undefined if it is no longer there. */
  private loadOf(h: Hold): Load | undefined {
    if (h.obj) return this.on(h.x, h.y, h.z) === h.obj ? { obj: h.obj } : undefined;
    const it = this.g.ground.at(h.x, h.y).find((i) => i.uid === h.uid);
    return it ? { it } : undefined;
  }

  /** What is held now (let go, if it is gone or was left behind). */
  held(): { name: string; it?: Item; x: number; y: number } | null {
    const h = this.hold, g = this.g;
    if (!h) return null;
    // (A step past an open door, it is drawn after: so three paces, not two.)
    const o = this.s.state.mode === 'local' && h.z === g.z && chebXY(h.x, h.y, g.px, g.py) <= 3 ? this.loadOf(h) : undefined;
    if (o) return { name: this.name(o), ...('it' in o ? { it: o.it } : {}), x: h.x, y: h.y };
    this.hold = null;
    return null;
  }

  private kgOf(it: Item, x: number, y: number): number {
    return ownWeight(it) + this.g.ground.inside(x, y, it.uid).reduce((n, i) => n + ownWeight(i), 0);
  }

  /** What would be hauled on a tile, if anything: what stands there, else the heaviest thing lying there. */
  private heavy(x: number, y: number): { load: Load; kg: number; why?: string | null } | null {
    const g = this.g, obj = this.on(x, y, g.z), m = MOVABLE[obj];
    if (m) {
      const held = storageAt(g.map, x, y) ? g.ground.all(x, y).reduce((n, i) => n + ownWeight(i), 0) : 0;
      return { load: { obj }, kg: (m.kg + held) * (m.roll ?? 1), why: this.whyFixed(obj, x, y) };
    }
    const all = g.ground.at(x, y).filter((i) => !i.loc && i.drying === undefined).map((it) => ({ it, kg: this.kgOf(it, x, y) }));
    const top = all.filter((o) => o.kg >= HAUL_MIN_KG).sort((a, b) => b.kg - a.kg)[0];
    return top ? { load: { it: top.it }, kg: top.kg, why: top.it.owner ? 'It is not yours.' : null } : null;
  }

  /** Why a thing standing on the map is not to be moved, or null. */
  private whyFixed(obj: string, x: number, y: number): string | null {
    const g = this.g, mine = !!this.s.homesteads.pieces.at(x, y);
    if (mine) return null;
    const roof = this.s.households.roofAt(x, y, g.z);
    if (roof && this.s.households.members(roof.id).length) return 'It is not yours.';
    if (obj !== 'boulder' && (g.z === null || g.z >= g.map.level(x, y)) && townAt(g, x, y)) return 'It is not yours.';
    if (obj === 'chest' && this.s.locks.shut(x, y, g.z)) return 'It is locked, and fast to the floor: open it first.';
    // A long table, a bed of two tiles: more than one piece.
    if (/^(bed|table|trestle|bookcase|sideboard|workbench|pew)$/.test(obj) && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => this.on(x + dx, y + dy, g.z) === obj)) return 'It is all of a piece with what stands beside it: too big to shift.';
    return null;
  }

  /** What the wanderer can move over the ground of a tile (kg), with what helps them. */
  can(x: number, y: number): { kg: number; by: string[] } {
    const a = this.s.player, g = this.g, by: string[] = [];
    const body = a?.get(Body)?.d.weightKg ?? 70, own = dragKg(body, a?.get(Traits)?.get('strength') ?? 10, a?.get(Skills)?.effective('athletics') ?? 0);
    const rope = this.count('rope') > 0;
    let kg = own * (rope ? ROPE : 1);
    if (rope) by.push('a rope');
    const hands = [...this.s.people.all()].filter((r) => r.present && r.z === g.z && (r.kept === 'follow' || this.s.hands.has(r.p.id)) && !r.fight && !r.plight && chebXY(r.x, r.y, g.px, g.py) <= 4).length;
    if (hands) {
      kg += own * HELPING * hands;
      by.push(hands > 1 ? `${hands} helping` : 'one helping');
    }
    if (rope && this.s.train.beside().some((b) => b.kind === 'mule')) {
      kg += MULE_KG;
      by.push('the mule');
    }
    const snow = g.z === null && !this.s.indoors() ? this.s.skyNow.snowCm : 0;
    return { kg: kg * slides(GROUND_TILES[g.map.groundAt(x, y, g.z)]?.name ?? '', snow), by };
  }

  /** How much slower the wanderer walks for what they haul (game/session-wiring.ts, loadSlow). */
  slow(): number {
    const h = this.held();
    return h && this.hold ? haulSlow(this.hold.kg / this.can(this.g.px, this.g.py).kg) : 1;
  }

  /** Whether a thing can be moved onto a tile from another: open ground, nothing on it (for what stands), no one there, and no cliff between. */
  private free(o: Load, x: number, y: number, fx: number, fy: number, z: number | null): boolean {
    const g = this.g;
    if (!g.map.passableAt(x, y, z) || GROUND_TILES[g.map.groundAt(x, y, z)]?.water === 'deep') return false;
    if (z === null && stepBetween(g.map.level(fx, fy), g.map.level(x, y)) === 'cliff') return false;
    return 'it' in o || (FLATTENED.has(this.on(x, y, z)) && !g.personAt(x, y, z) && !this.s.fauna.at(x, y) && !this.s.train.shown().some((b) => b.x === x && b.y === y));
  }

  /** Moves a held thing to a tile, with what is in it. */
  private shift(h: Hold, x: number, y: number): void {
    const g = this.g;
    if (h.obj) {
      const id = g.map.objectAt(h.x, h.y, h.z);
      // What a chest or a barrel holds, and what lies on a table, goes with it.
      const on = OBJECT_TILES[id]?.pass ? [] : [...g.ground.at(h.x, h.y)].filter((i) => !i.loc);
      const trees = on.map((i) => g.ground.take(h.x, h.y, i.uid));
      g.map.setObjectAt(h.x, h.y, h.z, 0);
      g.map.setObjectAt(x, y, h.z, id);
      for (const t of trees) g.ground.put(x, y, t);
      if (h.obj === 'chest') this.s.sites.opened.add(tileKey(x, y, h.z));
      if (h.z === null) {
        this.s.homesteads.pieces.moved(h.x, h.y, x, y);
        this.s.homeWorks.moved(h.x, h.y, x, y);
      }
    } else g.ground.put(x, y, g.ground.take(h.x, h.y, h.uid!));
    [h.x, h.y] = [x, y];
    g.ground.version++;
  }

  /** The tile ahead of one, or past an open door there (nothing is left standing in a doorway). */
  private ahead(o: Load, x: number, y: number, dx: number, dy: number, z: number | null): [number, number] | null {
    const door = 'obj' in o && /^(door|gate)_open$/.test(this.on(x + dx, y + dy, z)), to: [number, number] = door ? [x + 2 * dx, y + 2 * dy] : [x + dx, y + dy];
    return this.free(o, to[0], to[1], x, y, z) ? to : null;
  }

  // ---- The skill menu ---------------------------------------------------------------------------

  /** The sledges and carts beside, to be loaded or tipped out. */
  private beds(): Beast[] {
    return this.s.train.beside().filter((b) => b.kind !== 'mule');
  }

  actions(x: number, y: number): TileAction[] {
    const g = this.g, h = this.held(), out: TileAction[] = [];
    if (this.s.state.mode !== 'local') return out;
    const beds = this.beds();
    for (const b of beds) {
      if (b.store.at(0, 0).length && g.map.passableAt(x, y, g.z) && chebXY(x, y, g.px, g.py) <= 1) out.push({ id: 'haul:tip', label: `Unload the ${BEASTS[b.kind].name} here (${Math.round(this.s.train.load(b).kg)} kg)` });
      if (out.length) break;
    }
    if (h) {
      if (h.it && beds.length) out.push(...this.loadAction(h.it, h.x, h.y, beds));
      if ((h.x === x && h.y === y) || (x === g.px && y === g.py)) out.push({ id: 'haul:drop', label: `Let go of the ${h.name}` });
      return out;
    }
    const o = this.heavy(x, y);
    if (!o) return out;
    const can = this.can(x, y), p = haulChance(o.kg / can.kg);
    out.push({
      id: 'haul:take', label: `Take hold of the ${this.name(o.load)}, to drag or push it (${'obj' in o.load && MOVABLE[o.load.obj].roll ? 'it rolls' : `${Math.round(o.kg)} kg`}; Strength${can.by.length ? `, with ${can.by.join(' and ')}` : ''}: ${p} in 100)`,
      why: o.why || (p ? null : `It is too heavy to shift: ${can.by.includes('a rope') ? '' : 'a rope, '}more hands, or a mule and a rope, might do it.`),
    });
    if ('it' in o.load && beds.length && !o.why) out.push(...this.loadAction(o.load.it, x, y, beds));
    return out;
  }

  private loadAction(it: Item, x: number, y: number, beds: Beast[]): TileAction[] {
    const g = this.g, tree = g.ground.inside(x, y, it.uid), room = beds.find((b) => !this.s.train.whyNot(b, it, tree)), b = room ?? beds[0];
    const p = haulChance(this.kgOf(it, x, y) / this.can(x, y).kg);
    return [{ id: 'haul:load', label: `Roll the ${itemName(it)} onto the ${BEASTS[b.kind].name}`, why: room ? (p ? null : 'It is too heavy for you to shift.') : this.s.train.whyNot(b, it, tree) }];
  }

  async act(id: string, x: number, y: number): Promise<void> {
    const g = this.g, act = this.actions(x, y).find((t) => t.id === id);
    if (!act) return;
    if (act.why) return this.s.say(act.why);
    if (id === 'haul:drop') return this.drop(`You let go of the ${this.held()!.name}.`);
    if (id === 'haul:tip') return this.tip(x, y);
    const h = this.held(), o = id === 'haul:load' && h?.it ? { load: { it: h.it } as Load, kg: this.kgOf(h.it, h.x, h.y) } : this.heavy(x, y)!;
    const name = this.name(o.load), ratio = o.kg / this.can(x, y).kg, p = haulChance(ratio);
    g.time += 20;
    g.activity = 'work';
    // (One already moving needs no try to get it going.)
    const roll = h ? 0 : g.dice.random() * 100;
    if (roll >= p) {
      g.time += 60;
      // Strained at it badly.
      if (roll >= 97 && ratio > 0.8) {
        this.s.player?.get(Health)?.hurt({ kind: 'bruise', sev: 2, part: 'torso', cause: 'a strained back', now: g.time });
        return this.s.say(`You heave at the ${name}, and something in your back gives. It has not moved.`);
      }
      return this.s.say(`You heave at the ${name}, but cannot get it moving. You could try again.`);
    }
    if (id === 'haul:load' && 'it' in o.load) {
      const [ix, iy] = h ? [h.x, h.y] : [x, y], it = o.load.it, tree = g.ground.inside(ix, iy, it.uid);
      const b = this.beds().find((q) => !this.s.train.whyNot(q, it, tree));
      if (!b) return;
      const [top, ...rest] = g.ground.take(ix, iy, it.uid);
      this.s.train.put(b, top, rest);
      this.hold = null;
      g.time += 100;
      g.refresh();
      const l = this.s.train.load(b);
      return this.s.say(`You roll the ${name} onto the ${BEASTS[b.kind].name} (${Math.round(l.kg)} of ${BEASTS[b.kind].kg} kg).`);
    }
    this.hold = { ...('it' in o.load ? { uid: o.load.it.uid } : { obj: o.load.obj }), x, y, z: g.z, kg: o.kg, me: [g.px, g.py] };
    this.s.say(`You ${ratio > 0.5 ? 'heave, and get the' : 'take hold of the'} ${name}${ratio > 0.5 ? ' moving' : ''}. Walk, and it comes behind you; walk into it, and it is pushed ahead.`);
  }

  /** Tips out the load of a sledge or a cart beside, onto a tile. */
  private tip(x: number, y: number): void {
    const g = this.g, b = this.beds().find((q) => q.store.at(0, 0).length);
    if (!b) return;
    const l = this.s.train.load(b);
    for (const it of [...b.store.at(0, 0)].filter((i) => !i.loc)) g.ground.put(x, y, b.store.take(0, 0, it.uid));
    g.time += 60 + Math.round(l.kg / 2);
    g.ground.version++;
    g.refresh();
    const site = this.siteAt(x, y);
    this.s.say(`You unload the ${BEASTS[b.kind].name}${site ? ` at the site of the ${site}` : ''}.`);
  }

  private drop(said: string | null): void {
    this.hold = null;
    if (said) this.s.say(said);
  }

  // ---- As the wanderer walks --------------------------------------------------------------------

  /**
   * The wanderer walks at what they hold, and it bars the way (game/game.ts, move): it is shoved ahead,
   * and the step taken after it. The words, if it cannot go.
   */
  shove(nx: number, ny: number): string | null {
    const h = this.hold, g = this.g;
    if (!h?.obj || h.x !== nx || h.y !== ny || h.z !== g.z || g.map.passableAt(nx, ny, g.z)) return null;
    const o = this.loadOf(h);
    if (!o) return null;
    const to = this.ahead(o, nx, ny, nx - g.px, ny - g.py, g.z);
    if (!to) return `The ${this.name(o)} will go no farther that way.`;
    if (h.kg / this.can(to[0], to[1]).kg > MOST) return `The ${this.name(o)} bogs down, and will not go that way.`;
    this.shift(h, to[0], to[1]);
    h.shoved = true;
    return null;
  }

  /** The wanderer has stepped (game/game.ts, onStep): what they hold comes after them, or goes ahead. */
  stepped(x: number, y: number, z: number | null): void {
    const h = this.hold, g = this.g;
    if (!h) return;
    const [fx, fy] = h.me, o = h.z === z ? this.loadOf(h) : undefined;
    // Gone, or the wanderer has gone where it cannot be drawn after them.
    if (!o || chebXY(fx, fy, x, y) > 1) return this.drop(o ? `You leave the ${this.name(o)} behind.` : null);
    h.me = [x, y];
    g.activity = 'work';
    const shoved = h.shoved;
    h.shoved = false;
    if (shoved) return;
    let to: [number, number] | null = null;
    if (h.x === x && h.y === y) {
      // Walked into: pushed ahead, where there is room (else stepped over, to be pulled).
      to = this.ahead(o, x, y, x - fx, y - fy, z);
    } else if (chebXY(h.x, h.y, x, y) > 1) {
      if (this.free(o, fx, fy, h.x, h.y, z)) to = [fx, fy];
      // Something in the way (an open door, a bush): drawn past it at the next step, or caught.
      else if (chebXY(h.x, h.y, x, y) > 2) return this.drop(`The ${this.name(o)} catches on what is in the way, and you lose your hold of it.`);
    }
    if (!to) return;
    // Ground it bogs down in.
    if (h.kg / this.can(to[0], to[1]).kg > MOST) return this.drop(`The ${this.name(o)} bogs down, and will not come any farther.`);
    const was = this.siteAt(h.x, h.y);
    this.shift(h, to[0], to[1]);
    const site = h.obj ? null : this.siteAt(h.x, h.y);
    if (site && site !== was) this.drop(`You bring the ${this.name(o)} to the site of the ${site}, and let it lie.`);
  }

  /** The building being built whose site a tile is at (its ground, or the ring about it), if any. */
  private siteAt(x: number, y: number): string | null {
    return this.g.z === null ? this.s.homesteads.siteName(x, y) : null;
  }
}
