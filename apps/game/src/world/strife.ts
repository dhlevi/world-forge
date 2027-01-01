/**
 * People in fights (docs/design/combat.md, stage 4): what residents and robbers do once a fight
 * has begun, with the wanderer or among themselves, acting in time order after each of the
 * wanderer's actions as the rest of the bubble does.
 *
 * - **Struck,** a person fights back (the watch to hold the wanderer for the law, a robber to kill,
 *   the brave and the angry with fists or a knife), or runs and calls for the watch.
 * - **In a fight** they close in, strike when beside the foe (at most twice for each of the
 *   wanderer's actions), and break off when their courage fails: the watch and the brave yield,
 *   the rest flee. Hurt enough, they fall senseless. A robber first demands the purse; the watch
 *   first calls on the wanderer to yield.
 * - **After:** the yielded and the fallen lie or kneel where they are until the wanderer deals
 *   with them (world/folk-fight.ts; the session's mercy: spare, rob, bind, tend, kill) or they come
 *   round and go home; those who fled go home once out of sight; the dead leave a body.
 * - **Brawls** between two people are fought the same way, with fists, until one yields or falls,
 *   and are broken up by the watch.
 *
 * The blows themselves, and what the wanderer does, are game/combat/fights.ts's; the law
 * that follows a crime is world/law.ts's.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { armourOn, morale } from '../rules/combat';
import { Inventory } from '../actors/items/inventory';
import { Health } from '../actors/health';
import type { NaturalBlow } from '../rules/beasts';
import { callName, courage, folkFight, folkReady, folkSkills, healthOf, isWatch, type Intent, steadied } from './folk-fight';
import { spellbound, type Population, type PopulationView, type Resident } from './population';
import { cap, cheb, clamp } from '../util';

/** The wanderer, as the people in a fight need them. */
export interface Wanderer {
  /** Asleep, senseless or bound: cannot fight back. */
  helpless: boolean;
  /** Has yielded (to robbers, or the law), and not fought on since. */
  yielded: boolean;
  /** When they last struck or shot at a person (game seconds). */
  struckAt?: number;
  /** How far they are seen, as a share of the usual: sneaking, a veil of magic (1 if none). */
  hide?: number;
}

/**
 * Seeing the wanderer, and knowing where they are (from play, 19 December 2026). Those after the
 * wanderer go by where they last saw them, or were told: in sight (SEE_R tiles, less as the wanderer
 * hides, where the wanderer could see them) or beside them they know; they call out to the others
 * after them within CALL_R; a bystander who sees the wanderer points them out to the watch (each
 * REPORT_S or so). Out of sight, they go to where they last knew them to be, then search about it
 * (SEARCH_R), and give the search up after GIVE_UP_S (the watch WATCH_GIVE_UP_S).
 */
export const SEE_R = 14, CALL_R = 18, SEARCH_R = 6, GIVE_UP_S = 180, WATCH_GIVE_UP_S = 600, REPORT_S = 10, REPORT_R = 12;


/** Minutes the yielded kneel before getting up and going home, if the wanderer leaves them be. */
const YIELD_S = 10 * 60;
/** Seconds a robber or the watch waits for an answer to their demand before striking. */
const ANSWER_S = 4;

export class Strife {
  /** A person's blow at the wanderer (the session works it out: game/combat.ts). */
  onStrike: (r: Resident, blow: NaturalBlow) => void = () => {};
  /** A person's fight with a beast (foe "b:" and its id): the session works it out (game/law/rescue.ts). */
  onBeast: (r: Resident, g: PopulationView) => boolean = (r) => {
    this.pop.release(r);
    return true;
  };
  /** Spared any fight (a child, where the game's content spares them): by their id. */
  spared: (id: string) => boolean = () => false;
  /** One person's wounding blow at another, not the wanderer (a were's bite may pass the curse: Stage L1). */
  onFolkBlow: (r: Resident, o: Resident) => void = () => {};
  /** What is seen or heard to happen, for the log. */
  onSee: (text: string, at: Resident) => void = () => {};
  /** A person died (of their wounds, in a brawl): the session leaves the body and sees to the law. */
  onDied: (r: Resident) => void = () => {};
  /** A robber stands over the wanderer, helpless or yielded: they take what they want. */
  onRob: (r: Resident) => void = () => {};
  /** One of the watch stands over the wanderer, who has yielded or fallen: an arrest. */
  onArrest: (r: Resident) => void = () => {};
  /**
   * A person set on by another, out to kill or rob (a were in its frenzy, a robber): the cry goes up,
   * and the watch come against the attacker (game/law/justice.ts, `callWatchOn`).
   */
  onSetUpon: (victim: Resident, by: Resident) => void = () => {};
  /** A robber stands over a person who has yielded or fallen: they take what they want (game/law/folk-law.ts, `robbed`). */
  onRobFolk: (r: Resident, victim: Resident) => void = () => {};
  /** One of the watch holds one who set on another, yielded or fallen: they are taken to the court (game/law/folk-law.ts). */
  onTaken: (watch: Resident, r: Resident) => void = (w, r) => {
    this.pop.release(w);
    this.pop.release(r);
  };
  /** A foe out of it: whether they turn on another (game/combat/threats.ts). */
  onDone: (r: Resident) => boolean = () => false;
  /** One of the wanderer's company, their courage gone: they fall back (game/party/party-fight.ts). Returns whether they were one. */
  onBreak: (r: Resident) => boolean = () => false;
  /** One of the company struck by the wanderer by mischance: whether they let it pass. */
  forgives: (r: Resident) => boolean = () => false;
  /** One with a bow, their foe off a way: the seconds a shot took, or null (game/combat/mishaps.ts). */
  onShoot: (r: Resident, foe: { id: string; x: number; y: number }) => number | null = () => null;
  /** One person's blow at another landed, or went wide (game/combat/threats.ts, game/combat/mishaps.ts). */
  onHit: (whom: string, by: string) => void = () => {};
  onWide: (r: Resident, o: Resident, blow: NaturalBlow) => void = () => {};
  /** Whether a band thinks the wanderer's company too strong to go for (rules/threat.ts). */
  wary: (band: number) => boolean = () => false;
  /** One whose band lets the wanderer by: of their own, or come to ask for work (game/story/service.ts). */
  lets: (r: Resident) => boolean = () => false;
  /** How near (tiles) a robber must be to notice the wanderer: less of one who creeps, or in the dark about a camp (game/quests/deeds.ts, `noticeAt`). */
  noticeAt: (r: Resident) => number = () => 14;
  /** One who cannot yield nor flee, and fights to the death (a were in its frenzy: Stage L1). */
  fightsToDeath: (r: Resident) => boolean = () => false;
  /** Someone cries out for the watch (a victim, a witness): those of the watch near come. */
  onCallWatch: (r: Resident) => void = () => {};
  /** A cutpurse beside the wanderer in a crowd tries for their purse (game/law/justice.ts works out what comes of it). */
  onPickpocket: (r: Resident) => void = () => {};
  /** When each cutpurse last tried (game seconds). */
  private tried = new Map<string, number>();
  /** Blows struck this update, per person. */
  private blows = new Map<Resident, number>();

  /** Bands that have robbed the wanderer lately (their camp's id, and when): they let them pass for a day. */
  private robbedBy = new Map<string, number>();
  /** The last hour a tavern brawl was looked for. */
  private brawlHour = -1;
  /** A band lying in wait on the road (game/law/justice.ts): when its people come, they rise about the wanderer. */
  ambush: { band: string; until: number } | null = null;

  /** The bands that have robbed the wanderer lately, for a save; or, given, as it had them. */
  robberies(d?: [string, number][]): [string, number][] {
    if (d) this.robbedBy = new Map(d);
    return [...this.robbedBy];
  }

  constructor(readonly pop: Population) {
    pop.onTemper = (r, g) => this.temper(r, g);
  }

  /** Shoved once too often: a hot-tempered or hardy person swings at the wanderer. Returns what is seen. */
  temper(r: Resident, g: PopulationView): string | null {
    if (r.p.age < 14 || r.fight || r.plight || isWatch(r)) return null;
    if (!(r.p.traits.includes('Wrathful') || courage(r) <= 0.5)) return null;
    this.start(r, 'brawl', 'player', g.time);
    r.fight!.began = true;
    return `${this.pop.voice(r, 'That is enough!', r.p.given)} ${r.p.female ? 'She' : 'He'} swings at you.`;
  }

  /**
   * Who starts a fight, before the rest act: robbers who see the wanderer come to rob them (all
   * the band together); one who hates the wanderer, close by, may come at them with fists; and at
   * night in a tavern, drink starts a brawl now and then.
   */
  private lookout(g: PopulationView, w: Wanderer): void {
    this.springAmbush(g);
    this.report(g, w);
    for (const r of this.pop.all()) {
      if (r.fight || r.plight || (r.where === 'asleep' && cheb(r, g.px, g.py) > 2)) continue;
      if (r.p.template === 'bandit') this.bandSees(r, g);
      else if (r.p.template === 'thief') this.cutpurse(r, g, w);
      // The frightened (not the bold, who may want a reckoning) back away from the wanderer.
      else if (!isWatch(r) && courage(r) >= 0.5 && this.pop.afraid(r, g.time)) this.keepAway(r, g);
      else this.hatred(r, g, w);
    }
    this.tavernBrawl(g);
  }

  /** An ambush on the road (game/law/justice.ts sets it): once the band's people have come, they rise from cover about the wanderer. */
  private springAmbush(g: PopulationView): void {
    const am = this.ambush;
    if (!am) return;
    if (g.time >= am.until) {
      this.ambush = null;
      return;
    }
    const band = [...this.pop.everyone()].filter((o) => o.p.homeId === am.band && o.p.template === 'bandit' && !o.plight && !o.fight);
    if (!band.length) return;
    this.ambush = null;
    const roll = mulberry32(hashString(`${am.band}#ambush`));
    let n = 0;
    for (const o of band) {
      if (!this.pop.setNear(o, g, { x: g.px, y: g.py, z: g.z }, 3, 7, roll)) continue;
      this.start(o, 'rob', 'player', g.time);
      o.fight!.began = true;
      n++;
    }
    if (n) this.onSee(`Robbers! ${n > 1 ? `${n} of them rise` : 'One rises'} from the cover by the way, and close about you.`, band[0]);
  }

  /** A robber who sees the wanderer near brings the whole band to rob them (unless the band robbed them within the day). */
  private bandSees(r: Resident, g: PopulationView): void {
    const band = r.p.homeId;
    // (In a battle: game/war/battles.ts says who goes for whom.)
    if (band.startsWith('war:')) return;
    const was = this.robbedBy.get(band);
    if (was !== undefined && g.time - was < 86400) return;
    if (cheb(r, g.px, g.py) > this.noticeAt(r) || g.z !== r.z || !g.isVisible(r.x, r.y) || this.lets(r)) return;
    // Brigands in a town's streets (worker/streets.ts) strike only at one alone: no watch in sight
    // of the wanderer, and no more than one other about.
    if (band.startsWith('brigands:')) {
      let others = 0;
      for (const o of this.pop.all()) {
        if (o.p.homeId === band || o.z !== g.z) continue;
        const d = cheb(o, g.px, g.py);
        if (isWatch(o) && d <= 15 && o.where !== 'asleep') return;
        if (d <= 8 && o.where !== 'asleep') others++;
      }
      if (others > 1) return;
    }
    // A company too strong for them is let by (game/combat/threats.ts).
    if (/^(band|brigands):/.test(band)) {
      const count = [...this.pop.all()].filter((o) => o.p.homeId === band && !o.plight && o.p.template === 'bandit').length;
      if (this.wary(count)) {
        this.robbedBy.set(band, g.time);
        this.onSee(count > 1 ? 'Robbers watch you from about their camp. They look over your company, and let you go by.' : `${cap(callName(r, this.pop.opinions))} looks over your company, and thinks better of it.`, r);
        return;
      }
    }
    let n = 0;
    for (const o of this.pop.all()) if (o.p.homeId === band && !o.fight && !o.plight && o.p.template === 'bandit') {
      this.start(o, 'rob', 'player', g.time);
      o.fight!.began = true;
      n++;
    }
    this.onSee(n > 1 ? `Robbers! ${n} of them come at you from about their camp.` : `${cap(callName(r, this.pop.opinions))} comes at you, a weapon in hand.`, r);
  }

  /**
   * A cutpurse (worker/streets.ts) beside the wanderer in a crowd (three or more others within four
   * tiles): now and then (a minute's chance), a hand at the purse; no more than once an hour each.
   */
  private cutpurse(r: Resident, g: PopulationView, w: Wanderer): void {
    if (w.helpless || cheb(r, g.px, g.py) > 1 || g.z !== r.z) return;
    const was = this.tried.get(r.p.id);
    if (was !== undefined && g.time - was < 3600) return;
    let crowd = 0;
    for (const o of this.pop.all()) if (o !== r && o.z === g.z && cheb(o, g.px, g.py) <= 4 && o.where !== 'asleep') crowd++;
    if (crowd < 3) return;
    if (mulberry32(hashString(`${r.p.id}#purse#${Math.floor(g.time / 60)}`))() >= 0.25) return;
    this.tried.set(r.p.id, g.time);
    this.onPickpocket(r);
  }

  /** One who hates the wanderer (an opinion of -50 or worse), close by and with the nerve for it: now and then (a minute's chance), a fist. */
  private hatred(r: Resident, g: PopulationView, w: Wanderer): void {
    if (cheb(r, g.px, g.py) > 2 || w.helpless || r.p.age < 14 || isWatch(r) || r.where === 'asleep' || this.pop.opinions.of(r.p.id, g.time) > -50) return;
    const roll = mulberry32(hashString(`${r.p.id}#hate#${Math.floor(g.time / 60)}`))();
    if (roll >= 0.2 || !(courage(r) <= 0.5 || r.p.traits.includes('Wrathful'))) return;
    this.start(r, 'brawl', 'player', g.time);
    r.fight!.began = true;
    if (g.isVisible(r.x, r.y)) this.onSee(`${cap(callName(r, this.pop.opinions))} spits, and comes at you with fists.`, r);
  }

  /** A tavern brawl: looked for once an hour, from dusk to the small hours, among four or more drinking; the quarrelsome start it with whoever is nearest. */
  private tavernBrawl(g: PopulationView): void {
    const hour = Math.floor(g.time / 3600), h = hour % 24;
    if (hour === this.brawlHour || (h < 20 && h > 1)) return;
    this.brawlHour = hour;
    const drinking = [...this.pop.all()].filter((r) => r.stop?.place === 'tavern' && r.where === 'leisure' && !r.fight && !r.plight && r.p.age >= 16);
    if (drinking.length < 4) return;
    const rr = mulberry32(hashString(`brawl#${hour}#${drinking[0].p.homeId}`));
    if (rr() >= 0.12) return;
    const hot = drinking.filter((r) => r.p.traits.includes('Wrathful') || courage(r) <= 0.5);
    const a = (hot.length ? hot : drinking)[Math.floor(rr() * (hot.length || drinking.length))];
    const b = drinking.filter((o) => o !== a && o.z === a.z && cheb(o, a.x, a.y) <= 5).sort((p, q) => cheb(p, a.x, a.y) - cheb(q, a.x, a.y))[0];
    if (a && b) this.brawl(a, b, g);
  }


  /** Told when someone comes at the wanderer (the session brings them back to the map: screens/play.ts). */
  onAttack: (r: Resident, intent: Intent) => void = () => {};

  /** Begins a person's fight (drawing a weapon if they mean to use one). */
  start(r: Resident, intent: Intent, foe: string, now: number): void {
    // No fight with a child, nor by one, where the game spares them.
    if (this.spared(r.p.id) || this.spared(foe)) return;
    const was = r.fight;
    // One coming at the wanderer anew: the session is told at once (from play, 13 December 2026: a
    // robbery in an inn's menu went unseen until the blood showed).
    if (foe === 'player' && was?.foe !== 'player' && intent !== 'defend') this.onAttack(r, intent);
    // One set on by another, out to kill or rob (not by the watch themselves): a cry for the watch.
    if ((intent === 'kill' || intent === 'rob') && foe !== 'player' && !foe.startsWith('b:') && was?.foe !== foe && !isWatch(r)) {
      const victim = this.pop.person(foe);
      if (victim) this.onSetUpon(victim, r);
    }
    r.fight = { intent, foe, since: now, hits: was?.hits ?? 0, said: was?.said ?? -1e9, stance: intent === 'kill' || intent === 'rob' ? 'aggressive' : intent === 'defend' ? 'defensive' : 'balanced', warned: was?.warned };
    r.plight = undefined;
    r.where = 'fighting';
    r.path = null;
    r.nextAt = Math.max(r.nextAt, now) + folkReady(r, intent);
    healthOf(r, now);
  }

  /** One in a fight turns on another who is hostile to them (game/combat/threats.ts): the fight goes on, against someone else. */
  turnOn(r: Resident, foe: string): void {
    const f = r.fight, now = r.nextAt;
    if (!f || f.foe === foe || this.spared(foe)) return;
    if (f.intent === 'arrest') f.first ??= f.foe;
    f.foe = foe;
    f.seen = undefined;
    // (Blows have been struck: no more asking for the purse.)
    if (f.hits) f.warned = true;
    r.path = null;
    r.nextAt = now;
    if (foe === 'player') {
      if (f.intent !== 'defend') this.onAttack(r, f.intent);
    } else if ((f.intent === 'kill' || f.intent === 'rob') && !foe.startsWith('b:') && !isWatch(r)) {
      const victim = this.pop.person(foe);
      if (victim && !victim.fight) this.onSetUpon(victim, r);
    }
  }

  /**
   * The wanderer has struck a person (who was not already fighting them): they fight back, or run
   * crying for the watch. `armed`: the blow was with a weapon (fists are answered with fists).
   */
  provoke(r: Resident, g: PopulationView, armed: boolean): void {
    const h = healthOf(r, g.time);
    if (!h.dead && this.forgives(r)) return;
    r.harmedBy = 'player';
    if (h.dead || r.plight === 'down' || r.plight === 'bound') return;
    if (r.fight?.foe === 'player') return;
    // A beast in its frenzy turns on the one who struck it.
    if (this.fightsToDeath(r)) {
      this.start(r, 'kill', 'player', g.time);
      return;
    }
    if (r.where === 'asleep') this.pop.rouse(r, g, 1800);
    const brave = courage(r) < 0.5 || r.p.traits.includes('Wrathful');
    if (isWatch(r)) this.start(r, 'arrest', 'player', g.time);
    else if (r.p.template === 'bandit') this.start(r, 'kill', 'player', g.time);
    else if (brave && morale(h) >= courage(r) && r.p.age >= 14) this.start(r, armed ? 'defend' : 'brawl', 'player', g.time);
    else {
      this.flee(r, g);
      this.onCallWatch(r);
    }
  }

  /**
   * Those who saw the wanderer set on someone (game/law/justice.ts, a crime): the watch among them
   * come to arrest; the bold (and the victim's household, kin and friends, who need less courage)
   * come to their aid, two at most, with fists against fists and whatever they have against a
   * blade; the rest scatter, crying for the watch; children run. Returns how many cried out.
   */
  witnessed(seen: Resident[], victim: Resident, g: PopulationView, armed: boolean): number {
    const close = (w: Resident) => w.p.homeId === victim.p.homeId || w.p.ties.some((t) => ['friend', 'kin', 'sweetheart', 'partner'].includes(t.kind) && t.text.includes(victim.p.name));
    let helpers = 0, criers = 0;
    const told: string[] = [];
    for (const w of [...seen].sort((a, b) => cheb(a, victim.x, victim.y) - cheb(b, victim.x, victim.y))) {
      if (w.fight || w.plight || w === victim) continue;
      // "A man", for one the wanderer does not know; the victim by name, or as the one struck.
      const d = cheb(w, victim.x, victim.y), known = callName(w, this.pop.opinions), name = /^the (man|woman|boy|girl)$/.test(known) ? `A ${known.slice(4)}` : cap(known);
      const vk = callName(victim, this.pop.opinions), vname = /^the (man|woman|boy|girl)$/.test(vk) ? `the ${vk.slice(4)} you struck` : vk;
      if (isWatch(w)) {
        this.start(w, 'arrest', 'player', g.time);
        continue;
      }
      if (w.p.age < 14) {
        this.flee(w, g, false);
        if (g.isVisible(w.x, w.y) && told.length < 2) told.push(`${name} runs off, wailing.`);
        continue;
      }
      const kin = close(w);
      const nerve = courage(w) - (kin ? 0.25 : 0) - (w.p.traits.includes('Wrathful') ? 0.1 : 0);
      // Against a blade it takes more nerve, and the hardy and the watch's kind first.
      const bold = nerve <= (armed ? 0.3 : 0.45) || (kin && nerve <= 0.5);
      if (bold && helpers < 2 && d <= 10 && morale(healthOf(w, g.time)) >= courage(w)) {
        this.start(w, armed ? 'defend' : 'brawl', 'player', g.time);
        w.fight!.began = true;
        w.fight!.rescue = victim.p.id;
        helpers++;
        if (told.length < 3) told.push(`${name} rushes to help ${vname}!`);
        continue;
      }
      this.flee(w, g, false);
      criers++;
      if (criers === 1 && told.length < 3 && g.isVisible(w.x, w.y)) told.push(`${name} runs, crying for the watch.`);
    }
    if (criers > 1) told.push(criers > 3 ? 'People scatter on every side, crying for the watch.' : 'Others scatter, crying for the watch.');
    for (const t of told) this.onSee(t, victim);
    return criers;
  }

  /**
   * One frightened of the wanderer (world/population.ts, afraid) whom the wanderer comes near, in
   * sight: they run again (from play, 29 November 2026: before, those who had fled walked back to
   * their places and could be set on again).
   */
  private keepAway(r: Resident, g: PopulationView): void {
    if (cheb(r, g.px, g.py) > 6 || r.z !== g.z || !g.isVisible(r.x, r.y)) return;
    this.flee(r, g, false);
    if (r.p.age >= 14) this.onSee(`${cap(callName(r, this.pop.opinions))} backs away from you, and runs.`, r);
  }

  /** Runs from the wanderer (and, out of sight, goes home); `cry`: told, crying for the watch if they would (not when let go). */
  flee(r: Resident, g: PopulationView, cry = true, from?: { x: number; y: number }): void {
    r.fleeFrom = from ? { x: from.x, y: from.y } : undefined;
    r.fight = null;
    r.plight = 'fleeing';
    r.plightAt = g.time;
    r.where = 'walking';
    if (cry && r.p.age >= 14 && r.p.template !== 'bandit') this.pop.onBubble(r, 'Watch! Watch!');
    if (cry && g.isVisible(r.x, r.y)) this.onSee(`${cap(callName(r, this.pop.opinions))} runs${r.p.age >= 14 && r.p.template !== 'bandit' ? ', crying for the watch' : ''}.`, r);
  }

  /** Gives up: kneels, hands up, and begs for mercy. */
  yieldUp(r: Resident, g: PopulationView): void {
    r.fight = null;
    r.plight = 'yielded';
    r.plightAt = g.time;
    r.where = 'yielded';
    if (g.isVisible(r.x, r.y)) this.onSee(`${cap(callName(r, this.pop.opinions))} throws up ${r.p.female ? 'her' : 'his'} hands and begs for mercy.`, r);
    this.pop.onBubble(r, 'Mercy!');
  }

  /** The wanderer yields: robbers take what they want, the watch makes the arrest, a brawl ends. */
  wandererYields(_g: PopulationView): string[] {
    const out: string[] = [];
    for (const r of this.pop.everyone()) {
      const f = r.fight;
      if (!f || f.foe !== 'player') continue;
      if (f.intent === 'bout') {
        // (The arena says what comes of it: game/below/arena.ts.)
        r.fight = null;
        r.where = 'home';
      } else if (f.intent === 'brawl' || f.intent === 'defend') {
        this.pop.release(r);
        out.push(`${cap(callName(r, this.pop.opinions))} spits, and lets you be.`);
      } else if (f.intent === 'kill' && r.p.template === 'bandit') f.intent = 'rob';
    }
    return out;
  }

  /** Everyone out of the ordinary run of their day acts up to the game's time. Returns whether anyone shown changed. */
  run(g: PopulationView, w: Wanderer): boolean {
    this.blows.clear();
    this.lookout(g, w);
    let changed = false;
    for (const r of [...this.pop.everyone()]) {
      if (!r.present || (!r.fight && !r.plight)) continue;
      if (r.nextAt < g.time - 60) r.nextAt = g.time - 60;
      // Held or asleep by a spell (game/magic/magic.ts): they do nothing until it ends (their wounds still go on, below, when it does).
      if (spellbound(r, g.time)) continue;
      const h = r.actor.get(Health) ? healthOf(r, g.time) : null;
      if (h) {
        h.advance(g.time - h.time, {}, g.time);
        if (h.dead) {
          this.onDied(r);
          this.pop.kill(r);
          changed = true;
          continue;
        }
        if (h.senseless() && r.plight !== 'down' && r.plight !== 'bound') {
          r.fight = null;
          r.plight = 'down';
          r.plightAt = g.time;
          r.where = 'down';
          if (g.isVisible(r.x, r.y)) this.onSee(`${cap(callName(r, this.pop.opinions))} falls, and lies still.`, r);
          changed = true;
          continue;
        }
      }
      if (r.plight) {
        if (this.after(r, g, h)) changed = true;
        continue;
      }
      if (r.fight) {
        if (r.fight.foe === 'player' ? this.fightWanderer(r, g, w) : this.fightOther(r, g)) changed = true;
      }
    }
    return changed;
  }

  /** The yielded, the fallen, the bound and the fleeing. */
  private after(r: Resident, g: PopulationView, h: ReturnType<typeof healthOf> | null): boolean {
    const since = g.time - (r.plightAt ?? g.time);
    switch (r.plight) {
      case 'fleeing': {
        let moved = false;
        for (let n = 0; n < 40 && r.nextAt <= g.time; n++) {
          // Away from the wanderer, or from what they run from (a beast, one who set on them).
          const from = r.fleeFrom ?? { x: g.px, y: g.py };
          if (cheb(r, from.x, from.y) > 25 || (!g.isVisible(r.x, r.y) && since > 20)) {
            this.pop.release(r);
            return true;
          }
          if (this.pop.stepToward(r, g, from, true)) moved = true;
          r.nextAt += 0.8 / Math.max(0.2, h?.capacities().moving ?? 1);
        }
        return moved;
      }
      case 'yielded':
        // Left be, they get up and go home (and say nothing of it, mostly).
        if (since > YIELD_S && cheb(r, g.px, g.py) > 2) {
          this.pop.release(r);
          return true;
        }
        return false;
      case 'down':
        // Come round: kneel, yielded (the fight is out of them).
        if (h && !h.senseless() && h.capacities().consciousness > 0.4) {
          r.plight = 'yielded';
          r.plightAt = g.time;
          r.where = 'yielded';
          if (g.isVisible(r.x, r.y)) this.onSee(`${cap(callName(r, this.pop.opinions))} comes round, groaning.`, r);
          return true;
        }
        return false;
      default:
        return false;
    }
  }

  /** A person in a fight with the wanderer: breaks, yields, demands, closes in, strikes. */
  private fightWanderer(r: Resident, g: PopulationView, w: Wanderer): boolean {
    const f = r.fight!, h = healthOf(r, g.time), fight = folkFight(r, f.intent);
    let moved = false;
    // (Set on the wanderer, they knew where the wanderer was then.)
    f.seen ??= { x: g.px, y: g.py, z: g.z, t: g.time };
    for (let n = 0; n < 60 && r.nextAt <= g.time; n++) {
      const d = cheb(r, g.px, g.py);
      const sees = this.sees(r, g, w, d);
      if (sees) {
        f.seen = { x: g.px, y: g.py, z: g.z, t: g.time };
        this.callOut(r, g);
      }
      // Courage gone: the watch and the brave yield (when close), the rest flee.
      const m = morale(h);
      if (m < fight.breaks * (isWatch(r) ? 0.6 : 1) * steadied(r, g.time) && !this.fightsToDeath(r)) {
        if ((isWatch(r) || d <= 1 || f.intent === 'bout') && r.p.template !== 'bandit') this.yieldUp(r, g);
        else this.flee(r, g);
        return true;
      }
      // Those who came to another's aid, and brawlers who have had their say, stop once the
      // wanderer stops: the rescuers hold them at bay, then leave them to the watch.
      if (f.rescue || (f.intent === 'brawl' && f.began)) {
        const calm = g.time - (w.struckAt ?? -1e9);
        const watch = f.rescue && [...this.pop.all()].some((o) => isWatch(o) && o.fight?.foe === 'player' && cheb(o, g.px, g.py) <= 6);
        if (watch || (calm > 8 && !f.rescue && f.hits >= 3) || (calm > 150 && f.rescue)) {
          this.pop.release(r);
          if (g.isVisible(r.x, r.y)) this.onSee(f.rescue ? `${cap(callName(r, this.pop.opinions))} ${watch ? 'leaves you to the watch' : 'backs away, watching you'}.` : `${cap(callName(r, this.pop.opinions))} spits, and lets you be.`, r);
          return true;
        }
        if (f.rescue && calm > 8) {
          // Ready, between the wanderer and the one they came to help, but no blow while the wanderer keeps still.
          r.nextAt = g.time + 1;
          break;
        }
      }
      // Out of sight too long: the search given up (the watch keep at it longer).
      if (!sees && g.time - f.seen.t > (isWatch(r) ? WATCH_GIVE_UP_S : GIVE_UP_S)) {
        this.pop.release(r);
        if (g.isVisible(r.x, r.y)) this.onSee(`${cap(callName(r, this.pop.opinions))} gives up looking for you.`, r);
        return true;
      }
      // The wanderer has yielded or fallen: the robber robs, the watch arrests, the rest are done.
      if ((w.yielded || w.helpless) && (d <= 1 || (w.helpless && d <= 2 && this.pop.reachable(g, r, { x: g.px, y: g.py })))) {
        if (f.intent === 'rob' || (f.intent === 'kill' && r.p.template === 'bandit')) {
          this.onRob(r);
          this.robbedBy.set(r.p.homeId, g.time);
          // The rest of the band go with them.
          for (const o of this.pop.everyone()) if (o !== r && o.p.homeId === r.p.homeId && o.fight) this.flee(o, g, false);
          this.flee(r, g, false);
          return true;
        }
        if (f.intent === 'arrest') {
          this.pop.release(r);
          this.onArrest(r);
          return true;
        }
        if (f.intent === 'brawl' || f.intent === 'defend' || f.intent === 'bout') {
          this.pop.release(r);
          if (g.isVisible(r.x, r.y) && f.intent !== 'bout') this.onSee(`${cap(callName(r, this.pop.opinions))} stands over you, then turns away.`, r);
          return true;
        }
      }
      // Within reach of a blow (a spear's two tiles, past one between, if the way is not walled);
      // but to take a purse or a prisoner, they come close.
      const taking = (w.yielded || w.helpless) && (f.intent === 'rob' || f.intent === 'arrest' || f.intent === 'kill');
      const reach = taking ? 1 : Math.max(...fight.blows.map((b) => b.reach ?? 1));
      // A bow in hand is no use close to: put by for a blade (game/combat/mishaps.ts).
      const drew = d <= 1 && !taking ? this.onShoot(r, { id: 'player', x: g.px, y: g.py }) : null;
      if (drew !== null) {
        r.nextAt += drew;
        continue;
      }
      if (d <= 1 || (d <= reach && this.pop.reachable(g, r, { x: g.px, y: g.py }))) {
        // A demand first: the purse, or to yield to the law.
        if (!f.warned && (f.intent === 'rob' || f.intent === 'arrest')) {
          f.warned = true;
          f.said = g.time;
          // One of a band (or of the watch) speaks for them all.
          const spoken = [...this.pop.everyone()].some((o) => o !== r && o.fight?.foe === 'player' && o.fight.intent === f.intent && o.fight.warned && (f.intent === 'arrest' || o.p.homeId === r.p.homeId));
          if (spoken) {
            r.nextAt = g.time + ANSWER_S;
            return true;
          }
          this.onSee(f.intent === 'rob' ? `${this.pop.voice(r, 'Your purse, and be quick about it!', cap(callName(r, this.pop.opinions)))} (Yield to hand it over.)` : `${this.pop.voice(r, 'Yield, in the name of the law!', cap(callName(r, this.pop.opinions)))} (Yield to go quietly.)`, r);
          r.nextAt = g.time + ANSWER_S;
          return true;
        }
        const used = this.blows.get(r) ?? 0;
        if (used >= 2) {
          r.nextAt = g.time + 0.5;
          break;
        }
        this.blows.set(r, used + 1);
        const rr = mulberry32(hashString(`${r.p.id}#blow#${Math.floor(g.time * 10)}`))();
        const can = fight.blows.filter((b) => (b.reach ?? 1) >= d);
        const blow = can[Math.floor(rr * can.length)] ?? fight.blows[0];
        r.facing = Math.abs(g.px - r.x) >= Math.abs(g.py - r.y) ? (g.px > r.x ? 'e' : 'w') : g.py > r.y ? 's' : 'n';
        const before = r.fight;
        this.onStrike(r, blow);
        if (r.fight === before && r.fight) r.fight.hits++;
        r.nextAt += blow.seconds / Math.max(0.4, Math.min(1, h.capacities().moving + 0.3));
        continue;
      }
      // A bow, and a clear way: an arrow.
      const shot = sees && !taking ? this.onShoot(r, { id: 'player', x: g.px, y: g.py }) : null;
      if (shot !== null) {
        f.hits++;
        r.nextAt += shot;
        continue;
      }
      // In sight, after them; out of it, to where they were last known to be, then searching about it.
      const to = sees ? { x: g.px, y: g.py, z: g.z } : this.searchSpot(r, f.seen, g.time);
      if (to.z === r.z && this.pop.chase(r, g, to)) moved = true;
      else r.nextAt += 0.6;
      r.nextAt += 0.9 / Math.max(0.2, h.capacities().moving);
    }
    return moved;
  }

  /** Whether one after the wanderer sees them now: beside them, or in sight within SEE_R (less as they hide). */
  private sees(r: Resident, g: PopulationView, w: Wanderer, d: number): boolean {
    if (r.z !== g.z) return false;
    if (d <= 1) return true;
    return d <= SEE_R * (w.hide ?? 1) && g.isVisible(r.x, r.y);
  }

  /** Where one who has lost sight of the wanderer goes: where they last knew them, then about it (a spot a few seconds at a time). */
  private searchSpot(r: Resident, seen: { x: number; y: number; z: number | null; t: number }, now: number): { x: number; y: number; z: number | null } {
    if (cheb(r, seen.x, seen.y) > 1 && now - seen.t < 20) return seen;
    const rr = mulberry32(hashString(`${r.p.id}#search#${Math.floor(now / 8)}`));
    return { x: seen.x + Math.round((rr() * 2 - 1) * SEARCH_R), y: seen.y + Math.round((rr() * 2 - 1) * SEARCH_R), z: seen.z };
  }

  /** One who sees the wanderer calls out where they are to the others after them near (and they know it). */
  private callOut(r: Resident, g: PopulationView): void {
    const f = r.fight!;
    if (g.time - (f.calledAt ?? -1e9) < 3) return;
    f.calledAt = g.time;
    for (const o of this.pop.everyone()) {
      const of = o.fight;
      if (o === r || !of || of.foe !== 'player' || o.z !== r.z || cheb(o, r.x, r.y) > CALL_R) continue;
      if (!of.seen || of.seen.t < g.time) of.seen = { x: g.px, y: g.py, z: g.z, t: g.time };
    }
  }

  /** A bystander who sees the wanderer while the watch are looking for them out of sight: points them out (the watch near know where). */
  private report(g: PopulationView, w: Wanderer): void {
    if (g.time - this.reportAt < REPORT_S) return;
    this.reportAt = g.time;
    const looking = [...this.pop.everyone()].filter((o) => o.fight?.foe === 'player' && o.fight.intent === 'arrest' && o.z === g.z && (o.fight.seen?.t ?? 0) < g.time - 5);
    if (!looking.length) return;
    for (const b of this.pop.all()) {
      if (b.fight || b.plight || b.where === 'asleep' || isWatch(b) || b.p.template === 'bandit' || b.z !== g.z) continue;
      if (cheb(b, g.px, g.py) > REPORT_R * (w.hide ?? 1) || !g.isVisible(b.x, b.y)) continue;
      let told = false;
      for (const o of looking) if (cheb(o, b.x, b.y) <= 40) {
        o.fight!.seen = { x: g.px, y: g.py, z: g.z, t: g.time };
        told = true;
      }
      if (told && g.time - this.reportToldAt > 60) {
        this.reportToldAt = g.time;
        this.pop.onBubble(b, 'There! Over there!');
        this.onSee(`"There! Over there!" ${callName(b, this.pop.opinions)} cries, pointing you out to the watch.`, b);
      }
      return;
    }
  }
  private reportAt = -1e9;
  private reportToldAt = -1e9;

  /**
   * Starts a brawl between two people (a tavern quarrel): fists, until one yields or falls. Told if
   * seen.
   */
  brawl(a: Resident, b: Resident, g: PopulationView): void {
    this.start(a, 'brawl', b.p.id, g.time);
    this.start(b, 'brawl', a.p.id, g.time);
    if (g.isVisible(a.x, a.y) || g.isVisible(b.x, b.y)) this.onSee(`${cap(callName(a, this.pop.opinions))} and ${callName(b, this.pop.opinions)} come to blows!`, a);
  }

  /**
   * A person fighting another: fists, in time order; the one whose courage fails yields. One out to
   * kill (a were in its frenzy: Stage L1) fights with what it has (claws and teeth, or a weapon), goes
   * on at one fallen or yielded, is not pulled apart by the watch, and does not break. One of the
   * watch holding one for the law (`arrest`) keeps after them until they yield or fall, then takes
   * them (`onTaken`); one who has left off fighting gives up when the watch reach them.
   */
  private fightOther(r: Resident, g: PopulationView): boolean {
    const f = r.fight!;
    if (f.foe.startsWith('b:')) return this.onBeast(r, g);
    const o = [...this.pop.everyone()].find((x) => x.p.id === f.foe);
    const kill = f.intent === 'kill', arrest = f.intent === 'arrest';
    // A robber over one who has yielded or fallen: closer, then robs them and makes off (as the wanderer is robbed: J7).
    if (f.intent === 'rob' && o && o.present && (o.plight === 'yielded' || o.plight === 'down' || o.plight === 'bound')) {
      // (Not while another of their side still stands: first the fight, then the purse.)
      if (this.onDone(r)) return true;
      if (cheb(r, o.x, o.y) > 1) {
        const moved = this.pop.chase(r, g, o);
        r.nextAt = Math.max(r.nextAt, g.time) + 1.2;
        return moved;
      }
      this.onRobFolk(r, o);
      this.flee(r, g, false, { x: o.x, y: o.y });
      return true;
    }
    if (!o || !o.present || o.actor.get(Health)?.dead || (!kill && !arrest && ((!o.fight && f.intent !== 'rob' && !f.press) || o.plight))) {
      if (this.onDone(r)) return true;
      this.pop.release(r);
      return true;
    }
    // The watch near breaks it up (not a fight to the wanderer's aid: the watch join that; nor a beast's killing).
    if (!f.rescue && !kill && o.fight?.intent !== 'kill') for (const w of this.pop.all()) {
      if (w !== r && w !== o && isWatch(w) && !w.fight && cheb(w, r.x, r.y) <= 3 && w.where !== 'asleep') {
        this.pop.release(r);
        this.pop.release(o);
        if (g.isVisible(r.x, r.y)) this.onSee(`${cap(callName(w, this.pop.opinions))} pulls them apart.`, w);
        return true;
      }
    }
    const h = healthOf(r, g.time), ho = healthOf(o, g.time);
    // Fighting for their life, or the watch holding one for the law: with what they have, not fists alone.
    const armed = f.intent !== 'brawl';
    let moved = false;
    for (let n = 0; n < 20 && r.nextAt <= g.time; n++) {
      if (ho.dead) {
        if (this.onDone(r)) return true;
        this.pop.release(r);
        return true;
      }
      if (morale(h) < courage(r) * steadied(r, g.time) && this.onBreak(r)) return true;
      if (!kill && morale(h) < courage(r) * steadied(r, g.time)) {
        this.yieldUp(r, g);
        // One who yields to a killer, or to the watch, is not let be.
        if (o.fight?.foe === r.p.id && o.fight.intent !== 'kill' && o.fight.intent !== 'arrest' && o.fight.intent !== 'rob' && !this.onDone(o)) this.pop.release(o);
        return true;
      }
      // The watch, after one who has yielded, fallen, run or left off fighting: closer, to take them.
      if (arrest && (o.plight || !o.fight)) {
        if (this.pop.chase(r, g, o)) moved = true;
        r.nextAt += 1.2;
        if (cheb(r, o.x, o.y) <= 1) {
          this.onTaken(r, o);
          return true;
        }
        continue;
      }
      const fight = armed ? folkFight(r, f.intent) : null;
      const reach = fight ? Math.max(...fight.blows.map((b) => b.reach ?? 1)) : 1;
      const shot = armed ? this.onShoot(r, { id: o.p.id, x: o.x, y: o.y }) : null;
      if (shot !== null) {
        r.nextAt += shot;
        moved = true;
        continue;
      }
      if (cheb(r, o.x, o.y) > reach) {
        // (Told to hold, they let the foe come to them.)
        if (f.still) {
          r.nextAt += 1;
          continue;
        }
        if (this.pop.chase(r, g, o)) moved = true;
        r.nextAt += 1.2;
        continue;
      }
      const rr = mulberry32(hashString(`${r.p.id}#brawl#${Math.floor(g.time * 10)}`));
      if (fight) {
        // A blow of what they have: skill against the other's dodging (none, fallen); the wound where it lands.
        const of = folkFight(o, o.fight?.intent ?? 'defend');
        const blow = fight.blows[Math.floor(rr() * fight.blows.length)] ?? fight.blows[0];
        this.pop.hearFight(g, o.x, o.y, o.z);
        const chance = o.plight === 'down' ? 95 : clamp(50 + 1.5 * (fight.attack - of.dodge * 0.7), 10, 90);
        if (rr() * 100 < chance) {
          // (Where it lands, and what they wear there.)
          const goes = blow.goes ?? ['torso'], region = goes[Math.floor(rr() * goes.length)];
          const sev = Math.max(0, blow.sev * (0.7 + rr() * 0.6) - (of.hide + armourOn(o.actor.get(Inventory), region).points) * (blow.kind === 'cut' ? 1 : blow.kind === 'stab' ? 0.35 : 0.5) * (0.5 + rr() * 0.5));
          if (sev > 0.3) {
            ho.hurt({ kind: blow.kind, sev, region, cause: `${r.p.name}'s ${blow.name}`, deep: blow.deep, now: g.time });
            // Who hurt them, for the law (murder, if they die of it).
            if (!isWatch(r)) o.harmedBy = r.p.id;
            this.onHit(o.p.id, r.p.id);
            this.onFolkBlow(r, o);
            if (g.isVisible(r.x, r.y) && rr() < 0.5) this.onSee(`${cap(callName(r, this.pop.opinions))} ${blow.verb.replace('your {part}', callName(o, this.pop.opinions))}.`, r);
          }
        } else this.onWide(r, o, blow);
        r.nextAt += blow.seconds;
        continue;
      }
      // A punch: skill against their dodging; a bruise where it lands.
      const s = folkSkills(r), so = folkSkills(o);
      const chance = clamp(50 + 1.5 * (s.unarmed - so.dodge * 0.7), 10, 90);
      if (rr() * 100 < chance) {
        const part = rr() < 0.4 ? 'head' : rr() < 0.5 ? 'torso' : rr() < 0.5 ? 'arm.l' : 'arm.r';
        ho.hurt({ kind: 'bruise', sev: 1 + rr() * 2.5, part, cause: `${r.p.name}'s fist`, now: g.time });
      }
      r.nextAt += 1.1;
    }
    return moved;
  }
}

