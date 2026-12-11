/**
 * Events and ad-hoc quests (docs/design/quests.md, The storyteller; stage Q4): things that happen
 * about the wanderer, with their people placed in the world to be walked up to, talked with, helped,
 * fought or left be.
 *
 * - **The storyteller** keeps the pace: after an event, a quiet stretch (a day or two); between
 *   events, most of a day, shorter for one who is poor (more work comes their way), longer for one
 *   who is hurt (no ambushes or chases for them); never more than one pressing event at once. What
 *   happens is chosen by where the wanderer is (a road, the wilds, a settlement), by their life (a
 *   rival, a feud, the people who might write), and not the same kind twice in a few days.
 * - **On the road and in the wilds:** a carter with a wheel off (Carpentry or Strength: help mend it
 *   for a few coins); a wounded traveller (tend them, or rob them where they lie); a shepherd's child
 *   whose flock a beast is at (a bounty, to be done within a day); a pedlar with wares and news; a
 *   merchant's caravan halted by the way (wares, news, and perhaps work: the merchant may want an
 *   escort); a lost pilgrim asking the way (Survival or Cartography to set them right; they may ask
 *   to be taken to the town).
 * - **Rivals and feuds:** a rival met away from home, coming up to have it out (the rival's quest
 *   again, if it was not settled in peace); men of a feuding house who set on the wanderer.
 * - **Word from the life:** a messenger who finds the wanderer with a letter (a parent ill, a
 *   creditor's reminder, a love writing again, a contact asking a favour in return), read to the
 *   wanderer by the messenger if they cannot read.
 * - **In town:** a thief running from a stall with a purse (catch them, and the stall-holder pays);
 *   a brawl between two; a house on fire (help with the buckets); a festival. After dark (from play,
 *   30 November 2026; backlog I7): a cry for help, footpads robbing someone in the street (beat
 *   them off, and be thanked and paid); a drunk who picks a fight.
 *
 * Travelling the roads, an event due stops the journey and sets the wanderer down on the local map,
 * as robbers do. Events, their people and the storyteller's clock are kept in a save.
 *
 * Proposed numbers, to tune in play.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { CULTURES } from '@worldforge/core/names/cultures';
import { GROUND_TILES } from '@worldforge/core/local/tiles';
import { check, DC } from '../actors/checks';
import { Skills, type Moodlet } from '../actors/components';
import { Inventory } from '../actors/items/inventory';
import { tieKey } from '../actors/creation/hooks';
import type { Resident } from '../world/population';
import { healthOf } from '../world/folk-fight';
import type { PlacedPerson, RouteStep, Spot } from '../worker/protocol';
import { lookFor } from '../worker/people';
import { bearing, compassWord, listAnd } from '../util';
import { GOOD, GOODS } from '../actors/data/goods';
import { TEMPLATE_BY_ID } from './quests/templates';
import { RATIONS } from './desertion';
import { moneyWords, type Quest, type QuestOption, type RoleRef } from './quests';
import type { PlaySession } from './session';

export type EventKind = 'cart' | 'wounded' | 'wolfboy' | 'pedlar' | 'rival' | 'feud' | 'messenger' | 'thief' | 'brawl' | 'fire' | 'festival' | 'caravan' | 'lost' | 'cry' | 'drunk' | 'collector' | 'patrol' | 'camp';
type Where = 'road' | 'wilds' | 'town';

/** A person of an event, by their part in it. */
export interface EventPerson {
  part: string;
  p: PlacedPerson;
}

export interface EventData {
  id: string;
  kind: EventKind;
  where: Where;
  began: number;
  /** When its people go their way (s). */
  ends: number;
  state: 'pending' | 'on' | 'done';
  people: EventPerson[];
  /** What has been done in it (helped, delivered, caught), a quest it began, and its seed. */
  done?: string;
  quest?: string;
  seed: number;
  /** The tie it is about (a rival, a feud). */
  tie?: string;
  /** A caravan's load (E3: game/markets.ts `caravan`): where from and bound for, and its goods (units, and their price there). */
  cargo?: { from: string; to: string; goods: { good: string; units: number; price: number }[] };
}

export interface EventsData {
  nextAt: number;
  last: Partial<Record<EventKind, number>>;
  list: EventData[];
}

/** What can happen where, and how often (weights), before the storyteller's adjustments. */
const WEIGHTS: Record<Where, Partial<Record<EventKind, number>>> = {
  road: { cart: 3, wounded: 2, wolfboy: 2, pedlar: 2, rival: 2, feud: 1, messenger: 2, caravan: 2, lost: 1 },
  wilds: { wounded: 2, wolfboy: 2, rival: 1, feud: 1, messenger: 1, lost: 2 },
  town: { thief: 3, brawl: 2, fire: 1, festival: 1, messenger: 2, rival: 2, cry: 3, drunk: 3, collector: 8 },
};
/** Hours between events (most of a day), and the quiet after one (a day or two); the first not before half a day. */
const GAP_H = 20, QUIET_H = [24, 48], FIRST_H = 12;
/** Days before the same kind happens again. */
const AGAIN_D = 3;
/** How long an event's people stay about (hours). */
const STAYS_H: Record<EventKind, number> = { cart: 4, wounded: 6, wolfboy: 24, pedlar: 3, rival: 2, feud: 1, messenger: 3, thief: 1, brawl: 1, fire: 2, festival: 24, caravan: 3, lost: 4, cry: 1, drunk: 1, collector: 2, patrol: 2, camp: 12 };
/** A realm at war (game/realms.ts): its patrols on the roads, its camps by them (weights); a deserter known by a patrol's sergeant, and by a camp's soldiers (each hour near it). */
const WAR_W = { patrol: 3, camp: 1.5 }, KNOWN_PATROL = 0.5, KNOWN_CAMP = 0.5;
/** A month's service with the army, and its pay (copper). */
const ENLIST_D = 30, ENLIST_PAY = 60;
/** What happens in a town only after dark (20:00 to 05:00), and only by day. */
const NIGHT = new Set<EventKind>(['cry', 'drunk']), DAY = new Set<EventKind>(['thief', 'fire', 'festival']);
/** Events that press on the wanderer (only one at a time). */
const PRESSING = new Set<EventKind>(['cart', 'wounded', 'wolfboy', 'rival', 'feud', 'messenger', 'thief', 'brawl', 'fire', 'lost', 'cry', 'drunk', 'collector', 'patrol']);
/** Kinds that bring danger or a chase (not for one who is hurt). */
const ROUGH = new Set<EventKind>(['feud', 'thief', 'cry', 'drunk', 'collector']);

export class Events {
  list: EventData[] = [];
  nextAt = -1;
  private last: Partial<Record<EventKind, number>> = {};
  /** A road event to begin once the wanderer is set down on the local map. */
  private wanted: EventKind | null = null;
  /** What follows from each letter on its way (made when the messenger hands it over). */
  private letters = new Map<string, () => Quest | null>();

  constructor(private readonly s: PlaySession) {}

  private get g() {
    return this.s.game;
  }

  /** The people of events under way (kept in the world by the population each time it is asked). */
  people(): PlacedPerson[] {
    return this.list.filter((e) => e.state === 'on').flatMap((e) => e.people.map((x) => x.p));
  }

  /** An event under way that presses on the wanderer. */
  pressing(): EventData | undefined {
    return this.list.find((e) => e.state !== 'done' && PRESSING.has(e.kind));
  }

  private resident(id: string): Resident | undefined {
    return [...this.s.people.everyone()].find((r) => r.p.id === id);
  }

  /** Where the wanderer is, for what can happen: a settlement, a road or track close by, or the wilds. */
  where(): Where {
    const g = this.g;
    if (this.s.justice.settlement()) return 'town';
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      const n = GROUND_TILES[g.map.groundAt(g.px + dx, g.py + dy, null)]?.name ?? '';
      if (/^(road|track|cobbles|path|bridge)$/.test(n)) return 'road';
    }
    return 'wilds';
  }

  /** How the wanderer fares: hurt (bleeding, in pain), poor, settled in one place a while. */
  private faring(): { hurt: boolean; poor: boolean } {
    const h = this.s.health();
    const copper = this.s.player?.get(Inventory)?.money() ?? 0;
    return { hurt: !!h && (h.bleeding() > 40 || h.pain() > 0.3), poor: copper < 20 };
  }

  /** The kinds that can happen here and now, with their weights. */
  candidates(where: Where): [EventKind, number][] {
    const { hurt, poor } = this.faring(), now = this.g.time;
    const out: [EventKind, number][] = [];
    for (const [k, w0] of Object.entries(WEIGHTS[where]) as [EventKind, number][]) {
      let w = w0;
      if ((this.last[k] ?? -1e12) > now - AGAIN_D * 86400) continue;
      if (hurt && ROUGH.has(k)) continue;
      // The town by night: a cry for help, a drunk spoiling for a fight; by day, its markets and fires.
      const hour = (now % 86400) / 3600, dark = hour >= 20 || hour < 5;
      if ((NIGHT.has(k) && !dark) || (DAY.has(k) && dark)) continue;
      if (poor && (k === 'cart' || k === 'wolfboy' || k === 'fire')) w *= 2;
      if (k === 'rival' && !this.rivalAway()) continue;
      if (k === 'feud' && !this.feudAway()) continue;
      if (k === 'messenger' && !this.s.life.ties().length) continue;
      // Men of a house come to collect a debt overdue to it, in its town (game/vice.ts; N5).
      if (k === 'collector' && !this.collectorDebt()) continue;
      if (k === 'wolfboy' && !(this.s.quests.countryOf(this.s.quests.hereKey().key)?.beasts ?? []).some((b) => /wolf|bear|lynx|fox|lion|hyena|wolverine/.test(b.id))) continue;
      out.push([k, w]);
    }
    // A realm at war: its patrols on the roads, and its camps by them (from 10 December 2026).
    const war = this.warHere();
    if (war && where !== 'town') {
      for (const k of ['patrol', 'camp'] as const) {
        if ((this.last[k] ?? -1e12) > now - (k === 'camp' ? AGAIN_D : 1) * 86400) continue;
        if (k === 'patrol' && where !== 'road') continue;
        out.push([k, WAR_W[k]]);
      }
    }
    return out;
  }

  /** The realm the wanderer is in, if it is at war (game/realms.ts). */
  warHere(): { id: string; name: string } | null {
    const r = this.s.desertion.here();
    return r && this.s.realms.atWar(this.s.desertion.realmNo(r.id)) ? r : null;
  }

  /** The realm an event's soldiers serve (kept in its tie). */
  private realmOf(e: EventData): { id: string; name: string } {
    const [id, ...name] = (e.tie ?? '').split('|');
    return { id, name: name.join('|') || 'the realm' };
  }

  /** The soldiers of an event, as residents. */
  private soldiers(e: EventData): Resident[] {
    return e.people.filter((x) => x.part === 'sergeant' || x.part === 'soldier').map((x) => this.resident(x.p.id)).filter((r): r is Resident => !!r);
  }

  /** A deserter known: the soldiers come to take them (world/strife.ts; taken, game/desertion.ts). */
  private seize(e: EventData, by: Resident): void {
    e.done = 'seize';
    e.ends = this.g.time + 3600;
    this.g.say(`${by.p.given} stares at you. "I know that face. You are the one who ran from the colours of ${this.realmOf(e).name}! Take the deserter!" (Yield to go quietly.)`);
    for (const r of this.soldiers(e)) this.s.strife.start(r, 'arrest', 'player', this.g.time);
  }

  /** A debt overdue to a house of this town (game/vice.ts), for its men to collect. */
  private collectorDebt() {
    const town = this.s.justice.settlement();
    return town ? this.s.vice.overdueIn(town.id) : undefined;
  }

  /** A rival not at peace, who lives elsewhere than here. */
  private rivalAway() {
    return this.enemy('rival');
  }

  private feudAway() {
    return this.enemy('feud');
  }

  private enemy(kind: 'rival' | 'feud') {
    const town = this.s.justice.settlement();
    const t = this.s.life.ties().find((x) => x.kind === kind && x.alive !== false);
    const at = t ? this.s.life.people.get(tieKey(t)) : undefined;
    if (!t || !at || at.siteId === town?.id) return null;
    const tpl = kind === 'feud' ? 'tpl_feud' : 'tpl_rival';
    const peace = this.s.quests.list.some((q) => q.template === tpl && q.giver.id === at.key && q.state === 'done' && /^(peace|wergild|warn)$/.test(q.facts[q.facts.length - 1]?.why ?? ''));
    return peace ? null : { t, at };
  }

  /** Each turn: events under way go on; one due begins. */
  run(): void {
    const g = this.g, now = g.time;
    if (this.nextAt < 0) this.nextAt = now + FIRST_H * 3600;
    for (const e of this.list) if (e.state !== 'done') this.tick(e);
    this.list = this.list.filter((e) => e.state !== 'done' || now - e.ends < 86400);
    if (this.s.state.mode !== 'local' || this.s.state.dead || g.z !== null) return;
    if (this.wanted) {
      const k = this.wanted;
      this.wanted = null;
      void this.begin(k, this.where());
      return;
    }
    if (now < this.nextAt || this.pressing() || [...this.s.people.all()].some((r) => r.fight?.foe === 'player')) return;
    const where = this.where();
    const rnd = mulberry32(hashString(`${this.s.o.settings.seed}#event#${Math.floor(now / 3600)}`));
    const c = this.candidates(where);
    this.nextAt = now + GAP_H * 3600 * (0.6 + rnd() * 0.8) * (this.faring().hurt ? 1.5 : this.faring().poor ? 0.75 : 1);
    if (!c.length) return;
    let roll = rnd() * c.reduce((a, [, w]) => a + w, 0);
    const kind = c.find(([, w]) => (roll -= w) < 0)?.[0] ?? c[0][0];
    void this.begin(kind, where);
  }

  /**
   * On the road: an event due stops the journey, and the wanderer is set down on the local map for it
   * (as for robbers: game/justice.ts).
   */
  roadside(st: RouteStep): void {
    const now = this.g.time;
    if (this.nextAt < 0 || now < this.nextAt || this.pressing() || this.s.state.dead) return;
    if (st.way !== 'road' && st.way !== 'track') return;
    if (this.g.dice.random() > 0.15) return;
    const c = this.candidates('road').filter(([k]) => k !== 'messenger');
    if (!c.length) return;
    this.wanted = c[Math.floor(this.g.dice.random() * c.length)][0];
    this.s.travel.stop();
    setTimeout(() => {
      if (this.s.state.mode === 'travel' && !this.s.state.dead) this.s.toLocal();
    }, 0);
  }

  // ---- Beginning an event ------------------------------------------------------------------------------

  /** A person for an event: of the people about (or the town's), named, dressed for their part. */
  private async folk(part: string, trade: string, o: { female?: boolean; age?: number; rough?: boolean; id?: string; name?: string; template?: string } = {}): Promise<PlacedPerson> {
    const g = this.g, seedS = this.s.o.settings.seed;
    const like = [...this.s.people.all()][0];
    const ci = like?.p.culture ?? this.s.townCulture() ?? 0;
    const female = o.female ?? g.dice.random() < 0.4;
    let name = o.name;
    if (!name) {
      const names = this.s.world.names ? await this.s.world.names(ci, `${seedS}#event#${part}#${Math.floor(g.time)}`, 1).catch(() => null) : null;
      name = (female ? names?.female[0]?.full : names?.male[0]?.full) ?? (female ? 'Una' : 'Arn');
    }
    const age = o.age ?? 20 + Math.floor(g.dice.random() * 35);
    const id = o.id ?? `ev:${part}:${Math.floor(g.time)}:${Math.floor(g.dice.random() * 1e6)}`;
    const here: Spot = { x: g.px, y: g.py, z: null };
    return {
      id, name, given: name.split(' ')[0], female, age, culture: ci, people: CULTURES[ci]?.people ?? 'the folk', trade, role: 'head', traits: [],
      means: 'poor', household: `the household of ${name}`, homeId: id, ties: [], template: o.template ?? 'craft', day: 0,
      plan: [{ from: 0, to: 24, act: 'work', place: 'out', at: null }], home: here, at: null, facing: 's',
      look: lookFor(seedS, ci, { female, age }, o.rough ? 'rough' : 'plain', mulberry32(hashString(`${seedS}#looks#${id}`))),
    };
  }

  /** Sets an event's person down near the wanderer, out of sight: standing at their place, or coming to the wanderer. */
  private setDown(e: EventData, x: EventPerson, min: number, max: number, comes = false): Resident | null {
    const g = this.g;
    const r = this.s.people.summon(x.p, g, { x: g.px, y: g.py, z: null }, min, max, () => g.dice.random());
    if (!r) return null;
    const at: Spot = { x: r.x, y: r.y, z: null };
    x.p.home = at;
    x.p.at = at;
    x.p.plan = [{ from: 0, to: 24, act: 'work', place: 'out', at: comes ? { x: g.px, y: g.py, z: null } : at }];
    r.p = x.p;
    if (!comes) r.path = null;
    void e;
    return r;
  }

  /** Where someone is from the wanderer, in words ("to the north-east"). */
  private dir(r: { x: number; y: number }): string {
    return `to the ${compassWord(bearing(r.x - this.g.px, this.g.py - r.y))}`;
  }

  /** Begins an event of a kind here: its people placed and the log told; false if it could not be. */
  async begin(kind: EventKind, where: Where): Promise<boolean> {
    const g = this.g, now = g.time;
    const e: EventData = { id: `ev${hashString(`${kind}#${now}`).toString(36)}`, kind, where, began: now, ends: now + STAYS_H[kind] * 3600, state: 'pending', people: [], seed: hashString(`${this.s.o.settings.seed}#${kind}#${now}`) };
    const say = (t: string) => g.say(t);
    const ok = await this.place(e, say);
    if (!ok) return false;
    e.state = 'on';
    this.list.push(e);
    this.last[kind] = now;
    this.nextAt = Math.max(this.nextAt, now + (QUIET_H[0] + (e.seed % 1000) / 1000 * (QUIET_H[1] - QUIET_H[0])) * 3600);
    this.s.redraw();
    return true;
  }

  private async place(e: EventData, say: (t: string) => void): Promise<boolean> {
    const g = this.g, now = g.time;
    switch (e.kind) {
      case 'cart': {
        const x = { part: 'carter', p: await this.folk('carter', 'carter', { template: 'carter' }) };
        e.people.push(x);
        const r = this.setDown(e, x, 10, 20);
        if (!r) return false;
        say(`${this.dir(r).replace(/^to/, 'To')}, a carter waves both arms at you: a wheel has come off their cart.`);
        return true;
      }
      case 'wounded': {
        const x = { part: 'wounded', p: await this.folk('wounded', 'traveller') };
        e.people.push(x);
        const r = this.setDown(e, x, 8, 18);
        if (!r) return false;
        // Hurt on the road (by robbers), and down.
        healthOf(r, now).hurt({ kind: 'cut', sev: 6, cause: 'robbers on the road', region: 'legs', now });
        r.plight = 'down';
        r.plightAt = now;
        const hurt = healthOf(r, now).shows(2);
        say(`Someone lies at the side of the way ${this.dir(r)}, and calls out weakly for help.${hurt.length ? ` ${hurt.join('; ')}.` : ''}`);
        return true;
      }
      case 'wolfboy': {
        const beast = (this.s.quests.countryOf(this.s.quests.hereKey().key)?.beasts ?? []).find((b) => /wolf|bear|lynx|fox|lion|hyena|wolverine/.test(b.id))?.id ?? 'wolf';
        const x = { part: 'boy', p: await this.folk('boy', 'shepherd', { age: 11 + Math.floor(g.dice.random() * 4) }) };
        e.people.push(x);
        const r = this.setDown(e, x, 8, 16, true);
        if (!r) return false;
        e.done = undefined;
        (e as EventData & { beast?: string }).beast = beast;
        say(`A shepherd's child comes running toward you ${this.dir(r).replace('to the', 'from the')}, out of breath.`);
        return true;
      }
      case 'pedlar': {
        const x = { part: 'pedlar', p: await this.folk('pedlar', 'pedlar', { template: 'merchant' }) };
        e.people.push(x);
        const r = this.setDown(e, x, 8, 16);
        if (!r) return false;
        say(`A pedlar with a heavy pack sits by the way ${this.dir(r)}, wares spread on a cloth.`);
        return true;
      }
      case 'rival': {
        const foe = this.rivalAway();
        if (!foe) return false;
        const w = foe.t.who;
        const p = await this.folk('rival', foe.at.trade, { id: foe.at.key, name: foe.at.name, female: w?.female, age: w?.age });
        if (w) p.look = { ...p.look, skin: w.skin, hair: w.hair, hairStyle: w.hairStyle, beard: w.beard, cloth: [w.cloth, p.look.cloth[1], p.look.cloth[2]] };
        p.tie = 'rival';
        e.people.push({ part: 'rival', p });
        e.tie = foe.at.key;
        const r = this.setDown(e, e.people[0], 14, 24, true);
        if (!r) return false;
        const q = this.s.life.enmity(foe.t, ', and has come looking for me');
        if (q) e.quest = q.id;
        say(`${foe.at.given} is on the way ${this.dir(r)}, and has seen you. There is no avoiding it.`);
        return true;
      }
      case 'feud': {
        const foe = this.feudAway();
        if (!foe) return false;
        e.tie = foe.at.key;
        const house = foe.at.household;
        for (let i = 0; i < 2; i++) {
          const x = { part: 'avenger', p: await this.folk('avenger', 'labourer', { rough: true, female: false }) };
          x.p.household = house;
          e.people.push(x);
          const r = this.setDown(e, x, 12, 22, true);
          if (r) {
            this.s.strife.start(r, 'brawl', 'player', now);
            if (r.fight) r.fight.began = true;
          }
        }
        if (!e.people.some((x) => this.resident(x.p.id))) return false;
        say(`Two men of ${house} come at you: "This is for what your family did!"`);
        return true;
      }
      case 'messenger': {
        const letter = this.s.life.letter(mulberry32(e.seed));
        if (!letter) return false;
        const x = { part: 'messenger', p: await this.folk('messenger', 'messenger') };
        e.people.push(x);
        (e as EventData & { letter?: { from: string; text: string } }).letter = { from: letter.from, text: letter.text };
        this.letters.set(e.id, letter.then);
        const r = this.setDown(e, x, 14, 26, true);
        if (!r) return false;
        say(`Someone ${this.dir(r)} calls your name, and hurries toward you.`);
        return true;
      }
      case 'thief': {
        const victim = { part: 'victim', p: await this.folk('victim', 'stallholder', { template: 'merchant' }) };
        const thief = { part: 'thief', p: await this.folk('thief', 'cutpurse', { rough: true, template: 'bandit' }) };
        e.people.push(victim, thief);
        const rv = this.setDown(e, victim, 6, 12);
        const rt = this.setDown(e, thief, 4, 8);
        if (!rv || !rt) return false;
        this.s.strife.flee(rt, g, false);
        say(`"Stop, thief!" A stall-holder ${this.dir(rv)} points after someone running with a purse.`);
        return true;
      }
      case 'brawl': {
        const a = { part: 'brawler', p: await this.folk('brawler', 'labourer', { rough: true, female: false }) };
        const b = { part: 'brawler', p: await this.folk('brawler', 'carter', { rough: true, female: false }) };
        e.people.push(a, b);
        const ra = this.setDown(e, a, 8, 14);
        if (!ra) return false;
        const rb = this.s.people.summon(b.p, g, { x: ra.x, y: ra.y, z: null }, 1, 2, () => g.dice.random());
        if (!rb) return false;
        this.s.strife.start(ra, 'brawl', rb.p.id, now);
        this.s.strife.start(rb, 'brawl', ra.p.id, now);
        say(`Shouts ${this.dir(ra)}: two men have come to blows.`);
        return true;
      }
      case 'fire': {
        const x = { part: 'householder', p: await this.folk('householder', 'cooper') };
        e.people.push(x);
        const r = this.setDown(e, x, 8, 16);
        if (!r) return false;
        say(`Smoke rises ${this.dir(r)}, and someone is crying "Fire!" and calling for buckets.`);
        return true;
      }
      case 'caravan': {
        const m = { part: 'merchant', p: await this.folk('merchant', 'merchant', { template: 'merchant' }) };
        e.people.push(m);
        const r = this.setDown(e, m, 8, 16);
        if (!r) return false;
        for (let i = 0; i < 2; i++) {
          const o = { part: 'outrider', p: await this.folk('outrider', 'outrider', { rough: true, female: false, template: 'idle' }) };
          e.people.push(o);
          const ro = this.s.people.summon(o.p, g, { x: r.x, y: r.y, z: null }, 1, 3, () => g.dice.random());
          if (ro) Object.assign(o.p, { home: { x: ro.x, y: ro.y, z: null }, at: { x: ro.x, y: ro.y, z: null } });
        }
        // What it carries, along the busiest trade of the road here (E3).
        const [lon, lat] = this.s.travel.party();
        e.cargo = this.s.markets.caravan(lon, lat, mulberry32(e.seed)) ?? undefined;
        const load = e.cargo ? `, bound from ${e.cargo.from} to ${e.cargo.to} with ${listAnd(e.cargo.goods.map((x) => GOODS[GOOD.get(x.good)!].name))}` : '';
        say(`A merchant's caravan has halted by the way ${this.dir(r)}: a laden wagon${load}, its outriders watering the horses.`);
        return true;
      }
      case 'lost': {
        const x = { part: 'lost', p: await this.folk('lost', 'pilgrim', { template: 'idle' }) };
        e.people.push(x);
        const r = this.setDown(e, x, 8, 16, true);
        if (!r) return false;
        say(`Someone ${this.dir(r)} hails you and hurries over, looking about them: a traveller who has lost the way.`);
        return true;
      }
      case 'cry': {
        const v = { part: 'victim', p: await this.folk('victim', 'clerk') };
        e.people.push(v);
        const rv = this.setDown(e, v, 7, 13);
        if (!rv) return false;
        for (let i = 0; i < 2; i++) {
          const f = { part: 'footpad', p: await this.folk('footpad', 'footpad', { rough: true, female: false, template: 'bandit' }) };
          f.p.homeId = `footpads:${e.id}`;
          e.people.push(f);
          const rf = this.s.people.summon(f.p, g, { x: rv.x, y: rv.y, z: null }, 1, 2, () => g.dice.random());
          if (rf) {
            // At them with fists and cudgels; the one set upon fends them off as best they can (world/strife.ts).
            this.s.strife.start(rf, 'brawl', rv.p.id, now);
            if (!rv.fight) this.s.strife.start(rv, 'defend', rf.p.id, now);
          }
        }
        if (!e.people.some((x) => x.part === 'footpad' && this.resident(x.p.id))) return false;
        say(`A cry from the dark ${this.dir(rv)}: "Help! Thieves!" Two shapes have someone against a wall.`);
        return true;
      }
      case 'drunk': {
        const x = { part: 'drunk', p: await this.folk('drunk', 'labourer', { rough: true, female: false }) };
        e.people.push(x);
        const r = this.setDown(e, x, 8, 14, true);
        if (!r) return false;
        say(`A drunk lurches out of a doorway ${this.dir(r)}, bellowing a song, and catches sight of you.`);
        return true;
      }
      case 'collector': {
        const debt = this.collectorDebt();
        if (!debt) return false;
        e.tie = debt.placeId;
        for (let i = 0; i < 2; i++) {
          const x = { part: i ? 'heavy' : 'collector', p: await this.folk(i ? 'heavy' : 'collector', 'labourer', { rough: true, female: false }) };
          x.p.household = debt.placeName;
          e.people.push(x);
          this.setDown(e, x, 10, 18, true);
        }
        if (!e.people.some((x) => this.resident(x.p.id))) return false;
        debt.chased++;
        say(`Two hard-looking men come up the street toward you, and do not look away: men of ${debt.placeName}, come about your debt.`);
        return true;
      }
      case 'patrol':
      case 'camp': {
        const realm = this.warHere();
        if (!realm) return false;
        e.tie = `${realm.id}|${realm.name}`;
        // (Everyone made first, then set down together: a person set down before an await may be
        // gone from the people about by the time the event is on.)
        const camp = e.kind === 'camp';
        const sgt = { part: 'sergeant', p: await this.folk('sergeant', 'sergeant', { rough: true, template: 'guard', female: false }) };
        const men: EventPerson[] = [];
        for (let i = 0; i < (camp ? 4 : 2); i++) men.push({ part: 'soldier', p: await this.folk('soldier', 'soldier', { rough: true, template: 'guard' }) });
        const sut = camp ? { part: 'sutler', p: await this.folk('sutler', 'sutler', { template: 'merchant' }) } : null;
        e.people.push(sgt);
        const r = this.setDown(e, sgt, camp ? 10 : 14, camp ? 18 : 24, !camp);
        if (!r) return false;
        for (const x of men) {
          e.people.push(x);
          const rx = this.s.people.summon(x.p, g, { x: r.x, y: r.y, z: null }, 1, camp ? 5 : 2, () => g.dice.random());
          if (rx) Object.assign(x.p, { home: { x: rx.x, y: rx.y, z: null }, at: { x: rx.x, y: rx.y, z: null } });
          if (rx && !camp) x.p.plan = [{ from: 0, to: 24, act: 'work', place: 'out', at: { x: g.px, y: g.py, z: null } }];
        }
        if (sut) {
          e.people.push(sut);
          const rs = this.s.people.summon(sut.p, g, { x: r.x, y: r.y, z: null }, 2, 4, () => g.dice.random());
          if (rs) Object.assign(sut.p, { home: { x: rs.x, y: rs.y, z: null }, at: { x: rs.x, y: rs.y, z: null } });
          say(`The camp of an army of ${realm.name} lies by the way ${this.dir(r)}: tents, cookfires and soldiers at their gear, with a sutler selling to them.`);
        } else say(`A patrol of ${realm.name} comes along the road ${this.dir(r).replace('to the', 'from the')}, spears on their shoulders: a sergeant and his men.`);
        return true;
      }
      case 'festival': {
        const town = this.s.justice.settlement();
        if (!town) return false;
        const p = this.s.player;
        if (p) this.s.world.bus.send('actor.moodlet', { id: 'festival', text: 'A festival in town', value: 3, until: now + 86400 } satisfies Moodlet, { to: p.id });
        say(`It is a festival day in ${town.name}: garlands over the doors, music in the square, and everyone out in their best.`);
        return true;
      }
    }
    return false;
  }

  // ---- Going on ------------------------------------------------------------------------------------------

  private tick(e: EventData): void {
    const g = this.g, now = g.time;
    // Men come to collect a debt, not paid or put off in time: they take it out of the wanderer.
    if (e.kind === 'collector' && e.done === 'demanded' && now > e.ends) {
      this.collectorsSetOn(e);
      return;
    }
    if (now > e.ends) {
      this.end(e);
      return;
    }
    const near = (r: Resident | undefined) => !!r && r.present && Math.max(Math.abs(r.x - g.px), Math.abs(r.y - g.py)) <= 1 && r.z === g.z;
    switch (e.kind) {
      case 'messenger': {
        const x = e.people[0], r = this.resident(x.p.id);
        if (r && !e.done) x.p.plan[0].at = { x: g.px, y: g.py, z: null };
        if (!e.done && near(r)) this.deliver(e);
        break;
      }
      case 'wolfboy': {
        const x = e.people[0], r = this.resident(x.p.id);
        if (r && !e.done) x.p.plan[0].at = { x: g.px, y: g.py, z: null };
        if (!e.done && near(r)) {
          e.done = 'asked';
          g.say(`"There is a ${this.beastName(e)} at our flock, over the hill! Please, will you help us?" (Talk to ${x.p.given}.)`);
          x.p.plan[0].at = x.p.home;
        }
        break;
      }
      case 'rival': {
        const x = e.people[0], r = this.resident(x.p.id);
        if (r && !e.done) x.p.plan[0].at = { x: g.px, y: g.py, z: null };
        if (!e.done && near(r)) {
          e.done = 'met';
          g.say(`${x.p.given} stops in front of you. "So. We meet again, away from home." (Talk to ${x.p.given}.)`);
          x.p.plan[0].at = { x: r!.x, y: r!.y, z: null };
        }
        const q = e.quest ? this.s.quests.list.find((y) => y.id === e.quest) : undefined;
        if (q && q.state !== 'active') this.end(e);
        break;
      }
      case 'thief': {
        const t = e.people.find((x) => x.part === 'thief'), r = t && this.resident(t.p.id);
        if (!r || e.done) break;
        if (r.plight === 'down' || r.plight === 'yielded' || r.plight === 'bound' || this.s.people.dead.has(r.p.id)) {
          e.done = 'caught';
          const v = e.people.find((x) => x.part === 'victim')!;
          const pay = 8 + (e.seed % 10);
          this.s.player?.get(Inventory)?.earn(pay);
          this.s.people.opinions.add(v.p.id, v.p.name, 'caught the thief who robbed me', 30, now, 60);
          const town = this.s.justice.settlement();
          if (town) this.s.law.deed(town, 'caught a thief', 5, now);
          this.s.reputation.deed('hero', 2, this.s.reputation.seen() + 1, undefined, undefined, 'caught a thief in the market');
          this.s.player?.changed();
          g.say(`${v.p.given} the stall-holder catches up, takes back the purse, and presses ${moneyWords(pay)} on you with thanks.`);
          e.ends = Math.min(e.ends, now + 1800);
        } else if (!r.present || r.gone) {
          e.done = 'escaped';
          g.say('The thief is gone among the streets.');
          this.end(e);
        }
        break;
      }
      case 'cry': {
        if (e.done) break;
        const v = e.people.find((x) => x.part === 'victim')!, rv = this.resident(v.p.id);
        const pads = e.people.filter((x) => x.part === 'footpad').map((x) => this.resident(x.p.id));
        const beaten = pads.every((r) => !r || !r.present || r.plight === 'down' || r.plight === 'yielded' || r.plight === 'bound' || r.plight === 'fleeing' || this.s.people.dead.has(r.p.id));
        if (!rv || this.s.people.dead.has(v.p.id)) {
          e.done = 'lost';
          this.end(e);
        } else if (beaten && pads.some((r) => r && (r.plight || this.s.people.dead.has(r.p.id)))) {
          e.done = 'saved';
          const pay = 10 + (e.seed % 12);
          this.s.player?.get(Inventory)?.earn(pay);
          this.s.player?.changed();
          this.s.people.opinions.add(v.p.id, v.p.name, 'saved me from footpads', 40, now, 90);
          const town = this.s.justice.settlement();
          if (town) this.s.law.deed(town, 'beat off footpads in the street', 8, now);
          this.s.reputation.deed('warrior', 3, this.s.reputation.seen() + 1, undefined, undefined, 'beat off footpads in the street');
          this.s.reputation.deed('hero', 2, this.s.reputation.seen() + 1);
          g.say(`${v.p.given} clutches your arm, shaking. "They would have cut my throat. Here, take this, all I have on me." (${moneyWords(pay)})`);
          e.ends = Math.min(e.ends, now + 1200);
        } else if (beaten) {
          e.done = 'gone';
          this.end(e);
        }
        break;
      }
      case 'drunk': {
        const x = e.people[0], r = this.resident(x.p.id);
        if (!r || e.done) break;
        x.p.plan[0].at = { x: g.px, y: g.py, z: null };
        if (near(r)) {
          e.done = 'swung';
          g.say(`${x.p.given} squints at you. "You! You were looking at me." He swings a fist.`);
          this.s.strife.start(r, 'brawl', 'player', now);
          x.p.plan[0].at = x.p.home;
        }
        break;
      }
      case 'collector': {
        const x = e.people[0], r = this.resident(x.p.id);
        if (!r) break;
        if (!e.done) {
          for (const y of e.people) y.p.plan[0].at = { x: g.px, y: g.py, z: null };
          if (near(r)) {
            const debt = this.s.vice.debtTo(e.tie ?? '');
            if (!debt) {
              e.done = 'paid';
              this.end(e);
              break;
            }
            e.done = 'demanded';
            e.ends = now + 600;
            g.say(`${x.p.given} plants himself in your way. "${debt.placeName} sends us. You owe ${moneyWords(debt.owed)}. Pay it now, or we take it out of you."`);
          }
        } else if (e.done === 'beat' && e.people.every((y) => {
          const ry = this.resident(y.p.id);
          return !ry || !ry.fight;
        })) this.end(e);
        break;
      }
      case 'patrol': {
        const x = e.people[0], r = this.resident(x.p.id);
        if (!r || e.done === 'seize') {
          if (e.done === 'seize' && this.soldiers(e).every((y) => !y.fight)) this.end(e);
          break;
        }
        if (!e.done) {
          for (const y of e.people) y.p.plan[0].at = { x: g.px, y: g.py, z: null };
          if (Math.max(Math.abs(r.x - g.px), Math.abs(r.y - g.py)) <= 2 && r.z === g.z) {
            const realm = this.realmOf(e);
            if (this.s.desertion.d?.realm.id === realm.id && this.s.desertion.knows(r, KNOWN_PATROL)) {
              this.seize(e, r);
              break;
            }
            e.done = 'stopped';
            e.ends = Math.min(e.ends, now + 1800);
            for (const y of e.people) y.p.plan[0].at = { x: r.x, y: r.y, z: null };
            g.say(`${x.p.given} the sergeant looks you over. "Patrol of ${realm.name}. Seen anything of the enemy on the road?" (Talk to ${x.p.given}.)`);
          }
        }
        break;
      }
      case 'camp': {
        if (e.done === 'seize') {
          if (this.soldiers(e).every((y) => !y.fight)) this.end(e);
          break;
        }
        const hour = Math.floor(now / 3600), near = this.soldiers(e).find((y) => y.z === g.z && Math.max(Math.abs(y.x - g.px), Math.abs(y.y - g.py)) <= 8 && g.isVisible(y.x, y.y));
        const realm = this.realmOf(e);
        if (near && e.done !== `looked:${hour}` && this.s.desertion.d?.realm.id === realm.id) {
          e.done = `looked:${hour}`;
          if (this.s.desertion.knows(near, KNOWN_CAMP)) this.seize(e, near);
        }
        break;
      }
      case 'feud':
      case 'brawl': {
        if (e.people.every((x) => {
          const r = this.resident(x.p.id);
          return !r || !r.fight;
        })) this.end(e);
        break;
      }
      case 'wounded': {
        const x = e.people[0], r = this.resident(x.p.id);
        if (!r || e.done) break;
        if (this.s.people.opinions.of(x.p.id, now) >= 15) {
          e.done = 'tended';
          const pay = 5 + (e.seed % 8);
          this.s.player?.get(Inventory)?.earn(pay);
          this.s.player?.changed();
          g.say(`${x.p.given} grips your hand. "Bless you. Take this; it is all the robbers left me." (${moneyWords(pay)})`);
          r.plight = undefined;
          e.ends = Math.min(e.ends, now + 1800);
        }
        break;
      }
    }
  }

  private beastName(e: EventData): string {
    const id = (e as EventData & { beast?: string }).beast ?? 'wolf';
    return id.replace(/_/g, ' ');
  }

  /** The messenger hands over the letter: what it says, and what follows from it. */
  private deliver(e: EventData): void {
    const g = this.g;
    e.done = 'delivered';
    const letter = (e as EventData & { letter?: { from: string; text: string } }).letter;
    const reads = !!this.s.player?.get(Skills)?.literate();
    const x = e.people[0];
    if (letter) g.say(`${x.p.given} hands you a letter from ${letter.from}.${reads ? '' : ' You cannot read it, so the messenger reads it to you.'} "${letter.text}"`);
    const then = this.letters.get(e.id);
    this.letters.delete(e.id);
    const q = then?.();
    if (q) {
      e.quest = q.id;
      g.say(`It is in your journal (Shift+Q): ${q.title}.`);
    }
    x.p.plan[0].at = x.p.home;
    e.ends = Math.min(e.ends, g.time + 1800);
  }

  /** The men of the house set on the wanderer (the debt stands). */
  private collectorsSetOn(e: EventData): void {
    e.done = 'beat';
    e.ends = this.g.time + 3600;
    for (const x of e.people) {
      const r = this.resident(x.p.id);
      if (r) {
        this.s.strife.start(r, 'brawl', 'player', this.g.time);
        if (r.fight) r.fight.began = true;
      }
    }
    this.g.say('The men of the house set about you.');
  }

  /** An event's people go their way. */
  private leave(e: EventData): void {
    e.done = 'helped';
    for (const x of e.people) x.p.plan[0].at = x.p.home;
    e.ends = Math.min(e.ends, this.g.time + 900);
  }

  private end(e: EventData): void {
    e.state = 'done';
    e.ends = Math.min(e.ends, this.g.time);
    // Those who were down get up and go.
    for (const x of e.people) {
      const r = this.resident(x.p.id);
      if (r && r.plight === 'down' && x.part === 'wounded') r.plight = undefined;
    }
  }

  // ---- What can be said ----------------------------------------------------------------------------------

  /** What can be said to a person of an event (in a talk). */
  optionsFor(personId: string): QuestOption[] {
    const out: QuestOption[] = [];
    for (const e of this.list) {
      if (e.state !== 'on' || e.done === 'helped') continue;
      const x = e.people.find((y) => y.p.id === personId);
      if (!x) continue;
      if (e.kind === 'cart' && !e.done) out.push({ id: `ev:${e.id}:help`, label: 'Help mend the wheel (Carpentry or Strength, half an hour)' });
      if (e.kind === 'fire' && !e.done) out.push({ id: `ev:${e.id}:buckets`, label: 'Help with the buckets (Athletics, an hour)' });
      if (e.kind === 'wolfboy' && e.done !== 'hunt') out.push({ id: `ev:${e.id}:hunt`, label: `I will deal with the ${this.beastName(e)}.` });
      if (e.kind === 'lost' && !e.done) out.push({ id: `ev:${e.id}:way`, label: 'Set them on the right way (Survival or Cartography)' });
      if (e.kind === 'drunk' && !e.done) out.push({ id: `ev:${e.id}:calm`, label: 'Talk him down (Persuasion)' });
      // The army's sergeant: news of the war, work, and service (from 10 December 2026; game/desertion.ts).
      if ((e.kind === 'patrol' || e.kind === 'camp') && x.part === 'sergeant' && e.done !== 'seize') {
        out.push({ id: `ev:${e.id}:news`, label: 'Ask what news there is of the war' });
        if (!e.quest) out.push({ id: `ev:${e.id}:dispatch`, label: 'Ask whether there is work to be had' });
        const deserter = this.s.desertion.d?.state !== 'cleared' && this.s.desertion.d?.realm.id === this.realmOf(e).id;
        if (e.kind === 'camp') out.push(deserter ? { id: `ev:${e.id}:surrender`, label: `Give yourself up as a deserter, and serve out your term (${ENLIST_D} days)` } : { id: `ev:${e.id}:enlist`, label: `Take service with the army for a month (${ENLIST_D} days, ${moneyWords(ENLIST_PAY)})` });
      }
      if (e.kind === 'collector' && (!e.done || e.done === 'demanded')) {
        const debt = this.s.vice.debtTo(e.tie ?? '');
        if (debt) out.push({ id: `ev:${e.id}:settle`, label: `Pay what you owe (${moneyWords(debt.owed)})` });
        if (debt) out.push({ id: `ev:${e.id}:time`, label: 'Ask for more time (Persuasion)' });
      }
    }
    return out;
  }

  /** Says one of `optionsFor`; returns what came of it. */
  /** The load of the caravan a person (its merchant) travels with, if any. */
  cargoOf(personId: string): EventData['cargo'] {
    return this.list.find((e) => e.state !== 'done' && e.cargo && e.people.some((x) => x.p.id === personId && x.part === 'merchant'))?.cargo;
  }

  choose(id: string): string {
    const [, eid, what] = id.split(':');
    const e = this.list.find((x) => x.id === eid);
    const a = this.s.player;
    if (!e || !a) return '';
    const g = this.g, now = g.time, x = e.people[0];
    switch (what) {
      case 'help': {
        this.s.advance(1800);
        const sk = a.get(Skills);
        const skill = (sk?.effective('carpentry') ?? 0) >= (sk?.effective('athletics') ?? 0) ? 'carpentry' : 'athletics';
        const r = check(a, skill, { difficulty: DC.routine, now });
        e.done = 'helped';
        if (r.ok || r.grade === 'near') {
          const pay = 6 + (e.seed % 10);
          a.get(Inventory)?.earn(pay);
          this.s.people.opinions.add(x.p.id, x.p.name, 'helped me on the road', 20, now, 30);
          a.changed();
          e.ends = Math.min(e.ends, now + 900);
          return `Between you, you get the wheel back on. ${x.p.given} thanks you, and pays you ${moneyWords(pay)}.`;
        }
        this.s.people.opinions.add(x.p.id, x.p.name, 'tried to help', 5, now, 30);
        return `You struggle with it for half an hour, but the wheel will not go back on. ${x.p.given} thanks you for trying, and will wait for someone with the tools.`;
      }
      case 'buckets': {
        this.s.advance(3600);
        const r = check(a, 'athletics', { difficulty: DC.routine, now });
        e.done = 'helped';
        const town = this.s.justice.settlement();
        if (town) this.s.law.deed(town, 'helped put out a fire', r.ok ? 10 : 5, now);
        this.s.reputation.deed('hero', r.ok ? 3 : 2, this.s.reputation.seen() + 2, undefined, undefined, 'helped put out a fire');
        this.s.people.opinions.add(x.p.id, x.p.name, 'helped save my house', r.ok ? 35 : 15, now, 60);
        e.ends = Math.min(e.ends, now + 900);
        return r.ok ? 'An hour of hauling water, and the fire is out; the house is blackened, but stands. The street will remember who helped.' : 'You haul water until your arms burn; the fire is put out at last, though the roof is lost.';
      }
      case 'way': {
        const sk = a.get(Skills);
        const skill = (sk?.effective('cartography') ?? 0) > (sk?.effective('survival') ?? 0) ? 'cartography' : 'survival';
        const r = check(a, skill, { difficulty: DC.easy, now });
        e.done = 'helped';
        e.ends = Math.min(e.ends, now + 1200);
        if (!r.ok && r.grade !== 'near') {
          this.s.people.opinions.add(x.p.id, x.p.name, 'sent me the wrong way', -10, now, 30);
          return `You point the way as best you can; ${x.p.given} sets off, and you are not at all sure it was right.`;
        }
        const pay = 2 + (e.seed % 6);
        a.get(Inventory)?.earn(pay);
        a.changed();
        this.s.people.opinions.add(x.p.id, x.p.name, 'set me on my way', 20, now, 30);
        return `You show ${x.p.given} the way, with the landmarks to look for. "Bless you." (${moneyWords(pay)}) If the road frightens them, they may ask you to see them there (ask after work).`;
      }
      case 'settle': {
        const owed = this.s.vice.debtTo(e.tie ?? '')?.owed ?? 0;
        const paid = this.s.vice.pay(e.tie ?? '');
        a.changed();
        if (paid >= owed) {
          this.leave(e);
          return `You count out ${moneyWords(paid)}. ${x.p.given} weighs it in his hand. "A pleasure. Come and play again."`;
        }
        this.s.vice.extend(e.tie ?? '', 3);
        this.leave(e);
        return paid ? `You give them all you have, ${moneyWords(paid)}. "That is a start. Three days for the rest, and then we come again."` : '"Nothing? Three days, then. Find it."';
      }
      case 'time': {
        const rx = this.resident(x.p.id);
        const r = check(a, 'persuasion', { difficulty: DC.hard, now, mods: rx ? this.s.attraction.mods(rx, 'persuasion') : [] });
        if (r.ok) {
          this.s.vice.extend(e.tie ?? '', 7);
          this.leave(e);
          return `You talk them round. ${x.p.given} shrugs. "A week. The house is patient, once."`;
        }
        this.collectorsSetOn(e);
        return '"We have heard that one before." They come at you.';
      }
      case 'news': {
        const [lon, lat] = this.s.travel.party();
        const lines = this.s.realms.talk(lon, lat).slice(0, 2);
        return `${x.p.given} spits. ${lines.length ? `"${lines.join(' ')}"` : '"Marching, digging, waiting. That is all the war is, most days."'}`;
      }
      case 'dispatch': {
        const t = TEMPLATE_BY_ID.get('war_dispatch'), h = this.s.quests.hereKey();
        const giver: RoleRef = { kind: 'person', id: x.p.id, name: 'sergeant', given: x.p.given, means: 'middling', siteId: null, siteName: this.realmOf(e).name };
        const q = t ? this.s.quests.make(t, giver, this.s.quests.countryOf(h.key), e.seed, h) : null;
        if (!q) return `"Nothing for a stranger. Move along."`;
        this.s.quests.take(q);
        e.quest = q.id;
        return `"Can you ride, or walk fast? Take this to the garrison at ${q.words.town}; they will pay you for it." (${q.title})`;
      }
      case 'surrender':
        this.end(e);
        return this.s.desertion.serve(`You walk up to ${x.p.given} and give your name and your old company.`);
      case 'enlist': {
        this.end(e);
        if (!this.s.justice.jail(ENLIST_D, RATIONS)) return '';
        a.get(Inventory)?.earn(ENLIST_PAY);
        a.get(Skills)?.gain('polearms', 2);
        a.changed();
        const realm = this.realmOf(e);
        this.s.reputation.deed('warrior', 3, 3, { realm });
        this.s.factions.book.deed({ id: `realm:${realm.id}`, kind: 'realm', name: realm.name }, 'served in its army', 15, this.g.time);
        return `You take the coin and serve a month with the army of ${realm.name}: drill, marches and short rations. At the end of it you are paid ${moneyWords(ENLIST_PAY)} and let go.`;
      }
      case 'calm': {
        const r = check(a, 'persuasion', { difficulty: DC.easy, now });
        e.done = r.ok ? 'calmed' : 'swung';
        const rr = this.resident(x.p.id);
        if (r.ok) {
          x.p.plan[0].at = x.p.home;
          e.ends = Math.min(e.ends, now + 900);
          return `You laugh it off and stand him a word of sense; ${x.p.given} sways, decides he likes you after all, and wanders off singing.`;
        }
        if (rr) this.s.strife.start(rr, 'brawl', 'player', now);
        return `"Don't you tell me what to do!" ${x.p.given} swings at you.`;
      }
      case 'hunt': {
        const t = TEMPLATE_BY_ID.get('job_bounty');
        if (!t) return '';
        const giver: RoleRef = { kind: 'person', id: x.p.id, name: 'shepherd', given: x.p.given, means: 'poor', siteId: null, siteName: 'the country', lon: undefined, lat: undefined };
        const h = this.s.quests.hereKey();
        const c = this.s.quests.countryOf(h.key);
        let q = null;
        for (let i = 0; i < 20 && !q; i++) {
          const made = this.s.quests.make(t, giver, c, e.seed + i, h);
          if (made && made.roles.prey?.species === this.beastName(e).replace(/ /g, '_')) q = made;
        }
        q ??= this.s.quests.make(t, giver, c, e.seed, h);
        if (!q) return 'There is nothing you can do here.';
        // A child's flock, today: no more to it than the beast.
        q.deep = false;
        q.flags = [];
        this.s.quests.take(q);
        // Today, before the flock is lost.
        q.deadline = now + 86400;
        e.done = 'hunt';
        e.quest = q.id;
        e.ends = now + 86400;
        return `"Thank you! Over that way. Come back and tell me when it is done." (${q.title}, today.)`;
      }
    }
    return '';
  }

  // ---- Saving ---------------------------------------------------------------------------------------------

  export(): EventsData {
    return { nextAt: this.nextAt, last: { ...this.last }, list: this.list.filter((e) => e.state !== 'done').map((e) => JSON.parse(JSON.stringify(e))) };
  }

  import(d: EventsData | undefined): void {
    this.nextAt = d?.nextAt ?? -1;
    this.last = { ...(d?.last ?? {}) };
    // Letters not yet delivered are not kept (what follows from them is made when they come).
    this.list = (d?.list ?? []).filter((e) => e && e.kind !== 'messenger').map((e) => JSON.parse(JSON.stringify(e)));
  }
}
