/**
 * People as fighters (docs/design/combat.md, stage 4): what a resident (or a bandit) fights with
 * and how well, by their trade, their traits and what they carry; their body (actors/health.ts, a
 * person's plan, by sex); their armour; what they are called in the telling; and what they want
 * of a fight.
 *
 * The blow itself is game/combat.ts's, as for beasts: a person is a Target with armour in place of
 * a hide, and strikes with a weapon's blows as a beast does with its teeth.
 *
 * Proposed numbers, to tune in play.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { Health } from '../actors/health';
import { Body, Identity, Magic } from '../actors/components';
import { Inventory } from '../actors/items/inventory';
import { defOf, itemName, type Item } from '../actors/items/item';
import { armourOn, armsOf, readyWeapon, type Target } from '../rules/combat';
import { fightOf, type BeastFight, type NaturalBlow } from '../rules/beasts';
import { HIGHER_ATTACK, HIGHER_DODGE } from '../rules/vampirism';
import type { Species } from '@worldforge/core/local/fauna';
import type { Resident } from './population';
import type { Opinions } from './opinions';

/** What a person wants of a fight with the wanderer. */
export type Intent =
  /** To kill (a robber at bay, a murderer's kin). */
  | 'kill'
  /** To knock down and take what the wanderer carries (a robber). */
  | 'rob'
  /** To beat down and hold for the law (the watch). */
  | 'arrest'
  /** To give as good as they got with fists (a brawl). */
  | 'brawl'
  /** To fend off an attack and get away. */
  | 'defend'
  /** A bout in the arena (D4: game/below/arena.ts): with weapons, until one yields or falls. */
  | 'bout';

/** A person's fight: with the wanderer or another person, to what end, since when, and how it goes. */
export interface FolkFight {
  intent: Intent;
  /** 'player', or a resident's id (a brawl between two). */
  foe: string;
  since: number;
  /** Blows landed, and the time of the last word said (a demand, a call to yield). */
  hits: number;
  said: number;
  stance: 'aggressive' | 'balanced' | 'defensive';
  /** For robbers and the watch: told the wanderer what they want (to hand over the purse, to yield). */
  warned?: boolean;
  /** They began it (a robber, a brawler who took offence): the wanderer's blows back are no crime. */
  began?: boolean;
  /** Come to the aid of another (a resident's id): they mean only to stop the wanderer, and leave them to the watch. */
  rescue?: string;
  /**
   * Where they last saw the wanderer, or were told of them (world/strife.ts: from play, 19 December
   * 2026, the watch knew where the wanderer was without seeing them), and when.
   */
  seen?: { x: number; y: number; z: number | null; t: number };
  /** Whom the watch came for, when one who set on them has drawn them off (game/combat/threats.ts). */
  first?: string;
  /** One of the wanderer's company (game/party/party-fight.ts): goes on at a foe who has not turned on them; holds their ground. */
  press?: boolean;
  still?: boolean;
  /** When they last called out where the wanderer is, to the others after them. */
  calledAt?: number;
}

/** What the wanderer can do with a person at their mercy (game/law/justice.ts). */
export type Mercy = 'spare' | 'rob' | 'bind' | 'tend' | 'kill' | 'hand' | 'sip' | 'drink' | 'drain';

/** How a person stands now, out of the ordinary run of their day. */
export type Plight = 'yielded' | 'down' | 'bound' | 'fleeing';

const WATCH = /soldier|guard|man-at-arms|woman-at-arms|sergeant|captain|turnkey|warden|bailiff|beadle|watchman|watchwoman/;
const LEADS = /sergeant|captain|warden/;
const HARD = /smith|mason|labourer|porter|stevedore|woodcutter|miner|butcher|carter|dock|ploughman|ploughwoman|drover|sawyer|quarry/;
const HUNTS = /hunter|trapper|forester/;

/** A person's skills at fighting, by their trade and age (0 to 100). */
export function folkSkills(r: Resident): { weapon: number; unarmed: number; dodge: number; archery: number } {
  const k = soundSkills(r), w = r.weary ?? ((r.sick?.stage ?? 0) >= 2 ? 0.8 : 1);
  // (The less for sickness, or hunger: game/party/party-keep.ts.)
  return w === 1 ? k : { weapon: Math.round(k.weapon * w), unarmed: Math.round(k.unarmed * w), dodge: Math.round(k.dodge * w), archery: Math.round(k.archery * w) };
}
function soundSkills(r: Resident): { weapon: number; unarmed: number; dodge: number; archery: number } {
  const t = r.p.trade.toLowerCase(), age = r.p.age;
  // A gladiator (D4): as good as their record says.
  if (r.p.skill !== undefined) return { weapon: r.p.skill, unarmed: Math.round(r.p.skill * 0.7), dodge: Math.round(r.p.skill * 0.75), archery: /archer/.test(t) ? r.p.skill : 10 };
  const young = age < 12 ? 0.25 : age < 16 ? 0.6 : age > 60 ? 0.6 : 1;
  const bandit = r.p.template === 'bandit';
  const base = bandit ? (LEADS.test(t) || /chief|leader/.test(t) ? 50 : 40) : LEADS.test(t) ? 55 : WATCH.test(t) ? 45 : HUNTS.test(t) ? 25 : HARD.test(t) ? 20 : 10;
  // Under a curse that weakens (game/magic/cursing.ts): the worse at everything.
  const cursed = r.cursed === 'ill-luck' || r.cursed === 'wasting' || r.cursed === 'sleepless' ? 0.8 : 1;
  if (cursed < 1) {
    const s = soundSkills({ ...r, cursed: undefined });
    return { weapon: Math.round(s.weapon * cursed), unarmed: Math.round(s.unarmed * cursed), dodge: Math.round(s.dodge * cursed), archery: Math.round(s.archery * cursed) };
  }
  return {
    weapon: Math.round(base * young),
    unarmed: Math.round((bandit || WATCH.test(t) ? 35 : HARD.test(t) ? 30 : 15) * young),
    dodge: Math.round((bandit || WATCH.test(t) ? 30 : 15) * young),
    archery: Math.round((HUNTS.test(t) ? 45 : bandit ? 30 : 5) * young),
  };
}

/** A person's courage: the share of their strength they fight on to (0.2 brave, 0.8 quick to give up). */
export function courage(r: Resident): number {
  const t = r.p.trade.toLowerCase(), tr = r.p.traits;
  let c = r.p.template === 'bandit' ? 0.35 : WATCH.test(t) ? 0.3 : /gladiator/.test(t) ? 0.35 : /keeper of the labyrinth/.test(t) ? 0.3 : /sellsword|for hire/.test(t) ? 0.4 : HARD.test(t) ? 0.5 : 0.6;
  // One fighting to the death does not give up (D4).
  if (r.fight?.intent === 'bout' && r.p.toDeath) c = 0.02;
  if (r.p.age < 14) c = 0.85;
  if (tr.includes('Brave')) c -= 0.15;
  if (tr.includes('Craven')) c += 0.2;
  if (tr.includes('Wrathful')) c -= 0.05;
  return Math.max(r.p.toDeath ? 0.02 : 0.1, Math.min(0.9, c));
}

/** How far a ward on the mind steadies one against fear (docs/design/magic.md: Stout Heart): what their courage's share is multiplied by. */
export const steadied = (r: Resident, now: number): number => (r.actor.get(Magic)?.has('mindward', now) ? 0.5 : 1);

/** Whether a person is of the watch (or a garrison): they keep the peace and make arrests. */
export const isWatch = (r: Resident) => (WATCH.test(r.p.trade.toLowerCase()) && !/retired|former|old soldier/.test(r.p.trade.toLowerCase())) || r.p.template === 'guard';

/** A person's body (made when first needed): a person's plan, by their sex, as heavy as they are. */
export function healthOf(r: Resident, now: number): Health {
  let h = r.actor.get(Health);
  if (!h) {
    h = r.actor.add(new Health(Health.fresh(r.actor.get(Body)?.d.weightKg ?? 70)));
    h.setNow(now);
  }
  if (!h.rng) h.rng = mulberry32(hashString(`${r.p.id}#body`));
  return h;
}

/**
 * What a person is called in the telling: by name once they have given it (from play, 27 November
 * 2026: names are told, not known at sight), else by what they seem (the guard, an old woman).
 */
/**
 * The beast a person's body is now, if any (a were on the full moon's night, one changed by a spell):
 * the session tells it (game/magic/shapes.ts, `personForm`). In that shape they fight with the beast's
 * claws and teeth, and are called by the beast's name (Stage L1: lycanthropy).
 */
let formOfPerson: ((id: string) => Species | undefined) | null = null;
export function setFolkForm(fn: ((id: string) => Species | undefined) | null): void {
  formOfPerson = fn;
}
export const folkForm = (r: Resident): Species | undefined => formOfPerson?.(r.p.id);
/**
 * Whether a person is a higher vampire (Stage V2: game/magic/vampfolk.ts tells it): quicker and
 * deadlier than they look, and their fangs pass the Red Thirst.
 */
let fangsOf: ((id: string) => boolean) | null = null;
export function setFolkFangs(fn: ((id: string) => boolean) | null): void {
  fangsOf = fn;
}
export const FANGS: NaturalBlow = { name: 'fangs', verb: 'bares long fangs and bites your {part}', kind: 'bite', sev: 7, seconds: 1.3, deep: 0.35, goes: ['arms', 'hands', 'head', 'torso'] };

export function callName(r: Resident, opinions: Opinions): string {
  if (folkForm(r)) return seemName(r);
  if (opinions.has(r.p.id, 'name')) return r.p.given;
  return seemName(r);
}

/** What a person seems, by sight, with "the": the robber, the guard, the girl, the old man, the woman. */
export function seemName(r: Resident): string {
  const form = folkForm(r);
  if (form) return `the ${form.name}`;
  // (In a battle: game/war/battles.ts.)
  if (r.p.homeId.startsWith('war:')) return ({ 'war:mate': 'the man beside you', 'war:sent': 'one of those sent for you', 'war:betrayed': 'one of your own' } as Record<string, string>)[r.p.homeId] ?? 'a spearman';
  if (r.p.template === 'bandit') return r.p.trade === 'pirate' ? 'the pirate' : 'the robber';
  if (r.p.keeperOf) return 'the keeper';
  if (isWatch(r)) return /soldier|man-at-arms|woman-at-arms/.test(r.p.trade) ? 'the soldier' : 'the guard';
  if (r.p.age < 13) return r.p.female ? 'the girl' : 'the boy';
  const age = r.p.age >= 60 ? 'old ' : r.p.age < 20 ? 'young ' : '';
  return `the ${age}${r.p.female ? 'woman' : 'man'}`;
}

/** The words for a weapon's blow at a part of the wanderer ("cuts your {part} with a sword"). */
function verbOf(kind: 'cut' | 'stab' | 'bruise', weapon: string | null): string {
  if (!weapon) return kind === 'bruise' ? 'punches your {part}' : 'strikes your {part}';
  const a = /^[aeiou]/.test(weapon) ? 'an' : 'a';
  if (kind === 'cut') return `cuts your {part} with ${a} ${weapon}`;
  if (kind === 'stab') return `stabs your {part} with ${a} ${weapon}`;
  // A blunt blow with a blade or a polearm: the flat of it, or the shaft.
  if (/sword|knife|dagger|machete|axe|hatchet|sickle/.test(weapon)) return `strikes your {part} with the flat of ${a} ${weapon}`;
  if (/spear|pike|halberd|glaive|polearm/.test(weapon)) return `strikes your {part} with the shaft of ${a} ${weapon}`;
  return `clubs your {part} with ${a} ${weapon}`;
}

/**
 * A person's fighting as the blow sees it (a BeastFight in form): their skill, dodging, the blows
 * of what they hold (or fists and feet), and their courage. In a brawl, or holding for the law,
 * they keep to blunt blows (fists, a staff's or a spear's shaft, the flat of a blade).
 */
export function folkFight(r: Resident, intent: Intent): BeastFight {
  const s = folkSkills(r), inv = r.actor.get(Inventory);
  // In a beast's shape: the beast's claws and teeth, its hide, and the better of its skill and theirs.
  const form = folkForm(r);
  if (form) {
    const bf = fightOf(form);
    return { ...bf, attack: Math.max(bf.attack, s.unarmed), dodge: Math.max(bf.dodge, s.dodge) };
  }
  const arms = inv ? armsOf(inv) : null;
  const kg = r.actor.get(Body)?.d.weightKg ?? 70;
  const blows: NaturalBlow[] = [];
  const blunt = intent === 'brawl' || intent === 'arrest';
  if (arms?.weapon && intent !== 'brawl') {
    const w = itemName({ ...arms.weapon, qty: 1 });
    for (const b of arms.blows) {
      if (b.id === 'punch' || b.id === 'kick') continue;
      if (blunt && b.kind !== 'bruise') continue;
      const kind = b.kind === 'cut' ? 'cut' : b.kind === 'stab' ? 'stab' : 'bruise';
      blows.push({ name: w, verb: verbOf(kind, w), kind: b.kind, sev: b.sev, seconds: b.seconds, deep: b.deep, reach: b.reach, goes: ['head', 'torso', 'arms', 'legs', 'waist'] });
    }
    // Holding for the law with a blade: the flat of it.
    if (blunt && !blows.length) blows.push({ name: w, verb: verbOf('bruise', w), kind: 'bruise', sev: 3, seconds: arms.blows[0]?.seconds ?? 1.5, deep: 0.2, goes: ['head', 'torso', 'arms', 'legs', 'waist'] });
  }
  if (!blows.length) {
    blows.push({ name: 'fist', verb: 'punches your {part}', kind: 'bruise', sev: 1.5 * Math.sqrt(kg / 70), seconds: 1, deep: 0.1, goes: ['head', 'face', 'torso', 'arms'] });
    blows.push({ name: 'foot', verb: 'kicks your {part}', kind: 'bruise', sev: 2.5 * Math.sqrt(kg / 70), seconds: 1.4, deep: 0.2, goes: ['legs', 'torso', 'waist'] });
  }
  const skill = blows[0]?.name === 'fist' ? s.unarmed : s.weapon;
  const dodge = Math.max(s.dodge, arms?.parry ? Math.round(s.weapon * 0.5 + arms.parry * 10) : 0);
  // A higher vampire (Stage V2): its fangs, and the quickness of the dead; it does not break.
  if (fangsOf?.(r.p.id) && !blunt) return { kg, attack: Math.max(skill, s.unarmed) + HIGHER_ATTACK, dodge: dodge + HIGHER_DODGE, hide: 0, blows: [...blows, FANGS], breaks: 0, fights: 'back' };
  return { kg, attack: skill, dodge, hide: 0, blows, breaks: courage(r), fights: 'back' };
}

/** A person as the wanderer's blow sees them. */
export function folkTarget(r: Resident, intent: Intent, opinions: Opinions, now: number, asleep: boolean, unaware: boolean): Target {
  const inv = r.actor.get(Inventory);
  return {
    name: callName(r, opinions), health: healthOf(r, now), fight: folkFight(r, intent), size: r.p.age < 12 ? 'small' : 'medium', asleep, unaware,
    armour: (region) => armourOn(inv, region),
    ...(folkForm(r)?.monster ? { weak: folkForm(r)!.monster!.weak } : {}),
    it: r.p.female ? 'she' : 'he', its: r.p.female ? 'her' : 'his',
    ...(r.fight ? { stance: r.fight.stance } : {}),
  };
}

/**
 * A person in a fight readies a weapon if they mean to use one (not in a brawl): drawn from the
 * belt (a guard's sword, anyone's knife when it comes to killing). Returns the seconds it took.
 */
export function folkReady(r: Resident, intent: Intent): number {
  if (intent === 'brawl' || intent === 'arrest' && !isWatch(r)) return 0;
  const inv = r.actor.get(Inventory);
  if (!inv) return 0;
  // A townsman draws his knife only to save his life; the watch and robbers draw at once.
  if (intent === 'defend' && !isWatch(r) && r.p.template !== 'bandit') return 0;
  const done = readyWeapon(inv);
  return done ? done.seconds : 0;
}

/** What a person carries that can be taken: their coin, and what is not worn (a purse's contents counted in), and what they wear of worth. */
export function plunder(r: Resident): { copper: number; items: Item[] } {
  const inv = r.actor.get(Inventory);
  if (!inv) return { copper: 0, items: [] };
  const items = inv.d.items.filter((i) => i.loc?.at !== 'worn' || defOf(i).wear?.jewel || defOf(i).wear?.armour);
  return { copper: inv.d.copper, items };
}

/** A person's name in full, for the record (the law, a corpse). */
export function fullName(r: Resident): string {
  return r.actor.get(Identity)?.d.full ?? r.p.name;
}
