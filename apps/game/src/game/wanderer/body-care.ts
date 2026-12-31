/**
 * The wanderer's body cared for and failing (docs/design/survival.md, characters.md and combat.md):
 * sleeping and resting, drinking and washing (the body and the clothes), treating wounds and taking
 * remedies; and the body giving out: a stumble on the stairs, fainting, collapse, and death
 * (permadeath). Reached through the session (`session.body.sleep(...)`), working on its state, as
 * game/combat/fights.ts and game/law/justice.ts do (docs/architecture.md, The session).
 */
import { isGarment, soiled, washGarment } from '../../actors/items/soil';
import { GROUND_TILES, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { eatPortion, usePortion } from '../../rules/tasks';
import { spoilStage } from '../../actors/items/spoil';
import { defOf, itemName } from '../../actors/items/item';
import { background } from '../../app/errors';
import { check, DC } from '../../actors/checks';
import { Identity, Mood, type Moodlet } from '../../actors/components';
import { Inventory } from '../../actors/items/inventory';
import { Illness } from '../../actors/illness';
import { hashString } from '@worldforge/core/gen/rng';
import { waterIllness } from '../sickness/world-illnesses';
import { brewDraught, takeRemedy, treat, type Treat } from '../../rules/treatment';
import type { PlaySession, SleepOptions } from '../session';


/** What a puddle of rainwater holds that can be drunk (litres) before it is mud. */
const PUDDLE_L = 0.5;
export class BodyCare {
  constructor(private readonly s: PlaySession) {}

  collapsing = false;

  /** Something about the body worth waking for (bleeding, a festering wound) since last asked. */
  alarm = false;

  /**
   * Senseless from pain, blood loss, drowning or a blow: time passes in ten-minute steps until the
   * wanderer comes to (or dies). Senseless in deep water, they drown.
   */
  faint(): void {
    const h = this.s.health(), game = this.s.game;
    if (!h || h.dead || this.s.state.dead) {
      this.collapsing = false;
      return;
    }
    this.s.travel.stop();
    const deep = () => game.inDeep();
    game.say(deep() ? 'Your senses leave you, and the water closes over your head.' : 'Your senses leave you, and you fall.');
    let mins = 0;
    while (mins < 24 * 60 && h.senseless() && !h.dead && !this.s.state.dead) {
      if (deep()) h.choke(0.35);
      game.time += 600;
      game.activity = deep() ? 'swim' : 'rest';
      game.updateHud();
      mins += 10;
    }
    this.collapsing = false;
    if (this.s.state.dead) return;
    game.say(mins >= 90 ? `You come to ${Math.round(mins / 60)} hours later.` : 'You come to.');
    const p = this.s.player;
    if (p) this.s.world.bus.send('actor.moodlet', { id: 'fainted', text: 'Fainted', value: -4, until: game.time + 12 * 3600 } satisfies Moodlet, { to: p.id });
    this.s.redraw();
  }

  /** The wanderer has died: the game ends, saved as dead (combat.md, permadeath). */
  die(beyondHelp = false): void {
    if (this.s.state.dead && !beyondHelp) return;
    // A second body grown (Stage M16: Second Body): the wanderer wakes in it.
    if (!beyondHelp && this.s.magic.top.wake()) return;
    // In the service of whoever is behind the end of the world: one death given back (game/story/masters.ts).
    if (!beyondHelp && this.s.cataclysm.master.wakes()) return;
    const game = this.s.game, h = this.s.health();
    // The company by: they may bring the wanderer away (docs/design/party.md, P5).
    if (!beyondHelp && this.s.company.fate.fallen(h?.d.dead?.cause ?? 'unknown causes')) return;
    const id = this.s.player?.get(Identity);
    this.s.travel.stop();
    this.s.state.dead = { cause: h?.d.dead?.cause ?? 'unknown causes', at: game.time, name: id?.name ?? 'The wanderer' };
    game.say(`${this.s.state.dead.name} is dead, of ${this.s.state.dead.cause}.`);
    background(this.s.save(true), 'the game');
    this.s.redraw();
    this.s.host.onDeath?.();
  }

  /** On stairs: a stumble and a fall, when lame, worn out, heavily laden or in the dark (Athletics). */
  stairsStumble(up: boolean): void {
    const a = this.s.player, h = this.s.health(), n = this.s.needs(), game = this.s.game;
    if (!a || !h) return;
    const moving = h.capacities().moving, load = this.s.invSlow(), tired = n ? n.tiredness() : 0;
    const dark = game.ambient.light < 0.15 && !this.s.heldLight();
    const risk = (1 - moving) * 1.5 + (tired >= 100 ? 0.4 : 0) + Math.max(0, load - 1.2) + (dark ? 0.4 : 0);
    if (risk < 0.25) return;
    const r = check(a, 'athletics', { difficulty: DC.trivial + Math.round(risk * 30), now: game.time });
    if (r.grade !== 'fumble' && !(r.grade === 'fail' && game.dice.random() < risk / 3)) return;
    game.say(up ? 'You miss your footing on the stairs and fall back.' : 'You stumble on the stairs and fall the rest of the way.');
    h.fall(up ? 1.5 : 2.5, 'a fall on the stairs', game.time);
    game.time += 30;
    game.updateHud();
  }

  /** Water to hand: a well or a fountain, or water, underfoot or beside. */
  waterBeside(): boolean {
    const game = this.s.game;
    return !!game.nearby(1, (x, y) => {
      const od = OBJECT_TILES[game.map.object(x, y)];
      return od?.name === 'well' || od?.name === 'fountain' || GROUND_TILES[game.map.ground(x, y)]?.water ? 'water' : null;
    });
  }

  /** Treats a wound (game/treatment.ts): the time it takes passes. Returns what happened, in words. */
  treatWound(woundId: number, t: Treat): string {
    const a = this.s.player, h = this.s.health(), game = this.s.game;
    const w = h?.d.wounds.find((x) => x.id === woundId);
    if (!a || !h || !w) return 'There is no such wound.';
    if (h.senseless() || this.s.state.dead) return 'You are in no state to.';
    const r = treat(a, a, w, t, game.time, this.waterBeside());
    if (r.seconds > 0) {
      game.time += r.seconds;
      game.activity = 'work';
    }
    game.say(r.text);
    this.s.practice.flush();
    if (r.seconds > 0) game.refresh();
    return r.text;
  }

  /** Brews a draught of healing herbs against an illness (rules/treatment.ts). */
  brewDraught(): string {
    const a = this.s.player, game = this.s.game;
    if (!a || this.s.state.dead) return '';
    const r = brewDraught(a, game.time);
    if (r.seconds) game.time += r.seconds;
    game.say(r.text);
    if (r.seconds) game.refresh();
    return r.text;
  }

  /** Takes a remedy for the pain (a potion). */
  takeRemedy(): string {
    const a = this.s.player, game = this.s.game;
    if (!a || this.s.state.dead) return '';
    const r = takeRemedy(a, game.time);
    if (r.seconds) game.time += r.seconds;
    game.say(r.text);
    if (r.seconds) game.refresh();
    return r.text;
  }

  /** The body gives out: hours pass senseless, then the wanderer comes round, worse for it. */
  collapse(): void {
    const n = this.s.needs(), game = this.s.game;
    if (!n?.collapse) {
      this.collapsing = false;
      return;
    }
    const why = { thirst: 'Your legs give way: you have had nothing to drink for too long.', hunger: 'You faint from hunger.', sleep: 'You can stay awake no longer and drop where you stand.', heat: n.d.heat < 0 ? 'The cold takes you, and the world goes dark.' : 'The heat overcomes you, and you fall.', stamina: 'You collapse.', wet: 'You collapse.', clean: 'You collapse.' }[n.collapse];
    this.s.travel.stop();
    game.say(why);
    game.sleepQuality = 0.3;
    for (let h = 0; h < 6; h++) {
      game.time += 3600;
      game.activity = 'sleep';
      game.updateHud();
      if (this.s.state.dead) return;
    }
    game.sleepQuality = 0.6;
    n.recover();
    const p = this.s.player;
    if (p) this.s.world.bus.send('actor.moodlet', { id: 'collapsed', text: 'Collapsed', value: -8, until: game.time + 86400 } satisfies Moodlet, { to: p.id });
    game.say('You come round hours later, weak and shaken.');
    this.collapsing = false;
    this.s.redraw();
  }

  /** Sleeps or rests in hours, waking early when rested (or something needs seeing to). Returns the hours slept. */
  sleep(hours: number, quality: number, o: SleepOptions = {}): number {
    const n = this.s.needs(), game = this.s.game;
    this.s.travel.stop();
    this.alarm = false;
    // A familiar keeping watch (Stage M17): a foe in the night is met awake.
    this.s.fights.woken = this.s.servants.watching() || (!o.awake && this.s.company.keep.watched());
    game.say(o.awake ? 'You sit and rest.' : 'You lie down to sleep.');
    // Sleeping rough, Survival makes a better or worse bed of it.
    if (!o.awake && quality < 1) quality = game.z === null && this.s.fey.has('bed') ? 1 : this.s.practice.roughSleep(quality);
    game.sleepQuality = quality;
    // Asleep up a tree: tied on with a rope, safe; without, a turn in one's sleep may be a fall.
    const up = game.aloft;
    const tied = !!up && !o.awake && !!this.s.player?.get(Inventory)?.d.items.some((i) => i.def === 'rope');
    if (up && !o.awake) game.say(tied ? `You lash yourself to ${up.what} with your rope.` : `You wedge yourself in as best you can; there is nothing to tie yourself on with.`);
    let slept = 0;
    for (let h = 0; h < hours; h++) {
      game.time += 3600;
      game.activity = o.awake ? 'rest' : 'sleep';
      game.updateHud();
      slept++;
      o.onHour?.(h);
      if (up && !o.awake && !tied && game.aloft && game.dice.random() < 0.08) {
        game.aloft = null;
        game.say(`You turn in your sleep, and fall from ${up.what}!`);
        this.s.health()?.fall(up.m, `a fall from ${up.what} in sleep`, game.time);
        // Down beside it, where the ground can be stood on.
        for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
          if (game.map.passable(game.px + dx, game.py + dy)) {
            game.px += dx;
            game.py += dy;
            break;
          }
        }
        break;
      }
      if (o.untilRested && n && n.d.fatigue <= 2 && n.d.debt < 0.5) break;
      // The full moon rising on one who bears the beast's curse (Stage L1): no sleeping through it.
      // Fed on in the night by a vampire hidden in the town (Stage V2).
      if (!o.awake && this.s.magic.vamp.folk.sleeper()) break;
      if (this.s.magic.lycan.stirs()) {
        game.say('You wake with the full moon in your blood.', undefined, 'hurt');
        break;
      }
      if (n?.collapse || this.s.state.dead || this.collapsing) break;
      // Woken by the body: bleeding, a wound festering, the cold biting.
      if (this.alarm) {
        this.alarm = false;
        game.say('Something is wrong; you wake.');
        break;
      }
    }
    game.sleepQuality = 0.6;
    if (this.s.state.dead) return slept;
    if (!o.awake && slept > 0) {
      this.s.cataclysm.dreams();
      this.s.fey.slept();
      const p = this.s.player;
      const cold = (n?.d.airC ?? 15) < 8;
      const mood: Moodlet = quality >= 1 ? { id: 'slept', text: 'Slept in a bed', value: 3, until: game.time + 12 * 3600 }
        : quality >= 0.8 ? { id: 'slept', text: 'Slept rough', value: 0, until: game.time + 12 * 3600 }
        : { id: 'slept', text: cold ? 'Slept on the cold ground' : 'Slept on the ground', value: cold ? -4 : -2, until: game.time + 12 * 3600 };
      if (p && mood.value) this.s.world.bus.send('actor.moodlet', mood, { to: p.id });
      game.say(`You wake after ${slept} hour${slept === 1 ? '' : 's'}${quality < 0.8 ? ', stiff from the ground' : ''}.`);
    } else if (o.awake) game.say(`You rest ${slept} hour${slept === 1 ? '' : 's'}.`);
    game.refresh();
    return slept;
  }

  /**
   * Whether water is bad, and what it may give (docs/design/illness.md, Catching it): the bitter
   * water of a land under the Poisoned Spring; black water (the flux, likely); a still pool (the
   * flux, now and then). Running water, wells and fountains are good (for now: a filthy town's
   * wells come with the towns' illnesses). Where the world has an illness of its own spread by
   * water (game/sickness/world-illnesses.ts), some pools and black waters carry it instead of the flux.
   */
  foulWater(x: number, y: number): { id: string; p: number; from: string } | null {
    const game = this.s.game;
    // (By a bargain with the fey: game/fey/fey.ts.)
    if (this.s.fey.has('water')) return null;
    // (The blight in it: game/story/cataclysm.ts.)
    const foul = game.map.waterAt(x, y) && this.s.cataclysm.fouls(x, y);
    if (foul) return { id: 'bitter_water', p: foul, from: 'the grey water' };
    if (this.s.curses.at(x, y)?.type === 'bitter-water' && game.map.waterAt(x, y)) return { id: 'bitter_water', p: 0.6, from: 'the bitter water' };
    const g = GROUND_TILES[game.map.ground(x, y)]?.name;
    if (g !== 'black_water' && g !== 'water_shallow' && g !== 'marsh') return null;
    // A pool in three (by the lie of the land about it) carries the world's own, where it has one.
    const h = hashString(`${this.s.o.settings.seed}#pool#${x >> 3},${y >> 3}`);
    const w = (h % 1000) / 1000 < 1 / 3 ? waterIllness(((h >>> 10) % 1000) / 1000) : null;
    if (g === 'black_water') return w ? { id: w.id, p: Math.min(0.4, w.p * 2), from: 'the black water' } : { id: 'flux', p: 0.3, from: 'the black water' };
    return w ? { id: w.id, p: w.p * 0.3, from: 'standing water' } : { id: 'flux', p: 0.03, from: 'standing water' };
    return null;
  }

  /** Exposed to an illness (actors/illness.ts): caught, or not, as the body's defence allows. */
  catchFrom(id: string, p: number, from: string): boolean {
    const a = this.s.player, game = this.s.game;
    const ill = a?.get(Illness);
    return !!ill && ill.expose(id, p, from, game.time, game.dice.random());
  }

  /**
   * Drinks from what is carried (a waterskin with water left, clean before foul; then another
   * drink), sip after sip until slaked. Returns whether there was anything to drink.
   */
  drinkCarried(): boolean {
    const n = this.s.needs(), inv = this.s.player?.get(Inventory), game = this.s.game;
    if (!n || !inv) return false;
    const drinks = inv.d.items.filter((i) => defOf(i).food?.kcal === 0 && (i.uses ?? 0) > 0).sort((a, b) => Number(!!a.foul) - Number(!!b.foul) || Number(b.def === 'waterskin') - Number(a.def === 'waterskin'));
    const it = drinks[0];
    if (!it) return false;
    const food = defOf(it).food!;
    let sips = 0;
    while ((it.uses ?? 0) > 0 && n.room().litres >= (food.water ?? 0.1) * 0.5) {
      n.drink(food.water ?? 0.1);
      it.uses = (it.uses ?? 1) - 1;
      sips++;
    }
    if (sips && it.foul) this.catchFrom(it.foul.id, it.foul.p, 'the water you carried');
    if ((it.uses ?? 0) <= 0) delete it.foul;
    game.time += 10 + sips * 4;
    game.say(sips ? `You drink from your ${itemName(it)}${(it.uses ?? 0) <= 0 ? ', and empty it' : ''}.` : 'You have drunk your fill for now; give it time to settle.');
    this.s.player?.changed();
    game.updateHud();
    return true;
  }

  /**
   * Eats something carried (Shift+E; from play, 13 December 2026): food ready to eat (not raw, not
   * rotten), what will spoil soonest first, then the plainest. Says why not if there is nothing.
   */
  eatSomething(): void {
    const a = this.s.player, inv = a?.get(Inventory), game = this.s.game;
    if (!a || !inv) return;
    const no = this.s.shapes.handsWhy();
    if (no) {
      game.say(no);
      return;
    }
    const rank: Record<string, number> = { spoiling: 0, stale: 1, fresh: 2 };
    const foods = inv.d.items.filter((i) => (defOf(i).food?.kcal ?? 0) > 0 && !defOf(i).food?.raw && spoilStage(i.def, i.aged) !== 'rotten');
    if (!foods.length) {
      const raw = inv.d.items.some((i) => defOf(i).food?.raw);
      game.say(raw ? 'You have nothing ready to eat: only raw food, to be cooked at a fire first.' : 'You have nothing to eat.');
      return;
    }
    foods.sort((x, y) => (rank[spoilStage(x.def, x.aged)] ?? 2) - (rank[spoilStage(y.def, y.aged)] ?? 2) || defOf(x).value - defOf(y).value);
    const it = foods[0], foul = it.foul;
    const o = eatPortion(a, inv, it);
    if (!o.ok) {
      game.say(o.text);
      return;
    }
    if (foul) this.s.zoonoses.eaten({ ...it, foul });
    if (o.mood) a.get(Mood)?.add({ ...o.mood, until: game.time + 6 * 3600 });
    game.time += o.seconds;
    game.say(o.text);
    a.changed();
    game.updateHud();
  }

  /** Drinking from water beside (a river, a lake, a well, a fountain, or a puddle), and filling waterskins. */
  drinkHere(): void {
    const n = this.s.needs(), game = this.s.game;
    const inv = this.s.player?.get(Inventory);
    if (!n) return;
    // An enchanted pool (game/below/ground-hazards.ts).
    if (this.s.footholds.drinks()) return;
    // A well or fountain, or fresh water, beside (the sea is salt: W4).
    let at: [number, number] | null = null;
    const found = game.nearby(1, (x, y) => {
      const od = OBJECT_TILES[game.map.object(x, y)];
      if (od?.name === 'well' || od?.name === 'fountain') {
        at = [x, y];
        return od.look;
      }
      if (game.map.waterAt(x, y) !== 'fresh') return null;
      at = [x, y];
      return 'the water';
    });
    // Else the waterskin carried (from play, 13 December 2026: no rummaging in the pack for it).
    if (!found && !this.s.shapes.form() && this.drinkCarried()) return;
    // Else a puddle of rainwater, beside or underfoot: a few mouthfuls, muddy, and then it is mud.
    if (!found && !this.s.indoors()) {
      const puddle = game.nearby(1, (x, y) => (game.wetAt(x, y) === 'puddle' ? [x, y] as [number, number] : null));
      if (puddle) {
        const took = n.drink(Math.min(n.room().litres, PUDDLE_L));
        if (took > 0.05) this.catchFrom('flux', 0.04, 'a muddy puddle');
        this.s.footing.drinkPuddle(puddle[0], puddle[1]);
        game.time += 60 + took * 120;
        game.say(took > 0.05 ? 'You kneel and drink from the puddle: a few gritty mouthfuls of rainwater before it is only mud. There is too little to fill a waterskin.' : 'You are not thirsty enough to drink from a puddle.');
        game.refresh();
        game.updateHud();
        return;
      }
    }
    if (!found) {
      const salt = game.nearby(1, (x, y) => (game.map.waterAt(x, y) === 'salt' ? 'sea' : null));
      game.say(salt ? 'The water here is the sea, and salt: drinking it would only make you thirstier.' : 'There is no water here to drink.');
      // Search the land about for some (Survival).
      if (!this.s.indoors()) this.s.practice.findWater();
      return;
    }
    const took = n.drink(n.room().litres);
    // Bad water (docs/design/illness.md): the Poisoned Spring's, black water, standing pools.
    const foul = at ? this.foulWater(at[0], at[1]) : null;
    if (foul && took > 0.05) this.catchFrom(foul.id, foul.p, foul.from);
    let filled = 0;
    for (const it of inv?.d.items ?? []) {
      const d = defOf(it);
      if (d.id === 'waterskin' && d.uses && (it.uses ?? 0) < d.uses) {
        it.uses = d.uses;
        if (foul) it.foul = { id: foul.id, p: foul.p };
        else delete it.foul;
        filled++;
      }
    }
    game.time += 30 + took * 60 + filled * 60;
    game.say(`${took > 0.05 ? `You drink from ${found}` : `You are not thirsty, but you wet your lips at ${found}`}${filled ? `, and fill ${filled === 1 ? 'your waterskin' : `${filled} waterskins`}` : ''}.`);
    game.updateHud();
  }

  /**
   * Washing (W): in a bathtub, or water to stand in (a river, a lake, the sea), or from the bucket
   * of a well or a fountain's basin, which leaves a little of the dirt; with soap, none at all. It
   * takes off the blood, and leaves the washer wet.
   */
  washHere(): void {
    const n = this.s.needs(), game = this.s.game, inv = this.s.player?.get(Inventory);
    if (!n) return;
    const found = this.washWater();
    if (!found) {
      game.say('There is no water here to wash in: a river or a lake, a well, a fountain or a bath.');
      return;
    }
    const was = n.words().clean;
    const soap = inv?.d.items.find((i) => i.def === 'soap');
    if (!n.wash(soap ? 0 : found.leaves)) {
      game.say('You are clean enough already.');
      return;
    }
    if (soap && inv) usePortion(inv, soap);
    n.d.wet = Math.max(n.d.wet ?? 0, found.wet);
    game.time += found.minutes * 60;
    if (soap || was === 'Dirty' || was === 'Filthy' || was === 'Bloodied') this.s.player?.get(Mood)?.add({ id: 'washed', text: soap ? 'Scrubbed clean with soap' : 'Washed clean', value: soap ? 2 : 1, until: game.time + (soap ? 8 : 4) * 3600 });
    game.say(`You strip off and wash ${found.how}${soap ? ' with soap' : ''}${was === 'Bloodied' ? ', and the blood comes away' : was ? ', scrubbing off the dirt of the road' : ''}${n.d.airC < 5 ? '. The water is bitterly cold' : ''}.`);
    game.updateHud();
  }

  /** Water to wash in at hand: a bath, a well or a fountain, or water to stand in; how good, how long, how wet. */
  washWater(): { how: string; leaves: number; minutes: number; wet: number } | null {
    const game = this.s.game;
    return game.nearby(1, (x, y) => {
      const od = OBJECT_TILES[game.map.object(x, y)];
      if (od?.name === 'bath') return { how: `in ${od.look}`, leaves: 0, minutes: 25, wet: 30 };
      if (od?.name === 'well' || od?.name === 'fountain') return { how: `at ${od.look}`, leaves: 12, minutes: 10, wet: 25 };
      return GROUND_TILES[game.map.ground(x, y)]?.water && !game.iced(x, y) ? { how: 'in the water', leaves: 5, minutes: 12, wet: 45 } : null;
    });
  }

  /**
   * Washes clothes (backlog C4; actors/items/soil.ts): the garments given, or every soiled one
   * carried or worn, at water to hand; with soap (one use for the lot) all the dirt and fresh blood
   * come out, without most of it, and blood left sets. A quarter of an hour and five minutes a
   * garment; what is worn is put back on wet. Returns what happened, in words.
   */
  washClothes(uids?: string[]): string {
    const inv = this.s.player?.get(Inventory), n = this.s.needs(), game = this.s.game;
    if (!inv) return '';
    const water = this.washWater();
    if (!water) return 'There is no water here to wash clothes in: a river or a lake, a well, a fountain or a bath.';
    const list = uids ? inv.d.items.filter((i) => uids.includes(i.uid) && isGarment(i)) : soiled(inv);
    if (!list.length) return 'Your clothes are clean enough already.';
    const soap = inv.d.items.find((i) => i.def === 'soap');
    let any = false, stainedNow = false;
    for (const it of list) {
      const before = it.stain ?? 0;
      if (washGarment(it, !!soap)) any = true;
      if ((it.stain ?? 0) > before + 0.5) stainedNow = true;
    }
    if (!any) return 'Your clothes are clean enough already.';
    if (soap) usePortion(inv, soap);
    if (n && list.some((i) => i.loc?.at === 'worn')) n.d.wet = Math.max(n.d.wet ?? 0, 60);
    game.time += (15 + 5 * list.length) * 60;
    game.updateHud();
    const what = list.length === 1 ? `your ${itemName(list[0])}` : 'your clothes';
    return `You wash ${what} ${water.how}${soap ? ' with soap' : ''}${stainedNow ? '; the old blood will not all come out, and leaves a stain' : ''}${list.some((i) => i.loc?.at === 'worn') ? ', and put them back on wet' : ''}.`;
  }
}
