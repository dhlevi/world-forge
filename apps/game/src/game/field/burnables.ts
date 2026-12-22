/**
 * What is put on a fire burns (from play, 22 December 2026): things lying on a burning fire's tile
 * (thrown there, or laid on from the pack) are taken by it, wood adding to the hours it will last,
 * cloth and straw a little, and what will not burn (metal, stone, clay, glass) left in the ashes.
 * Wood already lying where a fire is made is what it is made of. For the camp's fire (game/camp.ts), the
 * hearths of the wanderer's own houses (game/home-pieces.ts), and other fires on the map, which burn
 * things but are not the wanderer's to feed.
 *
 * A kilogram of wood burns an hour in a camp fire (`BURN_KG_H`). No fire is built higher than FIRE_MOST_H:
 * wood past that lies at its edge until there is room.
 */
import { OBJECT_TILES } from '@worldforge/core/local/tiles';
import { defOf, itemName, ownWeight, type Item } from '../../actors/items/item';
import { STUFF } from '../../actors/items/stuff';
import { BURN_KG_H, type CampData } from '../camp';
import type { PlaySession } from '../session';

/** The most hours a camp fire is built up to by what is thrown on it. */
export const FIRE_MOST_H = 12;
/** What burns as wood does, and how well by weight. */
const WOOD: Record<string, number> = {
  firewood: 1, stick: 1, stake: 1, pole: 1, log: 1, bark: 0.8, lumber: 1, wood_block: 1, plank: 1, billet: 1, charcoal: 2, coal: 2, staff: 1, bow_stave: 1,
  short_bow: 1, hunting_bow: 1, long_bow: 1, wicker_shield: 1, basket: 1, begging_bowl: 1, wooden_spade: 1, wooden_hoe: 1, spindle: 1, peg_leg: 1, torch: 1,
  raft: 1, punt: 1, sledge: 1, fishing_rod: 1, sea_chest: 1, box: 1, churn: 1, bucket: 1, lute: 1,
};
/** What burns fast and gives little: cloth, hide, straw, paper, tallow. */
const LIGHT = new Set([
  'cloth', 'wool', 'raw_wool', 'yarn', 'thread', 'cord', 'rope', 'flax', 'raw_cotton', 'plant_fibre', 'nettle_stalks', 'reeds', 'straw', 'hay', 'feathers', 'leather', 'fur', 'hide',
  'tanning_leather', 'tanning_fur', 'sinew', 'bowstring', 'fat', 'beeswax', 'candle', 'blanket', 'fur_blanket', 'tent', 'net', 'bandages', 'herbs', 'ingredient', 'dried_ingredient', 'incense',
  'pouch', 'satchel', 'herb_satchel', 'bag', 'sack', 'pack_small', 'pack', 'pack_large', 'quiver', 'padded_coat', 'leather_jerkin', 'skep', 'arrows', 'ledger', 'prayer_beads',
]);
const LIGHT_SHARE = 0.4, FOOD_SHARE = 0.15;
/** Objects of the map that are a fire burning in the open. */
const FIRES = new Set(['campfire', 'hearth']);

/** What one of a thing gives a fire (kg of wood's worth), and whether it is wood; null: it does not burn. */
export function fuelOf(it: Item): { kg: number; wood: boolean } | null {
  const d = defOf(it), each = ownWeight(it) / Math.max(1, it.qty), stuff = it.stuff ? STUFF[it.stuff]?.kind : undefined;
  if (stuff && stuff !== 'wood') return null;
  if (WOOD[it.def]) return { kg: each * WOOD[it.def], wood: true };
  if (stuff === 'wood' && !d.melee) return { kg: each, wood: true };
  if (d.kind === 'food') return { kg: each * FOOD_SHARE, wood: false };
  if (LIGHT.has(it.def) || d.kind === 'clothing' || d.kind === 'book') return { kg: each * LIGHT_SHARE, wood: false };
  return null;
}

/** A thing a fire may have: not one's work, another's, or hung to dry. */
const free = (it: Item): boolean => !it.quest && !it.owner && it.drying === undefined;

export class Burnables {
  /** What the ground and the fires were when last looked at. */
  private seen = '';
  private at = 0;

  constructor(private readonly s: PlaySession) {}

  private get g() {
    return this.s.game;
  }

  private camp(x: number, y: number): CampData | undefined {
    return this.g.camps.list.find((c) => c.x === x && c.y === y && (c.z ?? null) === this.g.z);
  }

  /** Whether a fire burns openly at a tile of the wanderer's level (a banked one is under its ash; an oven's is shut in). */
  fireAt(x: number, y: number): boolean {
    const g = this.g;
    return g.map.loaded(x, y) && FIRES.has(OBJECT_TILES[g.map.objectAt(x, y, g.z)]?.name ?? '') && !this.s.homeWorks.at(x, y);
  }

  /** The wood lying loose at a tile (kg of fuel). */
  woodAt(x: number, y: number): number {
    return this.g.ground.at(x, y).reduce((n, it) => n + (free(it) && fuelOf(it)?.wood ? fuelOf(it)!.kg * it.qty : 0), 0);
  }

  /** Takes wood lying at a tile for a fire being made there, about so many kg of it (whole pieces). What it came to. */
  takeWood(x: number, y: number, kg: number): number {
    const g = this.g;
    let got = 0;
    for (const it of [...g.ground.at(x, y)]) {
      const f = free(it) ? fuelOf(it) : null;
      if (got >= kg || !f?.wood || g.ground.inside(x, y, it.uid).length) continue;
      const n = Math.min(it.qty, Math.max(1, Math.ceil((kg - got) / Math.max(0.01, f.kg))));
      got += f.kg * n;
      this.spend(x, y, it, n);
    }
    return got;
  }

  private spend(x: number, y: number, it: Item, n: number): void {
    if (n < it.qty) it.qty -= n;
    else {
      // What it held falls out of it.
      const kids = this.g.ground.inside(x, y, it.uid).filter((c) => (c.loc?.at === 'in' || c.loc?.at === 'strap') && c.loc.parent === it.uid);
      const trees = kids.map((c) => [c, ...this.g.ground.inside(x, y, c.uid)]);
      this.g.ground.take(x, y, it.uid);
      for (const t of trees) this.g.ground.put(x, y, t);
    }
    this.g.ground.version++;
  }

  /** The fires take what lies on them: looked at when something is put down, and every few minutes as they burn down. */
  tick(now: number): void {
    const g = this.g;
    if (this.s.state.mode !== 'local') return;
    const lit = g.camps.list.filter((c) => c.fire.lit && !c.fire.banked).map((c) => c.id).join(), as = () => `${g.ground.version}|${lit}|${g.z}`;
    if (as() === this.seen && now - this.at < 300 && now >= this.at) return;
    this.at = now;
    for (const [x, y] of [...g.ground.tiles(g.z)]) if (this.fireAt(x, y)) this.burn(x, y);
    this.seen = as();
  }

  private burn(x: number, y: number): void {
    const g = this.g, camp = this.camp(x, y), own = this.s.homesteads.pieces.fireAt(x, y);
    const room = (): number => (camp ? FIRE_MOST_H - camp.fire.fuelH : own ? own.room() : Infinity);
    const taken = new Map<string, number>();
    // (A sack burnt spills what it held, which is then taken in its turn.)
    for (let pass = 0, any = true; any && pass < 6; pass++) {
      any = false;
      for (const it of [...g.ground.at(x, y)]) {
        const f = free(it) ? fuelOf(it) : null;
        if (!f || (f.wood && room() <= 0)) continue;
        const each = Math.max(0.001, f.kg / BURN_KG_H);
        const n = f.wood && room() !== Infinity ? Math.min(it.qty, Math.ceil(room() / each)) : it.qty;
        if (camp) camp.fire.fuelH += each * n;
        else own?.add(f.kg * n);
        const name = itemName({ ...it, qty: n });
        taken.set(name, (taken.get(name) ?? 0) + 1);
        this.spend(x, y, it, n);
        any = true;
      }
    }
    if (!taken.size) return;
    const names = [...taken.keys()], said = names.length > 3 ? `${names.slice(0, 2).join(', ')} and other things` : names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
    if (g.isVisible(x, y)) g.say(`The fire takes the ${said}.${camp ? ` It will burn some ${Math.max(1, Math.round(g.camps.hoursLeft(camp)))} hours.` : ''}`);
    g.refresh();
  }
}
