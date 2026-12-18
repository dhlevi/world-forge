/**
 * People struck, dead and at the wanderer's mercy, and the law (docs/design/combat.md, stage 4):
 * crimes and their witnesses, the watch called and sent for, arrest and sentence, robbers who take
 * the purse, and robbers lying in wait on the road. The record itself is world/law.ts and the
 * people's part world/strife.ts. Part of the session (game/session.ts), which owns the state it
 * works on.
 */
import { usePortion } from '../rules/tasks';
import { makeItem, defOf, itemName, type Item } from '../actors/items/item';
import type { PlacedPerson, RouteStep } from '../worker/protocol';
import { background } from '../app/errors';
import { Body, Devotion, Mood, Skills, Traits } from '../actors/components';
import { chanceFor, check, DC } from '../actors/checks';
import { Inventory } from '../actors/items/inventory';
import { Health } from '../actors/health';
import { treat, unsuited, type Treat } from '../rules/treatment';
import { bandCell, bandId, bandRoll } from '../rules/bands';
import { armsOf } from '../rules/combat';
import { callName, fullName, healthOf, isWatch, plunder, type Mercy } from '../world/folk-fight';
import { CRIME_WORDS, Law, harshness, type CrimeKind } from '../world/law';
import { spellbound, type Resident } from '../world/population';
import { cap } from '../util';
import { WARDEN_FINE } from './events/wayfarers';
import { moneyWords } from './quests/words';
import { hashString } from '@worldforge/core/gen/rng';
import type { PlaySession } from './session';

/** How much likelier robbers are on a road where bandits are about this month (E4). */
const BANDITS_X = 2.5;

/**
 * What the justice uses of the game (docs/architecture.md, The session: a part declares what it
 * uses): the parts of the session it reaches, by name.
 */
export type JusticeCtx = Pick<PlaySession, 'arenas' | 'body' | 'bodyMagic' | 'desertion' | 'devotion' | 'factions' | 'game' | 'health' | 'law' | 'magic' | 'markets' | 'needs' | 'o' | 'outfits' | 'people' | 'player' | 'practice' | 'quests' | 'redraw' | 'reputation' | 'rescue' | 'shapes' | 'skyNow' | 'state' | 'strife' | 'toLocal' | 'townCulture' | 'travel' | 'world'>;

export class Justice {
  constructor(private readonly s: JusticeCtx) {}

  // ---- People struck, dead, and at the wanderer's mercy (world/strife.ts, world/law.ts) -------------

  /** When the wanderer last struck or shot at a person (for those who came to stop them: world/strife.ts). */
  struckAt = -1e9;

  /**
   * The wanderer strikes (or shoots at) a person. Unless they were already fighting the wanderer
   * (or are a robber), it is an assault: they remember it, and if it is seen, the law hears of it.
   */
  struckPerson(r: Resident): void {
    const g = this.s.game;
    this.struckAt = g.time;
    // Blood shed, as the faith's tenets judge it (docs/design/religion.md, R3).
    this.s.devotion.deed('woundPerson');
    // Two at blows, and the wanderer strikes one: they have taken the other's side (game/factions.ts).
    this.s.factions.tookSide(r);
    // A cutpurse caught at it, within the hour, may be struck without it being a crime.
    const caught = r.caughtAt !== undefined && g.time - r.caughtAt < 3600;
    const theirs = caught || (r.fight?.foe === 'player' && (r.fight.intent !== 'brawl' || !!r.fight.began));
    if (r.p.template !== 'bandit' && !theirs && r.harmedBy !== 'player') {
      this.s.people.opinions.add(r.p.id, r.p.name, 'attacked me', -60, g.time, 60, false);
      this.crime('assault', r);
    }
    r.harmedBy = 'player';
  }

  /** A person has died (by the wanderer's hand, or of their wounds): their body where they fell, with what they carried; murder, if it was the wanderer's doing. */
  personDied(r: Resident, text: string | null): void {
    const g = this.s.game, inv = r.actor.get(Inventory);
    const body = makeItem('corpse', { name: `body of ${fullName(r)}` });
    body.kg = r.actor.get(Body)?.d.weightKg ?? 70;
    const things: Item[] = [];
    for (const it of inv?.d.items ?? []) if (!it.loc || it.loc.at !== 'in') things.push({ ...it, loc: { at: 'in', parent: body.uid } });
    for (const it of inv?.d.items ?? []) if (it.loc?.at === 'in') things.push({ ...it });
    // Their coin, as coins on the body (taken up, they are counted into the purse).
    if (inv?.d.copper) things.push({ ...makeItem('coins', { qty: inv.d.copper }), loc: { at: 'in', parent: body.uid } });
    g.ground.put(r.x, r.y, [body, ...things]);
    // (A gladiator killed in a bout to the death is no murder: D4.)
    const by = r.harmedBy === 'player' && !this.s.arenas.sanctioned(r);
    this.s.people.kill(r);
    if (text) g.say(text);
    if (by && r.p.template !== 'bandit') this.crime('murder', r);
    // A life taken, as the faith judges it (docs/design/religion.md, R3): murder a sin, a robber killed a foe struck down.
    if (by) this.s.devotion.deed(r.p.template === 'bandit' ? 'killFoe' : 'murder');
    if (by && r.p.template === 'bandit') {
      this.s.law.deed(this.settlement(), 'killed a robber', 5, g.time);
      this.s.factions.toward(r, -15, 'killed one of theirs');
      const town = this.settlement();
      if (town) this.s.factions.forFaction({ id: `watch:${town.id}`, kind: 'watch', name: `the watch of ${town.name}` }, 5, 'killed a robber');
      this.s.reputation.deed('warrior', 4, this.witnesses(r).length, undefined, undefined, 'killed a robber');
    }
    // A warrior of a realm of the deep, struck down in its bands (U6): counted toward work against that realm.
    const band = by ? /^deepband:(\d+):|^band:.*:r(\d+)$/.exec(r.p.homeId) : null;
    if (band) this.s.quests.onKill(`foe:${band[1] ?? band[2]}`, r.x, r.y);
    this.s.redraw();
  }

  /** What the wanderer can do with a person yielded, fallen or bound (Shift+F on them, or walking into them). */
  mercyOptions(r: Resident): { act: Mercy; label: string; why: string | null }[] {
    const inv = this.s.player?.get(Inventory);
    const rope = inv?.d.items.some((i) => i.def === 'rope');
    const h = r.actor.get(Health);
    const out: { act: Mercy; label: string; why: string | null }[] = [
      { act: 'spare', label: r.plight === 'bound' ? 'Untie them and let them go' : 'Let them go', why: null },
      { act: 'rob', label: 'Take what they carry', why: null },
      { act: 'bind', label: 'Bind them (rope)', why: r.plight === 'bound' ? 'They are bound already.' : rope ? null : 'You have no rope.' },
      { act: 'tend', label: 'Tend their wounds (Medicine)', why: h && h.d.wounds.length ? null : 'They have no wounds to tend.' },
      { act: 'kill', label: 'Kill them', why: null },
    ];
    // A bound robber can be handed to the watch, if one is near.
    if (r.plight === 'bound' && r.p.template === 'bandit') out.push({ act: 'hand', label: 'Hand them over to the watch', why: this.watchNear(r) ? null : 'There is none of the watch near.' });
    return out;
  }

  /** Deals with a person at the wanderer's mercy. Returns what happened, in words. */
  mercy(r: Resident, act: Mercy): string {
    const g = this.s.game, p = this.s.player, inv = p?.get(Inventory);
    if (!p || !inv) return '';
    const name = callName(r, this.s.people.opinions);
    let text = '';
    switch (act) {
      case 'spare':
        this.s.people.opinions.add(r.p.id, r.p.name, 'spared me', 15, g.time, 30, false);
        this.s.strife.flee(r, g, false);
        this.s.reputation.deed('hero', 1, this.witnesses(r).length);
        text = `You let ${name} go, and ${r.p.female ? 'she' : 'he'} makes off.`;
        break;
      case 'rob': {
        const got = plunder(r);
        const theirs = r.actor.get(Inventory)!;
        let left = 0;
        for (const it of got.items) {
          theirs.drop(it.uid);
          it.loc = undefined;
          if (inv.stow(it)) {
            g.ground.put(g.px, g.py, [it]);
            left++;
          }
        }
        inv.earn(got.copper);
        theirs.d.copper = 0;
        g.time += 60;
        text = `You go through ${name}'s things, and take ${got.items.length ? `${got.items.length} thing${got.items.length === 1 ? '' : 's'}` : 'nothing much'}${got.copper ? ` and ${got.copper} copper` : ''}${left ? ' (what you cannot carry you leave on the ground)' : ''}.`;
        this.s.people.opinions.add(r.p.id, r.p.name, 'robbed me', -50, g.time, 90, false);
        if (r.p.template !== 'bandit') this.crime('theft', r, got.copper + got.items.length * 10);
        break;
      }
      case 'bind': {
        const rope = inv.d.items.find((i) => i.def === 'rope');
        if (!rope) return 'You have no rope.';
        usePortion(inv, rope);
        r.fight = null;
        r.plight = 'bound';
        r.plightAt = g.time;
        r.where = 'bound';
        g.time += 60;
        text = `You bind ${name} hand and foot.`;
        if (r.p.template !== 'bandit') this.crime('assault', r);
        break;
      }
      case 'tend': {
        const h = healthOf(r, g.time);
        const w = [...h.d.wounds].sort((x, y) => h.bleedOf(y) - h.bleedOf(x))[0];
        if (!w) return 'They have no wounds to tend.';
        const how = (['bandage', 'clean', 'splint', 'stitch'] as Treat[]).find((t) => !unsuited(w, t)) ?? 'bandage';
        const res = treat(p, r.actor, w, how, g.time, this.s.body.waterBeside());
        g.time += res.seconds;
        text = res.text.replace(/\byour\b/g, 'the').replace(/^You (\w+) the/, `You $1 ${name}'s`);
        if (res.ok) this.s.people.opinions.add(r.p.id, r.p.name, 'tended my wounds', 20, g.time, 30);
        if (res.ok) this.s.reputation.deed('hero', 1, this.witnesses(r).length + 1);
        break;
      }
      case 'kill':
        healthOf(r, g.time).die(`killed by the wanderer as ${r.p.female ? 'she' : 'he'} lay helpless`);
        r.harmedBy = 'player';
        g.time += 5;
        this.personDied(r, `You kill ${name} where ${r.p.female ? 'she' : 'he'} lies.`);
        if (r.p.template === 'bandit' && this.witnesses(r).length) this.s.law.deed(this.settlement(), 'killed a prisoner', -8, g.time);
        if (r.p.template === 'bandit') this.s.reputation.deed('villainy', 4, this.witnesses(r).length, undefined, undefined, 'killed a bound prisoner');
        return `You kill ${name}.`;
      case 'hand': {
        this.s.people.kill(r);
        this.s.law.deed(this.settlement(), 'gave a robber to the watch', 10, g.time);
        this.s.reputation.deed('hero', 3, 2, undefined, undefined, 'gave a robber up to the watch');
        const reward = 50;
        inv.earn(reward);
        text = `The watch take ${name} away, and pay you ${reward} copper for your trouble.`;
        break;
      }
    }
    g.say(text);
    this.s.practice.flush();
    g.refresh();
    return text;
  }

  // ---- The law (world/law.ts) ---------------------------------------------------------------------

  /** The settlement the wanderer is in (any village, town or city), or null in the wilds. */
  settlement(): { id: string; name: string } | null {
    const s = this.s.game.hud.settlement;
    return s ? { id: s.id, name: s.name } : null;
  }

  /** How harsh the law is here: by the people most of the residents about belong to. */
  harshness(): number {
    return harshness(this.s.townCulture() ?? undefined);
  }


  /** Those who see a person (awake, on the same floor, near, with a clear line to them): witnesses to what is done to them. */
  witnesses(r: Resident): Resident[] {
    const out: Resident[] = [];
    for (const w of this.s.people.all()) {
      if (w === r || w.z !== r.z || w.where === 'asleep' || w.plight === 'down' || w.plight === 'bound' || w.p.template === 'bandit') continue;
      const d = Math.max(Math.abs(w.x - r.x), Math.abs(w.y - r.y));
      if (d > 14) continue;
      if (this.clearLine(w, r, r.z)) out.push(w);
    }
    return out;
  }

  /** Those who see a tile on a floor (awake, near, with a clear line to it): witnesses to what is done there. */
  seers(x: number, y: number, z: number | null): Resident[] {
    const out: Resident[] = [];
    // Veiled by magic (game/magic.ts), the wanderer is seen only from close by.
    const far = Math.max(2, Math.round(14 * this.s.magic.veil()));
    for (const w of this.s.people.all()) {
      if (w.z !== z || w.where === 'asleep' || w.plight === 'down' || w.plight === 'bound' || w.p.template === 'bandit' || spellbound(w, this.s.game.time)) continue;
      if (Math.max(Math.abs(w.x - x), Math.abs(w.y - y)) > far) continue;
      if (this.clearLine(w, { x, y }, z)) out.push(w);
    }
    return out;
  }

  /**
   * Breaking into a house in a settlement (game/locks.ts, game/climbing.ts): a lock picked or forced,
   * or a window climbed in at. Those who see it think the worse of the wanderer and call the watch;
   * the settlement records it. Unseen, it is still on the wanderer's conscience (the quests' Clean
   * mark). Returns how many saw it.
   */
  burglary(what: string): number {
    const g = this.s.game, place = this.settlement();
    const seen = this.seers(g.px, g.py, g.z);
    for (const w of seen) this.s.people.opinions.add(w.p.id, w.p.name, `saw you ${what}`, -25, g.time, 60, false);
    if (!place) {
      this.s.law.onCrime('burglary', seen.length);
      return seen.length;
    }
    if (this.s.law.crime(place, 'burglary', 'a household', seen.length, g.time) && seen.length) this.callWatch(seen[0], 2);
    return seen.length;
  }

  /**
   * A house broken into with the household at home (game/households.ts): they heard it, so it is
   * burglary witnessed; where `watch`, the watch are called.
   */
  brokenIn(by: Resident, heard: number, watch = true): void {
    const g = this.s.game, place = this.settlement();
    if (!place) return;
    if (this.s.law.crime(place, 'burglary', by.p.household, heard, g.time) && watch) this.callWatch(by, 2);
  }

  /**
   * Found in a house uninvited, where the people's law makes trespass a crime (game/households.ts):
   * the household cries for the watch, and the settlement records it.
   */
  trespass(by: Resident, seen: number): void {
    const g = this.s.game, place = this.settlement();
    if (!place) return;
    if (this.s.law.crime(place, 'trespass', by.p.household, seen, g.time)) this.callWatch(by, 2);
  }

  /**
   * Things taken from a household's house (game/households.ts): theft, if anyone sees. Those who see
   * it think the worse of the wanderer; the household's own cry thief; the watch are called.
   */
  theftFrom(household: string, value: number, what: string, folk: Resident[]): number {
    const g = this.s.game, place = this.settlement();
    const seen = this.seers(g.px, g.py, g.z);
    for (const w of seen) this.s.people.opinions.add(w.p.id, w.p.name, `saw you steal ${what}`, folk.includes(w) ? -40 : -25, g.time, 60, false);
    const own = seen.find((w) => folk.includes(w));
    if (seen.length && folk[0]) this.s.factions.toward(folk[0], -8, 'theft');
    if (own) g.say(this.s.people.voice(own, 'Thief! Put that down! Thief!', cap(callName(own, this.s.people.opinions))));
    else if (seen.length) g.say(`${cap(callName(seen[0], this.s.people.opinions))} sees you take ${what}, and cries out.`);
    if (!place) {
      this.s.law.onCrime('theft', seen.length);
      return seen.length;
    }
    if (this.s.law.crime(place, 'theft', household, seen.length, g.time, value) && seen.length) this.callWatch(own ?? seen[0], 2);
    return seen.length;
  }

  /** Whether nothing that blocks sight lies between two tiles on a floor. */
  private clearLine(a: { x: number; y: number }, b: { x: number; y: number }, z: number | null): boolean {
    const n = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
    for (let i = 1; i < n; i++) {
      const x = Math.round(a.x + ((b.x - a.x) * i) / n), y = Math.round(a.y + ((b.y - a.y) * i) / n);
      if (!this.s.game.map.transparentAt(x, y, z)) return false;
    }
    return true;
  }

  /** One of the watch near a person (to hand a prisoner to, or to come at a cry). */
  private watchNear(r: Resident, d = 25): Resident | null {
    let best: Resident | null = null, bd = Infinity;
    for (const w of this.s.people.all()) {
      if (!isWatch(w) || w.fight || w.plight || w.where === 'asleep' || w.z !== r.z) continue;
      const dd = Math.max(Math.abs(w.x - r.x), Math.abs(w.y - r.y));
      if (dd <= d && dd < bd) {
        bd = dd;
        best = w;
      }
    }
    return best;
  }

  /**
   * A crime against a person (world/law.ts): those who see it (and the victim, if they live to tell
   * it) think the worse of the wanderer and cry out; the watch near come to arrest them; the
   * settlement records it, and the wanderer is wanted there.
   */
  crime(kind: CrimeKind, victim: Resident, value?: number): void {
    const g = this.s.game, place = this.settlement();
    const seen = this.witnesses(victim);
    // In a beast's form (game/shapes.ts) the law cannot know who did it: those about answer the beast, and no more.
    if (this.s.shapes.form()) {
      if (kind !== 'theft') this.s.strife.witnessed(seen, victim, g, true);
      return;
    }
    const victimTells = !healthOf(victim, g.time).dead;
    for (const w of seen) this.s.people.opinions.add(w.p.id, w.p.name, `saw you commit ${CRIME_WORDS[kind]}`, kind === 'murder' ? -50 : -25, g.time, 60, false);
    // The victim's factions know of it (they live to tell, or their own find them): game/factions.ts.
    if (seen.length || victimTells) this.s.factions.toward(victim, -({ assault: 15, theft: 10, murder: 40, livestock: 10, resisting: 5, debt: 8, burglary: 10, trespass: 3, smuggling: 3, desertion: 5, witchcraft: 5, sorcery: 5, unbranding: 3, poisoning: 20, poison_carried: 3, heresy: 5, arson: 30 }[kind] ?? 5), CRIME_WORDS[kind]);
    // Those who saw it come to the victim's aid, or scatter crying for the watch (world/strife.ts).
    const inv = this.s.player?.get(Inventory);
    if (kind !== 'theft') this.s.strife.witnessed(seen, victim, g, !!(inv && armsOf(inv).weapon));
    if (kind === 'murder') this.heardKilling(victim, seen);
    const count = seen.length + (victimTells ? 1 : 0);
    // (Out in the country, no settlement's record: still the quests' Clean mark, and the wanderer's name.)
    if (!place) return this.s.law.onCrime(kind, count);
    if (!this.s.law.crime(place, kind, victim.p.name, count, g.time, value)) return;
    if (seen.length || victimTells) this.callWatch(victim, kind === 'murder' ? 4 : 2);
  }

  /**
   * A killing heard by those about who did not see it (from play, 29 November 2026): within 20
   * tiles, awake, they are frightened (world/opinions.ts, FEAR) and get indoors or away; those in
   * sight of the wanderer run at once. Told as doors banging shut when many hear it.
   */
  private heardKilling(victim: Resident, seen: Resident[]): void {
    const g = this.s.game, saw = new Set(seen);
    let ran = 0;
    for (const w of this.s.people.all()) {
      if (w === victim || saw.has(w) || w.fight || w.plight || w.where === 'asleep' || w.p.template === 'bandit' || isWatch(w)) continue;
      if (Math.max(Math.abs(w.x - victim.x), Math.abs(w.y - victim.y)) > 20) continue;
      this.s.people.opinions.add(w.p.id, w.p.name, 'heard a killing', -5, g.time, 3, false);
      if (g.isVisible(w.x, w.y)) {
        this.s.strife.flee(w, g, false);
        ran++;
      }
    }
    if (ran > 2) g.say('Cries go up; doors bang shut along the street, and people run.');
    else if (ran) g.say('Someone cries out, and runs.');
  }

  /** The watch sent for from their post, on their way (none: none sent for). */
  /** The watch sent for: when they come, how many, to where, and (to the wanderer's aid) against whom. */
  private watchComing: { at: number; n: number; place: { id: string; name: string }; against?: string } | null = null;
  private watchSent = 0;

  /**
   * The watch sent for arrive: set down out of sight, from the way they come, and make for the
   * wanderer. In a town or city a patrol of the watch (a sergeant leading); in a village, the
   * reeve's men. They are of the settlement's people, armed and dressed by their trade.
   */
  watchArrives(): void {
    const c = this.watchComing, g = this.s.game;
    if (!c || g.time < c.at || this.s.state.mode !== 'local') return;
    this.watchComing = null;
    const place = this.settlement();
    if (!place || place.id !== c.place.id || this.s.state.dead) return;
    if (!c.against && !this.s.law.wanted(place.id)) return;
    const locals = [...this.s.people.all()].filter((r) => r.p.template !== 'bandit');
    const like = locals[Math.floor(g.dice.random() * locals.length)]?.p;
    if (!like) return;
    const village = this.s.game.hud.settlement?.tier === 'village';
    const go = (names: string[]) => {
      let came = 0;
      for (let i = 0; i < c.n; i++) {
        const nm = names[i] ?? `${like.given}`;
        const look = locals[Math.floor(g.dice.random() * locals.length)]?.p.look ?? like.look;
        const id = `watch:${place.id}:${++this.watchSent}:${Math.floor(g.time)}`;
        const trade = village ? (i ? 'bailiff' : 'reeve') : i ? 'guard' : 'sergeant';
        const p: PlacedPerson = {
          ...like, id, name: nm, given: nm.split(' ')[0], female: false, age: 22 + Math.floor(g.dice.random() * 20), trade, role: 'head', traits: [],
          means: 'middling', household: `the watch of ${place.name}`, homeId: `watch:${place.id}`, homeName: `the watch-house of ${place.name}`, ties: [], template: 'guard', day: 0,
          plan: [{ from: 0, to: 24, act: 'work', place: 'out', at: null }], home: { x: g.px, y: g.py, z: null }, at: null, facing: 's',
          look: { ...look, hairStyle: 'short', cloth: like.look.cloth },
        };
        const r = this.s.people.summon(p, g, { x: g.px, y: g.py, z: g.z }, 22, 40, () => g.dice.random());
        if (!r) continue;
        if (c.against) this.s.rescue.join(r, c.against);
        else this.s.strife.start(r, 'arrest', 'player', g.time);
        came++;
      }
      if (came) g.say(village ? 'Shouts nearby: the reeve and his men are coming.' : 'A whistle shrills, and boots ring on the stones: the watch are coming.');
    };
    const ask = this.s.world.names;
    if (ask) background(ask(like.culture, `${place.id}#watch#${this.watchSent}`, c.n).then((n) => go(n.male.map((x) => x.full))).catch(() => go([])), 'the watch');
    else go([]);
  }

  /**
   * The watch come at a cry: up to so many of those about set out to arrest the wanderer; if there
   * are too few, more are sent for from their post, and come in a few minutes (a village's men take
   * longer). Those already fighting the wanderer count.
   */
  callWatch(at: Resident, n: number, delay = 0): void {
    const g = this.s.game;
    // Sent for after a while (a fire to fight first: game/fires.ts, arson), not set on at once.
    if (delay > 0) {
      const place = this.settlement();
      if (place && !this.watchComing) this.watchComing = { at: g.time + delay, n: Math.min(n, g.hud.settlement?.tier === 'village' ? 2 : 3), place };
      return;
    }
    const already = [...this.s.people.all()].filter((w) => isWatch(w) && w.fight?.foe === 'player').length;
    // Those of the watch about who hear the cry (within a long street's reach); the rest are sent for.
    const watch = [...this.s.people.all()].filter((w) => isWatch(w) && !w.fight && !w.plight && w.where !== 'asleep' && w.z === g.z && Math.max(Math.abs(w.x - at.x), Math.abs(w.y - at.y)) <= 50);
    watch.sort((a, b) => Math.max(Math.abs(a.x - at.x), Math.abs(a.y - at.y)) - Math.max(Math.abs(b.x - at.x), Math.abs(b.y - at.y)));
    const go = watch.slice(0, Math.max(0, n - already));
    for (const w of go) this.s.strife.start(w, 'arrest', 'player', g.time);
    if (go.length && g.isVisible(go[0].x, go[0].y)) g.say(`${cap(callName(go[0], this.s.people.opinions))} shouts and comes running.`);
    // More are sent for only when none of the watch is yet at the wanderer.
    const short = already ? 0 : n - go.length, place = this.settlement();
    if (short > 0 && place && !this.watchComing) {
      const village = g.hud.settlement?.tier === 'village';
      this.watchComing = { at: g.time + (village ? 180 : 60) + g.dice.random() * (village ? 300 : 90), n: Math.min(short, village ? 2 : 3), place };
    }
  }

  /** More of the watch sent for, to the wanderer's aid against an attacker (game/rescue.ts): they come in a minute or two. */
  sendWatch(n: number, against: string): void {
    const g = this.s.game, place = this.settlement();
    if (!place || this.watchComing) return;
    const village = g.hud.settlement?.tier === 'village';
    this.watchComing = { at: g.time + (village ? 120 : 45) + g.dice.random() * (village ? 180 : 60), n: Math.min(n, village ? 2 : 3), place, against };
  }

  /** The watch see a wanted wanderer: they may know them, and come to arrest them. */
  recognise(): void {
    const g = this.s.game, place = this.settlement();
    if (!place || !this.s.law.wanted(place.id) || this.s.state.dead) return;
    const slot = Math.floor(g.time / 30);
    if (slot === this.lastLook) return;
    this.lastLook = slot;
    for (const w of this.s.people.all()) {
      if (!isWatch(w) || w.fight || w.plight || w.where === 'asleep' || w.z !== g.z) continue;
      const d = Math.max(Math.abs(w.x - g.px), Math.abs(w.y - g.py));
      if (d > 10 || !g.isVisible(w.x, w.y)) continue;
      const roll = (hashString(`${w.p.id}#know#${slot}`) % 100) / 100;
      // A notorious face (game/reputation.ts) is the sooner known; a deserter only from a description posted (game/desertion.ts).
      const posted = this.s.law.unserved(place.id).every((c) => c.kind === 'desertion');
      if (roll < (this.s.reputation.notorious() ? 0.5 : posted ? 0.08 : 0.25)) {
        g.say(`"That is the one!" ${callName(w, this.s.people.opinions)} cries, and comes for you.`);
        this.callWatch(w, 3);
        return;
      }
    }
  }
  private lastLook = -1;

  /**
   * Arrested (the wanderer has yielded to the watch, or been beaten down by them): taken before the
   * law and sentenced for every crime not yet answered for in this settlement (world/law.ts): the
   * fine from the purse (days in the cells for what cannot be paid), days in the cells, the stocks,
   * the brand, or the rope.
   */
  arrest(by: Resident): void {
    const g = this.s.game, p = this.s.player, place = this.settlement(), inv = p?.get(Inventory), n = this.s.needs(), h = this.s.health();
    if (!p || !inv || this.s.state.dead) return;
    // Every fight with the wanderer ends: they are in the hands of the law.
    for (const r of this.s.people.everyone()) if (r.fight?.foe === 'player') this.s.people.release(r);
    this.s.state.yielded = false;
    const name = callName(by, this.s.people.opinions);
    g.say(`${cap(name)} takes you by the arm. You are under arrest.`);
    // A disguise does not survive the watch's hands (game/outfits.ts).
    this.s.outfits.givenAway(cap(name));
    // Taken by the army's own (a patrol, a camp): a deserter answers to them (game/desertion.ts).
    if (this.s.desertion.takenBy(by)) return;
    // Taken by the wardens of the road (game/events/wayfarers.ts): the warden's fine, doubled for
    // the trouble, out of the purse there and then (what there is of it), and let go.
    if (/^ev:(warden|man):/.test(by.p.id)) {
      const fine = Math.min(inv.money(), 2 * WARDEN_FINE);
      if (fine) inv.pay(fine);
      p.changed();
      g.say(`The wardens bind your hands and go through your purse: ${fine ? `${moneyWords(fine)} for the fine and the trouble you gave` : 'there is nothing in it worth the taking'}. They let you go with a cuff and a warning to keep off their road.`);
      return;
    }
    if (!place) {
      g.say('There is no court here: you are let go with a warning.');
      return;
    }
    // (Harsher for a known rogue or villain, lighter for a known hero: game/reputation.ts.)
    const harsh = this.harshness() * this.s.reputation.sentenceFactor() * this.s.factions.sentenceFactor();
    // A brand of theirs taken off by magic is found gone (game/body-magic.ts).
    this.s.bodyMagic.foundUnbranded(place);
    const s = this.s.law.sentence(place.id, harsh);
    const deserted = this.s.law.charged(place.id, 'desertion');
    const lines: string[] = [];
    if (!s.for) lines.push(`Before the magistrate of ${place.name}, there is nothing on the record against you: you are let go.`);
    else lines.push(`You are brought before the magistrate of ${place.name}, charged with ${s.for}.`);
    if (s.hang) {
      g.say(lines[0]);
      g.say('You are found guilty, and sentenced to hang. At dawn, it is done.');
      g.time = Math.ceil(g.time / 86400) * 86400 + 6 * 3600;
      h?.die(`hanged for ${s.for} in ${place.name}`);
      g.updateHud();
      return;
    }
    let days = s.days;
    if (s.fine) {
      const paid = Law.pay(s.fine, inv.money());
      inv.pay(paid.paid);
      days += paid.days;
      lines.push(paid.days ? `You are fined ${s.fine} copper, and can pay only ${paid.paid}: ${paid.days} more day${paid.days === 1 ? '' : 's'} in the cells.` : `You are fined ${s.fine} copper, and pay it.`);
    }
    if (days) lines.push(`You are held ${days} day${days === 1 ? '' : 's'} in the cells, on bread and water.`);
    if (s.stocks) lines.push('You are put in the stocks for a day, to be jeered at and pelted with filth.');
    if (s.brand) lines.push('You are branded on the hand, a thief\'s mark for all to see.');
    for (const l of lines) g.say(l);
    // The days pass: fed on bread and water, rested on straw.
    if (!this.jail(days + (s.stocks ? 1 : 0))) return;
    if (s.stocks) {
      this.s.player?.get(Mood)?.add({ id: 'stocks', text: 'Shamed in the stocks', value: -10, until: g.time + 5 * 86400 });
      n?.stain(40);
      this.s.law.deed(place, 'put in the stocks', -5, g.time);
    }
    if (s.brand) {
      h?.hurt({ kind: 'burn', sev: 3, part: 'hand.r', cause: 'the branding iron', now: g.time });
      p.get(Body)?.d.wounds.push({ part: 'hand', kind: 'burn', severity: 3, scar: `a thief's brand on the hand, from ${place.name}` });
    }
    this.s.law.served(place.id);
    // A deserter's sentence served: the realm has had its due (game/desertion.ts).
    if (deserted) this.s.desertion.clear('sentence');
    g.say(days ? 'At last you are let out, and told to mind yourself.' : 'You are let go, and told to mind yourself.');
    g.refresh();
  }

  /**
   * Days in the cells (or the stocks): fed on bread and water, rested on straw. False if the wanderer
   * died there. `meal` is what each of the two meals a day gives (kcal): the cells' bread, or the
   * army's rations for days in the ranks (game/desertion.ts). (From review, 10 December 2026: enough
   * to live on through a long sentence; it was 600, and a sentence of six weeks starved.)
   */
  jail(days: number, meal = 850): boolean {
    const g = this.s.game, n = this.s.needs();
    this.s.travel.stop();
    // Held, the world about the wanderer (its people, events and fights) is not theirs to meet.
    this.held = true;
    try {
      return this.passDays(days, meal, g, n);
    } finally {
      this.held = false;
    }
  }

  /** Whether the wanderer is held (in the cells, the stockade or the ranks): the bubble about them waits (game/session.ts). */
  held = false;

  private passDays(days: number, meal: number, g: PlaySession['game'], n: ReturnType<PlaySession['needs']>): boolean {
    for (let d = 0; d < days; d++) {
      for (let hr = 0; hr < 24; hr++) {
        g.time += 3600;
        g.activity = hr < 9 ? 'sleep' : 'rest';
        // (Water enough to live on: a long sentence is not a death by thirst; from 10 December 2026.)
        if (hr === 8 || hr === 18) n?.eat(meal, 1.6);
        g.updateHud();
        if (this.s.state.dead) return false;
      }
    }
    return true;
  }

  /** A robber stands over the yielded or fallen wanderer: they take the purse and what is worth taking. */
  robbed(r: Resident): void {
    const g = this.s.game, inv = this.s.player?.get(Inventory);
    if (!inv) return;
    const theirs = r.actor.get(Inventory);
    const copper = inv.loseAll();
    theirs?.earn(copper, '?');
    // Rings and fine things, and the best weapon.
    const taken: Item[] = [];
    for (const it of [...inv.d.items]) {
      const d = defOf(it);
      if (d.wear?.jewel || (d.melee && !taken.some((x) => defOf(x).melee) && it.loc?.at === 'hand')) {
        const tree = inv.drop(it.uid);
        for (const t of tree) {
          t.loc = undefined;
          if (!theirs || theirs.stow(t)) g.ground.put(r.x, r.y, [t]);
        }
        taken.push(it);
      }
    }
    this.s.state.yielded = false;
    g.say(`${cap(callName(r, this.s.people.opinions))} takes ${copper ? `your purse (${copper} copper)` : 'your empty purse'}${taken.length ? ` and your ${taken.map((x) => itemName(x)).join(' and ')}` : ''}, and makes off.`);
    this.s.player?.get(Mood)?.add({ id: 'robbed', text: 'Robbed on the road', value: -8, until: g.time + 3 * 86400 });
    // Anyone escorted is robbed with the wanderer (game/quests/escort.ts).
    this.s.quests.onRobbed();
    // One who fought them, or now and then anyone, gets a beating for it.
    const h = this.s.health();
    if (h && (r.harmedBy === 'player' || g.dice.random() < 0.25)) {
      for (let i = 0; i < 2 + Math.floor(g.dice.random() * 2); i++) h.hurt({ kind: 'bruise', sev: 1.5 + g.dice.random() * 2.5, part: g.dice.random() < 0.6 ? 'torso' : 'head', cause: 'a robber\'s boots', now: g.time });
      g.say(`${cap(callName(r, this.s.people.opinions))} puts the boot in before going, for good measure.`);
    }
  }

  // ---- Cutpurses (backlog N4) -----------------------------------------------------------------

  /** A purse lightened unseen: told when the wanderer next notices (game seconds, and how much). */
  private lightened: { at: number; copper: number } | null = null;

  /**
   * A cutpurse's hand at the purse: whether the wanderer feels it, by their eyes, their wits and
   * their own knowledge of the trick (Sleight of hand). Felt, the thief breaks away and runs (and
   * may be struck or chased without it being a crime); unfelt, a share of the coin is gone, and
   * the wanderer finds out a while later.
   */
  pickpocket(r: Resident): void {
    const g = this.s.game, a = this.s.player, inv = a?.get(Inventory);
    if (!a || !inv || this.s.state.dead || !inv.money()) return;
    const t = a.get(Traits), sk = a.get(Skills);
    const notice = Math.max(5, Math.min(90, 25 + ((t?.get('eyesight') ?? 10) - 10) * 3 + ((t?.get('wisdom') ?? 10) - 10) * 2 + (sk?.effective('sleight') ?? 0) / 2));
    const name = callName(r, this.s.people.opinions);
    if (g.dice.random() * 100 < notice) {
      r.harmedBy = undefined;
      r.caughtAt = g.time;
      this.s.strife.flee(r, g, false);
      g.say(`You feel a hand at your purse, and catch ${name} at it! ${r.p.female ? 'She' : 'He'} twists free and runs.`);
      return;
    }
    const took = inv.lose(Math.max(1, Math.round(inv.money() * (0.15 + g.dice.random() * 0.35))));
    r.actor.get(Inventory)?.earn(took, '?');
    this.lightened = { at: g.time + 600 + g.dice.random() * 1800, copper: (this.lightened?.copper ?? 0) + took };
  }

  // ---- The wanderer's own hand at a purse (the skill menu: game/fieldcraft.ts) -------------------

  /** Why the wanderer cannot try a person's purse, or null. */
  whyNoPick(r: Resident): string | null {
    if (r.fight) return 'They are fighting.';
    if (r.plight === 'yielded' || r.plight === 'down' || r.plight === 'bound') return 'They are at your mercy: rob them instead.';
    if (r.pickedAt !== undefined && this.s.game.time - r.pickedAt < 3600) return 'They are clutching their purse now.';
    return null;
  }

  /**
   * How hard a person's purse is to cut (Sleight of hand): asleep, easy; facing the wanderer, much
   * harder; others close about (a crowd) cover the hand; the watch, wary.
   */
  private pickDifficulty(r: Resident): number {
    const g = this.s.game;
    if (r.where === 'asleep') return DC.easy;
    const dx = Math.sign(g.px - r.x), dy = Math.sign(g.py - r.y);
    const faces = (r.facing === 'e' && dx > 0) || (r.facing === 'w' && dx < 0) || (r.facing === 's' && dy > 0) || (r.facing === 'n' && dy < 0);
    let crowd = 0;
    for (const o of this.s.people.all()) if (o !== r && o.z === r.z && Math.max(Math.abs(o.x - r.x), Math.abs(o.y - r.y)) <= 3) crowd++;
    return DC.routine + (faces ? 20 : 0) - Math.min(15, crowd * 5) + (isWatch(r) || r.p.template === 'guard' ? 15 : 0);
  }

  /** The chance (in a hundred) of cutting a person's purse unfelt. */
  pickChance(r: Resident): number {
    const a = this.s.player;
    return a ? Math.round(chanceFor(a, 'sleight', { difficulty: this.pickDifficulty(r) }).chance) : 0;
  }

  /**
   * The wanderer's hand at a person's purse (Sleight of hand). Unfelt, a share of their coin (or,
   * with none, a small thing they carry) is the wanderer's, though another who sees it may cry
   * out; felt, they cry thief, and it is theft before any who saw (world/law.ts).
   */
  pickPocket(r: Resident): void {
    const g = this.s.game, a = this.s.player, inv = a?.get(Inventory);
    if (!a || !inv || this.whyNoPick(r)) return;
    g.time += 5;
    r.pickedAt = g.time;
    const name = callName(r, this.s.people.opinions);
    const res = check(a, 'sleight', { difficulty: this.pickDifficulty(r), now: g.time });
    if (res.ok) {
      const theirs = r.actor.get(Inventory);
      const copper = theirs?.d.copper ?? 0;
      let took = '', value = 0;
      if (copper > 0) {
        value = Math.max(1, Math.round(copper * (0.1 + g.dice.random() * 0.3)));
        theirs!.d.copper -= value;
        inv.earn(value);
        took = `${value} copper`;
      } else {
        const small = theirs?.d.items.find((i) => !i.loc || i.loc.at === 'in');
        if (small && !inv.stow({ ...small })) {
          theirs!.drop(small.uid);
          took = itemName(small, true);
          value = defOf(small).value ?? 1;
        }
      }
      g.say(took ? `Your fingers find ${name}'s purse unfelt: ${took}.` : `You find nothing worth taking on ${name}.`);
      // Seen by another (each may catch the hand at it).
      const seen = this.witnesses(r).filter(() => g.dice.random() < 0.3);
      if (seen.length && took) {
        g.say(`"Thief!" someone cries: you were seen.`);
        this.crime('theft', r, value);
      }
      this.s.player?.changed();
      return;
    }
    if (res.grade === 'near') {
      g.say(`${cap(name)} shifts as your hand comes near, and you draw it back, unfelt.`);
      return;
    }
    g.say(`${cap(name)} feels your hand at the purse and cries, "Thief!"`);
    this.s.people.opinions.add(r.p.id, r.p.name, 'tried to cut my purse', -40, g.time, 60, false);
    this.crime('theft', r, 0);
  }

  /** The wanderer finds their purse lighter than it was (some while after it happened). */
  purseNotice(): void {
    const l = this.lightened, g = this.s.game;
    if (!l || g.time < l.at) return;
    this.lightened = null;
    g.say(`Your purse is lighter than it should be: ${l.copper} copper gone. A cutpurse, somewhere in the crowd.`);
    this.s.player?.get(Mood)?.add({ id: 'pickpocketed', text: 'Had my purse cut', value: -4, until: g.time + 2 * 86400 });
  }

  // ---- Robbers on the road --------------------------------------------------------------------

  /** Bands passed this week (once a band's cell is crossed, it is not met again that week). */
  private bandsPassed = new Set<string>();

  /**
   * A step of a journey through a band cell where robbers camp this week (worker/bandits.ts): they
   * may spring on the wanderer (more likely on a road, where they watch). The journey stops, and
   * the wanderer is set down on the local map with the band about them.
   */
  roadside(st: RouteStep): void {
    // Bandits on the ways about this month (E4: game/markets.ts) make robbers likelier.
    const p = Math.min(1, (st.banditry ?? 0) * (this.s.markets.banditsNear(...this.s.travel.party()) ? BANDITS_X : 1));
    if (p <= 0 || this.s.state.dead) return;
    // A safe road prayed for and granted (docs/design/religion.md, R2: game/devotion.ts).
    if (this.s.player?.get(Devotion)?.has('road', this.s.game.time)) return;
    const g = this.s.game, [bx, by] = bandCell(st.cx, st.cy), week = Math.floor(g.time / (7 * 86400)), id = bandId(bx, by, week);
    if (this.bandsPassed.has(id)) return;
    this.bandsPassed.add(id);
    if (this.bandsPassed.size > 400) this.bandsPassed.clear();
    if (!bandRoll(this.s.o.settings.seed, bx, by, week, p).here) return;
    const meet = st.way === 'road' ? 0.15 : st.way === 'track' ? 0.1 : 0.06;
    if (g.dice.random() >= meet) return;
    // Seen first (backlog W9): Tracking reads their signs, Survival the lie of the land. The
    // journey stops short of them, and the wanderer can go round (the band is not met again this week).
    const a = this.s.player, sk = a?.get(Skills);
    if (a && sk) {
      const skill = sk.effective('tracking') >= sk.effective('survival') ? 'tracking' : 'survival';
      const dark = this.s.skyNow.light < 0.3;
      const r = check(a, skill, { difficulty: DC.hard, now: g.time, mods: dark ? [{ why: 'the dark', value: -15 }] : [] });
      if (r.ok) {
        this.s.travel.stop();
        g.say(skill === 'tracking'
          ? 'Fresh tracks of several men leave the way and come back to it, and you smell a hidden fire: robbers lie in wait ahead. You stop before they see you, and can go round them.'
          : 'The way ahead runs through a place made for an ambush, and something there is not right: you stop short, and can go round it.');
        this.s.practice.flush();
        return;
      }
    }
    this.s.travel.stop();
    setTimeout(() => this.ambushed(id, [bx, by]), 0);
  }

  private ambushed(id: string, cell: [number, number]): void {
    if (this.s.state.mode !== 'travel' || this.s.state.dead) return;
    this.s.game.say('Figures rise from the cover beside the way: you are set upon!');
    this.s.strife.ambush = { band: id, until: this.s.game.time + 600 };
    this.s.people.ambushAt = cell;
    this.s.toLocal();
    this.s.people.ambushAt = null;
  }
}
