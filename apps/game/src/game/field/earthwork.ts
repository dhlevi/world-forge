/**
 * Mud, reeds and dry grass (docs/design/homestead.md, H3): what mud-brick huts, thatch and mattresses
 * are made of.
 *
 * - **Digging mud** (half an hour): from mud or marsh, or soft ground at the water's edge; with a spade
 *   or a shovel, half as much with the hands. Now and then a lump or two of clay comes with it.
 * - **Cutting reeds** (from a bed of them) or **dry grass** (from tall grass): a quarter of an hour, and
 *   they are gone from there; more with a blade.
 * - **Laying out bricks:** the wet bricks carried (made of mud and reeds: "Mould mud bricks" among the
 *   recipes) are laid out under the open sky, and dry hard in two days of dry weather
 *   (game/field/preserving.ts, dryRacks).
 *
 * Proposed numbers, to tune in play.
 */
import { GROUND_TILES } from '@worldforge/core/local/tiles';
import { makeItem } from '../../actors/items/item';
import type { TileAction } from './fieldcraft';
import { FieldWork } from './fieldwork';

const DIG_MIN = 30, CUT_MIN = 15;
const DUG = { tool: 10, hands: 5 }, CUT = { reeds: 3, straw: 2 };
/** How often clay comes with the mud of a bank, in a hundred. */
const CLAY_PCT = 35;
const SPADES = ['shovel', 'spade', 'wooden_spade'], BLADES = ['sickle', 'scythe', 'knife', 'machete', 'dagger', 'stone_knife'];
/** Ground soft enough to dig for mud at the water's edge. */
const SOFT = /^(grass|grass_lush|grass_dry|dirt|dry_earth|moss|forest_floor|field|ditch)$/;

export class Earthwork extends FieldWork {
  protected override shared = true;
  static readonly IDS = new Set(['mud:dig', 'mud:clay', 'mud:cut', 'mud:dry']);

  /** Whether a tile's ground gives mud. */
  private muddy(x: number, y: number): boolean {
    const g = this.g, at = (tx: number, ty: number) => GROUND_TILES[g.map.ground(tx, ty)];
    const gr = at(x, y);
    if (!gr || gr.water) return false;
    if (gr.name === 'mud' || gr.name === 'marsh') return true;
    if (!SOFT.test(gr.name)) return false;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (at(x + dx, y + dy)?.water) return true;
    return false;
  }

  private has(ids: string[]): boolean {
    return ids.some((id) => this.count(id) > 0);
  }

  actions(x: number, y: number): TileAction[] {
    const g = this.g, out: TileAction[] = [];
    if (this.s.state.mode !== 'local' || g.z !== null) return out;
    const on = this.objName(x, y);
    if (on === 'none' && this.muddy(x, y)) out.push({ id: 'mud:dig', label: `Dig mud here (${DIG_MIN} minutes${this.has(SPADES) ? '' : ', with your hands'})` });
    if (on === 'none' && this.muddy(x, y)) out.push({ id: 'mud:clay', label: `Dig down here for clay (an hour${this.has(SPADES) ? '' : '; with your hands, little enough'})` });
    if (on === 'reeds') out.push({ id: 'mud:cut', label: 'Cut the reeds, and bundle them' });
    if (on === 'tall_grass') out.push({ id: 'mud:cut', label: 'Cut the long grass, and bundle it' });
    if (x === g.px && y === g.py && this.count('wet_brick')) out.push({ id: 'mud:dry', label: 'Lay the wet mud bricks out here to dry (two dry days)', why: this.s.indoors() ? 'They want the open sky, and the wind.' : null });
    return out;
  }

  async act(what: string, x: number, y: number): Promise<void> {
    const g = this.g, a = this.actions(x, y).find((t) => t.id === what);
    if (!a) return;
    if (a.why) return this.s.say(a.why);
    if (what === 'mud:dig') {
      if (!(await this.spend(DIG_MIN * 60, 'Digging mud', `mud:${x},${y}`))) return;
      const n = this.has(SPADES) ? DUG.tool : DUG.hands;
      const clay = g.dice.random() * 100 < CLAY_PCT ? 1 + Math.floor(g.dice.random() * 3) : 0;
      const left = this.stow([makeItem('mud', { qty: n }), ...(clay ? [makeItem('clay', { qty: clay })] : [])]);
      this.s.say(`You dig ${n} lumps of good thick mud${clay ? `, and ${clay === 1 ? 'a lump' : `${clay} lumps`} of clay with it` : ''}${left.length ? '; what you cannot carry lies at your feet' : ''}.`);
    } else if (what === 'mud:clay') {
      if (!(await this.spend(3600, 'Digging clay', `clay:${x},${y}`))) return;
      const n = (this.has(SPADES) ? 5 : 2) + Math.floor(g.dice.random() * 3), left = this.stow([makeItem('clay', { qty: n })]);
      this.s.say(`Under the mud you come to clay, blue and close, and cut out ${n} lumps of it${left.length ? '; what you cannot carry lies at your feet' : ''}.`);
    } else if (what === 'mud:cut') {
      const reeds = this.objName(x, y) === 'reeds';
      if (!(await this.spend(CUT_MIN * 60, reeds ? 'Cutting reeds' : 'Cutting grass'))) return;
      const n = (reeds ? CUT.reeds : CUT.straw) + (this.has(BLADES) ? 1 : 0);
      g.map.setObject(x, y, 0);
      const left = this.stow([makeItem(reeds ? 'reeds' : 'straw', { qty: n })]);
      this.s.say(`You cut and tie ${n} bundles of ${reeds ? 'reeds' : 'dry grass'}${left.length ? '; what you cannot carry lies at your feet' : ''}.`);
    } else {
      const inv = this.inv;
      if (!inv || !(await this.spend(10 * 60, 'Laying out bricks'))) return;
      let n = 0;
      for (const it of inv.d.items.filter((i) => i.def === 'wet_brick')) {
        inv.drop(it.uid);
        it.loc = undefined;
        it.drying ??= 0;
        n += it.qty;
        g.ground.put(g.px, g.py, [it]);
      }
      this.s.say(`You lay ${n} brick${n === 1 ? '' : 's'} out in rows to dry. Two days of dry weather will do it; rain only holds them back.`);
    }
    this.s.player?.changed();
    g.refresh();
  }
}
