/**
 * A siege, from both sides of the wall (docs/design/armies.md, stage A5; rules/battle.ts, a day's work in it; the sieges themselves,
 * game/war/campaigns.ts; the barred gates, game/war/aftermath.ts).
 *
 * - **The lines** about a besieged town are crossed on foot, or not at all: no road, caravan or ship goes through them (`game/travel/travel.ts`).
 *   The pickets see who crosses, by day sooner than by night; they take food and coin from a stranger, and know an enemy.
 * - **With those outside:** ditches, mines, shooting, and the postern by night, for one who serves in that army.
 * - **With those within:** the wall watched and mended, the mines listened for, a sortie, food given; for anybody who is in there with them.
 *   The town remembers who did it, and pays what it can when the army has gone.
 */
import { check } from '../../actors/checks';
import { Health } from '../../actors/health';
import { Inventory } from '../../actors/items/inventory';
import { makeItem } from '../../actors/items/item';
import * as B from '../../rules/battle';
import { bearing, cap, compassWord, DAY, kmBetween } from '../../util';
import type { MarketNode, PlacedPerson, SitePlace } from '../../worker/protocol';
import { sharable, shareFood } from '../events/shared';
import { someone } from '../quests/deeds';
import { moneyWords } from '../quests/words';
import type { PlaySession } from '../session';
import type { Army } from './campaigns';

export interface SiegesData {
  /** The day's work done, till when; what one has done for towns besieged, by their id, and whose they were. */
  worked: number;
  stood: Record<string, { merit: number; realm: number; name: string }>;
}
export interface Said { id: string; label: string; why: string | null }

const WALL = /^(barracks|command|keep|castle|citadel|gate|townhall|watchhouse|moot hall)$/;
/** Past the line by so much (km) before it is crossed again. */
const SLACK = 0.03;

export class Sieges {
  d: SiegesData = { worked: 0, stood: {} };
  /** The side of the lines the wanderer was on when last looked at. */
  private was: { town: string; in: boolean } | null = null;
  private pickets: PlacedPerson[] = [];

  constructor(private readonly s: PlaySession) {}

  private get now(): number {
    return this.s.game.time;
  }
  private dark(): boolean {
    const h = (this.now % DAY) / 3600;
    return h >= 21 || h < 5;
  }

  // ---- The lines ------------------------------------------------------------------------------------------

  /** The besieged town in whose lines a place is. */
  lines(lon: number, lat: number, more = 0): MarketNode | null {
    for (const m of this.s.campaigns.beset()) if (kmBetween(lon, lat, m.lon, m.lat) < B.linesKm(m.pop) + more) return m;
    return null;
  }
  /** Why the road cannot be taken from where the wanderer is: the lines are about them. */
  shut(): string | null {
    const [lon, lat] = this.s.travel.party(), m = this.s.game.z !== null && this.s.belowLand() ? null : this.lines(lon, lat), a = m && this.s.campaigns.besieger(m.id);
    if (!m || !a) return null;
    const cos = Math.cos((lat * Math.PI) / 180), way = compassWord(bearing((lon - m.lon) * cos || 1e-9, lat - m.lat)), left = Math.max(50, Math.round((B.linesKm(m.pop) - kmBetween(lon, lat, m.lon, m.lat)) * 20) * 50);
    return `The lines of ${this.s.campaigns.name(a.realm)} are all about ${m.name}, and no road goes through them. You must get past them on foot first: the nearest way is ${way}, some ${left} metres.`;
  }
  /** Coming up to the lines by the road, from outside: how the journey stops. */
  bars(lon: number, lat: number): string | null {
    const at = this.s.travel.party(), m = this.lines(lon, lat), a = m && this.s.campaigns.besieger(m.id);
    // (One who was within them as they were drawn is let go on out.)
    if (!m || !a || this.lines(...at)?.id === m.id) return null;
    return `The road is stopped with carts and a ditch. ${cap(this.s.campaigns.name(a.realm))} has its lines about ${m.name}, and nobody goes through by the road. What way there is from here is on foot.`;
  }
  /** The lines to be gone round, for the planning of a way (game/travel/travel.ts). */
  areas(): { lon: number; lat: number; km: number }[] {
    const [lon, lat] = this.s.travel.party();
    return this.s.campaigns.beset().filter((m) => kmBetween(lon, lat, m.lon, m.lat) < 600).map((m) => ({ lon: m.lon, lat: m.lat, km: B.linesKm(m.pop) }));
  }

  /** Each turn on the land: the lines crossed. */
  turn(): void {
    const s = this.s;
    if (s.state.mode !== 'local' || s.game.z !== null || s.state.dead || s.battles.b) return;
    const [lon, lat] = s.travel.party(), was = this.was, near = this.lines(lon, lat, 1);
    if (!near) return void (this.was = null);
    const d = kmBetween(lon, lat, near.lon, near.lat) - B.linesKm(near.pop), within = was?.town === near.id && Math.abs(d) < SLACK ? was.in : d < 0;
    this.was = { town: near.id, in: within };
    if (was?.town === near.id && was.in !== within) this.crosses(near, within);
  }
  private crosses(m: MarketNode, within: boolean): void {
    const s = this.s, a = s.campaigns.besieger(m.id), p = s.player, g = s.game;
    if (!a || !p) return;
    if (s.soldiering.serves(a.realm)) return void g.say(within ? 'The picket knows you, and lets you by. "Mind the wall," he says. "They have a man who is good."' : 'The picket knows you, and lets you by.');
    const dc = B.PICKET.dc - (this.dark() ? B.PICKET.dark : 0) - (g.sneaking ? 15 : 0);
    if (check(p, 'sneak', { difficulty: dc, now: this.now }).ok) return void g.say('You go through between two fires. At one they are singing, and at the other they wish they would not.');
    const v = s.soldiering.d.v;
    if (v && v.kind !== 'job' && s.realms.enemies(a.realm).includes(v.realm)) {
      g.say('"Who is that?" Somebody says your name, and whose coat it is that you wear. They come at you.');
      return this.fall(a);
    }
    const inv = p.need(Inventory);
    let n = 0;
    while (n < B.PICKET.food && sharable(inv) && shareFood(p)) n++;
    const coin = Math.min(B.PICKET.coin, inv.money());
    if (coin) inv.pay(coin);
    p.changed();
    g.say(`A picket has you by the arm. They go through what you carry${n || coin ? `, and keep ${[...(n ? [n > 1 ? 'some of the food' : 'what was on top, to eat'] : []), ...(coin ? [moneyWords(coin)] : [])].join(' and ')}` : ', and are sorry for you'}. "${within ? 'In you go. You will not like it.' : 'Out, are you? That is one less for them to feed. I should stop you.'}"`);
  }
  /** Three of a picket, upon one they know for an enemy. */
  private fall(a: Army): void {
    const s = this.s, g = s.game;
    this.pickets = [];
    for (let i = 0; i < 3; i++) {
      const p: PlacedPerson = { ...someone({ s }, `picket:${a.id}:${Math.floor(this.now)}`, 'foe', i, 'spearman', { x: g.px, y: g.py, z: null }), template: 'bandit', homeId: 'war:picket', skill: 38, culture: s.realms.realm(a.realm)?.culture ?? 0 };
      const r = s.people.bring(p, g, { x: g.px, y: g.py, z: null }, 4, 9, () => g.dice.random()), inv = r?.actor.get(Inventory);
      if (!r) continue;
      if (inv && !inv.held('right')) inv.put(makeItem('spear', { quality: 'common' }), { at: 'hand', hand: 'right' });
      this.pickets.push(p);
      s.strife.start(r, 'kill', 'player', this.now);
    }
  }
  people(): PlacedPerson[] {
    return this.s.state.mode === 'local' ? this.pickets : [];
  }

  // ---- A day's work ------------------------------------------------------------------------------------------

  private offers(inside: boolean): Said[] {
    const s = this.s, tired = this.now < this.d.worked ? 'You have done a day\'s work in it already.' : null;
    return Object.entries(B.TASKS).filter(([, t]) => t.in === inside).map(([id, t]) => ({
      id, label: `${t.label} (${id === 'give' ? 'what you can spare' : `${t.hours} hours${t.night ? ', by night' : ''}`})`,
      why: id === 'give' ? (sharable(s.player?.get(Inventory)) ? null : 'You have nothing to eat with you.') : tired ?? (t.bow && !s.battles.hasBow() ? 'You have nothing to shoot with.' : null),
    }));
  }
  /** With those outside, asked of their sergeant or marshal (game/war/soldiering.ts). */
  outside(a: Army): Said[] {
    return a.siege ? this.offers(false).map((o) => ({ ...o, id: `so:siege:${o.id}` })) : [];
  }
  /** With those within, at a gate, a keep or a barracks (screens/place-scene.ts). */
  optionsAt(p: SitePlace, site: string): { id: string; label: string; why?: string }[] {
    const a = this.s.campaigns.besieger(site);
    if (!a || !WALL.test(p.role ?? p.kind) || this.s.soldiering.serves(a.realm) || !this.s.aftermath.within(site)) return [];
    return this.offers(true).map((o) => ({ id: `wall:${o.id}`, label: o.label, why: o.why ?? undefined }));
  }

  /** Does a day's work of it, on one side or the other; what came of it. */
  work(id: string, a: Army, town: { id: string; name: string }): string {
    const s = this.s, t = B.TASKS[id], g = s.game, p = s.player, sg = a.siege;
    if (!t || !p || !sg || this.offers(t.in).find((o) => o.id === id)?.why) return '';
    if (id === 'give') {
      let n = 0;
      while (n < 8 && shareFood(p)) n++;
      p.changed();
      sg.stores += B.DOES.give.stores! * (n > 3 ? 2 : 1);
      s.law.deed(town, 'gave bread in the siege', 6 + n, this.now);
      s.company.mind.saw('mercy');
      this.stood(town.id, t.merit + n);
      return t.good;
    }
    // (What is done by night waits for it.)
    const h = (this.now % DAY) / 3600, wait = t.night && !this.dark() ? 22 - h : 0;
    g.activity = 'work';
    for (let k = 0; k < Math.ceil(wait + t.hours); k++) {
      g.time += 3600;
      g.updateHud();
      if (s.state.dead || a.siege !== sg || s.battles.b) return 'There is no more time for that now.';
    }
    this.d.worked = this.now + 10 * 3600;
    const grade = check(p, s.battles.skill(t.skill), { difficulty: t.dc, now: this.now }).grade, ok = grade === 'fine' || grade === 'success', sev = Math.round(t.risk * B.HURT[grade]);
    if (sev >= 1) p.get(Health)?.hurt({ kind: t.skill === 'mining' ? 'bruise' : 'cut', sev, region: 'torso', cause: 'the siege', now: this.now });
    const merit = Math.round(t.merit * B.EARNED[grade]), x = B.DOES[id];
    if (ok) {
      sg.stores = Math.max(0, sg.stores + (x.stores ?? 0));
      sg.garrison = Math.max(20, Math.round(sg.garrison * (1 + (x.garrison ?? 0))));
      if (id !== 'postern') sg.breach = Math.max(-0.1, Math.min(B.BREACH_MOST, (sg.breach ?? 0) + (x.breach ?? 0)));
      a.food = Math.max(1, a.food + (x.food ?? 0));
      a.spirit = Math.max(5, Math.min(95, a.spirit + (x.spirit ?? 0)));
    }
    p.changed();
    if (t.in) this.stood(town.id, merit);
    else s.soldiering.credit(merit, ok ? 1 : 0);
    if (id === 'postern' && ok) {
      s.reputation.deed('warrior', 8, 4);
      s.campaigns.assault(a, B.DOES.postern.breach!);
      s.battles.tick();
    }
    return ok ? t.good : grade === 'near' ? 'It is a day\'s work, and nobody could say what it has changed.' : t.ill;
  }
  /** At a place within (screens/place-scene.ts). */
  act(id: string, site: { id: string; name: string }): string {
    const a = this.s.campaigns.besieger(site.id);
    return a ? this.work(id.slice(5), a, site) : '';
  }

  /** What one has done for a town on its wall. */
  stood(town: string, merit: number): void {
    const m = this.s.markets.at(town);
    if (!m || merit <= 0) return;
    const x = (this.d.stood[town] ??= { merit: 0, realm: m.realm, name: m.name });
    x.merit += merit;
  }
  /** Each hour: a siege over, and what the town makes of those who stood in it. */
  tick(): void {
    const s = this.s;
    for (const [id, x] of Object.entries(this.d.stood)) {
      if (s.campaigns.besieger(id) || s.campaigns.d.pending?.town === id || s.battles.b) continue;
      delete this.d.stood[id];
      if (s.markets.at(id)?.realm !== x.realm || x.merit < 2) continue;
      const pay = Math.round(x.merit * B.THANKS);
      s.player?.get(Inventory)?.earn(pay);
      s.player?.changed();
      s.law.deed({ id, name: x.name }, 'stood with them in the siege', Math.min(60, 10 + x.merit), this.now);
      s.reputation.deed('hero', Math.min(12, 2 + x.merit / 4), 4, s.reputation.scopeOf(id));
      s.game.say(`The siege of ${x.name} is over, and it is still ${x.name}. The council has a list of those who were on the wall, and you are on it: ${moneyWords(pay)}, and a speech, which you are spared.`);
    }
  }

  export(): SiegesData | undefined {
    return this.d.worked > this.now || Object.keys(this.d.stood).length ? this.d : undefined;
  }
  import(d: SiegesData | undefined): void {
    this.d = { worked: d?.worked ?? 0, stood: d?.stood ?? {} };
    this.was = null;
    this.pickets = [];
  }
}
