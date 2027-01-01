/**
 * What the realms' wars leave (docs/design/armies.md, stage A2; the wars themselves: game/war/campaigns.ts; the numbers: rules/war.ts):
 *
 * - **A besieged town's gates are barred:** nobody goes in or out by them but by the leave of the men on the wall.
 * - **Burnt houses:** in a town sacked, and in the villages about a town besieged. Which of them, and whose, is worked out from the seed and the
 *   day it happened, as the map comes, so that nothing of it is kept in the save; and they are built up again, a few at a time, or never.
 * - **The people gone from them;** and those the wanderer knows, who settle in another town, with the same mind about the wanderer, and write.
 * - **Folk about it:** a new lord's soldiers in the market place, and people from the burnt places in the towns near by.
 */
import { CHUNK } from '@worldforge/core/local/chunk';
import { G, GROUND_TILES, O, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { hashString } from '@worldforge/core/gen/rng';
import type { ChunkData, MarketNode, PlacedPerson, TieFolk } from '../../worker/protocol';
import { check, DC } from '../../actors/checks';
import { Inventory } from '../../actors/items/inventory';
import { cap, cheb, DAY, kmBetween } from '../../util';
import * as W from '../../rules/war';
import { background } from '../../app/errors';
import { someone, stand, tileOf, type Camped } from '../quests/deeds';
import { sharable, shareFood } from '../events/shared';
import type { PlaySession } from '../session';

/** What has been done to a place: when, by which realm, how ill it still is (0 to 1), and whether it is left for good. */
export interface Struck {
  t: number;
  by: number;
  ill: number;
  /** The share of its houses burnt, now. */
  share: number;
  left?: boolean;
  town: boolean;
}
/** Someone the wanderer knows, driven from home. */
export interface Uprooted {
  /** Who they were (their id in the old place), and their id where they settle. */
  was: string;
  id: string;
  name: string;
  given: string;
  from: string;
  to: { id: string; name: string; lon: number; lat: number };
  arrives: number;
  settled?: true;
  /** The wanderer has had word of it. */
  told?: true;
  folk?: Partial<TieFolk>;
}
export interface AftermathData {
  uprooted: Uprooted[];
  /** The places struck that the wanderer has come to since, by id: the day of what they saw. */
  seen: Record<string, number>;
  /** The gate the men on the wall would not open, and until when they will not be asked again. */
  refused?: number;
}
type Ctx = Pick<PlaySession, 'sieges' | 'aftermath' | 'campaigns' | 'company' | 'field' | 'game' | 'justice' | 'life' | 'loadAround' | 'map' | 'markets' | 'o' | 'people' | 'player' | 'quests' | 'realms' | 'state' | 'toLocal' | 'toLocalAt' | 'townCulture' | 'travel' | 'whereabouts' | 'world'>;

export class Aftermath {
  static readonly IDS = new Set(['siege:call', 'siege:coin', 'siege:food']);
  d: AftermathData = { uprooted: [], seen: {} };
  /** Whether towns have walls, and whether the wanderer stood within them when last looked. */
  private walls = new Map<string, boolean>();
  private inside: { id: string; in: boolean; x: number; y: number } | null = null;
  /** The gate tiles barred, for opening them again. */
  private down = new Set<string>();
  private laid = '';
  private crowds = new Map<string, Camped>();

  constructor(private readonly s: Ctx) {
    s.campaigns.onFall = (m, sacked) => void (sacked && this.uproot(m.id, m.name, m.lon, m.lat));
    s.campaigns.onRaid = (m) => background(this.raided(m), 'the war');
    s.life.settlers = () => this.d.uprooted.filter((u) => u.settled).map((u): TieFolk => ({ ...u.folk, key: u.id, kind: u.folk?.kind ?? 'known', siteId: u.to.id, name: u.name, given: u.given }));
  }

  private get now(): number {
    return this.s.game.time;
  }
  private rnd(key: string): number {
    return (hashString(`${this.s.o.settings.seed}#aftermath#${key}`) % 1e6) / 1e6;
  }

  // ---- What has been done to a place ---------------------------------------------------------------------

  /** What was last done to a place, if it is not yet made good: a town of the world by its id, a village by where it lies. */
  struck(id: string, at?: { lon: number; lat: number }): Struck | null {
    const c = this.s.campaigns, town = this.s.markets.at(id);
    if (town && town.tier !== 'village') {
      const t = c.d.sacked[id];
      if (t === undefined) return null;
      const ill = W.ill((this.now - t) / DAY, W.HEALS.town);
      return ill > 0 ? { t, by: town.realm, ill, share: W.BURNT.town * ill, town: true } : null;
    }
    const p = at ?? this.whereIs(id), near = p && this.s.markets.nearestTown(p.lon, p.lat);
    if (!near) return null;
    let out = null as Struck | null;
    for (const r of c.d.raids[near.id] ?? []) {
      const k = `${id}#${near.id}#${Math.floor(r.t / DAY)}`;
      if (this.rnd(`hit#${k}`) >= W.RAID.of) continue;
      if (out?.left || this.rnd(`left#${k}`) < W.LEFT) out = { t: out?.left ? out.t : r.t, by: r.by, ill: 1, share: 1, left: true, town: false };
      else {
        const ill = W.ill((this.now - r.t) / DAY, W.HEALS.village);
        if (ill > 0) out = { t: r.t, by: r.by, ill, share: W.BURNT.village * ill, town: false };
      }
    }
    return out;
  }
  private whereIs(id: string): { lon: number; lat: number } | null {
    const x = this.s.game.sites.find((q) => q.id === id);
    if (!x) return null;
    const [lon, lat] = this.s.travel.frame.toLL([x.x, x.y]);
    return { lon, lat };
  }
  /** Whether a house is burnt, by its building's id ("<place>/<n>"). */
  private burnt(bid: string, x: Struck): boolean {
    return this.rnd(`house#${bid}#${Math.floor(x.t / DAY)}`) < x.share;
  }

  /** Whether someone the worker would place has gone from their home: burnt out, or fled; or settled elsewhere (world/population.ts). */
  fled(id: string): boolean {
    if (this.d.uprooted.some((u) => u.was === id && (u.id !== id || !u.settled))) return true;
    const slash = id.indexOf('/');
    if (slash < 0 || id.startsWith('moved:')) return false;
    const x = this.struck(id.slice(0, slash));
    if (!x || this.s.quests.active().some((q) => q.giver.id === id)) return false;
    return this.burnt(id.split('#')[0], x) || this.rnd(`gone#${id}`) < W.GONE * x.ill;
  }

  // ---- On the map ----------------------------------------------------------------------------------------

  /** A chunk of the land as it comes: the gates of a besieged town barred, and the houses burnt in it. */
  lay(c: ChunkData): void {
    const [lon, lat] = this.s.travel.chunkLL(c.cx, c.cy), town = this.s.markets.nodes ? this.s.markets.nearestTown(lon, lat) : undefined;
    if (!town) return;
    if (this.s.campaigns.besets(town) && kmBetween(lon, lat, town.lon, town.lat) < 4) {
      const up = O('gate_open'), shut = O('gate_barred'), under = G('flagstones');
      for (let k = 0; k < c.object.length; k++) if (c.object[k] === up && c.ground[k] === under) {
        c.object[k] = shut;
        this.down.add(`${c.cx * CHUNK + (k % CHUNK)},${c.cy * CHUNK + Math.floor(k / CHUNK)}`);
      }
    }
    if (!c.roofs?.length) return;
    const places = new Map<string, Struck | null>(), gone = new Set<string>();
    for (const r of c.roofs) {
      const id = r.id.split('/')[0];
      if (!r.id.includes('/')) continue;
      if (!places.has(id)) places.set(id, this.struck(id, this.whereIs(id) ?? { lon, lat }));
      const x = places.get(id);
      if (!x || r.storeys > 3 || !this.burnt(r.id, x)) continue;
      gone.add(r.id);
      this.burn(c, r, !!x.left && this.now - x.t > W.GRASS_D * DAY);
    }
    if (gone.size) c.roofs = c.roofs.filter((r) => !gone.has(r.id));
  }
  /** A house burnt out: its walls broken stubs, or down; its floors black; nothing left whole in it. */
  private burn(c: ChunkData, r: ChunkData['roofs'][number], green: boolean): void {
    const stub = O('ruin_wall'), rubble = O('rubble'), black = G('burnt_ground'), grass = G('grass');
    for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
      const lx = r.x0 + x - c.cx * CHUNK, ly = r.y0 + y - c.cy * CHUNK;
      if (!r.cover[y * r.w + x] || lx < 0 || ly < 0 || lx >= CHUNK || ly >= CHUNK) continue;
      const k = ly * CHUNK + lx, on = OBJECT_TILES[c.object[k]].name, dice = (hashString(`${r.id}#${x},${y}`) % 100) / 100;
      if (/^(wall_|window)/.test(on)) c.object[k] = dice < (green ? 0.45 : 0.7) ? stub : dice < 0.9 ? rubble : 0;
      else c.object[k] = c.object[k] && dice < 0.35 ? rubble : 0;
      if (GROUND_TILES[c.ground[k]].name.startsWith('floor_') && dice < 0.85) c.ground[k] = green ? grass : black;
    }
  }
  /** The map about the wanderer laid again, when what has been done there has changed (or first become known). */
  private relay(): void {
    const s = this.s, [lon, lat] = s.travel.party(), town = s.markets.nodes ? s.markets.nearestTown(lon, lat) : undefined;
    const key = town ? `${town.id}|${s.campaigns.besets(town)}|${s.campaigns.d.sacked[town.id] ?? ''}|${(s.campaigns.d.raids[town.id] ?? []).length}` : '';
    if (key === this.laid || !town) return;
    this.laid = key;
    const down = [...this.down], up = O('gate_open'), was = new Set(s.map.roofs.keys());
    this.down.clear();
    for (const k of down) {
      const [x, y] = k.split(',').map(Number), c = s.map.chunkAt(x, y);
      if (c) c.object[(y - c.cy * CHUNK) * CHUNK + x - c.cx * CHUNK] = up;
    }
    const still = new Set<string>();
    for (const c of s.map.here()) {
      this.lay(c);
      for (const r of c.roofs ?? []) still.add(r.id);
    }
    for (const id of was) if (!still.has(id) && id.includes('/')) s.map.roofs.delete(id);
    if (s.state.mode === 'local') s.game.refresh();
  }

  // ---- The gates of a besieged town ------------------------------------------------------------------------

  /** Come to a besieged town by the road: left before its gates, if it has walls; else in, by `then`. */
  async comesTo(site: { id: string; name: string }, then: () => void): Promise<void> {
    const s = this.s, m = s.markets.at(site.id), a = s.campaigns.besieger(site.id);
    if (!m || !a) return then();
    const walled = (await s.world.wallsAt?.(site.id, m.lon, m.lat))?.walled ?? true;
    this.walls.set(site.id, walled);
    if (!walled) {
      s.game.say(`The army of ${s.campaigns.name(a.realm)} lies all about ${site.name}. It has no walls. You are looked over, and let by.`);
      return then();
    }
    const [lon, lat] = s.travel.party(), gates = (await s.world.site(site.id)).gates.filter((g) => g.walled), g = gates.sort((p, q) => kmBetween(lon, lat, p.lon, p.lat) - kmBetween(lon, lat, q.lon, q.lat))[0];
    s.game.say(`The gates of ${site.name} are shut and barred, and there are men on the wall over them. The army of ${s.campaigns.name(a.realm)} is camped out of bowshot, all the way round. (The men on the wall may be talked to, from the gate.)`);
    if (!g) return s.toLocal();
    // Some way out from it, on the side away from the town.
    const cos = Math.cos((m.lat * Math.PI) / 180), dx = (g.lon - m.lon) * cos, dy = g.lat - m.lat, d = Math.hypot(dx, dy) || 1, out = 22 / 111000;
    s.toLocalAt(g.lon + (dx / d) * (out / cos), g.lat + (dy / d) * out);
  }
  /** Whether the wanderer is in a besieged town, behind its walls (or in the midst of it, if it has none). */
  within(id: string): boolean {
    const town = this.s.justice.settlement();
    return town?.id === id && !!this.s.campaigns.besieger(id) && (this.walls.get(id) === false || (this.inside?.id === id && this.inside.in));
  }
  /** Whether the wanderer is shut in a besieged town, in words. */
  shutIn(): string | null {
    const town = this.s.justice.settlement();
    // (Out of its gates, or over its wall, there are still the lines about it: game/war/sieges.ts.)
    if (!town || !this.within(town.id)) return this.s.sieges.shut();
    return `The gates of ${town.name} are barred, with an army before them, and nobody goes out. (Talk to the men at a gate; or there is the wall.)`;
  }
  private look(): void {
    const s = this.s, town = s.justice.settlement(), g = s.game;
    if (!town || !s.campaigns.besieger(town.id)) return void (this.inside = null);
    const was = this.inside;
    if (was?.id === town.id && Math.abs(was.x - g.px) + Math.abs(was.y - g.py) < 6) return;
    const [lon, lat] = s.travel.party();
    this.inside = { id: town.id, in: was?.id === town.id && was.in, x: g.px, y: g.py };
    if (s.world.wallsAt) background(s.world.wallsAt(town.id, lon, lat).then((w) => {
      if (this.inside?.id === town.id) this.inside.in = w.walled && w.inside;
      this.walls.set(town.id, w.walled);
    }), 'the war');
  }
  /** The gate barred at a tile, if the wanderer stands by it. */
  private atGate(x: number, y: number): { id: string; name: string } | null {
    const g = this.s.game, town = this.s.justice.settlement();
    return g.z === null && town && this.down.has(`${x},${y}`) && cheb({ x, y }, g.px, g.py) <= 2 ? town : null;
  }
  /** Said on walking into a barred gate. */
  bars(x: number, y: number): string | null {
    return this.down.has(`${x},${y}`) && this.s.game.z === null ? 'The gate is shut and barred. Somebody looks at you over the wall, and does not go away. (Right-click it to speak to him.)' : null;
  }
  actions(x: number, y: number): { id: string; label: string; why: string | null }[] {
    const town = this.atGate(x, y), a = this.s.player;
    if (!town || !a) return [];
    const no = (this.d.refused ?? 0) > this.now ? 'He has said no. Try him again tomorrow.' : null, way = this.inside?.in ? 'out' : 'in', inv = a.need(Inventory);
    return [
      { id: 'siege:call', label: `Ask to be let ${way} (Persuasion)`, why: no },
      { id: 'siege:coin', label: `Offer ${W.LET_IN.coin} copper to be let ${way}`, why: no ?? (inv.money() < W.LET_IN.coin ? 'You have not so much.' : null) },
      ...(way === 'in' ? [{ id: 'siege:food', label: `Offer bread, or what you have (${W.LET_IN.food} portions)`, why: sharable(inv) ? null : 'You have nothing to eat with you.' }] : []),
    ];
  }
  act(id: string, x: number, y: number): void {
    const town = this.atGate(x, y), a = this.s.player, g = this.s.game;
    if (!town || !a || this.actions(x, y).find((o) => o.id === id)?.why !== null) return;
    const out = !!this.inside?.in;
    g.time += 600;
    let said = '';
    if (id === 'siege:call') {
      const r = check(a, 'persuasion', { difficulty: out ? DC.routine : DC.hard, now: g.time });
      if (!r.ok) {
        this.d.refused = g.time + DAY;
        return void g.say(out ? '"And if they are standing there with a ladder when I open it?" He goes back to looking at the field.' : '"They have sent better than you to say it." He does not say what became of them.');
      }
      said = out ? '"One mouth less. Be quick. Do not come back and tell me about it."' : '"Come up close, where I can see your hands. The others. ... All right."';
    } else if (id === 'siege:coin') {
      if (!a.need(Inventory).pay(W.LET_IN.coin)) return;
      said = `The basket comes down on a rope for it. "You did not come ${out ? 'out' : 'in'} by this gate."`;
    } else {
      let n = 0;
      while (n < W.LET_IN.food && shareFood(a)) n++;
      if (n < W.LET_IN.food) return void g.say('It goes up in the basket. He counts it, and looks at you, and shakes his head; but the basket does not come down again.');
      said = 'It goes up in the basket. There is some talk up there, and then nobody talks, and then somebody lifts the bar.';
    }
    const to = this.through(x, y);
    if (!to) return void g.say(`${said} But the way is blocked on the other side.`);
    a.changed();
    g.px = to[0];
    g.py = to[1];
    this.inside = { id: town.id, in: !out, x: g.px, y: g.py };
    g.say(`${said} One leaf opens the width of your shoulders. You go through sideways, and hear the bar go back behind you.`);
    g.refresh();
  }
  /** The open ground beyond a gate, straight through it from where the wanderer stands. */
  private through(x: number, y: number): [number, number] | null {
    const g = this.s.game, dx = Math.sign(x - g.px), dy = Math.sign(y - g.py);
    for (const [ux, uy] of [[dx, dy], [dx, 0], [0, dy]]) {
      if (!ux && !uy) continue;
      let past = false;
      for (let k = 0; k <= 7; k++) {
        const tx = x + ux * k, ty = y + uy * k;
        if (this.down.has(`${tx},${ty}`)) past = true;
        else if (past && g.map.passable(tx, ty)) return [tx, ty];
        else if (past && !g.map.passable(tx, ty)) break;
      }
    }
    return null;
  }

  // ---- Those the wanderer knows -----------------------------------------------------------------------------

  /** The villages about a town just raided: those of them that burn, and who is known there. */
  private async raided(m: MarketNode): Promise<void> {
    const c = this.s.quests.countryOf(m.id) ?? (this.knownAbout() ? await this.s.quests.prepare(m.id, m.lon, m.lat) : null);
    for (const v of c?.towns ?? []) if (v.tier === 'village' && this.s.markets.nearestTown(v.lon, v.lat)?.id === m.id && this.now - (this.struck(v.id, v)?.t ?? -1e12) < 2 * DAY) this.uproot(v.id, v.name, v.lon, v.lat);
  }
  /** Whether the wanderer knows anybody in a village at all (else none need be looked for). */
  private knownAbout(): boolean {
    const town = (id: string): boolean => !!this.s.markets.at(id) && this.s.markets.at(id)!.tier !== 'village';
    return [...this.s.life.people.values()].some((p) => !town(p.siteId)) || this.s.people.opinions.ids().some((id) => id.includes('/') && !town(id.split('/')[0]));
  }
  /** Who of a place the wanderer knows: the people of their life, those they stand well or ill with, and whoever they have promised something. */
  known(site: string): { id: string; name: string; given: string }[] {
    const s = this.s, out = new Map<string, { id: string; name: string; given: string }>(), gone = new Set(this.d.uprooted.map((u) => u.was));
    const add = (id: string, name: string, given = name.split(' ')[0]) => void (gone.has(id) || s.company.has(id) || s.people.dead.has(id) || out.has(id) || out.set(id, { id, name, given }));
    for (const p of s.life.people.values()) if (p.siteId === site) add(p.key, p.name, p.given);
    for (const q of s.quests.active()) if (q.giver.kind === 'person' && q.giver.siteId === site && q.giver.given) add(q.giver.id, q.giver.given);
    const by = s.people.opinions.ids().filter((id) => id.startsWith(`${site}/`)).map((id) => ({ id, v: Math.abs(s.people.opinions.of(id, this.now)), name: s.people.opinions.nameOf(id) }));
    for (const x of by.filter((q) => q.v >= W.KNOWN && q.name).sort((a, b) => b.v - a.v)) add(x.id, x.name);
    return [...out.values()].slice(0, W.UPROOT.most);
  }
  /** Where those of a place go: the nearest town that is whole and at peace with its gates open, their own realm's for choice. */
  private refuge(lon: number, lat: number, not: string): MarketNode | null {
    const c = this.s.campaigns, own = this.s.markets.nearestTown(lon, lat)?.realm, far = (m: MarketNode): number => kmBetween(lon, lat, m.lon, m.lat) * (m.realm === own ? 1 : 1.6);
    let best: MarketNode | null = null, bd = Infinity;
    for (const m of this.s.markets.nodes ?? []) {
      if (m.id === not || m.tier === 'village' || Math.abs(m.lat - lat) > 6 || c.besets(m) || this.struck(m.id)) continue;
      const d = far(m);
      if (d > 3 && d < bd) [best, bd] = [m, d];
    }
    return best;
  }
  /** Those known in a place struck set out from it. */
  uproot(site: string, name: string, lon: number, lat: number): void {
    const to = this.refuge(lon, lat, site);
    if (!to) return;
    for (const k of this.known(site)) {
      if (this.rnd(`goes#${k.id}#${Math.floor(this.now / DAY)}`) >= W.UPROOT.chance) continue;
      const life = this.s.life.people.has(k.id), r = [...this.s.people.everyone()].find((x) => x.p.id === k.id)?.p;
      const u: Uprooted = {
        was: k.id, id: life ? k.id : `moved:${k.id}`, name: k.name, given: k.given, from: name, to: { id: to.id, name: to.name, lon: to.lon, lat: to.lat },
        arrives: this.now + (W.UPROOT.days + kmBetween(lon, lat, to.lon, to.lat) / W.UPROOT.km) * DAY,
      };
      this.d.uprooted.push(u);
      if (r) this.remember(u, r);
      else if (!life && this.s.world.resident) background(this.s.world.resident(k.id).then((p) => {
        if (p) this.remember(u, p);
      }), 'the war');
    }
  }
  private remember(u: Uprooted, p: Pick<PlacedPerson, 'name' | 'given' | 'female' | 'age' | 'trade' | 'look'>): void {
    u.name = p.name;
    u.given = p.given;
    u.folk = { female: p.female, age: p.age, trade: p.trade, look: { skin: p.look.skin, hair: p.look.hair, hairStyle: p.look.hairStyle, beard: p.look.beard, cloth: p.look.cloth[0] } };
  }
  /** One come to where they will live: placed there by the worker, with what they think of the wanderer, and the work they gave. */
  private async settle(list: Uprooted[]): Promise<void> {
    const s = this.s;
    for (const u of list) {
      u.settled = true;
      if (u.id === u.was) s.life.moved.set(u.id, u.to.id);
      else s.people.opinions.rename(u.was, u.id);
    }
    await s.life.place();
    for (const u of list) {
      const p = s.life.people.get(u.id);
      s.whereabouts.forget(u.was);
      s.quests.moved(u.was, { id: u.id, siteId: u.to.id, siteName: u.to.name, lon: p?.lon ?? u.to.lon, lat: p?.lat ?? u.to.lat });
    }
  }
  /** Word of one of them: a letter, from one who thinks well of the wanderer; else what is said. */
  private word(u: Uprooted): void {
    const s = this.s, v = s.people.opinions.of(u.id, this.now), p = s.life.people.get(u.id);
    u.told = true;
    if (p) s.whereabouts.know({ id: u.id, name: u.name, given: u.given, siteId: u.to.id, siteName: u.to.name, lon: p.lon, lat: p.lat, fuzzM: v >= W.WRITES ? 0 : 80, how: 'told', note: v >= W.WRITES ? `${u.given}'s new lodging` : `somewhere about there, ${u.given}`, t: this.now });
    s.game.say(v >= W.WRITES
      ? `A carter has a letter for you, much folded. It is from ${u.given}. "${u.from} is burnt, or the part of it I lived in. I am at ${u.to.name}, and have a roof. I have still got the good pan. If you are ever by here, it would be something to see a face I know."`
      : `Word comes of ${u.given}, that was of ${u.from}: burnt out, and living at ${u.to.name} now.`);
  }

  // ---- Folk about it ---------------------------------------------------------------------------------------

  /** The place last struck near the wanderer, that people are on the road from. */
  flight(): { id: string; name: string; realm: string; t: number } | null {
    const s = this.s, c = s.campaigns, [lon, lat] = s.travel.party();
    let best: { id: string; name: string; realm: string; t: number } | null = null;
    const see = (id: string, t: number, by: number): void => {
      const m = s.markets.at(id);
      if (m && this.now - t < W.ROADS.days * DAY && t > (best?.t ?? -1e12) && kmBetween(lon, lat, m.lon, m.lat) < W.ROADS.km) best = { id, name: m.name, realm: c.name(by), t };
    };
    for (const [id, t] of Object.entries(c.d.sacked)) see(id, t, s.markets.at(id)?.realm ?? -1);
    for (const [id, l] of Object.entries(c.d.raids)) for (const r of l) see(id, r.t, r.by);
    return best;
  }
  /** Soldiers of a new lord in the market place, or people from a burnt place: who, and how many. */
  private crowd(town: { id: string }): { kind: 'soldier' | 'refugee'; n: number; key: string } | null {
    const h = this.s.campaigns.d.held[town.id], f = this.flight();
    if (h && this.now - h.since < W.SOLDIERS_D * DAY) return { kind: 'soldier', n: 5, key: `war:${town.id}:${Math.floor(h.since / DAY)}` };
    return f && f.id !== town.id && !this.struck(town.id) ? { kind: 'refugee', n: 4, key: `war:${town.id}:${f.id}:${Math.floor(f.t / DAY)}` } : null;
  }
  private folk(): void {
    const s = this.s, g = s.game, town = s.justice.settlement(), site = town && g.sites.find((x) => x.id === town.id), c = town && s.markets.at(town.id)?.tier !== 'village' ? this.crowd(town) : null;
    if (!town || !site || !c || g.z !== null) return;
    const mid = tileOf({ s: s as unknown as PlaySession }, this.whereIs(town.id)!);
    if (cheb(mid, g.px, g.py) > 90) return;
    const k = this.crowds.get(c.key) ?? { folk: Array.from({ length: c.n }, (_, i) => {
      const p = someone({ s: s as unknown as PlaySession }, c.key, c.kind, i, c.kind, { x: mid.x + (i % 3) * 2 - 2, y: mid.y + Math.floor(i / 3) * 2, z: null });
      return c.kind === 'soldier' ? { ...p, template: 'guard', means: 'middling' as const, household: 'the new garrison' } : { ...p, means: 'destitute' as const };
    }) } as unknown as Camped;
    this.crowds.set(c.key, k);
    stand({ s: s as unknown as PlaySession }, k, mid);
  }
  people(): PlacedPerson[] {
    const town = this.s.state.mode === 'local' ? this.s.justice.settlement() : null, c = town ? this.crowd(town) : null;
    return (c && (this.crowds.get(c.key) as { folk?: PlacedPerson[] } | undefined)?.folk) || [];
  }

  // ---- As the days go -----------------------------------------------------------------------------------------

  /** Each turn on the land: the map as the war has left it, the gates, who is about, and what is seen on coming to a place struck. */
  turn(): void {
    this.relay();
    this.look();
    this.folk();
    const s = this.s, at = s.justice.settlement();
    if (!at || s.game.z !== null) return;
    const x = this.struck(at.id);
    if (!x || this.d.seen[at.id] === x.t) return;
    this.d.seen[at.id] = x.t;
    const old = this.now - x.t > W.GRASS_D * DAY;
    s.game.say(x.left ? (old ? `Nobody came back to ${at.name}. There is grass in the houses, and a path through it that only goes to the well.` : `${at.name} has been burnt, all of it. Nobody is here. There is a bucket standing on the edge of the well.`)
      : x.town ? `${at.name} was sacked. You can tell the streets they went down by what is not standing in them.` : old ? `${at.name} was burnt, and is being built again. The new timber shows a long way off.` : `${at.name} has been burnt. Some of it stands. Those who are left go on with what they are doing, and look at your hands.`);
  }
  /** Each hour, wherever the wanderer is: those driven out come to where they were going, and write. */
  tick(): void {
    const due = this.d.uprooted.filter((u) => !u.settled && this.now >= u.arrives);
    if (due.length) background(this.settle(due), 'the war');
    if (!this.s.justice.settlement()) return;
    const u = this.d.uprooted.find((x) => x.settled && !x.told && this.now - x.arrives > 3 * DAY);
    if (u) this.word(u);
  }
  /** The villages burnt about the wanderer, and the towns sacked, for the travel map. */
  marks(): { id: string; name: string; note: string; lon: number; lat: number; icon: 'village' }[] {
    const s = this.s, [lon, lat] = s.travel.party(), out: ReturnType<Aftermath['marks']> = [], near = (x: { lon: number; lat: number }): boolean => kmBetween(lon, lat, x.lon, x.lat) < 60;
    const put = (x: { id: string; name: string; lon: number; lat: number }): void => {
      const w = near(x) ? this.struck(x.id, x) : null;
      if (w) out.push({ id: `war:${x.id}`, name: x.name, note: `${w.town ? 'sacked' : 'burnt'} by ${s.campaigns.name(w.by)}${w.left ? '; nobody lives there now' : ''}`, lon: x.lon, lat: x.lat, icon: 'village' });
    };
    for (const id of Object.keys(s.campaigns.d.sacked)) {
      const m = s.markets.at(id);
      if (m) put(m);
    }
    for (const id of Object.keys(s.campaigns.d.raids)) for (const v of s.quests.countryOf(id)?.towns ?? []) if (v.tier === 'village' && !out.some((o) => o.id === `war:${v.id}`)) put(v);
    return out;
  }
  /** Those driven from their homes whom the wanderer knows, for the journal. */
  lines(): string[] {
    return this.d.uprooted.map((u) => (u.told ? `${cap(u.name)}, of ${u.from}: at ${u.to.name} now.` : `${cap(u.name)}, of ${u.from}: gone from there. Nobody has said where.`));
  }

  export(): AftermathData {
    return this.d;
  }
  import(d: AftermathData | undefined): void {
    this.d = d ? { ...d, uprooted: d.uprooted ?? [], seen: d.seen ?? {} } : { uprooted: [], seen: {} };
    this.inside = null;
    this.laid = '';
    this.down.clear();
    this.crowds.clear();
    this.s.life.moved.clear();
    for (const u of this.d.uprooted) if (u.settled && u.id === u.was) this.s.life.moved.set(u.id, u.to.id);
  }
}
