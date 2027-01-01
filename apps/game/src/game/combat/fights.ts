/**
 * The wanderer's fights (docs/design/combat.md, stages 2 to 4): blows struck at beasts and people
 * and taken from them, yielding, and shooting and throwing. The rules of a blow and a shot are
 * rules/combat.ts and rules/ranged.ts; what beasts and people do in a fight is world/fauna.ts and
 * world/strife.ts; what striking a person means before the law is game/law/justice.ts. Part of the
 * session (game/session.ts), which owns the state it works on.
 */
import { CHARGE } from '../../rules/mounts';
import { UNSEEN_DEFEND, UNSEEN_STRIKE } from '../magic/third-rank';
import { GROUND_TILES } from '@worldforge/core/local/tiles';
import { residentLines } from '../town/person-card';
import { Inventory } from '../../actors/items/inventory';
import { itemName, type Item } from '../../actors/items/item';
import { Skills } from '../../actors/components/index';
import { Health, type HealthWound } from '../../actors/health';
import type { LogTone } from '../game';
import { animalLines } from '../../world/fauna';
import { carcassOf } from '../../world/hunting';
import { aimables, ARMS_WEAR, armsOf, beastStrikes, readyWeapon, strikeBeast, strikeChance, wearDown, type Arms, type Blow, type BlowId, type Stance, type Target } from '../../rules/combat';
import { fightOf, type BeastFight, type NaturalBlow } from '../../rules/beasts';
import { foeId, foeXY, type Foe } from './foes';
import { callName, folkFight, folkForm, folkTarget, healthOf, isWatch } from '../../world/folk-fight';
import type { Resident } from '../../world/population';
import { History, Magic } from '../../actors/components';
import { lineOfFire, fire, inTheWay, missilesOf, readyLauncher, shotChance, type FireWorld, type Missile } from '../../rules/ranged';
import type { Animal } from '../../world/fauna';
import type { Mod } from '../../actors/checks';
import type { Species } from '@worldforge/core/local/fauna';
import { cap, chebXY } from '../../util';
import { deliver } from '../../rules/oils';
import type { PlaySession } from '../session';

/** A foe staggering under a Vertigo (Stage M11): so much easier to turn their blows. */
export const REEL_DEFEND = 25;

export class Fights {
  constructor(private readonly s: PlaySession) {}

  /** When each beast was last told to fail to reach the wanderer aloft (so the log is not filled with it). */
  private unreached = new Map<string, number>();

  // ---- Fighting (combat.md, stages 2 and 4; game/combat.ts, world/strife.ts) ------------------------

  /** A foe (a beast, or a person) as the blow sees it. */
  targetOf(f: Foe): Target {
    const t = this.baseTarget(f);
    // Grown or shrunk by magic (Stage M13): the bigger the easier to strike and the heavier; the smaller, the opposite.
    const k = this.s.magic.fx.sizeOf(f.kind, f.kind === 'beast' ? f.a.id : f.r.p.id);
    return k === 1 ? t : { ...t, fight: { ...t.fight, dodge: Math.max(0, t.fight.dodge + (k > 1 ? -15 : 15)), kg: t.fight.kg * k * k * k } };
  }

  private baseTarget(f: Foe): Target {
    if (f.kind === 'beast') {
      const a = f.a;
      return {
        name: `the ${a.s.name}`, health: this.s.fauna.healthOf(a, this.s.game.time), fight: fightOf(a.s), size: a.s.size,
        // Held or put to sleep by a spell, it is as helpless (game/magic/magic.ts).
        asleep: a.state === 'sleep' || (a.health?.senseless() ?? false) || (!!a.spell && a.spell.until > this.s.game.time && (a.spell.kind === 'held' || a.spell.kind === 'asleep')),
        unaware: !a.fight && this.s.game.time - a.noticed > 60,
        ...(a.s.monster ? { weak: a.s.monster.weak, warded: !!a.s.monster.warded } : {}),
        ...(a.fight ? { stance: a.fight.stance } : {}),
      };
    }
    const r = f.r;
    const now = this.s.game.time;
    const helpless = r.where === 'asleep' || r.plight === 'down' || r.plight === 'bound' || (!!r.spellbound && r.spellbound.until > now);
    return folkTarget(r, r.fight?.intent ?? 'defend', this.s.people.opinions, now, helpless, !helpless && this.unawareOf(r));
  }

  /**
   * Whether a person does not see the wanderer coming (from play, 13 December 2026): not fighting,
   * and either the wanderer is unseen by magic, or creeps up sneaking from behind them (not from
   * before them, where they would see).
   */
  private unawareOf(r: Resident): boolean {
    const g = this.s.game;
    if (r.fight || r.plight) return false;
    if (this.s.magic.veil() < 1) return true;
    if (!g.sneaking) return false;
    const [fx, fy] = r.facing === 'n' ? [0, -1] : r.facing === 's' ? [0, 1] : r.facing === 'e' ? [1, 0] : [-1, 0];
    // In front of them (the way they face, or to its sides): seen.
    return (g.px - r.x) * fx + (g.py - r.y) * fy < 0;
  }

  /** A foe's name in the telling ("the wolf", "the guard", "Ana"). */
  foeName(f: Foe): string {
    return f.kind === 'beast' ? `the ${f.a.s.name}` : callName(f.r, this.s.people.opinions);
  }

  /** What is seen of a foe, in lines (for the menus). */
  foeLines(f: Foe): string[] {
    if (f.kind === 'beast') return animalLines(f.a, this.s.game.time, this.s.zoonoses.sign(f.a));
    const r = f.r, h = r.actor.get(Health);
    const out = [...residentLines(r, this.s.people, this.s.game.time)];
    if (h && h.d.wounds.length) out.push(`${r.p.female ? 'She' : 'He'} is hurt${h.bleeding() > 40 ? ', and bleeding' : ''}.`);
    return out;
  }

  /** What makes a blow harder now, beyond the body: the dark, the water underfoot. */
  private fightMods(as: 'strike' | 'defend' = 'strike'): Mod[] {
    const g = this.s.game, out: Mod[] = [];
    if (this.s.skyNow.light < 0.3 && !this.s.heldLight() && !this.s.indoors() && !this.s.shapes.darkSight()) out.push({ why: 'the dark', value: -15 });
    // In a beast's form, its own way of fighting and dodging (game/magic/shapes.ts).
    const sp = this.s.shapes.species();
    if (sp) {
      const edge = this.s.shapes.fightEdge()[as === 'strike' ? 'attack' : 'dodge'];
      if (edge) out.push({ why: `the ${sp.name}'s ${as === 'strike' ? 'fighting' : 'quickness'}`, value: edge });
    }
    if (g.z === null && GROUND_TILES[g.map.ground(g.px, g.py)]?.water) out.push({ why: 'in the water', value: -10 });
    out.push(...this.s.powers.mods());
    return out;
  }

  /** Coming at a gallop straight at one: the blow is the surer. */
  private chargeMod(at: { x: number; y: number }): Mod[] {
    return this.s.riding.charging(at.x, at.y) ? [{ why: 'a charge', value: CHARGE.sure }] : [];
  }

  /** The wanderer's arms now (what they hold), or null. */
  arms(): Arms | null {
    const inv = this.s.player?.get(Inventory);
    return inv ? armsOf(inv) : null;
  }

  /**
   * The arms the wanderer would fight with: those held, or, with no weapon in hand, the best
   * carried, as if drawn (`drawn`: its name; drawing it takes the next blow's turn).
   */
  armsReady(): { arms: Arms; drawn: string | null } | null {
    const inv = this.s.player?.get(Inventory);
    if (!inv) return null;
    // In a beast's form, its teeth and claws (game/magic/shapes.ts); nothing is drawn.
    if (this.s.shapes.form()) return { arms: armsOf(inv), drawn: null };
    const copy = new Inventory(JSON.parse(JSON.stringify(inv.d)));
    const r = readyWeapon(copy);
    return { arms: armsOf(copy), drawn: r ? itemName(r.item) : null };
  }

  /** Whether a tile two off can be reached with a long weapon: straight (or straight on the diagonal), over open ground. */
  private reachable(x: number, y: number, d: number): boolean {
    const g = this.s.game;
    if (d !== 2) return true;
    const dx = x - g.px, dy = y - g.py;
    if ((dx && dy && Math.abs(dx) !== Math.abs(dy)) || (Math.abs(dx) !== 2 && dx !== 0) || (Math.abs(dy) !== 2 && dy !== 0)) return false;
    const mx = g.px + Math.sign(dx), my = g.py + Math.sign(dy);
    return g.map.passableAt(mx, my, g.z) && !this.s.fauna.at(mx, my) && !this.s.people.at(mx, my, g.z);
  }

  /** The beasts and people the wanderer can strike from here with a blow's reach (beside; a spear's, two tiles off with nothing between). */
  inReach(reach = 2): Foe[] {
    const g = this.s.game, out: Foe[] = [];
    if (this.s.state.mode !== 'local') return out;
    const dist = (p: { x: number; y: number }) => chebXY(p.x, p.y, g.px, g.py);
    if (g.z === this.s.fauna.lv) for (const a of this.s.fauna.all()) {
      const d = dist(a);
      // Out of reach in the air or up a tree, or not seen.
      if (a.alt > 0 || d < 1 || d > reach || !g.isVisible(a.x, a.y) || !this.reachable(a.x, a.y, d)) continue;
      out.push({ kind: 'beast', a });
    }
    for (const r of this.s.people.all()) {
      const d = dist(r);
      if (this.s.spared(r)) continue;
      if (r.z !== g.z || d < 1 || d > reach || !g.isVisible(r.x, r.y) || !this.reachable(r.x, r.y, d)) continue;
      out.push({ kind: 'person', r });
    }
    return this.whomFirst(out);
  }

  /** Foes in the order they are offered: those fighting the wanderer first, then the nearest; the wanderer's own last of all. */
  private whomFirst(out: Foe[]): Foe[] {
    const g = this.s.game, far = (f: Foe) => chebXY(foeXY(f).x, foeXY(f).y, g.px, g.py);
    const fighting = (f: Foe) => (f.kind === 'beast' ? !!f.a.fight : f.r.fight?.foe === 'player' || (!!f.r.fight && this.s.company.has(f.r.fight.foe)));
    return out.sort((p, q) => Number(this.own(p)) - Number(this.own(q)) || Number(fighting(q)) - Number(fighting(p)) || far(p) - far(q));
  }

  /** One of the wanderer's own (from play, 22 December 2026): a companion, a hand hired, or one escorted. Last in every list of whom to strike, and struck only if it is meant. */
  own(f: Foe): boolean {
    if (f.kind !== 'person') return false;
    const id = f.r.p.id;
    return f.r.fight?.foe !== 'player' && (this.s.company.has(id) || this.s.hands.has(id) || this.s.quests.companions().some((p) => p.id === id));
  }

  /** The blow to use: the one asked for, the standing one, or the weapon's first (its best). */
  private pickBlow(arms: Arms, id?: BlowId | null): Blow {
    const want = id ?? this.s.state.fight.blow;
    return arms.blows.find((b) => b.id === want) ?? arms.blows[0];
  }

  /** The chance of each blow at a foe, at an aim (for the fight menu). */
  blowChances(f: Foe, aim: string | null, stance: Stance): { blow: Blow; chance: number; mods: Mod[]; reach: boolean }[] {
    const p = this.s.player, arms = this.armsReady()?.arms;
    if (!p || !arms) return [];
    const t = this.targetOf(f), g = this.s.game, at = foeXY(f);
    const d = chebXY(at.x, at.y, g.px, g.py);
    return arms.blows.map((b) => ({ blow: b, ...strikeChance(p, t, b, aim, stance, [...this.fightMods(), ...this.s.riding.mods('strike'), ...this.chargeMod(at)]), reach: d <= b.reach }));
  }

  /** The parts of a foe that can be aimed at, with how much harder each is to hit. */
  aimsAt(f: Foe): { id: string; name: string; mod: number }[] {
    return aimables(this.targetOf(f).health);
  }

  /**
   * Strikes a foe: readies a weapon first if none is in hand (that takes its own time), then the
   * blow (the one asked for, else the standing one), at the aim and in the stance asked for (else the
   * standing ones). A beast fights back, stands at bay or flees (world/fauna.ts); a person fights
   * back, or runs crying for the watch (world/strife.ts), and the law hears of it (world/law.ts).
   * Returns whether time passed.
   */
  attack(f: Foe, o: { blow?: BlowId | null; aim?: string | null; stance?: Stance } = {}): boolean {
    const p = this.s.player, g = this.s.game, inv = p?.get(Inventory), h = this.s.health();
    if (!p || !inv || !h || this.s.state.dead) return false;
    if (h.senseless() || this.s.footholds.numb()) return false;
    // No harm to a child, where the game's content spares them.
    if (f.kind === 'person' && this.s.spared(f.r)) {
      g.say('You will not raise a hand to a child.');
      return false;
    }
    this.s.state.yielded = false;
    // Hands empty of any weapon: draw the best carried (not when a blow without one was asked for).
    if (!this.s.shapes.form() && (!o.blow || (o.blow !== 'punch' && o.blow !== 'kick'))) {
      const drawn = readyWeapon(inv);
      if (drawn) {
        g.time += drawn.seconds;
        g.say(drawn.text);
        g.refresh();
        return true;
      }
    }
    const arms = armsOf(inv);
    // A form of mist (Stage M14) has nothing to strike with.
    if (!arms.blows.length) {
      g.say('You have nothing to strike with in this form: blows pass through you, and yours would pass through them.');
      return false;
    }
    const pick = this.pickBlow(arms, o.blow), at = foeXY(f), rides = [...this.s.riding.mods('strike'), ...this.chargeMod(at)];
    const d = chebXY(at.x, at.y, g.px, g.py);
    if (d > pick.reach) {
      g.say(`${cap(this.foeName(f))} is out of reach.`);
      return false;
    }
    const aim = o.aim !== undefined ? o.aim : this.s.state.fight.aim;
    const stance = o.stance ?? this.s.state.fight.stance;
    const t = this.targetOf(f);
    // A phantasm on the wanderer (Stage M17): the blow goes at a thing that is not there.
    if (this.s.magic.looseEnds.phantasmMiss()) {
      g.time += pick.seconds;
      g.activity = 'work';
      g.say(`You strike at ${this.foeName(f)}, but it is a phantom, and your blow meets nothing.`, undefined, 'miss');
      return true;
    }
    // A charge (game/travel/riding.ts): the weight of the beast behind the blow.
    const weight = this.s.riding.charge(at.x, at.y, pick.skill), blow = weight === 1 ? pick : { ...pick, sev: pick.sev * weight };
    if (weight > 1) g.say(`You ride ${this.foeName(f)} down.`);
    const ex = strikeBeast(p, t, blow, aim && t.health.partOf(aim) ? aim : null, stance, g.time, [...this.fightMods(), ...rides, ...this.unseenMods(f)]);
    g.facing = at.x > g.px ? 'e' : at.x < g.px ? 'w' : at.y < g.py ? 'n' : 's';
    g.time += ex.seconds;
    g.activity = 'work';
    // Shown: the lunge, a flash where it lands, and what came of it over the foe.
    g.effect({ kind: 'lunge', dx: Math.sign(at.x - g.px), dy: Math.sign(at.y - g.py) });
    const outcome = this.outcome(ex.hit, ex.wounds, t.health, ex.killed || t.health.dead);
    if (ex.hit && ex.wounds.length) g.effect({ kind: 'flash', x: at.x, y: at.y });
    g.effect({ kind: 'float', x: at.x, y: at.y, text: outcome.text, color: outcome.color });
    g.say(ex.text, ex.tip, outcome.tone);
    // Striking someone who was not fighting you is a crime (and remembered), seen by those about.
    if (f.kind === 'person') this.s.justice.struckPerson(f.r);
    // Who struck whom (game/combat/threats.ts); one of the wanderer's own, struck on purpose, is so no more; and a blow gone wide.
    this.s.threats.hit(f.kind === 'person' ? f.r.p.id : `b:${f.a.id}`, 'player');
    if (f.kind === 'person' && this.s.company.has(f.r.p.id)) this.s.company.betrayed(f.r);
    if (!ex.hit) this.s.mishaps.wide('player', { x: g.px, y: g.py }, at, { name: blow.name, kind: blow.kind, sev: blow.sev, deep: blow.deep }, p.get(Skills)?.effective(blow.skill) ?? 20);
    // A guard's part in a caravan's fight (game/economy/caravan-fight.ts).
    if (f.kind === 'person') this.s.deck.boarding.struck(f.r.p.id);
    this.s.caravanFight.struck(f.kind === 'person' ? f.r.p.id : `b:${f.a.id}`);
    // A blow ends a time stopped (Stage M16).
    this.s.magic.top.breakStop();
    // Silver against a were (Stage M17).
    const silver = ex.hit && f.kind === 'person' && !t.health.dead ? this.s.magic.lycan.folk.silver(f.r, arms.weapon) ?? this.s.magic.vamp.folk.silver(f.r, arms.weapon) : null;
    if (silver) g.say(`${cap(silver)}.`);
    // The wanderer's bite in the beast's shape (Stage L1): the curse may pass.
    if (ex.hit && ex.wounds.length && !t.health.dead) this.s.magic.lycan.onBite(f);
    // A vampire's fangs (the wanderer's): the curse may pass, as any vampire's bite passes it.
    if (ex.hit && ex.wounds.length && !t.health.dead && f.kind === 'person' && blow.id === 'natural:fangs') this.s.magic.vamp.onBite(f.r);
    // A spell laid in the weapon goes into the one struck (game/magic/imbuing.ts).
    if (ex.hit && !t.health.dead) {
      const magic = this.s.imbuing.onStrike(f);
      if (magic) g.say(magic);
      // A spell held ready "when you strike" (Stage M12).
      const ready = this.s.magic.cond.onStrike(f);
      if (ready) g.say(ready);
    }
    // An oil on the blade goes into the wound (game/alchemy/oils.ts).
    if (ex.hit && ex.wounds.length && !t.health.dead) {
      const oil = this.s.oils.onBlow(f, arms.weapon, ex.wounds, t.health);
      if (oil) g.say(oil);
    }
    // Blood drawn close to gets on the one who drew it.
    const drawn = ex.wounds.filter((w) => w.kind !== 'bruise' && w.kind !== 'fracture').reduce((sum, w) => sum + w.start, 0);
    if (drawn && d <= 1) this.s.needs()?.stain(Math.min(25, 2 + drawn * 0.8));
    // Noise: a fight is loud.
    this.s.people.hearFight(g, at.x, at.y, g.z);
    if (f.kind === 'beast') {
      // A monster struck with its bane: its wounds do not close for a while (world/fauna.ts, regrow).
      if (ex.baned) f.a.baned = g.time;
      if (ex.hit && ex.wounds.length) this.s.powers.struck(f.a, arms.weapon, blow.kind, !!ex.baned);
      if (t.health.dead) {
        this.defeated({ kind: 'beast', s: f.a.s });
        this.carcass(f.a.s, f.a.x, f.a.y, `The ${f.a.s.name} falls dead.`, f.a);
      }
      else this.s.fauna.provoke(f.a, g);
    } else if (t.health.dead) {
      this.defeated({ kind: 'person', r: f.r });
      this.s.justice.personDied(f.r, `${cap(this.foeName(f))} falls dead.`);
    }
    else this.s.strife.provoke(f.r, g, blow.id !== 'punch' && blow.id !== 'kick');
    this.s.practice.flush();
    g.refresh();
    return true;
  }

  /** A beast's blow at the wanderer (world/fauna.ts calls it). */
  beastBlow(a: Animal, blow: NaturalBlow): void {
    // Up a tree or on a wall: a beast that cannot climb (or fly) cannot reach (game/field/climbing.ts).
    const up = this.s.game.aloft;
    if (up && !a.s.climbs && !a.s.fly) {
      const k = `reach:${a.id}`, t = this.s.game.time;
      if ((this.unreached.get(k) ?? -Infinity) < t - 60) this.s.game.say(`The ${a.s.name} ${up.kind === 'tree' ? 'leaps at the tree' : 'leaps at the wall'}, but cannot reach you.`);
      this.unreached.set(k, t);
      return;
    }
    // Grown or shrunk by magic (Stage M13): its blows the heavier or the lighter.
    const k = this.s.magic.fx.sizeOf('beast', a.id) * this.s.magic.high.weakness('beast', a.id);
    this.s.threats.hit('player', `b:${a.id}`);
    this.s.people.hearFight(this.s.game, this.s.game.px, this.s.game.py, this.s.game.z);
    const ex = this.takeBlow(`the ${a.s.name}`, fightOf(a.s), a.health ?? null, a.fight?.stance, k === 1 ? blow : { ...blow, sev: blow.sev * k }, 'its', this.s.magic.fx.reels('beast', a.id), { beast: a });
    if (!ex?.hit) this.s.mishaps.wide(`b:${a.id}`, a, { x: this.s.game.px, y: this.s.game.py }, blow, fightOf(a.s).attack);
    // A wounding bite or claws: what the beast carries may come with it (game/sickness/zoonoses.ts).
    if (ex?.hit && ex.wounds.length) this.s.zoonoses.bitten(a);
    // What it does past its blow (N59).
    if (ex?.hit && ex.wounds.length) this.s.powers.landed(a, blow, (ex.wounds as HealthWound[])[0].part);
    // And a were's curse (Stage L1: the werewolf of the wild).
    if (ex?.hit && ex.wounds.length) this.s.magic.lycan.onWounded({ beast: a }, null);
    // And the Red Thirst (Stage V1: a katakan's bite).
    if (ex?.hit && ex.wounds.length) this.s.magic.vamp.onWounded({ beast: a }, null);
  }

  /** A person's blow at the wanderer (world/strife.ts calls it). */
  personBlow(r: Resident, blow: NaturalBlow): void {
    const f = r.fight;
    this.s.people.hearFight(this.s.game, this.s.game.px, this.s.game.py, this.s.game.z);
    // Worn out by a Wave of Exhaustion (Stage M15), the blow lands the lighter.
    const k = this.s.magic.fx.sizeOf('person', r.p.id) * this.s.magic.high.weakness('person', r.p.id);
    this.s.threats.hit('player', r.p.id);
    const ex = this.takeBlow(callName(r, this.s.people.opinions), folkFight(r, f?.intent ?? 'defend'), r.actor.get(Health) ?? null, f?.stance, k === 1 ? blow : { ...blow, sev: blow.sev * k }, folkForm(r) ? 'its' : r.p.female ? 'her' : 'his', this.s.magic.fx.reels('person', r.p.id), { person: r });
    // Their weapon wears as the wanderer's does, landing or turned (crafting.md, The metals).
    if (!ex?.hit) this.s.mishaps.wide(r.p.id, r, { x: this.s.game.px, y: this.s.game.py }, blow, folkFight(r, f?.intent ?? 'defend').attack);
    const inv = r.actor.get(Inventory), w = inv ? armsOf(inv).weapon : null;
    // A were's curse, and silver on the cursed (Stage L1).
    if (ex?.hit && ex.wounds.length) this.s.magic.lycan.onWounded({ person: r }, w && blow.name === itemName({ ...w, qty: 1 }) ? w : null);
    // Silver on a vampire (Stage V1).
    if (ex?.hit && ex.wounds.length) this.s.magic.vamp.onWounded({ person: r }, w && blow.name === itemName({ ...w, qty: 1 }) ? w : null);
    if (ex && w && blow.name === itemName({ ...w, qty: 1 })) {
      wearDown(w, ex.hit ? ARMS_WEAR.hit : ARMS_WEAR.parry);
      // An oiled blade (world/belongings.ts): its oil into the wound, a dose spent.
      const c = w.coat, h = this.s.health();
      if (ex.hit && c && h && (ex.wounds as HealthWound[]).some((x) => x.kind !== 'bruise' && x.kind !== 'fracture')) {
        const took = deliver(h, c.effects, c.poison, 1, this.s.game.time);
        c.doses -= 1;
        if (c.doses <= 0) delete w.coat;
        this.s.game.say(`${cap(callName(r, this.s.people.opinions))}'s blade was oiled with ${c.name}${took.length ? `: ${took.join(' ')}` : '.'}`, undefined, 'hurt');
      }
    }
  }

  /** A blow at the wanderer: their defence, the wound, waking them if asleep. */
  private takeBlow(name: string, fight: BeastFight, health: Health | null, stance: Stance | undefined, blow: NaturalBlow, its = 'its', reeling = false, from: { person?: Resident; beast?: Animal } = {}): { hit: boolean; wounds: unknown[] } | null {
    const p = this.s.player, g = this.s.game, h = this.s.health();
    if (!p || !h || this.s.state.dead) return null;
    // A blow gone to nothing (Stage M14): the wanderer flickers away, or the striker swings at a phantom.
    const aside = g.activity === 'sleep' ? null : this.s.magic.third.blowAside(from.person ?? null);
    if (aside) {
      g.effect({ kind: 'float', x: g.px, y: g.py, text: 'Missed you', color: 0xc0c0c0 });
      g.say(`${cap(name)} strikes, but ${aside}.`, undefined, 'miss');
      return { hit: false, wounds: [] };
    }
    // Struck by one unseen (Stage M14): the harder to turn.
    const hidden = from.person ? this.s.magic.third.unseen(from.person) : from.beast ? this.s.magic.third.unseenBeast(from.beast) : false;
    // Asleep, the first blow lands unopposed, and wakes them; senseless or bound, none is opposed.
    const asleep = g.activity === 'sleep' && !this.woken;
    // One staggering under a Vertigo (Stage M11) strikes wide.
    // Blurred by magic (Stage M13), and grown or shrunk: easier or harder to strike.
    const mg = p.get(Magic), blur = mg?.has('blur', g.time), size = mg?.has('size', g.time);
    const extra = [...this.fightMods('defend'), ...this.s.riding.mods('defend'), ...(from.beast ? this.s.powers.against(from.beast) : []), ...(hidden ? [{ why: 'a foe you cannot see', value: UNSEEN_DEFEND }] : []), ...(reeling ? [{ why: 'they reel', value: REEL_DEFEND }] : []), ...(blur ? [{ why: 'your outline blurred', value: 10 + blur.power * 2 }] : []), ...(size ? [{ why: size.dir === 'shed' ? 'made small' : 'made large', value: size.dir === 'shed' ? 10 : -5 }] : [])];
    const ex = beastStrikes({ name, fight, health, stance, its }, p, blow, this.s.state.fight.stance, g.time, { helpless: asleep || h.senseless() || this.s.state.bound, extra });
    if (asleep) {
      this.woken = true;
      g.say('You wake to an attack!');
    }
    const o = this.outcome(ex.hit, ex.wounds, h, h.dead);
    g.effect({ kind: 'float', x: g.px, y: g.py, text: ex.hit && ex.wounds.length ? `${o.text.replace(/^Hit: /, '')}!` : ex.hit ? 'Blocked' : 'Missed you', color: ex.hit && ex.wounds.length ? 0xff5040 : 0xc0c0c0 });
    if (ex.hit && ex.wounds.length) g.effect({ kind: 'flash', x: g.px, y: g.py, color: 0xff3020 });
    g.say(ex.text, ex.tip, ex.hit && ex.wounds.length ? 'hurt' : 'miss');
    // In the saddle: the mount may have some of it, and its rider come off (game/travel/riding.ts).
    if (ex.hit && ex.wounds.length && !h.dead) this.s.riding.struck((ex.wounds as HealthWound[]).reduce((n, w) => n + w.sev, 0));
    // Armour that bites back (Stage M15: Elemental Armour): a blow that lands costs the striker.
    const bite = ex.hit && !h.dead ? this.s.magic.high.biteBack(from) : null;
    if (bite) g.say(`${cap(bite)}.`);
    this.s.raiseAlarm();
    this.s.travel.stop();
    this.s.practice.flush();
    return ex;
  }

  /** Woken by an attack while sleeping (the rest of the night's blows are fought). */
  woken = false;

  /**
   * The wanderer yields (the fight menu, Y): robbers take what they want, the watch makes the
   * arrest, those fighting with fists let them be. Stays so until the wanderer strikes again.
   */
  yieldUp(): void {
    const g = this.s.game;
    if (this.s.state.dead) return;
    this.s.state.yielded = true;
    g.say('You throw up your hands and yield.');
    this.s.service.yielded();
    for (const line of this.s.strife.wandererYields(g)) g.say(line);
    g.time += 1;
    g.refresh();
  }

  // ---- Shooting and throwing (combat.md, stage 3; game/ranged.ts) --------------------------------

  /** The ways the wanderer can loose something now (a bow and its arrows, things to throw). */
  missiles(): Missile[] {
    const inv = this.s.player?.get(Inventory);
    return inv ? missilesOf(inv) : [];
  }

  /** The line of fire's view of the map, the beasts (a bird in flight only if it is the target) and the people (only the one aimed at is a target; the rest stop the shot). */
  private fireWorld(targetId: string | null): FireWorld {
    const g = this.s.game;
    // (Anyone on the line may be struck, whoever they are: docs/design/party.md, P2. A child spared is not.)
    const personTarget = (x: number, y: number) => {
      const r = this.s.people.at(x, y, g.z);
      return r && !this.s.spared(r) ? r : null;
    };
    return {
      objectAt: (x, y) => g.map.objectAt(x, y, g.z),
      passable: (x, y) => g.map.passableAt(x, y, g.z),
      beastAt: (x, y) => {
        const r = personTarget(x, y);
        if (r) return { id: `p:${r.p.id}`, t: this.targetOf({ kind: 'person', r }) };
        const a = g.z === this.s.fauna.lv ? this.s.fauna.at(x, y) : null;
        return a && (a.alt === 0 || a.id === targetId) ? { id: a.id, t: this.targetOf({ kind: 'beast', a }) } : null;
      },
      personAt: (x, y) => (personTarget(x, y) ? null : this.s.people.at(x, y, g.z)?.p.name ?? null),
      // A wall of wind turns missiles aside (Stage M14).
      windAt: (x, y) => this.s.magic.third.windAt(x, y),
    };
  }

  /** The last shot held back for one in the way, and when. */
  private risked: { id: string; t: number } | null = null;

  /** One who stands on the line to a foe, short of them (not the foe, nor one fighting the wanderer). */
  between(f: Foe): Resident | null {
    const g = this.s.game, at = foeXY(f), d = chebXY(at.x, at.y, g.px, g.py);
    for (const [x, y] of lineOfFire(g.px, g.py, at.x, at.y, d).slice(0, -1)) {
      const r = this.s.people.at(x, y, g.z);
      if (r && r.fight?.foe !== 'player' && !(r.fight && this.s.company.has(r.fight.foe))) return r;
    }
    return null;
  }

  /** Beasts and people the wanderer can see to shoot at, nearest first, within a missile's reach (beasts on the ground, perched, or flying). */
  shootable(max = 60): Foe[] {
    const g = this.s.game, out: Foe[] = [];
    if (this.s.state.mode !== 'local') return out;
    const dist = (p: { x: number; y: number }) => chebXY(p.x, p.y, g.px, g.py);
    if (g.z === this.s.fauna.lv) for (const a of this.s.fauna.all()) {
      const d = dist(a);
      if (d >= 1 && d <= max && g.isVisible(a.x, a.y)) out.push({ kind: 'beast', a });
    }
    for (const r of this.s.people.all()) {
      const d = dist(r);
      if (r.z === g.z && d >= 1 && d <= max && g.isVisible(r.x, r.y) && !this.s.spared(r)) out.push({ kind: 'person', r });
    }
    return this.whomFirst(out);
  }

  /** What makes a shot harder now: the dark, a cross wind, the target moving or flying. */
  /** Striking at one unseen by magic (Stage M14): much the harder. */
  private unseenMods(f: Foe): Mod[] {
    const third = this.s.magic.third;
    const hid = f.kind === 'person' ? third.unseen(f.r) : third.unseenBeast(f.a);
    return hid ? [{ why: 'you cannot see them', value: UNSEEN_STRIKE }] : [];
  }

  private shotMods(f: Foe, m: Missile): Mod[] {
    const g = this.s.game, out = [...this.fightMods(), ...this.unseenMods(f), ...this.s.riding.shotMods()];
    const w = this.s.skyNow.w, at = foeXY(f);
    if (!this.s.indoors() && w.windMs > 2 && m.sev > 0) {
      // The wind across the line of fire carries the missile off (a heavy one less).
      const dx = at.x - g.px, dy = at.y - g.py, d = Math.hypot(dx, dy) || 1;
      const toward = (((w.windFrom + 180) % 360) * Math.PI) / 180, wx = Math.sin(toward), wy = -Math.cos(toward);
      const cross = Math.abs((dx / d) * wy - (dy / d) * wx);
      const pen = Math.round(Math.min(15, w.windMs * cross * (m.how === 'throw' ? 0.7 : 1.1) * Math.min(1, d / 8)));
      if (pen) out.push({ why: 'the wind', value: -pen });
    }
    if (f.kind === 'beast') {
      const a = f.a;
      if (a.alt > 0 && !a.perched) out.push({ why: 'in flight', value: -25 });
      else if (a.state === 'flee' || a.state === 'chase' || a.state === 'attack') out.push({ why: 'running', value: -18 });
      else if (a.state === 'walk' || a.state === 'stalk') out.push({ why: 'moving', value: -8 });
    } else {
      const r = f.r;
      if (r.plight === 'fleeing' || r.fight) out.push({ why: 'moving', value: -12 });
      else if (r.where === 'walking') out.push({ why: 'walking', value: -6 });
    }
    return out;
  }

  /** The chance of a missile at a foe now, and what lies in the way. */
  shotAt(f: Foe, m: Missile, aim: string | null): { chance: number; mods: Mod[]; dist: number; inRange: boolean; cover: string[]; person: string | null; blocked: string | null; clear: number } {
    const p = this.s.player, g = this.s.game, at = foeXY(f);
    const dist = chebXY(at.x, at.y, g.px, g.py);
    const way = inTheWay(this.fireWorld(foeId(f)), [g.px, g.py], [at.x, at.y]);
    if (!p) return { chance: 0, mods: [], dist, inRange: false, ...way };
    const c = shotChance(p, m, this.targetOf(f), dist, aim, this.shotMods(f, m));
    return { chance: c.chance, mods: c.mods, dist, inRange: dist <= m.max, ...way };
  }

  /**
   * Shoots (or throws) at a foe: takes up the bow first if it is not in hand (that takes this turn),
   * then looses one missile along the line of fire (game/ranged.ts). The missile lands where it
   * falls, stays in the one struck, or breaks; a beast struck bolts, turns at bay or comes on
   * (world/fauna.ts), a person fights or runs (world/strife.ts), and those near a miss start.
   * Returns whether time passed.
   */
  shoot(f: Foe, m: Missile, aim: string | null = null): boolean {
    const p = this.s.player, g = this.s.game, inv = p?.get(Inventory), h = this.s.health();
    if (!p || !inv || !h || this.s.state.dead || h.senseless()) return false;
    if (f.kind === 'person' && this.s.spared(f.r)) {
      g.say('You will not loose at a child.');
      return false;
    }
    this.s.state.yielded = false;
    if (m.launcher) {
      const ready = readyLauncher(inv, m.launcher);
      if (ready) {
        g.time += ready.seconds;
        g.say(ready.text);
        g.refresh();
        return true;
      }
    }
    // A fire-pot or a grenade is lit as it is thrown (game/alchemy/oils.ts).
    const unlit = m.how === 'throw' ? this.s.oils.whyNotThrow(m.item) : null;
    if (unlit) {
      g.say(unlit);
      return false;
    }
    const shot = this.shotAt(f, m, aim);
    if (!shot.inRange) {
      g.say(`${cap(this.foeName(f))} is beyond the reach of your ${m.launcher ? itemName(m.launcher) : 'arm'}.`);
      return false;
    }
    if (shot.person) {
      g.say(`${shot.person} is in the way.`);
      return false;
    }
    // Someone else on the line: a word of warning first; loosed again at once, the shot is taken all the same.
    const between = this.between(f);
    if (between && !(this.risked?.id === foeId(f) && g.time - this.risked.t < 10)) {
      this.risked = { id: foeId(f), t: g.time };
      g.say(`${cap(callName(between, this.s.people.opinions))} is in the way, and may be struck. (Loose again to risk it.)`);
      return false;
    }
    this.risked = null;
    // The missile leaves the pack: one arrow from the stack, or the thing thrown.
    let missile: Item;
    if (m.item.qty > 1) missile = inv.split(m.item.uid, 1) ?? m.item;
    else missile = m.item;
    if (inv.get(missile.uid)) inv.drop(missile.uid);
    missile.loc = undefined;
    const at = foeXY(f);
    g.time += this.s.oils.lightSeconds(missile);
    const res = fire(p, m, this.fireWorld(foeId(f)), [g.px, g.py], [at.x, at.y], foeId(f), aim, g.time, this.shotMods(f, m));
    g.facing = at.x > g.px ? 'e' : at.x < g.px ? 'w' : at.y < g.py ? 'n' : 's';
    g.time += res.seconds;
    g.activity = 'work';
    // Shown: the missile's flight, and what came of it over where it ended.
    const struckAt = this.foeTile(res.struck?.id) ?? (res.struck ? [at.x, at.y] as [number, number] : null);
    const end = struckAt ?? res.landed ?? [at.x, at.y];
    const dist = Math.hypot(end[0] - g.px, end[1] - g.py);
    g.effect({ kind: 'shot', from: [g.px, g.py], to: end, ms: Math.max(120, Math.min(550, dist * 30)) });
    let tone: LogTone = 'miss';
    if (res.struck && struckAt) {
      const th = this.foeHealth(res.struck.id);
      const o = this.outcome(true, res.struck.wounds, th, res.struck.killed || !!th?.dead);
      tone = o.tone;
      g.effect({ kind: 'float', x: struckAt[0], y: struckAt[1], text: res.struck.id === foeId(f) ? o.text : `${o.text} (in the way)`, color: o.color });
      if (res.struck.wounds.length) g.effect({ kind: 'flash', x: struckAt[0], y: struckAt[1] });
    } else g.effect({ kind: 'float', x: at.x, y: at.y, text: res.broke && !res.landed ? 'Miss' : 'Miss', color: 0xc0c0c0 });
    g.say(res.text, res.tip, tone);
    // Shooting at someone who was not fighting you is a crime, seen by those about.
    if (f.kind === 'person') this.s.justice.struckPerson(f.r);
    this.s.threats.hit(f.kind === 'person' ? f.r.p.id : `b:${f.a.id}`, 'player');
    if (f.kind === 'person' && this.s.company.has(f.r.p.id)) this.s.company.betrayed(f.r);
    this.s.magic.top.breakStop();
    const sid = res.struck?.id;
    // An oil on the missile goes into the wound (game/alchemy/oils.ts).
    const hitFoe: Foe | null = !sid ? null : sid.startsWith('p:') ? ((r) => (r ? { kind: 'person' as const, r } : null))([...this.s.people.all()].find((x) => `p:${x.p.id}` === sid)) : ((a) => (a ? { kind: 'beast' as const, a } : null))([...this.s.fauna.all()].find((x) => x.id === sid));
    if (hitFoe && res.struck?.wounds.length) {
      const th = hitFoe.kind === 'beast' ? this.s.fauna.healthOf(hitFoe.a, g.time) : healthOf(hitFoe.r, g.time);
      // A spell held ready "when you strike" (Stage M12: Burst of Thorns).
      const ready = th.dead ? null : this.s.magic.cond.onStrike(hitFoe);
      if (ready) g.say(ready);
      const oil = th.dead ? null : this.s.oils.onMissile(hitFoe, missile, res.struck.wounds, th);
      if (oil) g.say(oil);
    }
    // A flask or a pot bursts where it ends (game/alchemy/oils.ts): it is spent.
    const bursts = this.s.oils.bursts(missile);
    if (res.landed && !bursts) g.ground.put(res.landed[0], res.landed[1], [missile]);
    if (sid?.startsWith('p:')) {
      const r = [...this.s.people.all()].find((x) => `p:${x.p.id}` === sid);
      if (r) {
        // (Another than the one shot at: reckless, and as much a crime, but for one of the wanderer's own.)
        if (r.p.id !== (f.kind === 'person' ? f.r.p.id : '')) this.s.justice.struckPerson(r);
        if (res.lodged && r.actor.get(Inventory)?.stow(missile)) g.ground.put(r.x, r.y, [missile]);
        if (healthOf(r, g.time).dead) {
          this.defeated({ kind: 'person', r });
          this.s.justice.personDied(r, `${cap(callName(r, this.s.people.opinions))} falls dead.`);
        }
        else this.s.strife.provoke(r, g, true);
      }
    } else if (sid) {
      const hit = [...this.s.fauna.all()].find((x) => x.id === sid) ?? null;
      if (hit) {
        if (res.lodged) (hit.lodged ??= []).push(missile);
        if (this.s.fauna.healthOf(hit, g.time).dead) {
          this.defeated({ kind: 'beast', s: hit.s });
          this.carcass(hit.s, hit.x, hit.y, `The ${hit.s.name} falls dead.`, hit);
        }
        else this.s.fauna.provoke(hit, g);
      }
    }
    if (bursts && res.at) {
      const t = this.s.oils.burst(missile, res.at, hitFoe);
      if (t) g.say(t);
    }
    // A miss lands near others, and they start.
    if (res.landed && g.z === this.s.fauna.lv) this.s.fauna.startle(res.landed[0], res.landed[1], g);
    this.s.practice.flush();
    g.refresh();
    return true;
  }

  /** What a blow or shot came to, in a word or two over the foe, its colour, and the log's mark. */
  private outcome(hit: boolean, wounds: HealthWound[], h: Health | null | undefined, killed: boolean): { text: string; color: number; tone: LogTone } {
    if (!hit) return { text: 'Miss', color: 0xc0c0c0, tone: 'miss' };
    if (killed) return { text: 'Killed', color: 0xff6040, tone: 'kill' };
    const w = wounds[wounds.length - 1];
    // A blow that lands but does no harm is a hit, not a miss (from play, 8 December 2026: it read as one).
    if (!w) return { text: 'Hit, no harm', color: 0xd8d0c0, tone: 'hit' };
    return { text: `Hit: ${h?.partOf(w.part)?.name ?? 'struck'}`, color: 0xffc040, tone: 'hit' };
  }

  /** Where a foe stands, by its id (a beast's, or a person's "p:"), if still about. */
  private foeTile(id: string | undefined): [number, number] | null {
    if (!id) return null;
    if (id.startsWith('p:')) {
      const r = [...this.s.people.all()].find((x) => `p:${x.p.id}` === id);
      return r ? [r.x, r.y] : null;
    }
    const a = [...this.s.fauna.all()].find((x) => x.id === id);
    return a ? [a.x, a.y] : null;
  }

  private foeHealth(id: string): Health | null {
    if (id.startsWith('p:')) {
      const r = [...this.s.people.all()].find((x) => `p:${x.p.id}` === id);
      return r ? healthOf(r, this.s.game.time) : null;
    }
    const a = [...this.s.fauna.all()].find((x) => x.id === id);
    return a ? this.s.fauna.healthOf(a, this.s.game.time) : null;
  }

  /** A dead beast: its carcass left where it fell (world/hunting.ts), with what was still in its wounds, told if seen. */
  /**
   * A foe the wanderer (or their spell, or their servant) has struck down, counted for the
   * character sheet (from play, 13 December 2026): a beast by its kind, a person by what they were
   * (robbers, the watch, soldiers, or their trade).
   */
  defeated(f: { kind: 'beast'; s: Species } | { kind: 'person'; r: Resident }): void {
    const h = this.s.player?.get(History);
    if (!h) return;
    const label = f.kind === 'beast' ? f.s.name : f.r.p.template === 'bandit' ? 'robbers' : isWatch(f.r) ? 'the watch' : f.r.p.template === 'guard' ? 'guards' : f.r.p.trade.toLowerCase() || 'people';
    h.d.kills = { ...(h.d.kills ?? {}), [label]: (h.d.kills?.[label] ?? 0) + 1 };
    // A beast hunted down is a form known (game/magic/shapes.ts; a monster only once its body is studied).
    if (f.kind === 'beast') this.s.shapes.learn(f.s.id, 'killed');
    // A beast's life taken, as the faith judges it (docs/design/religion.md, R3).
    if (f.kind === 'beast') this.s.devotion.deed('killBeast');
    // (Or as promised to the fey: game/fey/fey.ts.)
    if (f.kind === 'beast' && !f.s.monster) this.s.fey.breaks('beast');
    this.s.player?.changed();
  }

  carcass(s: Species, x: number, y: number, text: string | null, a?: Animal, lodged: Item[] = a?.lodged ?? []): void {
    // The were that gave the wanderer the bite, slain (Stage L1).
    if (a) this.s.magic.lycan.slain(`b:${a.id}`);
    // And the katakan that gave the Red Thirst (Stage V1).
    if (a) this.s.magic.vamp.slain(`b:${a.id}`);
    // A bounty taken up counts each of its kind killed (or dead of wounds dealt).
    this.s.quests.onKill(s.id, x, y);
    // Vermin at the stores (game/sickness/pests.ts): one fewer there.
    this.s.pests.onKill(s.id, x, y);
    if (a) this.s.fauna.kill(a, this.s.game);
    // A carrier's carcass carries it (game/sickness/zoonoses.ts).
    const it = a ? this.s.zoonoses.markCarcass(carcassOf(s), s, a.id) : carcassOf(s);
    this.s.game.ground.put(x, y, [it, ...lodged.map((x2) => ({ ...x2, loc: undefined }))]);
    if (text) this.s.game.say(text);
    this.s.redraw();
  }
}
