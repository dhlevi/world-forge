/**
 * The politics of the deep in play (docs/design/underworld.md, U6), for the session: how a city of
 * the deep meets the wanderer (by its realm's stance toward their kind: core gen/deep-politics.ts),
 * what its wars do to its prices and its news, who is met in its tunnels, and what befalls one seized
 * at a hostile gate. The realms come with the atlas of the deep (game/deep/deep.ts).
 */
import { MONTH_S, WELCOME_OF, foesOf, friendsOf, realmStance, tunnelStrife, welcomeOf, type Strife, type Welcome } from '@worldforge/core/gen/deep-politics';
import { Body, History, Identity } from '../../actors/components/index';
import { Inventory } from '../../actors/items/inventory';
import { ITEM } from '../../actors/items/defs';
import { Needs } from '../../actors/needs';
import { personName } from '@worldforge/core/lore/names';
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { CULTURES } from '@worldforge/core/names/cultures';
import { lookFor } from '../../worker/people';
import type { DeepAtlas, DeepPlace, DeepRealmInfo, PlacedPerson } from '../../worker/protocol';
import type { PlaySession } from '../session';
import { chebXY } from '../../util';

/** What prices are raised by: a wary city's (it charges strangers more), and a city at war's. */
export const WARY_PRICE = 1.5, WAR_PRICE = 1.25;

export class DeepPolitics {
  /** Cities whose gates the wanderer has been let through (or got through) this time: by bribe, by stealth, by force. */
  readonly admitted = new Map<number, 'bribe' | 'sneak' | 'force'>();

  constructor(private readonly s: PlaySession) {}

  private get atlas(): DeepAtlas | null {
    return this.s.deep.atlas;
  }

  /** The month of the game (relations shift from month to month). */
  month(): number {
    return Math.floor(this.s.game.time / MONTH_S);
  }

  /** The wanderer's kind (human, elf, dwarf, gnome...). */
  kind(): string {
    return this.s.player?.get(Body)?.d.kind ?? 'human';
  }

  realm(id: number | undefined): DeepRealmInfo | undefined {
    return id === undefined ? undefined : this.atlas?.realms[id];
  }

  /** The cavern of a city of the deep ("deeptown12", "deeptown12~halls"). */
  nodeOf(siteId: string | undefined): number | null {
    const m = /^deeptown(\d+)/.exec(siteId ?? '');
    return m ? Number(m[1]) : null;
  }

  place(node: number | null): DeepPlace | undefined {
    return node === null ? undefined : this.atlas?.places[node];
  }

  /** How the city in a cavern meets the wanderer, and why (null: no city of a realm there). */
  welcomeAt(node: number): { welcome: Welcome; why: string; realm: DeepRealmInfo } | null {
    const p = this.place(node), r = this.realm(p?.realmId);
    if (!p?.city || !r) return null;
    return { ...this.welcomeBy(r), realm: r };
  }

  /** The wanderer's people, if a people of the deep (its template: shadowelf, deepgnome, fungusfolk, greydwarf) (U7). */
  deepPeople(): string | null {
    const ci = this.s.player?.get(Identity)?.d.culture;
    const c = ci === undefined ? undefined : CULTURES[ci];
    return c?.deep ? c.id : null;
  }

  /** The realm of the wanderer's home city, for one of the deep (U7). */
  homeRealm(): DeepRealmInfo | undefined {
    return this.deepPeople() ? this.realm(this.place(this.nodeOf(this.s.o.site.id))?.realmId) : undefined;
  }

  /** Whether the wanderer left their city as an exile (U7). */
  exile(): boolean {
    return this.s.player?.get(History)?.d.scenario === 'exile';
  }

  /**
   * How a realm meets the wanderer (U6, U7). One of the deep is met by the stance between the
   * realm and their own (their own realm welcomes them, unless they went into exile: then it is
   * wary; another of their people's realms at peace with theirs, as kin); a surface wanderer by
   * the realm's stance toward their kind.
   */
  welcomeBy(r: DeepRealmInfo): { welcome: Welcome; why: string } {
    const mine = this.deepPeople();
    if (!mine) return welcomeOf(r, this.kind(), this.month());
    const home = this.homeRealm();
    if (home && home.id === r.id) return this.exile() ? { welcome: 'wary', why: 'you left your own realm as an exile' } : { welcome: 'welcome', why: 'you are of their own realm' };
    const st = home ? this.stance(home.id, r.id) : null;
    if (st) {
      const w = WELCOME_OF[st as keyof typeof WELCOME_OF];
      return { welcome: w, why: w === 'hostile' ? `they are at ${st === 'raids' ? 'odds' : st} with ${home!.name}` : w === 'wary' ? `they keep an uneasy ${st} with ${home!.name}` : `they are at ${st} with ${home!.name}` };
    }
    if (r.template === mine) return { welcome: 'wary', why: 'you are of their people, but of another realm' };
    const enemy = (mine === 'deepgnome' && r.template === 'greydwarf') || (mine === 'greydwarf' && r.template === 'deepgnome') || (r.template === 'shadowelf' && mine !== 'shadowelf');
    return enemy ? { welcome: 'hostile', why: r.template === 'shadowelf' ? 'the shadow elves take other peoples for slaves' : 'your peoples are old enemies' } : { welcome: r.template === 'fungusfolk' ? 'welcome' : 'wary', why: r.template === 'fungusfolk' ? 'they welcome all' : 'they mistrust other peoples of the deep' };
  }

  /**
   * How the surface's towns meet one of the deep (U7): wary of all of them (dearer prices, a
   * watchful watch), and fearing the shadow elves and the grey dwarves (dearer still; some gates
   * shut to them). Null for others.
   */
  surfaceWelcome(): { feared: boolean; price: number } | null {
    const mine = this.deepPeople();
    if (!mine) return null;
    const feared = mine === 'shadowelf' || mine === 'greydwarf';
    return { feared, price: feared ? 1.5 : 1.2 };
  }

  /** Whether a surface town's gates are shut to the wanderer (one of the feared peoples of the deep; about half the towns). */
  shutTo(siteId: string): boolean {
    const w = this.surfaceWelcome();
    return !!w?.feared && (hashString(`shut#${siteId}#${this.s.o.settings.seed}`) % 100) < 50;
  }

  /** The realms a realm is at war with (or raids, or feuds with) now. */
  foes(realm: number): { realm: DeepRealmInfo; stance: string }[] {
    const rs = this.atlas?.realms ?? [];
    return foesOf(rs, realm, this.month()).map((f) => ({ realm: rs[f.realm], stance: f.stance })).filter((f) => !!f.realm);
  }

  /** The realms friendly with a realm now. */
  friends(realm: number): DeepRealmInfo[] {
    const rs = this.atlas?.realms ?? [];
    return friendsOf(rs, realm, this.month()).map((i) => rs[i]).filter(Boolean);
  }

  /** Whether a realm is at war now. */
  atWar(realm: number | undefined): boolean {
    return realm !== undefined && this.foes(realm).some((f) => f.stance === 'war');
  }

  /** What the prices of a city of the deep are raised by: for a wary city, and for one at war (1: not at all). */
  priceFactor(siteId: string | undefined): number {
    const node = this.nodeOf(siteId);
    // A surface town, to one of the deep (U7).
    if (node === null) return siteId ? this.surfaceWelcome()?.price ?? 1 : 1;
    const w = this.welcomeAt(node);
    return (w && w.welcome !== 'welcome' ? WARY_PRICE : 1) * (this.atWar(this.place(node)?.realmId) ? WAR_PRICE : 1);
  }

  /** Who holds or fights over a tunnel of the atlas now. */
  strife(ti: number): { strife: Strife; by?: DeepRealmInfo; against?: DeepRealmInfo } {
    const a = this.atlas, p = a?.paths[ti];
    if (!a || !p) return { strife: 'quiet' };
    const ra = a.places[p.a]?.realmId, rb = p.b >= 0 ? a.places[p.b]?.realmId : undefined;
    const t = tunnelStrife(a.realms, ra, rb, this.month());
    return { strife: t.strife, by: this.realm(t.by), against: this.realm(t.against) };
  }

  /** The stance between two realms now. */
  stance(a: number, b: number): string | null {
    return realmStance(this.atlas?.realms ?? [], a, b, this.month());
  }

  /**
   * The war news of a city of the deep, for its account and its notice boards: whom its realm is at
   * war with, raids or feuds with, and who its friends are.
   */
  news(siteId: string): string[] {
    const node = this.nodeOf(siteId), p = this.place(node), r = this.realm(p?.realmId);
    if (!p || !r) return [];
    const out: string[] = [];
    for (const f of this.foes(r.id)) {
      out.push(f.stance === 'war' ? `${r.name} is at war with ${f.realm.name}: the gates are doubled, and the tunnels toward the ${f.realm.people} are fought over.`
        : f.stance === 'raids' ? `Raiders go out from ${r.name} against ${f.realm.name}, and come back with slaves, or do not come back.`
          : `${r.name} and ${f.realm.name} keep a bitter feud; blood has been shed in the tunnels between them.`);
    }
    const fr = this.friends(r.id);
    if (fr.length) out.push(`${r.name} keeps friendship with ${fr.map((x) => x.name).join(' and ')}.`);
    return out;
  }

  /** Patrols, raiders and war bands met in the tunnels and set down beside the wanderer (with the session's other people). */
  private bands: PlacedPerson[] = [];

  people(): PlacedPerson[] {
    return this.watcher ? [...this.bands, this.watcher.p] : this.bands;
  }

  /** The warden of a wary city who follows the wanderer about its streets (U6), and the city's node. */
  private watcher: { p: PlacedPerson; node: number; movedAt: number } | null = null;

  /**
   * After each action (game/session.ts): in a wary city of the deep, on foot at its level, one of its
   * wardens keeps three to six steps behind the wanderer, and goes back to the gate when they leave
   * (docs/design/underworld.md, U6: a warden who follows a wary wanderer).
   */
  watch(): void {
    const s = this.s, g = s.game;
    const town = g.hud.town, node = s.state.mode === 'local' ? this.nodeOf(town?.id) : null;
    const w = node !== null ? this.welcomeAt(node) : null;
    // (A city of the deep is the town about the wanderer only at its own level: game/game.ts.)
    const wary = node !== null && w?.welcome === 'wary';
    if (!wary || (this.watcher && this.watcher.node !== node)) {
      if (this.watcher) {
        const r = [...s.people.everyone()].find((x) => x.p.id === this.watcher!.p.id);
        if (r) {
          r.kept = undefined;
          r.gone = true;
        }
        if (s.state.mode === 'local' && r?.present) g.say(`The warden who followed you turns back toward the gate.`);
        this.watcher = null;
      }
      if (!wary) return;
    }
    const me = { x: g.px, y: g.py, z: g.z };
    if (!this.watcher) {
      const realm = w!.realm, ci = realm.culture, seed = s.o.settings.seed;
      const r = mulberry32(hashString(`${seed}#watcher#${node}#${Math.floor(g.time / 86400)}`)), female = r() < (realm.template === 'shadowelf' ? 0.6 : 0.25);
      const nm = personName(ci, female, r), age = 22 + Math.floor(r() * 30);
      const p: PlacedPerson = {
        id: `watcher:${node}`, name: nm.full, given: nm.given, female, age, culture: ci, people: CULTURES[ci]?.people ?? realm.people, trade: 'warden', role: 'member',
        traits: [], means: 'middling', household: `the wardens of ${realm.name}`, homeId: `watcher:${node}`, homeName: `the wardens of ${realm.name}`, ties: [],
        template: 'guard', day: 0, plan: [{ from: 0, to: 24, act: 'work', place: 'out', at: me }], home: me, at: null, facing: 's',
        look: lookFor(seed, ci, { female, age }, 'plain', r),
      };
      this.watcher = { p, node: node!, movedAt: g.time };
    }
    const wt = this.watcher;
    let res = [...s.people.everyone()].find((x) => x.p.id === wt.p.id);
    if (!res?.present) res = s.people.bring(wt.p, g, me, 3, 6, () => g.dice.random()) ?? undefined;
    if (!res) return;
    res.kept = 'follow';
    // Keeping three to six steps behind: closer only when the wanderer gets more than six ahead.
    if (!res.fight && !res.plight) {
      let steps = Math.min(8, Math.max(1, Math.round((g.time - wt.movedAt) / 1.2)));
      while (steps-- > 0 && chebXY(res.x, res.y, me.x, me.y) > 4) if (!s.people.chase(res, g, me)) break;
    }
    wt.movedAt = g.time;
    wt.p.at = { x: res.x, y: res.y, z: res.z };
  }

  /** The warden following the wanderer, if one is (for talk and tests). */
  watcherId(): string | null {
    return this.watcher?.p.id ?? null;
  }

  /** The bands are left behind (the wanderer goes on by the travel map of the deep). */
  leave(): void {
    this.bands = [];
  }

  /**
   * A band of a realm met in the tunnels, set down about the wanderer on the local map: a patrol
   * (the realm's wardens, who keep the peace), or raiders and a war band who come at the wanderer
   * (as robbers do: world/strife.ts). Returns how many were placed.
   */
  summonBand(realm: DeepRealmInfo, what: 'patrol' | 'raiders' | 'war band', hostile: boolean, n: number): number {
    const g = this.s.game, seed = this.s.o.settings.seed, ci = realm.culture;
    const r = mulberry32(hashString(`${seed}#deepband#${realm.id}#${Math.floor(g.time)}`));
    const band = `deepband:${realm.id}:${Math.floor(g.time)}`;
    let head = '', placed = 0;
    for (let i = 0; i < n; i++) {
      const female = r() < (realm.template === 'shadowelf' ? 0.6 : 0.2), nm = personName(ci, female, r), age = 20 + Math.floor(r() * 40);
      if (!i) head = nm.given;
      const id = `${band}#${i}`;
      const here = { x: g.px, y: g.py, z: g.z };
      const p: PlacedPerson = {
        id, name: nm.full, given: nm.given, female, age, culture: ci, people: CULTURES[ci]?.people ?? realm.people,
        trade: what === 'patrol' ? (i === 0 ? 'captain of the patrol' : 'warden') : what === 'raiders' ? (i === 0 ? 'raid-leader' : 'raider') : i === 0 ? 'war captain' : 'warrior',
        role: i === 0 ? 'head' : 'member', traits: [], means: 'middling', household: `the ${what} of ${head}`, homeId: band, homeName: `a ${what} of ${realm.name}`, ties: [],
        template: hostile ? 'bandit' : 'guard', day: 0, plan: [{ from: 0, to: 24, act: 'work', place: 'out', at: here }], home: here, at: null, facing: 's',
        look: lookFor(seed, ci, { female, age }, 'rough', r),
      };
      const res = this.s.people.summon(p, g, here, 3, 7, () => g.dice.random());
      if (!res) continue;
      p.at = { x: res.x, y: res.y, z: g.z };
      p.home = p.at;
      res.p = p;
      this.bands.push(p);
      placed++;
    }
    return placed;
  }

  /**
   * Seized at a hostile gate (or by raiders): stripped of weapons and coin, and put to work in chains
   * for some days, fed little; then let go or escaped, thrown out at the cavern's edge. Returns what
   * is told.
   */
  seized(by: string): string {
    const g = this.s.game, a = this.s.player, inv = a?.get(Inventory), needs = a?.get(Needs);
    let weapons = 0;
    if (inv) {
      for (const it of [...inv.d.items]) if (ITEM.get(it.def)?.kind === 'weapon') {
        inv.drop(it.uid);
        weapons++;
      }
    }
    const coin = inv?.loseAll() ?? 0;
    const days = 2 + (Math.floor(g.time / 3600) % 3);
    // Days in chains: work by day, sleep on the stones by night, scraps and water morning and evening.
    for (let h = 0; h < days * 24; h += 6) {
      g.activity = h % 24 >= 12 ? 'sleep' : 'work';
      g.time += 6 * 3600;
      g.updateHud();
      if (h % 12 === 0) {
        needs?.eat(500, 0.4);
        needs?.drink(0.8);
      }
    }
    g.activity = 'rest';
    a?.changed();
    return `${by} take you. They strip you of ${weapons ? 'your weapons' : 'what you carry'}${coin ? ' and your coin' : ''}, and put you to work in chains for ${days} days. On the ${days === 2 ? 'second' : days === 3 ? 'third' : 'fourth'} night, in the change of the watch, you slip your chain and get out to the edge of the cavern.`;
  }
}
