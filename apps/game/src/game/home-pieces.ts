/**
 * What stands in the wanderer's own houses (docs/design/homestead.md, H3): furniture made where it
 * is wanted, benches of one's own, and the hearth.
 *
 * - **Making a piece:** at a bare tile of a built house's floor (the doorway and the tile within it
 *   kept clear), of materials carried, lying in the house or close by. Hours of work with one of its
 *   tools, and a check: a poor one takes half as long again, a fumble spoils a part of the materials.
 * - **Use:** a bed is slept in, a chest and a shelf hold things, and the wanderer's own workbench or
 *   mason's banker is a bench for the recipes beside it (with one's own tools: rules/crafting.ts).
 *   A piece can be broken up again, for half of what went into it.
 * - **The hearth:** laid with firewood carried, lit with a flint, it burns down by the hour. Lit, it
 *   warms the whole house, cooks, and dries; cold, the house is no milder than its walls keep it.
 *
 * Proposed numbers, to tune in play (rules/homestead.ts).
 */
import { ARMFUL_KG } from './camp';
import { OBJECT_TILES, objectId } from '@worldforge/core/local/tiles';
import { check } from '../actors/checks';
import { Inventory } from '../actors/items/inventory';
import { itemDef } from '../actors/items/defs';
import { makeItem, type Item } from '../actors/items/item';
import { altsOf, BUILDINGS, FUEL, HEARTH_C, HEARTH_H, HEARTH_MOST, HEARTH_SHARE, HOUSE_C, PIECES, type PieceKind } from '../rules/homestead';
import { cap, chebXY } from '../util';
import type { TileAction } from './field/fieldcraft';
import type { BuildPlan, Homesteads } from './homestead';
import { an, materialName, needWords, skillWord, toolWords } from './homestead-words';
import type { PlaySession } from './session';

/** A piece standing in a house: its kind and tile; a hearth's fire: the hours left in it, and when that was reckoned. */
export interface Piece {
  kind: string;
  x: number;
  y: number;
  fire?: { h: number; at: number };
}

const isHearth = (p: Piece): boolean => PIECES[p.kind]?.object === 'fire_out';

export class HomePieces {
  list: Piece[] = [];

  constructor(private readonly s: PlaySession, private readonly homes: Homesteads) {}

  private get g() {
    return this.s.game;
  }

  private obj(x: number, y: number): string {
    return OBJECT_TILES[this.g.map.objectAt(x, y, null)]?.name ?? 'none';
  }

  at(x: number, y: number): Piece | undefined {
    return this.g.z === null ? this.list.find((p) => p.x === x && p.y === y) : undefined;
  }

  /** A piece's name at a tile, for the look of it (game/session-wiring.ts); null if there is none, or it is plainly what it is. */
  words(x: number, y: number): string | null {
    const p = this.at(x, y), k = p && PIECES[p.kind];
    return k?.bench ? `your ${k.name}` : null;
  }

  /** A piece hauled to another tile (game/field/hauling.ts). */
  moved(x: number, y: number, tx: number, ty: number): void {
    const p = this.at(x, y);
    if (p) [p.x, p.y] = [tx, ty];
  }

  // ---- Making ---------------------------------------------------------------------------------

  /** Everything at hand for a piece: carried, lying in the house, or beside the wanderer or the tile. */
  private atHand(h: BuildPlan, x: number, y: number): { it: Item; take: (n: number) => void }[] {
    const g = this.g, inv = this.s.player?.get(Inventory), k = BUILDINGS[h.kind], out: { it: Item; take: (n: number) => void }[] = [];
    for (const it of inv?.d.items ?? []) if (!it.quest) out.push({ it, take: (n) => void (n >= it.qty ? inv!.drop(it.uid) : (it.qty -= n)) });
    const seen = new Set<string>();
    const look = (tx: number, ty: number) => {
      const key = `${tx},${ty}`;
      if (seen.has(key)) return;
      seen.add(key);
      for (const it of g.ground.at(tx, ty)) if (!it.owner && !it.quest && it.drying === undefined) out.push({ it, take: (n) => void (n >= it.qty ? g.ground.take(tx, ty, it.uid) : (it.qty -= n)) });
    };
    for (let ty = h.y0; ty < h.y0 + k.h; ty++) for (let tx = h.x0; tx < h.x0 + k.w; tx++) look(tx, ty);
    for (const [cx, cy] of [[g.px, g.py], [x, y]]) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) look(cx + dx, cy + dy);
    return out;
  }

  /** What is short of a piece's materials, in words, or null. */
  private short(k: PieceKind, h: BuildPlan, x: number, y: number): string | null {
    const have = this.atHand(h, x, y);
    const lack = Object.entries(k.needs).filter(([key, n]) => have.reduce((t, o) => t + (altsOf(key).includes(o.it.def) ? o.it.qty : 0), 0) < n);
    return lack.length ? `It wants ${needWords(k.needs)}: you are short of ${lack.map(([key]) => materialName(key, 2)).join(' and ')}.` : null;
  }

  /** The tool for a piece, by how slow it is; 'bare' for the hands; null if there is none. */
  private tool(k: PieceKind): number | null {
    const have = new Set((this.s.player?.get(Inventory)?.d.items ?? []).map((i) => i.def));
    return k.tools.find(([id]) => have.has(id))?.[1] ?? k.bare ?? null;
  }

  /** Whether a tile is bare floor of a built house, and why not. */
  private whyNotHere(k: PieceKind, x: number, y: number): string | null {
    const g = this.g, h = this.homes.houseAt(x, y);
    if (!h) return 'Only on the floor of a house you have built.';
    if (this.obj(x, y) !== 'none') return 'Something stands there already.';
    const solid = !OBJECT_TILES[objectId(k.object)!]?.pass || k.object === 'fire_out';
    if (solid && chebXY(x, y, h.door[0], h.door[1]) <= 1 && (x === h.door[0] || y === h.door[1])) return 'It would block the doorway.';
    if (k.room === 'door' && ![[1, 0], [0, 1]].some(([dx, dy]) => /^wall_/.test(this.obj(x + dx, y + dy)) && /^wall_/.test(this.obj(x - dx, y - dy)))) return 'A door goes between two lengths of wall: build those first.';
    if (g.ground.at(x, y).length && k.object !== 'chest' && k.object !== 'shelf') return 'There are things lying there: clear them away first.';
    return null;
  }

  whyNot(kind: string, x: number, y: number): string | null {
    const k = PIECES[kind], h = this.homes.houseAt(x, y);
    if (!k) return 'No such thing.';
    const here = this.whyNotHere(k, x, y);
    if (here || !h) return here;
    return (this.tool(k) === null ? `You need ${toolWords(k.tools)}.` : null) ?? this.short(k, h, x, y);
  }

  async make(kind: string, x: number, y: number): Promise<string> {
    const why = this.whyNot(kind, x, y);
    if (why) return why;
    const g = this.g, a = this.s.player!, k = PIECES[kind], h = this.homes.houseAt(x, y)!;
    // A carpenter's bench of one's own, or a banker, beside: quicker and easier.
    const bench = k.skill === 'carpentry' ? 'carpenter' : 'mason', helped = this.benchesBeside().includes(bench);
    const r = await this.s.field.work(Math.round(k.hours * 3600 * this.tool(k)! * (helped ? 0.75 : 1)), `Making a ${k.name}`, { key: `piece:${kind}:${x},${y}` });
    if (!r.done) return '';
    const late = this.whyNot(kind, x, y);
    if (late) return late;
    const c = check(a, k.skill, { difficulty: k.dc, now: g.time, mods: helped ? [{ why: 'at your own bench', value: 10 }] : [] });
    if (c.grade === 'fumble') {
      const [key] = Object.keys(k.needs);
      this.spend(h, x, y, { [key]: Math.max(1, Math.floor(k.needs[key] / 3)) });
      a.changed();
      return `The ${k.name} comes apart in your hands, and some of the ${materialName(key, 2)} are spoilt.`;
    }
    this.spend(h, x, y, k.needs);
    if (c.grade === 'fail') g.time += Math.round(k.hours * 1800);
    // One standing where a solid piece goes steps off it.
    if (g.px === x && g.py === y && !OBJECT_TILES[objectId(k.object)!]?.pass) this.homes.stepInside(h, x, y);
    g.map.setObject(x, y, objectId(k.object)!);
    this.list.push({ kind, x, y });
    a.changed();
    g.ground.version++;
    g.refresh();
    return `You make ${an(k.name)}${c.grade === 'fine' ? ', and a handsome one' : c.grade === 'fail' ? ', though half of it had to be done twice' : ''}.${isHearth({ kind, x, y }) ? ' Lay firewood on it, and light it with a flint.' : ''}`;
  }

  private spend(h: BuildPlan, x: number, y: number, needs: Record<string, number>): void {
    for (const [key, n] of Object.entries(needs)) {
      let want = n;
      for (const o of this.atHand(h, x, y)) {
        if (want <= 0) break;
        if (!altsOf(key).includes(o.it.def)) continue;
        const take = Math.min(want, o.it.qty);
        want -= take;
        o.take(take);
      }
    }
    this.g.ground.version++;
  }

  /** Breaks a piece up, for half of what went into it. */
  breakUp(p: Piece): string {
    const g = this.g, k = PIECES[p.kind];
    this.list = this.list.filter((o) => o !== p);
    g.map.setObject(p.x, p.y, 0);
    const back = Object.entries(k.needs).map(([key, n]) => ({ def: altsOf(key)[0], n: Math.floor(n / 2) })).filter((o) => o.n > 0);
    for (const { def, n } of back) for (let left = n, stack = itemDef(def).stack ?? 1; left > 0; left -= stack) g.ground.put(p.x, p.y, [makeItem(def, { qty: Math.min(stack, left) })]);
    g.time += 15 * 60;
    g.refresh();
    return `You break up the ${k.name}${back.length ? `, and save ${back.map((o) => `${o.n} ${materialName(o.def, o.n)}`).join(' and ')}` : ''}.`;
  }

  /** The benches of the wanderer's own within reach (rules/crafting.ts, Stock.own). */
  benchesBeside(): string[] {
    const g = this.g;
    if (g.z !== null) return [];
    return this.list.filter((p) => PIECES[p.kind]?.bench && chebXY(p.x, p.y, g.px, g.py) <= 1 && this.obj(p.x, p.y) === PIECES[p.kind].object).map((p) => PIECES[p.kind].bench!);
  }

  // ---- The hearth -------------------------------------------------------------------------------

  /** Hours left in a hearth's fire. */
  private left(p: Piece): number {
    return p.fire ? Math.max(0, p.fire.h - (this.g.time - p.fire.at) / 3600) : 0;
  }

  /** A lit hearth of the wanderer's own at a tile, for what is thrown on it (game/field/burnables.ts): the hours it has room for, and wood added (kg). */
  fireAt(x: number, y: number): { room(): number; add(kg: number): void } | null {
    const p = this.g.z === null ? this.at(x, y) : undefined;
    if (!p || this.left(p) <= 0) return null;
    return {
      room: () => HEARTH_H * HEARTH_MOST - this.left(p),
      add: (kg) => {
        p.fire = { h: Math.min(HEARTH_H * HEARTH_MOST, this.left(p) + (kg / ARMFUL_KG) * HEARTH_H), at: this.g.time };
      },
    };
  }

  /** What there is to burn: firewood, or with none of it, blocks of wood. */
  private fuel(): Item | undefined {
    const items = this.s.player?.get(Inventory)?.d.items ?? [];
    return Object.keys(FUEL).map((id) => items.find((i) => i.def === id)).find(Boolean);
  }

  private feed(p: Piece): string {
    const inv = this.s.player?.get(Inventory), lit = this.left(p) > 0;
    const kind = this.fuel()?.def;
    let h = this.left(p), n = 0;
    while (h + 0.01 < HEARTH_H * HEARTH_MOST) {
      // (One kind at a time: wood kept for carving is not thrown on after the firewood.)
      const f = this.fuel();
      if (!f || !inv || n >= HEARTH_MOST || f.def !== kind) break;
      h += HEARTH_H * FUEL[f.def];
      if (f.qty > 1) f.qty--;
      else inv.drop(f.uid);
      n++;
    }
    if (!n) return lit ? 'The fire is as high as it should go.' : 'You have nothing to burn.';
    p.fire = { h, at: this.g.time };
    this.show(p);
    this.g.time += 60;
    this.s.player?.changed();
    return lit ? `You build up the fire: it will burn some ${Math.round(h)} hours.` : `You lay the hearth and strike a light, and the fire takes. It will burn some ${Math.round(h)} hours.`;
  }

  private show(p: Piece): void {
    const want = objectId(this.left(p) > 0 ? 'hearth' : 'fire_out')!;
    if (this.g.map.objectAt(p.x, p.y, null) !== want) this.g.map.setObjectAt(p.x, p.y, null, want);
  }

  /** The air in a house of the wanderer's own, where they stand (°C); null if they are in none. */
  airC(outC: number): number | null {
    const g = this.g, h = g.z === null ? this.homes.houseAt(g.px, g.py) : undefined;
    if (!h) return null;
    const k = BUILDINGS[h.kind], base = outC + (HOUSE_C - outC) * k.keeps;
    const lit = this.list.some((p) => this.left(p) > 0 && this.homes.houseAt(p.x, p.y) === h);
    return lit && base < HEARTH_C ? base + (HEARTH_C - base) * HEARTH_SHARE : base;
  }

  // ---- The skill menu ---------------------------------------------------------------------------

  actions(x: number, y: number): TileAction[] {
    const out: TileAction[] = [], p = this.at(x, y);
    if (p) {
      const k = PIECES[p.kind];
      if (isHearth(p)) {
        const h = this.left(p), inv = this.s.player?.get(Inventory);
        const why = !this.fuel() ? 'You have no firewood.' : null;
        if (h > 0) {
          out.push({ id: 'home:feed', label: `Build up the fire (about ${Math.max(1, Math.round(h))} hour${Math.round(h) > 1 ? 's' : ''} left in it)`, why: why ?? (h >= HEARTH_H * HEARTH_MOST - 0.5 ? 'It is as high as it should go.' : null) });
          out.push({ id: 'home:douse', label: 'Put out the fire' });
        } else out.push({ id: 'home:feed', label: 'Lay the hearth, and light it', why: why ?? (inv?.d.items.some((i) => i.def === 'flint') ? null : 'You have nothing to light a fire with.') });
      }
      if (!isHearth(p) || this.left(p) <= 0) out.push({ id: 'home:break', label: `Break up the ${k.name} (half its materials saved)`, why: this.g.ground.at(x, y).length ? 'Empty it first.' : null });
    } else if (this.homes.houseAt(x, y) && this.obj(x, y) === 'none') out.push(...(this.s.homeWorks.fits(x, y) ? [{ id: 'home:build', label: 'Set up a work of the household here (an oven, a forge, a vat)' }] : []), { id: 'home:furnish', label: 'Make something for the house here (furniture, a hearth)' });
    return out;
  }

  async act(id: string, x: number, y: number): Promise<string> {
    if (id === 'home:furnish') {
      this.s.host.homestead?.(x, y, 'furnish');
      return '';
    }
    if (id.startsWith('home:make:')) return this.make(id.slice(10), x, y);
    const p = this.at(x, y), a = this.actions(x, y).find((t) => t.id === id);
    if (!p || !a) return '';
    if (a.why) return a.why;
    if (id === 'home:feed') return this.feed(p);
    if (id === 'home:douse') {
      p.fire = undefined;
      this.show(p);
      this.g.refresh();
      return 'You rake the fire apart and let it die.';
    }
    return id === 'home:break' ? this.breakUp(p) : '';
  }

  /** Every piece that could be made at a tile, for the window (screens/homestead.ts). */
  offers(x: number, y: number): { id: string; name: string; needs: string; work: string; about: string; why: string | null }[] {
    return Object.values(PIECES).map((k) => ({ id: `home:make:${k.id}`, name: cap(k.name), needs: needWords(k.needs), work: `${skillWord(k.skill)}, about ${k.hours} hours`, about: k.about, why: this.whyNot(k.id, x, y) }));
  }

  // ---- As time passes ---------------------------------------------------------------------------

  tick(): void {
    const g = this.g;
    for (const p of [...this.list]) {
      if (!g.map.loaded(p.x, p.y)) continue;
      const on = this.obj(p.x, p.y), k = PIECES[p.kind];
      // Gone from the map (burnt, broken): no longer the wanderer's.
      if (on !== k?.object && !(isHearth(p) && on === 'hearth') && !(k?.room === 'door' && /^door/.test(on))) {
        this.list = this.list.filter((o) => o !== p);
        continue;
      }
      if (!p.fire || this.left(p) > 0) continue;
      p.fire = undefined;
      this.show(p);
      if (g.isVisible(p.x, p.y)) g.say('The fire in the hearth has burnt down to ashes.');
      g.refresh();
    }
  }
}
