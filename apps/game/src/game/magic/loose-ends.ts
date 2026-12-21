/**
 * The loose ends of magic (docs/design/magic.md, Stage M17), held by the casting (game/magic/magic.ts,
 * `Spellcasting.loose`): what Stages M11 to M16 left open.
 *
 * - **Healing stopped** (Touch of Cold): the one struck is not healed, by magic or by time, a while.
 * - **A fire grown or damped** (the focus a fire).
 * - **Flour** thrown shows the unseen (game/alchemy/oils.ts asks).
 * - **Falling** when flight ends over a pit or deep water.
 * - **Iron Body:** unarmed blows as maces (rules/combat.ts), poison kept off (actors/health.ts).
 * - **Phantasms** a hostile mage lays on the wanderer (their blows go wide), and True Seeing, which
 *   is not fooled by them.
 * - **Scrying a place:** Sense with the Mind or the Spirit at a circle or a known town.
 * - **Water Walk on another**, person or beast: their ways found over water (world/population.ts,
 *   world/fauna.ts ask).
 * - **Crops grown** (Plant Growth): a field's crops bettered, farm work about there paying more, food
 *   in the market cheaper, this season.
 * - **The travel map:** a familiar on its way with a message, the second body, and the circles.
 * - **Werefolk** (game/magic/werefolk.ts, `LooseEnds.were`).
 *
 * Proposed numbers, to tune in play.
 */
import { GROUND_TILES, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { Magic, type SpellData } from '../../actors/components/index';
import { FOOD, GOOD } from '../../actors/data/goods';
import { setFistsInstead } from '../../rules/combat';
import { compoundOf, emit as emitDef } from '../../rules/magic';
import { FLAME_SPREAD, growsPlants, NO_MEND_PER, NO_MEND_S, PIT_FALL, scriesPlace, stopsHealing, waterWalkOther } from '../../rules/loose-ends';
import { TILE_M } from '@worldforge/core/local/chunk';
import { chebXY } from '../../util';
import type { Resident } from '../../world/population';
import type { Animal } from '../../world/fauna';
import { Werefolk, type WerefolkSave } from './werefolk';
import type { Spellcasting, Struck } from './magic';
import type { PlaySession } from '../session';

export interface LooseEndsSave {
  /** Fields grown by magic: the market's id, and until when (the season's end). */
  fields?: [string, number][];
  were?: WerefolkSave;
}

/** A hostile mage's phantasm on the wanderer: one blow in so many goes at nothing. */
export const PHANTASM = 0.5;
/** Farm work where the fields were grown pays so much more; the food in the market there is so much more plentiful. */
export const FIELD_PAY = 1.5, FIELD_STOCK = 0.15;
/** A season (seconds), the most a field's growing lasts. */
const SEASON_S = 91 * 86400;
const PITS = new Set(['pit', 'pit_dug', 'pit_sprung']);

export class LooseEnds {
  readonly were: Werefolk;
  /** Fields grown, by their market's id: until when. */
  private fields = new Map<string, number>();
  /** Those walking water (persons by id, beasts by id): until when. */
  private walkers = new Map<string, number>();
  private flew = false;

  constructor(private readonly s: PlaySession, private readonly mc: Spellcasting) {
    this.were = new Werefolk(s, mc);
  }

  private get g() {
    return this.s.game;
  }

  private magic(): Magic | undefined {
    return this.s.player?.get(Magic);
  }

  /** Sets the hooks the rules ask: an iron body's fists. */
  install(): void {
    setFistsInstead((b) => (this.magic()?.has('ironbody', this.g.time) ? { ...b, kind: 'crush', sev: b.sev * 4, with: b.id === 'kick' ? 'your iron foot' : 'your iron fist' } : null));
  }

  // ---- Before the parts' work ---------------------------------------------------------------------

  /** A loose end's own work, before the parts' (null: none). */
  work(sp: SpellData, power: number, struck: Struck[], tiles: [number, number][], at: [number, number]): string | null {
    if (sp.focus === 'flame') return this.flame(sp, power, at);
    if (scriesPlace(sp) && this.mc.high.dest?.startsWith('scry:')) return this.scry(sp, this.mc.high.dest.slice(5));
    // A phantasm on the wanderer (a hostile mage's Alter with an Illusion, cast at them).
    if (sp.effect === 'alter' && compoundOf(sp)?.id === 'illusion' && struck.length === 1 && struck[0].kind === 'self' && emitDef(sp.emit)?.kind !== 'self') {
      if (this.magic()?.has('truesight', this.g.time)) return `${sp.name} reaches for your mind, but you see it for the lie it is.`;
      this.mc.state({ kind: 'phantasm', until: this.g.time + 30 + power * 10, power, spell: sp.name });
      return `${sp.name} fills your sight with things that are not there.`;
    }
    void tiles;
    return null;
  }

  /** A fire grown (spread to what burns beside it) or damped. */
  private flame(sp: SpellData, power: number, at: [number, number]): string {
    const f = this.s.fires, g = this.g;
    const lit = f.near(at[0], at[1], 1);
    if (!lit.length && !this.mc.made.some((m) => m.zone?.id === 'flames' && chebXY(m.x, m.y, at[0], at[1]) <= 1)) return `You cast ${sp.name}, but there is no fire there.`;
    if (sp.dir === 'shed') {
      let n = 0;
      for (const [x, y] of lit) if (f.damp(x, y, 0.6)) n++;
      for (const m of this.mc.made) if (m.zone?.id === 'flames' && chebXY(m.x, m.y, at[0], at[1]) <= 1) {
        m.until = g.time + Math.max(5, (m.until - g.time) * 0.4);
        n++;
      }
      return `You cast ${sp.name}: the flames sink low, and will soon be out (${n}).`;
    }
    let n = 0;
    const most = FLAME_SPREAD + Math.floor(power / 2);
    for (let r = 1; r <= 2 && n < most; r++) for (let dy = -r; dy <= r && n < most; dy++) for (let dx = -r; dx <= r && n < most; dx++) {
      if (f.ignite(at[0] + dx, at[1] + dy, true)) n++;
    }
    return n ? `You cast ${sp.name}: the fire leaps up and spreads (${n} more).` : `You cast ${sp.name}: the fire roars, but there is nothing beside it to catch.`;
  }

  /** Scrying a place: the people there, seen for a moment. */
  private scry(sp: SpellData, key: string): string {
    const g = this.g, far = this.mc.high.far;
    const place = far.live().find((c) => c.id === key) ?? far.knownTowns().find((t) => t.id === key);
    if (!place) return `You cast ${sp.name}, but you know no such place to look on.`;
    const ask = this.s.world.requestPeople;
    if (!ask) return `You cast ${sp.name}: a mist, and nothing in it.`;
    const q = this.s.travel.frame.fromLL(place.lon, place.lat), tx = Math.floor(q[0] / TILE_M), ty = Math.floor(-q[1] / TILE_M);
    void ask(tx, ty, g.time, 6, 20).then((r) => {
      const near = r.people.filter((p) => p.at && chebXY(p.at.x, p.at.y, tx, ty) <= 20).slice(0, 5);
      g.say(near.length ? `In the vision of ${place.name}: ${near.map((p) => `${p.name}, ${p.trade}`).join('; ')}${r.people.length > near.length ? ', and others about' : ''}.` : `In the vision of ${place.name}: no one is near.`);
    }).catch(() => g.say('The vision fades before it clears.'));
    return `You cast ${sp.name}: your sight goes far away, to ${place.name}.`;
  }

  // ---- After the parts' work -------------------------------------------------------------------------

  after(sp: SpellData, power: number, struck: Struck[], tiles: [number, number][], at: [number, number]): string[] {
    const out: string[] = [], g = this.g, now = g.time;
    const others = struck.filter((x) => x.kind !== 'self');
    if (stopsHealing(sp)) for (const t of others) {
      const h = this.mc.healthOf(t);
      if (h) h.d.noMendUntil = now + NO_MEND_S + NO_MEND_PER * power;
    }
    if (waterWalkOther(sp) && others.length) {
      const until = now + Math.max(60, Math.min(3600, this.mc.lasts(sp)));
      for (const t of others) {
        this.walkers.set(t.kind === 'person' ? `p:${t.r.p.id}` : t.kind === 'beast' ? t.a.id : '', until);
        if (t.kind === 'beast') t.a.waterwalk = until;
      }
      out.push(`${others.map((t) => this.mc.nameOf(t)).join(' and ')} will walk on water`);
    }
    void at;
    void tiles;
    return out;
  }

  /** Plant Growth over fields (rules/loose-ends.ts, `growsPlants`; game/magic/third-rank.ts calls it): the crops bettered. */
  bless(sp: SpellData, tiles: [number, number][]): string | null {
    if (!growsPlants(sp)) return null;
    const g = this.g;
    const crops = tiles.filter(([x, y]) => {
      const gr = GROUND_TILES[g.map.groundAt(x, y, g.z)]?.name ?? '', ob = OBJECT_TILES[g.map.objectAt(x, y, g.z)]?.name ?? '';
      return gr === 'field' || gr === 'vineyard' || gr === 'garden_bed' || ob === 'crops';
    }).length;
    if (!crops) return null;
    const m = this.s.markets.here() ?? this.s.markets.near();
    if (!m) return 'the crops there stand taller and heavier';
    const fresh = (this.fields.get(m.id) ?? 0) <= g.time;
    this.fields.set(m.id, g.time + SEASON_S);
    if (fresh) for (const id of FOOD) {
      const k = GOOD.get(id);
      if (k !== undefined) this.s.markets.shift(m, k, FIELD_STOCK);
    }
    return `the crops there stand taller and heavier: the harvest about ${m.name ?? 'here'} will be the better`;
  }

  /** Farm work's pay here (game/economy/earning.ts asks): the more where the fields were grown. */
  farmPay(marketId: string | undefined): number {
    return marketId && (this.fields.get(marketId) ?? 0) > this.g.time ? FIELD_PAY : 1;
  }

  // ---- Water walked ----------------------------------------------------------------------------------

  /** Whether a person walks on water now (world/population.ts asks). */
  walksWater(r: Resident): boolean {
    return (this.walkers.get(`p:${r.p.id}`) ?? 0) > this.g.time;
  }

  /** Whether a beast walks on water now (world/fauna.ts asks). */
  beastWalksWater(a: Animal): boolean {
    return (this.walkers.get(a.id) ?? 0) > this.g.time;
  }

  // ---- Phantasms -------------------------------------------------------------------------------------

  /** Whether the wanderer's blow goes at a phantasm (game/fights.ts asks). */
  phantasmMiss(): boolean {
    const m = this.magic(), now = this.g.time;
    return !!m?.has('phantasm', now) && !m.has('truesight', now) && this.g.dice.random() < PHANTASM;
  }

  // ---- The travel map --------------------------------------------------------------------------------

  /** The marks of the wanderer's magic on the travel map: circles, the second body, familiars on their way. */
  marks(): { id: string; name: string; note: string; lon: number; lat: number }[] {
    const g = this.g, out: { id: string; name: string; note: string; lon: number; lat: number }[] = [];
    for (const c of this.mc.high.far.live()) out.push({ id: `magic:${c.id}`, name: c.name.replace(/^./, (x) => x.toUpperCase()), note: 'a circle of passage', lon: c.lon, lat: c.lat });
    const cl = this.mc.top.clone;
    if (cl) out.push({ id: 'magic:clone', name: 'Your second body', note: cl.ready > g.time ? `growing, ${Math.ceil((cl.ready - g.time) / 86400)} days yet` : 'grown', lon: cl.lon, lat: cl.lat });
    for (const m of this.mc.cantrips.messages) {
      if (!m.from || !m.to || m.sent === undefined) continue;
      const f = Math.max(0, Math.min(1, (g.time - m.sent) / Math.max(1, m.at - m.sent)));
      out.push({ id: `magic:msg:${m.key}:${m.sent}`, name: `${m.by.replace(/^./, (x) => x.toUpperCase())}, with word for ${m.name}`, note: `on its way to ${m.town}`, lon: m.from[0] + (m.to[0] - m.from[0]) * f, lat: m.from[1] + (m.to[1] - m.from[1]) * f });
    }
    return out;
  }

  // ---- As time passes -----------------------------------------------------------------------------

  tick(now: number): void {
    const g = this.g;
    this.were.tick(now);
    for (const [k, t] of [...this.walkers]) if (t <= now) this.walkers.delete(k);
    for (const [k, t] of [...this.fields]) if (t <= now) this.fields.delete(k);
    // Flight ended over a pit or deep water: down the wanderer goes.
    const flying = this.mc.levitating();
    if (this.flew && !flying && this.s.state.mode === 'local') {
      const on = OBJECT_TILES[g.map.objectAt(g.px, g.py, g.z)]?.name ?? '', gr = GROUND_TILES[g.map.groundAt(g.px, g.py, g.z)];
      if (PITS.has(on)) {
        this.s.health()?.hurt({ kind: 'bruise', sev: PIT_FALL, cause: 'a fall into a pit', now });
        g.say('The magic that bore you up gives out, and you fall into the pit below!', undefined, 'hurt');
      } else if (gr?.water === 'deep') g.say('The magic that bore you up gives out, and you plunge into the deep water.', undefined, 'hurt');
    }
    this.flew = flying;
  }

  // ---- Saving -----------------------------------------------------------------------------------

  export(): LooseEndsSave {
    const were = this.were.export();
    return { ...(this.fields.size ? { fields: [...this.fields] } : {}), ...(Object.keys(were).length ? { were } : {}) };
  }

  import(d: LooseEndsSave | undefined): void {
    this.fields = new Map(d?.fields ?? []);
    this.walkers.clear();
    this.were.import(d?.were);
  }
}
