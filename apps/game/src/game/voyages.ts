/**
 * Voyages by sea (docs/design/water.md, W4): passage from a port's docks to the ports on its sea
 * lanes (worker/markets.ts: each port to its four nearest within 700 km), and the days at sea.
 *
 * - **At the docks** (screens/place-scene.ts, the docks of a port): a passage to each port on its
 *   lanes, by a **ferry** to the near ones (within 100 km: four sailings a day, from 06:00) or a
 *   **merchant ship** to the far ones (one sails every few days, at dawn, by the lane and the day).
 *   None to a port of a realm at war with this one's, nor to a port shut by a sickness.
 * - **The fare,** by the distance and the class: on **deck** (bring your own food; water from the
 *   cask, drunk as it is wanted, as from a town's well while waiting), or a **cabin** (a bunk, and the ship's meals); or **working one's passage** as crew
 *   (Sailing, else Athletics, each day: a little pay if the work is done, and fed), for the fit.
 * - **The voyage** (screens/voyage.ts shows it): day after day with the clock running, the party's
 *   marker moving along the lane on the travel map; meals, water and a night's sleep (a bunk better
 *   than the deck; waiting at the docks, a night's sleep there too). Each day at sea something may happen, answered where it matters: a fair wind;
 *   a calm (a day longer); a storm (help work the ship, or stay below and be sick); pirates (fight,
 *   hide, or pay them off); a sickness aboard (help nurse the sick, or keep away); a man overboard
 *   (dive in, throw him a line, or leave him); a fellow passenger's word (what sells well at the
 *   port ahead). Landing at the other port's docks, where its city view opens.
 *
 * A voyage under way is kept in a save, and goes on when the game is loaded. Proposed numbers, to
 * tune in play.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { check, DC } from '../actors/checks';
import { Skills } from '../actors/components';
import { Health } from '../actors/health';
import { Illness } from '../actors/illness';
import { Inventory } from '../actors/items/inventory';
import { defOf } from '../actors/items/item';
import { Needs } from '../actors/needs';
import { GOODS } from '../actors/data/goods';
import type { MarketNode } from '../worker/protocol';
import { moneyWords } from './quests/words';
import type { PlaySession } from './session';

/** A ferry's farthest crossing (km), its pace (km an hour) and its sailings (hours of the day). */
export const FERRY_KM = 100, FERRY_KMH = 12, FERRY_HOURS = [6, 10, 14, 18];
/** A merchant ship's way a day (km), and how often one sails on a lane (one day in so many, at dawn). */
export const SHIP_KM_DAY = 140, SHIP_EVERY = 3, SHIP_HOUR = 6;
/** Crew's pay a day (copper), and the meals the ship serves (kcal each, at these hours). */
export const CREW_PAY = 2, MEAL_KCAL = 800, MEAL_HOURS = [8, 13, 19];

export type VoyageClass = 'deck' | 'cabin' | 'crew';
export type SeaEventKind = 'fair' | 'calm' | 'storm' | 'pirates' | 'sickness' | 'overboard' | 'word';

/** A passage to be had from the docks. */
export interface Passage {
  to: string;
  toName: string;
  km: number;
  kind: 'ferry' | 'ship';
  /** Hours at sea (a ship's in whole days). */
  hours: number;
  /** When it sails (game time). */
  sails: number;
  deck: number;
  cabin: number;
  /** Why it cannot be taken (war, sickness). */
  why?: string;
}

/** Something at sea to be answered. */
export interface SeaEvent {
  kind: SeaEventKind;
  text: string;
  options: { id: string; label: string }[];
}

export interface VoyageData {
  from: string;
  fromName: string;
  to: string;
  toName: string;
  kind: 'ferry' | 'ship';
  cls: VoyageClass;
  km: number;
  /** Hours sailed, and hours it takes (a calm or a storm adds to them). */
  done: number;
  hours: number;
  a: [number, number];
  b: [number, number];
  /** Days of pay earned as crew. */
  pay: number;
  event?: SeaEvent | null;
  seed: number;
}

/** The fares of a passage (copper): on deck, and a cabin. */
export function fares(km: number, kind: 'ferry' | 'ship', hours: number): { deck: number; cabin: number } {
  const deck = kind === 'ferry' ? Math.round(2 + km * 0.08) : Math.round(4 + km * 0.06);
  return { deck, cabin: deck * 2 + Math.ceil(hours / 24) * 6 };
}

/** The chances of each day's happening at sea (a ship's). */
const DAY_ODDS: [SeaEventKind, number][] = [['fair', 40], ['calm', 8], ['storm', 14], ['pirates', 7], ['sickness', 6], ['overboard', 6], ['word', 19]];

/** The skills a fight is fought with, the best of them used. */
const ARMS = ['longblades', 'shortblades', 'axes', 'clubs', 'polearms', 'unarmed'];

export class Voyages {
  v: VoyageData | null = null;

  constructor(private readonly s: PlaySession) {}

  get active(): boolean {
    return !!this.v;
  }

  private node(id: string): MarketNode | undefined {
    return this.s.markets.at(id);
  }

  /** Whether the markets (and their sea lanes) are known yet (asked of the worker the first time). */
  ready(): boolean {
    this.s.markets.at('');
    return !!this.s.markets.nodes;
  }

  /**
   * What the docks of a settlement offer by sea (screens/place-scene.ts): a passage, or why not. Until
   * the markets are known it is offered, and the window asks after the ships.
   */
  dockOffer(siteId: string): { id: 'passage'; label: string; disabled?: string } {
    const port = !this.ready() || this.isPort(siteId);
    return { id: 'passage', label: 'Ask at the docks for a passage by sea', ...(port ? {} : { disabled: 'No ship sails from here for another port: only fishing boats and river craft.' }) };
  }

  /** Whether a settlement is a port (its sea lanes; none known until the markets are). */
  isPort(id: string): boolean {
    if (!this.ready()) return false;
    const m = this.node(id);
    return !!m?.port && m.nb.some((n) => n[2] === 1);
  }

  /** The passages from a port's docks, the nearest first. */
  passages(fromId: string): Passage[] {
    const m = this.node(fromId), nodes = this.s.markets.nodes;
    if (!m?.port || !nodes) return [];
    const now = this.s.game.time, out: Passage[] = [];
    for (const [j, km, sea, toll] of m.nb) {
      if (sea !== 1) continue;
      const b = nodes[j];
      if (!b) continue;
      const kind = km <= FERRY_KM ? 'ferry' : 'ship';
      const hours = kind === 'ferry' ? Math.max(1, Math.round((km / FERRY_KMH) * 2) / 2) : Math.ceil(km / SHIP_KM_DAY) * 24;
      const f = fares(km, kind, hours);
      const why = toll < 0 ? `No ship sails for ${b.name} while the realms are at war.` : this.s.epidemics.isShut(b.id) ? `${b.name} is shut against a sickness: no ship will put in there.` : undefined;
      out.push({ to: b.id, toName: b.name, km: Math.ceil(km), kind, hours, sails: this.nextSailing(m.id, b.id, kind, now), deck: f.deck, cabin: f.cabin, ...(why ? { why } : {}) });
    }
    return out.sort((x, y) => x.km - y.km);
  }

  /** When the next ferry or ship sails on a lane, from a time. */
  nextSailing(from: string, to: string, kind: 'ferry' | 'ship', now: number): number {
    const day = Math.floor(now / 86400);
    if (kind === 'ferry') {
      for (let d = day; d < day + 2; d++) for (const h of FERRY_HOURS) if (d * 86400 + h * 3600 >= now) return d * 86400 + h * 3600;
    }
    for (let d = day; d < day + 30; d++) {
      const t = d * 86400 + SHIP_HOUR * 3600;
      if (t >= now && hashString(`${from}>${to}#${d}`) % SHIP_EVERY === 0) return t;
    }
    return (day + 1) * 86400 + SHIP_HOUR * 3600;
  }

  /** Why one cannot work a passage as crew, or null. */
  crewWhy(): string | null {
    const h = this.s.player?.get(Health);
    const caps = h?.capacities();
    if (caps && Math.min(caps.moving, caps.manipulation) < 0.7) return 'The mate will not take on a hand in your state.';
    return null;
  }

  /**
   * Takes a passage: the fare paid (or signed on as crew), the wait till it sails, and out to sea.
   * Returns why not, or null.
   */
  book(fromId: string, p: Passage, cls: VoyageClass): string | null {
    const s = this.s, a = s.player, inv = a?.get(Inventory), from = this.node(fromId);
    if (this.v) return 'You are at sea already.';
    if (!a || !inv || !from) return 'There is no one here to take you.';
    if (p.why) return p.why;
    if (cls === 'crew') {
      const why = this.crewWhy();
      if (why) return why;
    } else {
      const fare = cls === 'cabin' ? p.cabin : p.deck;
      if (inv.money() < fare) return `The fare is ${moneyWords(fare)}, and you have not got it.`;
      inv.pay(fare);
      a.changed();
    }
    const to = this.node(p.to)!;
    // The wait at the docks till it sails.
    const wait = Math.max(0, p.sails - s.game.time);
    if (wait > 0) {
      s.say(`You wait at the docks for the ${p.kind === 'ferry' ? 'ferry' : 'ship'} to sail${wait >= 3600 ? ` (${wait < 86400 ? `${Math.round(wait / 3600)} hours` : `${Math.round(wait / 86400)} days`})` : ''}.`);
      this.pass(Math.ceil(wait / 3600), 'rest', false);
    }
    this.v = {
      from: from.id, fromName: from.name, to: to.id, toName: to.name, kind: p.kind, cls, km: p.km, done: 0, hours: p.hours,
      a: [from.lon, from.lat], b: [to.lon, to.lat], pay: 0, event: null, seed: hashString(`${s.o.settings.seed}#voyage#${from.id}>${to.id}#${Math.floor(s.game.time / 86400)}`),
    };
    const how = cls === 'crew' ? 'signed on as a hand' : cls === 'cabin' ? 'in a cabin' : 'on deck';
    s.say(`You go aboard the ${p.kind === 'ferry' ? 'ferry' : 'ship'} for ${to.name}, ${how}${cls !== 'crew' ? `, for ${moneyWords(cls === 'cabin' ? p.cabin : p.deck)}` : ''}. She casts off.`);
    s.travel.stop();
    // (Out to sea on the travel map, without taking to any road.)
    s.toTravelAt(this.v.a[0], this.v.a[1], { quiet: true });
    return null;
  }

  /** Where the ship is now on its lane (lon/lat). */
  at(): [number, number] {
    const v = this.v!;
    const t = Math.min(1, v.done / Math.max(1, v.hours));
    return [v.a[0] + (v.b[0] - v.a[0]) * t, v.a[1] + (v.b[1] - v.a[1]) * t];
  }

  /** A random number of the voyage's own, by the day (the same voyage the same each time). */
  private rnd(salt: number): () => number {
    const v = this.v!;
    return mulberry32(v.seed ^ Math.imul(Math.floor(v.done / 24) + 1, 0x9e3779b1) ^ salt);
  }

  /**
   * Hours aboard, one at a time with the world going on: the ship's meals and water (for a cabin and
   * the crew; on deck, one's own food), the night's sleep (a bunk better than the deck), and the
   * crew's watches.
   */
  private pass(hours: number, by: 'rest' | 'work', aboard = true): void {
    const g = this.s.game, n = this.s.needs(), cls = this.v?.cls;
    const fed = aboard && (cls === 'cabin' || cls === 'crew');
    for (let h = 0; h < hours; h++) {
      g.time += 3600;
      const hour = Math.floor((g.time % 86400) / 3600);
      const asleep = hour >= 22 || hour < 6;
      g.sleepQuality = cls === 'cabin' ? 0.85 : cls === 'crew' ? 0.6 : 0.45;
      g.activity = asleep ? 'sleep' : by === 'work' && hour >= 8 && hour < 16 ? 'work' : 'rest';
      // Water as it is wanted, awake (the ship's cask; a town's well while waiting at the docks):
      // from play, 16 December 2026, a hand at the ropes died of thirst on a few cups a day.
      if (n && !asleep) n.drink(Math.min(0.4, n.room().litres));
      if (n && MEAL_HOURS.includes(hour)) {
        if (fed) n.eat(MEAL_KCAL, 0.2);
        else if (n.bars().hunger < 0.6 && this.hasFood()) this.s.body.eatSomething();
      }
      if (aboard && this.v) {
        this.v.done++;
        this.s.travel.placeAt(...this.at());
      }
      g.updateHud();
      if (this.s.state.dead) return;
    }
  }

  private hasFood(): boolean {
    return (this.s.player?.get(Inventory)?.d.items ?? []).some((i) => (defOf(i).food?.kcal ?? 0) > 0 && !defOf(i).food?.raw);
  }

  /**
   * The next day at sea (a ferry's whole crossing): its hours gone by, and what happens in it. Returns
   * an event to be answered, words of the day, or 'landed' when the ship comes in.
   */
  nextDay(): { event?: SeaEvent; text?: string; landed?: boolean } {
    const v = this.v;
    if (!v) return { landed: true };
    if (v.event) return { event: v.event };
    const left = v.hours - v.done;
    if (left <= 0) return { landed: true };
    const step = Math.min(24, left);
    this.pass(step, v.cls === 'crew' ? 'work' : 'rest');
    if (this.s.state.dead) return { text: '' };
    const parts: string[] = [];
    if (v.cls === 'crew') parts.push(this.crewDay());
    // A ferry's crossing is quiet; a ship's day may bring anything.
    const r = this.rnd(1);
    const kind = v.kind === 'ferry' ? (r() < 0.25 ? 'word' : 'fair') : this.pick(r);
    const ev = this.happen(kind, r);
    if (typeof ev === 'string') parts.push(ev);
    else {
      v.event = ev;
      return { event: ev, text: parts.filter(Boolean).join(' ') };
    }
    return { text: parts.filter(Boolean).join(' ') };
  }

  private pick(r: () => number): SeaEventKind {
    const total = DAY_ODDS.reduce((t, [, w]) => t + w, 0);
    let x = r() * total;
    for (const [k, w] of DAY_ODDS) if ((x -= w) < 0) return k;
    return 'fair';
  }

  /** A crew's day: the work done (Sailing, else Athletics), and the pay for it. */
  private crewDay(): string {
    const a = this.s.player!, v = this.v!;
    const skill = a.get(Skills)?.level('sailing') ? 'sailing' : 'athletics';
    const c = check(a, skill, { difficulty: DC.easy, now: this.s.game.time });
    if (c.ok) {
      v.pay++;
      return c.grade === 'fine' ? 'You work your watches well; the mate nods at you.' : 'You haul and scrub through your watches.';
    }
    return c.grade === 'fumble' ? 'You make a mess of a rope, and the mate docks the day\'s pay.' : 'You are slow at the ropes; the mate docks the day\'s pay.';
  }

  /** What happens: words, or an event to be answered. */
  private happen(kind: SeaEventKind, r: () => number): string | SeaEvent {
    const v = this.v!;
    switch (kind) {
      case 'fair':
        return v.kind === 'ferry' ? '' : ['A fair wind: the ship makes good way.', 'A long day of grey sea and gulls.', 'Land is sighted off the beam, and lost again by evening.'][Math.floor(r() * 3)];
      case 'calm':
        v.hours += 24;
        return 'The wind drops away; the ship lies becalmed all day, her sails hanging. A day lost.';
      case 'word':
        return this.word(r);
      case 'storm':
        return v.cls === 'crew'
          ? { kind, text: 'A storm comes up out of the west. All hands are called to shorten sail.', options: [{ id: 'help', label: 'Go up to the yards with the crew' }] }
          : { kind, text: 'A storm comes up out of the west; the ship heels and pitches, and the crew run to shorten sail.', options: [{ id: 'help', label: 'Help work the ship (Sailing)' }, { id: 'below', label: 'Stay below and ride it out' }] };
      case 'pirates':
        return { kind, text: 'A low ship with a dark sail has been closing on you since dawn: pirates. The master hands out what arms there are.', options: [{ id: 'fight', label: 'Stand and fight them off' }, { id: 'hide', label: 'Hide yourself and your purse below (Sneak)' }, { id: 'pay', label: 'Let the master buy them off: pay your share' }] };
      case 'sickness':
        return { kind, text: 'A sickness is going through the ship: the flux. Two lie groaning below already.', options: [{ id: 'nurse', label: 'Help nurse the sick (Medicine)' }, { id: 'away', label: 'Keep away from them, up on deck' }] };
      case 'overboard':
        return { kind, text: 'A cry of "Man overboard!": a young sailor has gone over the side, and is struggling in the swell.', options: [{ id: 'dive', label: 'Dive in after him (Swimming)' }, { id: 'line', label: 'Throw him a line (Athletics)' }, { id: 'leave', label: 'Leave it to the crew' }] };
    }
  }

  /** A fellow passenger's word: what sells well at the port ahead, or the talk of the ports. */
  private word(r: () => number): string {
    const v = this.v!, mk = this.s.markets, from = mk.at(v.from), to = mk.at(v.to);
    if (from && to && r() < 0.7) {
      let best = -1, ratio = 1.25;
      for (let k = 0; k < GOODS.length; k++) {
        const a = mk.silverFactor(from, k), b = mk.silverFactor(to, k);
        if (a > 0 && b > 0 && b / a > ratio) {
          ratio = b / a;
          best = k;
        }
      }
      if (best >= 0) return `A merchant aboard tells you, over a cup, that ${GOODS[best].name} fetches a good price in ${v.toName}: better than in ${v.fromName} by half again or more.`;
    }
    const talk = [
      `A sailor tells of a sea-serpent seen off the coast beyond ${v.toName}, longer than the ship.`,
      `An old passenger says the harbour master of ${v.toName} can be bought, if one knows how.`,
      'The cook says the master is behind with the crew\'s pay, and there is grumbling below.',
      `A pilgrim aboard is bound for the temples of ${v.toName}, and talks of nothing else.`,
    ];
    return talk[Math.floor(r() * talk.length)];
  }

  /** Answers the event at sea: what came of it. */
  answer(id: string): string {
    const v = this.v, a = this.s.player;
    if (!v?.event || !a) return '';
    const ev = v.event, now = this.s.game.time, inv = a.get(Inventory), h = a.get(Health), n = a.get(Needs);
    const r = this.rnd(2);
    v.event = null;
    let out = '';
    const rob = (share: number) => {
      const c = Math.round((inv?.money() ?? 0) * share);
      if (c > 0) inv?.pay(c);
      return c;
    };
    switch (ev.kind) {
      case 'storm': {
        if (r() < 0.5) v.hours += 24;
        if (id === 'below') {
          if (n) {
            n.d.stomachKcal = 0;
            n.d.stomachL = 0;
          }
          out = 'You wedge yourself in below among the cargo, and are sick, and sick again, until it blows itself out.';
          break;
        }
        const skill = a.get(Skills)?.level('sailing') ? 'sailing' : 'athletics';
        const c = check(a, skill, { difficulty: DC.routine, now });
        if (c.ok) {
          if (v.cls === 'crew') v.pay += 2;
          out = 'You haul with the crew through the worst of it. When it has blown over, the master thanks you himself.';
        } else {
          h?.hurt({ kind: 'bruise', sev: c.grade === 'fumble' ? 4 + r() * 2 : 2 + r() * 2, cause: 'being thrown against the rail in a storm', now });
          out = c.grade === 'fumble' ? 'A sea comes over the side and flings you against the rail. You are hurt.' : 'You lose your footing on the heaving deck and are thrown against the rail.';
        }
        out += v.hours > v.done + 24 ? ' The storm has driven the ship off her course: a day lost.' : '';
        break;
      }
      case 'pirates': {
        if (id === 'pay') {
          const money = inv?.money() ?? 0, c = Math.min(money, Math.max(5, Math.round(money * 0.2)));
          if (c > 0) inv?.pay(c);
          out = c > 0 ? `The master parleys, and the pirates take a share of every purse: you give up ${moneyWords(c)}. They sheer off.` : 'You have nothing to give; the pirates take what the ship carries, and sheer off.';
          break;
        }
        if (id === 'hide') {
          const c = check(a, 'sneak', { difficulty: DC.routine, now });
          if (c.ok) out = 'You lie hidden among the bales while they rummage through the ship. They miss you, and your purse.';
          else out = `They find you behind the bales, and take your purse: ${moneyWords(rob(0.5))}.`;
          break;
        }
        const sk = a.get(Skills), skill = ARMS.reduce((best, x) => ((sk?.level(x) ?? 0) > (sk?.level(best) ?? 0) ? x : best), ARMS[0]);
        const c = check(a, skill, { difficulty: DC.hard, now });
        if (c.ok) {
          const reward = 8 + Math.floor(r() * 8);
          inv?.earn(reward);
          out = `You fight at the rail with the crew, and the pirates are thrown back into their boat. The master gives you ${moneyWords(reward)} for it.`;
        } else {
          // (The ship's master binds up the wounded after.)
          for (const w of h?.hurt({ kind: 'cut', sev: c.grade === 'fumble' ? 6 + r() * 3 : 3 + r() * 3, cause: 'a pirate\'s cutlass', now }) ?? []) w.bandaged = 0.7;
          out = `The pirates come over the rail; you are cut, and they take your purse: ${moneyWords(rob(0.3))}. The master binds up your wound when they have gone.`;
        }
        break;
      }
      case 'sickness': {
        const ill = a.get(Illness);
        if (id === 'nurse') {
          const c = check(a, 'medicine', { difficulty: DC.routine, now });
          const caught = ill?.expose('flux', c.ok ? 0.1 : 0.4, 'the ship', now, r());
          out = (c.ok ? 'You keep the sick clean and give them water; none of them dies.' : 'You do what you can for the sick, which is little.') + (caught ? ' Your own belly begins to gripe by evening.' : '');
        } else {
          const caught = ill?.expose('flux', 0.15, 'the ship', now, r());
          out = 'You keep to the deck, away from the sick.' + (caught ? ' It does not help: by evening your own belly begins to gripe.' : '');
        }
        break;
      }
      case 'overboard': {
        if (id === 'leave') {
          out = r() < 0.5 ? 'The crew get a boat down and pull him out, half drowned.' : 'The crew are too slow. He goes under, and does not come up.';
          break;
        }
        if (id === 'line') {
          const c = check(a, 'athletics', { difficulty: DC.easy, now });
          out = c.ok ? 'Your line falls across him; he clings to it, and you haul him in. The crew slap your back.' : 'Your line falls short, and short again; by the time the boat is down he is gone.';
          break;
        }
        const c = check(a, 'swimming', { difficulty: DC.hard, now });
        if (c.ok) {
          const reward = 10;
          inv?.earn(reward);
          out = `You go over the side and bring him back to the ship's boat. The master gives you ${moneyWords(reward)}, and the crew will not let you buy a drink for the rest of the voyage.`;
        } else {
          h?.choke(c.grade === 'fumble' ? 0.45 : 0.25);
          out = c.grade === 'fumble' ? 'The swell takes you both; they haul you out with a boathook, half drowned. He is lost.' : 'You reach him, but cannot hold him; you are hauled out, coughing up the sea.';
        }
        break;
      }
      default:
        break;
    }
    a.changed();
    return out;
  }

  /** The ship comes in: the voyage over (crew paid off). Returns the port, or null. */
  land(): { id: string; name: string; lon: number; lat: number } | null {
    const v = this.v;
    if (!v || v.done < v.hours || v.event) return null;
    this.v = null;
    const inv = this.s.player?.get(Inventory);
    if (v.cls === 'crew' && v.pay > 0) {
      inv?.earn(v.pay * CREW_PAY);
      this.s.player?.changed();
    }
    this.s.say(`The ${v.kind === 'ferry' ? 'ferry' : 'ship'} comes in to ${v.toName}, and you go ashore at the docks.${v.cls === 'crew' && v.pay ? ` The master pays you off: ${moneyWords(v.pay * CREW_PAY)}.` : ''}`);
    return { id: v.to, name: v.toName, lon: v.b[0], lat: v.b[1] };
  }

  export(): VoyageData | null {
    return this.v;
  }

  import(d: VoyageData | null | undefined): void {
    this.v = d ?? null;
  }
}
