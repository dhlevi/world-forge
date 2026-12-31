/**
 * Beasts as fighters (docs/design/combat.md, stage 2): each species' weight, body plan, natural
 * weapons, skill at attacking and dodging, hide, courage, and when it will set on a person
 * unprovoked. The rules of the fight are game/combat.ts's; when beasts decide to fight is
 * world/fauna.ts's. Species not listed take a default by their size.
 *
 * Realistic, as decided (combat.md, Decisions): most beasts avoid people. Wolf packs hunt a lone
 * wanderer when hungry (winter, or by night); bears attack when surprised close, or a mother with
 * young; the great cats stalk the lone and the weak; boar, bulls, aurochs and bison charge when
 * pressed; crocodiles take what comes to the water; vipers strike when trodden near; prey fights
 * only when cornered or hurt.
 *
 * Proposed numbers, to tune in play.
 */
import type { AnimalSize, BodyPlan, Species } from '@worldforge/core/local/fauna';
import type { PlanId } from '../actors/components/index';
import type { WoundKind } from '../actors/health';

/** A natural weapon: how it wounds, how badly (severity points), how long a blow takes, how deep it goes. */
export interface NaturalBlow {
  name: string;
  /** What it does, after the beast's name: "bites your {part}", "rakes your {part} with its claws". */
  verb: string;
  kind: WoundKind;
  sev: number;
  seconds: number;
  deep: number;
  /** Venom given with it (the condition's share, 0 to 1). */
  venom?: number;
  /** How far it reaches (tiles; 1 if not given): a person's spear reaches two. */
  reach?: number;
  /** Where on a person it goes for (clothing regions); any if none. */
  goes?: ('head' | 'face' | 'torso' | 'arms' | 'hands' | 'waist' | 'legs' | 'feet')[];
}

/** When a beast sets on a person unprovoked (world/fauna.ts weighs each). */
export type Attacks =
  /** A hungry pack, by night or in winter, on one alone. */
  | 'pack'
  /** Surprised close (within 3 tiles before it knew), or with young. */
  | 'surprised'
  /** Stalks the lone and the weak (hurt, slow, asleep), by dusk and dark. */
  | 'stalks'
  /** Takes what comes to the water's edge or into it. */
  | 'water'
  /** Strikes when trodden near. */
  | 'trodden'
  /** Charges when pressed (approached within its flight distance). */
  | 'pressed'
  /** A monster: sets on whoever it notices, as near as it can see them (docs/design/monsters.md). */
  | 'sight';

export interface BeastFight {
  kg: number;
  /** Attacking and dodging, as skill levels (0 to 100). */
  attack: number;
  dodge: number;
  /** Hide: protection against cuts and bites (points; half against bashing, a quarter against thrusts). */
  hide: number;
  blows: NaturalBlow[];
  /** Courage: the share of its strength it fights on to (0.2 brave, 0.7 quick to break). */
  breaks: number;
  /** When hurt or cornered: fights back (at bay, or on the attack), or only flees. */
  fights: 'back' | 'cornered' | 'never';
  attacks?: Attacks[];
  /** How near one must come before it sets on them by `sight` (tiles; 14 if not given): one that lies in wait. */
  near?: number;
}

const B = (name: string, verb: string, kind: WoundKind, sev: number, seconds: number, deep: number, o: Partial<NaturalBlow> = {}): NaturalBlow => ({ name, verb, kind, sev, seconds, deep, ...o });
const LEGS: NaturalBlow['goes'] = ['legs', 'feet', 'hands', 'arms'];
const THROAT: NaturalBlow['goes'] = ['arms', 'legs', 'hands', 'head', 'torso'];

export const BEASTS: Record<string, BeastFight> = {
  hare: { kg: 4, attack: 10, dodge: 60, hide: 0, blows: [B('teeth', 'nips your {part}', 'bite', 0.6, 1, 0, { goes: ['hands'] })], breaks: 0.9, fights: 'never' },
  rabbit: { kg: 2, attack: 8, dodge: 60, hide: 0, blows: [B('teeth', 'nips your {part}', 'bite', 0.5, 1, 0, { goes: ['hands'] })], breaks: 0.9, fights: 'never' },
  squirrel: { kg: 0.4, attack: 15, dodge: 65, hide: 0, blows: [B('teeth', 'bites your {part}', 'bite', 0.6, 0.8, 0, { goes: ['hands'] })], breaks: 0.9, fights: 'cornered' },
  fox: { kg: 7, attack: 30, dodge: 50, hide: 0, blows: [B('teeth', 'bites your {part}', 'bite', 3, 1, 0.1, { goes: LEGS })], breaks: 0.6, fights: 'cornered' },
  badger: { kg: 12, attack: 35, dodge: 25, hide: 1, blows: [B('teeth', 'bites your {part}', 'bite', 4, 1.1, 0.15, { goes: LEGS }), B('claws', 'rakes your {part} with its claws', 'cut', 3, 1.1, 0, { goes: LEGS })], breaks: 0.3, fights: 'cornered' },
  roe_deer: { kg: 25, attack: 20, dodge: 50, hide: 0, blows: [B('hooves', 'kicks your {part}', 'bruise', 4, 1.3, 0.2), B('antlers', 'butts your {part} with its antlers', 'stab', 3, 1.5, 0.3)], breaks: 0.7, fights: 'cornered' },
  red_deer: { kg: 120, attack: 30, dodge: 40, hide: 1, blows: [B('antlers', 'drives its antlers into your {part}', 'stab', 8, 1.6, 0.5, { goes: ['torso', 'legs', 'arms'] }), B('hooves', 'strikes your {part} with its hooves', 'bruise', 6, 1.3, 0.3)], breaks: 0.6, fights: 'cornered' },
  elk: { kg: 450, attack: 35, dodge: 25, hide: 2, blows: [B('hooves', 'strikes your {part} with a forefoot', 'bruise', 11, 1.4, 0.5), B('antlers', 'swings its antlers into your {part}', 'stab', 9, 1.8, 0.4)], breaks: 0.5, fights: 'cornered', attacks: ['pressed'] },
  wild_horse: { kg: 350, attack: 30, dodge: 30, hide: 1, blows: [B('hooves', 'lashes out and catches your {part} with its hooves', 'bruise', 10, 1.4, 0.5), B('teeth', 'bites your {part}', 'bite', 4, 1.1, 0.1, { goes: ['arms', 'torso'] })], breaks: 0.6, fights: 'cornered' },
  bison: { kg: 700, attack: 35, dodge: 15, hide: 3, blows: [B('horns', 'hooks your {part} with its horns', 'stab', 12, 1.8, 0.6, { goes: ['legs', 'torso', 'waist'] }), B('weight', 'tramples your {part}', 'crush', 12, 2, 0.6)], breaks: 0.45, fights: 'back', attacks: ['pressed'] },
  aurochs: { kg: 800, attack: 40, dodge: 15, hide: 3, blows: [B('horns', 'gores your {part}', 'stab', 14, 1.8, 0.7, { goes: ['legs', 'torso', 'waist'] }), B('weight', 'tramples your {part}', 'crush', 13, 2, 0.6)], breaks: 0.35, fights: 'back', attacks: ['pressed'] },
  camel: { kg: 500, attack: 25, dodge: 20, hide: 1, blows: [B('teeth', 'bites your {part}', 'bite', 6, 1.4, 0.2, { goes: ['arms', 'head'] }), B('feet', 'kicks your {part}', 'bruise', 9, 1.5, 0.4)], breaks: 0.6, fights: 'cornered' },
  mountain_goat: { kg: 80, attack: 30, dodge: 45, hide: 1, blows: [B('horns', 'butts your {part}', 'stab', 5, 1.4, 0.3)], breaks: 0.6, fights: 'cornered' },
  // (From play, 4 December 2026: a boar no longer comes for one passing by, only for one who comes
  // close, and its tusks slash less deep; it is still a hard fight once one is in it.)
  boar: { kg: 100, attack: 40, dodge: 25, hide: 3, blows: [B('tusks', 'slashes your {part} with its tusks', 'cut', 6, 1.3, 0.3, { goes: ['legs', 'waist', 'feet'] })], breaks: 0.3, fights: 'back', attacks: ['pressed'] },
  beaver: { kg: 20, attack: 25, dodge: 20, hide: 1, blows: [B('teeth', 'bites your {part}', 'bite', 5, 1.3, 0.2, { goes: LEGS })], breaks: 0.6, fights: 'cornered' },
  wolverine: { kg: 15, attack: 45, dodge: 35, hide: 1, blows: [B('teeth', 'bites your {part}', 'bite', 5, 1, 0.2, { goes: LEGS }), B('claws', 'claws your {part}', 'cut', 4, 1, 0)], breaks: 0.2, fights: 'back' },
  wolf: { kg: 40, attack: 45, dodge: 40, hide: 1, blows: [B('teeth', 'bites your {part}', 'bite', 7, 1.2, 0.25, { goes: THROAT })], breaks: 0.5, fights: 'back', attacks: ['pack'] },
  lynx: { kg: 22, attack: 40, dodge: 45, hide: 0, blows: [B('claws', 'rakes your {part} with its claws', 'cut', 4, 0.9, 0), B('teeth', 'bites your {part}', 'bite', 4.5, 1.1, 0.2)], breaks: 0.55, fights: 'cornered' },
  mountain_lion: { kg: 65, attack: 50, dodge: 40, hide: 1, blows: [B('claws', 'rakes your {part} with its claws', 'cut', 7, 1, 0.1), B('teeth', 'bites your {part}', 'bite', 9, 1.3, 0.4, { goes: ['head', 'torso', 'arms'] })], breaks: 0.45, fights: 'back', attacks: ['stalks'] },
  brown_bear: { kg: 300, attack: 50, dodge: 20, hide: 3, blows: [B('claws', 'swipes your {part} with its claws', 'cut', 12, 1.3, 0.3), B('jaws', 'bites your {part}', 'bite', 13, 1.5, 0.5, { goes: ['head', 'arms', 'torso', 'legs'] })], breaks: 0.35, fights: 'back', attacks: ['surprised'] },
  lion: { kg: 190, attack: 55, dodge: 35, hide: 2, blows: [B('claws', 'rakes your {part} with its claws', 'cut', 10, 1.1, 0.2), B('jaws', 'bites your {part}', 'bite', 13, 1.4, 0.5, { goes: ['head', 'torso', 'arms'] })], breaks: 0.4, fights: 'back', attacks: ['stalks', 'pack'] },
  tiger: { kg: 220, attack: 60, dodge: 35, hide: 2, blows: [B('claws', 'rakes your {part} with its claws', 'cut', 11, 1.1, 0.2), B('jaws', 'bites your {part}', 'bite', 14, 1.4, 0.55, { goes: ['head', 'torso', 'arms'] })], breaks: 0.35, fights: 'back', attacks: ['stalks'] },
  hyena: { kg: 60, attack: 45, dodge: 35, hide: 1, blows: [B('jaws', 'bites your {part}', 'bite', 8, 1.2, 0.4, { goes: LEGS })], breaks: 0.55, fights: 'back', attacks: ['pack'] },
  elephant: { kg: 4000, attack: 40, dodge: 5, hide: 5, blows: [B('tusks', 'drives its tusks into your {part}', 'stab', 18, 2.2, 0.8), B('weight', 'tramples your {part}', 'crush', 20, 2.5, 0.8)], breaks: 0.4, fights: 'back', attacks: ['pressed'] },
  crocodile: { kg: 400, attack: 55, dodge: 15, hide: 5, blows: [B('jaws', 'seizes your {part} in its jaws', 'bite', 15, 1.6, 0.6, { goes: ['legs', 'arms', 'feet'] })], breaks: 0.3, fights: 'back', attacks: ['water'] },
  viper: { kg: 0.3, attack: 55, dodge: 50, hide: 0, blows: [B('fangs', 'strikes at your {part}', 'bite', 1, 0.6, 0, { venom: 0.45, goes: ['feet', 'legs', 'hands'] })], breaks: 0.6, fights: 'back', attacks: ['trodden'] },
  seal: { kg: 100, attack: 25, dodge: 20, hide: 1, blows: [B('teeth', 'bites your {part}', 'bite', 6, 1.3, 0.2, { goes: LEGS })], breaks: 0.6, fights: 'cornered' },
  arctic_hare: { kg: 5, attack: 10, dodge: 60, hide: 0, blows: [B('teeth', 'nips your {part}', 'bite', 0.6, 1, 0, { goes: ['hands'] })], breaks: 0.9, fights: 'never' },
  arctic_fox: { kg: 5, attack: 30, dodge: 50, hide: 0, blows: [B('teeth', 'bites your {part}', 'bite', 2.5, 1, 0.1, { goes: LEGS })], breaks: 0.6, fights: 'cornered' },
  reindeer: { kg: 130, attack: 30, dodge: 35, hide: 1, blows: [B('antlers', 'drives its antlers into your {part}', 'stab', 8, 1.6, 0.4, { goes: ['torso', 'legs', 'arms'] }), B('hooves', 'strikes your {part} with its hooves', 'bruise', 6, 1.3, 0.3)], breaks: 0.6, fights: 'cornered' },
  ice_bear: { kg: 450, attack: 58, dodge: 20, hide: 4, blows: [B('claws', 'swipes your {part} with a great white paw', 'cut', 14, 1.3, 0.35), B('jaws', 'bites your {part}', 'bite', 16, 1.5, 0.6, { goes: ['head', 'arms', 'torso', 'legs'] })], breaks: 0.3, fights: 'back', attacks: ['stalks', 'surprised'] },
  grizzly_bear: { kg: 360, attack: 55, dodge: 20, hide: 4, blows: [B('claws', 'swipes your {part} with its claws', 'cut', 14, 1.3, 0.35), B('jaws', 'bites your {part}', 'bite', 14, 1.5, 0.5, { goes: ['head', 'arms', 'torso', 'legs'] })], breaks: 0.25, fights: 'back', attacks: ['surprised', 'pressed'] },
  bobcat: { kg: 12, attack: 40, dodge: 48, hide: 0, blows: [B('claws', 'rakes your {part} with its claws', 'cut', 3.5, 0.9, 0), B('teeth', 'bites your {part}', 'bite', 4, 1.1, 0.2)], breaks: 0.55, fights: 'cornered' },
  fennec_fox: { kg: 1.5, attack: 20, dodge: 60, hide: 0, blows: [B('teeth', 'nips your {part}', 'bite', 1.2, 0.9, 0, { goes: ['hands', 'feet'] })], breaks: 0.8, fights: 'cornered' },
  python: { kg: 40, attack: 45, dodge: 25, hide: 1, blows: [B('coils', 'throws a coil about your {part} and tightens it', 'crush', 7, 1.8, 0.4, { goes: ['torso', 'arms', 'legs'] }), B('teeth', 'bites your {part} and hangs on', 'bite', 4, 1.2, 0.2)], breaks: 0.5, fights: 'back', attacks: ['trodden'] },
  great_serpent: { kg: 250, attack: 55, dodge: 15, hide: 3, blows: [B('coils', 'wraps your {part} in its coils and squeezes', 'crush', 15, 2, 0.7, { goes: ['torso', 'arms', 'legs'] }), B('jaws', 'strikes, and its jaws close on your {part}', 'bite', 9, 1.4, 0.3)], breaks: 0.3, fights: 'back', attacks: ['water', 'stalks', 'trodden'] },
  hippopotamus: { kg: 2000, attack: 50, dodge: 5, hide: 5, blows: [B('jaws', 'closes its tusked jaws on your {part}', 'crush', 20, 2, 0.8, { goes: ['torso', 'legs', 'arms'] }), B('weight', 'tramples your {part}', 'crush', 16, 2.2, 0.7)], breaks: 0.3, fights: 'back', attacks: ['water', 'pressed'] },
  monkey: { kg: 5, attack: 25, dodge: 60, hide: 0, blows: [B('teeth', 'nips your {part}', 'bite', 1.5, 0.8, 0.1, { goes: ['hands', 'arms', 'face'] })], breaks: 0.8, fights: 'cornered' },
  baboon: { kg: 28, attack: 45, dodge: 40, hide: 0, blows: [B('fangs', 'slashes your {part} with its long fangs', 'bite', 7, 1.1, 0.3, { goes: THROAT })], breaks: 0.5, fights: 'back', attacks: ['pressed'] },
  gorilla: { kg: 170, attack: 48, dodge: 25, hide: 2, blows: [B('arms', 'strikes your {part} with an open hand', 'bruise', 13, 1.4, 0.5), B('teeth', 'bites your {part}', 'bite', 9, 1.4, 0.4, { goes: ['arms', 'torso', 'head'] })], breaks: 0.4, fights: 'back', attacks: ['pressed'] },
  heron: { kg: 2, attack: 35, dodge: 45, hide: 0, blows: [B('beak', 'stabs at your {part} with its beak', 'stab', 2.5, 0.8, 0.2, { goes: ['face', 'hands', 'arms'] })], breaks: 0.6, fights: 'cornered' },
  owl: { kg: 1.2, attack: 35, dodge: 45, hide: 0, blows: [B('talons', 'strikes your {part} with its talons', 'cut', 2, 0.8, 0.1, { goes: ['head', 'face', 'hands'] })], breaks: 0.6, fights: 'cornered' },
  hawk: { kg: 1, attack: 35, dodge: 50, hide: 0, blows: [B('talons', 'strikes your {part} with its talons', 'cut', 2, 0.8, 0.1, { goes: ['head', 'face', 'hands'] })], breaks: 0.6, fights: 'cornered' },
  cattle: { kg: 600, attack: 30, dodge: 15, hide: 2, blows: [B('horns', 'butts your {part} with its horns', 'stab', 9, 1.8, 0.4), B('hooves', 'kicks your {part}', 'bruise', 8, 1.5, 0.4)], breaks: 0.6, fights: 'cornered' },
  sheep: { kg: 60, attack: 20, dodge: 20, hide: 1, blows: [B('head', 'butts your {part}', 'bruise', 4, 1.5, 0.2)], breaks: 0.7, fights: 'cornered' },
  goat: { kg: 50, attack: 25, dodge: 30, hide: 1, blows: [B('horns', 'butts your {part}', 'bruise', 4, 1.4, 0.2)], breaks: 0.6, fights: 'cornered' },
  pig: { kg: 120, attack: 30, dodge: 15, hide: 2, blows: [B('teeth', 'bites your {part}', 'bite', 6, 1.4, 0.2, { goes: LEGS })], breaks: 0.6, fights: 'cornered' },
  hen: { kg: 2, attack: 15, dodge: 30, hide: 0, blows: [B('beak', 'pecks your {part}', 'stab', 0.4, 0.8, 0, { goes: ['hands', 'legs', 'feet'] })], breaks: 0.8, fights: 'never' },
  goose: { kg: 5, attack: 30, dodge: 30, hide: 0, blows: [B('beak', 'pecks hard at your {part}', 'bruise', 1.5, 0.9, 0, { goes: ['legs', 'hands', 'feet'] }), B('wings', 'beats at your {part} with its wings', 'bruise', 1.5, 1, 0)], breaks: 0.5, fights: 'back', attacks: ['pressed'] },
  horse: { kg: 450, attack: 25, dodge: 25, hide: 1, blows: [B('hooves', 'kicks your {part}', 'bruise', 10, 1.4, 0.5), B('teeth', 'bites your {part}', 'bite', 4, 1.1, 0.1, { goes: ['arms', 'torso'] })], breaks: 0.6, fights: 'cornered' },
  donkey: { kg: 200, attack: 25, dodge: 20, hide: 1, blows: [B('hooves', 'kicks your {part}', 'bruise', 8, 1.4, 0.4), B('teeth', 'bites your {part}', 'bite', 4, 1.1, 0.1)], breaks: 0.6, fights: 'cornered' },
  dog: { kg: 30, attack: 40, dodge: 40, hide: 0, blows: [B('teeth', 'bites your {part}', 'bite', 5, 1.1, 0.2, { goes: ['arms', 'hands', 'legs'] })], breaks: 0.5, fights: 'back' },
  cat: { kg: 4, attack: 35, dodge: 55, hide: 0, blows: [B('claws', 'scratches your {part}', 'cut', 1, 0.8, 0, { goes: ['hands', 'arms'] }), B('teeth', 'bites your {part}', 'bite', 1.2, 0.9, 0, { goes: ['hands'] })], breaks: 0.6, fights: 'cornered' },
  // ---- Monsters (docs/design/monsters.md): bold, hard to break, and set on what they see ----
  // The katakan (Stage V1): quick, strong, its bite passes the Red Thirst (game/magic/vampirism.ts).
  katakan: { kg: 70, attack: 55, dodge: 40, hide: 1, blows: [B('claws', 'rakes your {part} with its claws', 'cut', 8, 1.2, 0.2), B('fangs', 'sinks its fangs into your {part}', 'bite', 8, 1.4, 0.35, { goes: THROAT })], breaks: 0, fights: 'back', attacks: ['sight'] },
  ghoul: { kg: 50, attack: 38, dodge: 30, hide: 1, blows: [B('claws', 'rakes your {part} with its claws', 'cut', 6, 1.1, 0.15, { venom: 0.1 }), B('teeth', 'bites your {part}', 'bite', 6, 1.3, 0.3, { goes: ['arms', 'legs', 'torso'] })], breaks: 0.3, fights: 'back', attacks: ['sight'] },
  werewolf: { kg: 90, attack: 60, dodge: 40, hide: 2, blows: [B('claws', 'tears at your {part} with its claws', 'cut', 10, 1.0, 0.25), B('jaws', 'bites your {part}', 'bite', 12, 1.3, 0.5, { goes: THROAT })], breaks: 0.1, fights: 'back', attacks: ['sight'] },
  // Golems (Stage M10): they never break.
  stone_golem: { kg: 900, attack: 42, dodge: 4, hide: 9, blows: [B('fists', 'smashes your {part} with a stone fist', 'crush', 15, 2.2, 0.5)], breaks: 0, fights: 'back', attacks: ['sight'] },
  clay_golem: { kg: 160, attack: 36, dodge: 8, hide: 4, blows: [B('fists', 'clubs your {part} with a fist of clay', 'bruise', 9, 1.6, 0.2)], breaks: 0, fights: 'back', attacks: ['sight'] },
  wood_golem: { kg: 120, attack: 40, dodge: 14, hide: 5, blows: [B('branches', 'lashes your {part} with its branches', 'bruise', 8, 1.2, 0.1), B('splinters', 'drives splinters into your {part}', 'stab', 5, 1.4, 0.2)], breaks: 0, fights: 'back', attacks: ['sight'] },
  // The elementals (docs/design/magic.md, Stage M15; rules/elementals.ts): called by a mage, none in the wild.
  fire_elemental: { kg: 40, attack: 40, dodge: 30, hide: 0, blows: [B('flames', 'sears your {part} with a lash of flame', 'burn', 9, 1.2, 0)], breaks: 0, fights: 'back', attacks: ['sight'] },
  water_elemental: { kg: 300, attack: 38, dodge: 20, hide: 3, blows: [B('breakers', 'crashes over your {part} like a breaker', 'bruise', 10, 1.6, 0.1)], breaks: 0, fights: 'back', attacks: ['sight'] },
  air_elemental: { kg: 20, attack: 44, dodge: 60, hide: 0, blows: [B('gusts', 'flays your {part} with whirling grit', 'cut', 6, 0.8, 0)], breaks: 0, fights: 'back', attacks: ['sight'] },
  earth_elemental: { kg: 700, attack: 40, dodge: 5, hide: 8, blows: [B('fists', 'crushes your {part} with a fist of stone', 'crush', 13, 2, 0.4)], breaks: 0, fights: 'back', attacks: ['sight'] },
  troll: { kg: 450, attack: 45, dodge: 10, hide: 4, blows: [B('fists', 'smashes your {part} with a great fist', 'crush', 16, 2.0, 0.6), B('claws', 'rakes your {part}', 'cut', 10, 1.6, 0.3)], breaks: 0.1, fights: 'back', attacks: ['sight'] },
  giant_spider: { kg: 120, attack: 50, dodge: 35, hide: 3, blows: [B('fangs', 'sinks its fangs into your {part}', 'bite', 7, 1.2, 0.4, { venom: 0.5 }), B('legs', 'strikes your {part} with a bristling leg', 'bruise', 4, 0.9, 0.1)], breaks: 0.3, fights: 'back', attacks: ['sight'] },
  striga: { kg: 60, attack: 65, dodge: 50, hide: 1, blows: [B('claws', 'slashes your {part} with black claws', 'cut', 11, 0.9, 0.3), B('fangs', 'bites deep into your {part}', 'bite', 12, 1.2, 0.5, { goes: THROAT })], breaks: 0, fights: 'back', attacks: ['sight'] },
  barrow_wight: { kg: 55, attack: 55, dodge: 20, hide: 4, blows: [B('sword', 'cuts your {part} with its old sword', 'cut', 10, 1.6, 0.3), B('touch', 'lays a cold hand on your {part}', 'bruise', 3, 1.2, 0, { venom: 0.3, goes: ['head', 'face', 'arms', 'hands'] })], breaks: 0, fights: 'back', attacks: ['sight'] },
  // N59 (what each does past its blows: game/combat/powers.ts).
  wendigo: { kg: 140, attack: 60, dodge: 35, hide: 2, blows: [B('claws', 'rakes your {part} with claws like icicles', 'cut', 11, 1.0, 0.3), B('teeth', 'tears at your {part} with its lipless teeth', 'bite', 12, 1.3, 0.45, { goes: THROAT }), B('breath', 'breathes the winter over your {part}', 'frostbite', 6, 1.4, 0, { goes: ['face', 'hands', 'arms'] })], breaks: 0, fights: 'back', attacks: ['sight'] },
  banshee: { kg: 30, attack: 45, dodge: 45, hide: 0, blows: [B('nails', 'draws her nails through your {part}', 'frostbite', 6, 1.1, 0, { goes: ['face', 'head', 'arms', 'torso'] })], breaks: 0, fights: 'back', attacks: ['sight'] },
  leshen: { kg: 500, attack: 52, dodge: 12, hide: 5, blows: [B('claws', 'sweeps your {part} with claws of splintered wood', 'cut', 13, 1.6, 0.35), B('roots', 'drives a root up into your {part}', 'stab', 10, 1.8, 0.4, { reach: 2, goes: ['legs', 'feet', 'waist'] })], breaks: 0, fights: 'back', attacks: ['sight'] },
  owlbear: { kg: 350, attack: 54, dodge: 18, hide: 3, blows: [B('hug', 'folds its great arms about your {part} and squeezes', 'crush', 10, 1.6, 0.5, { goes: ['torso', 'waist', 'arms'] }), B('claws', 'swipes your {part} with its claws', 'cut', 12, 1.3, 0.3), B('beak', 'tears at your {part} with its beak', 'bite', 11, 1.4, 0.4, { goes: ['head', 'arms', 'torso'] })], breaks: 0.15, fights: 'back', attacks: ['sight'] },
  griffon: { kg: 280, attack: 56, dodge: 32, hide: 2, blows: [B('stoop', 'stoops on you, talons first, and strikes your {part}', 'cut', 11, 1.8, 0.35, { goes: ['torso', 'arms', 'head'] }), B('beak', 'tears at your {part} with its beak', 'bite', 12, 1.3, 0.4), B('claws', 'rakes your {part} with a lion\'s claws', 'cut', 9, 1.1, 0.2)], breaks: 0.35, fights: 'back', attacks: ['sight'] },
  bog_hag: { kg: 65, attack: 48, dodge: 32, hide: 2, blows: [B('claws', 'rakes your {part} with black claws', 'cut', 8, 1.1, 0.2, { venom: 0.08 }), B('teeth', 'bites your {part} with green teeth', 'bite', 7, 1.3, 0.3, { goes: THROAT })], breaks: 0.15, fights: 'back', attacks: ['sight'] },
  cockatrice: { kg: 5, attack: 46, dodge: 48, hide: 0, blows: [B('beak', 'pecks your {part}', 'stab', 2.5, 0.9, 0.1, { goes: ['hands', 'legs', 'arms', 'feet'] }), B('spurs', 'springs at your {part} with its spurs', 'cut', 3.5, 1.1, 0.1, { goes: ['legs', 'arms', 'hands'] })], breaks: 0.4, fights: 'back', attacks: ['sight'] },
  basilisk: { kg: 500, attack: 48, dodge: 6, hide: 6, blows: [B('jaws', 'closes its jaws on your {part}', 'bite', 13, 1.7, 0.45, { venom: 0.25, goes: ['legs', 'arms', 'feet'] }), B('tail', 'lashes your {part} with its tail', 'crush', 10, 1.8, 0.4)], breaks: 0.15, fights: 'back', attacks: ['sight'] },
  bugbear: { kg: 130, attack: 42, dodge: 22, hide: 1, blows: [B('club', 'brings its spiked club down on your {part}', 'crush', 9, 1.6, 0.35), B('fist', 'cuffs your {part} with a great fist', 'bruise', 6, 1.0, 0.2)], breaks: 0.3, fights: 'back', attacks: ['sight'], near: 3 },
  slime: { kg: 60, attack: 32, dodge: 3, hide: 3, blows: [B('acid', 'slaps over your {part}, and burns', 'burn', 4.5, 1.6, 0.05, { goes: ['legs', 'feet', 'arms', 'hands'] })], breaks: 0, fights: 'back', attacks: ['sight'], near: 5 },
  treant: { kg: 2500, attack: 50, dodge: 0, hide: 9, blows: [B('bough', 'swings a bough into your {part}', 'crush', 17, 2.4, 0.6), B('roots', 'stamps, and a root catches your {part}', 'bruise', 9, 2, 0.3, { goes: ['legs', 'feet'] })], breaks: 0, fights: 'back' },
  giant_rat: { kg: 8, attack: 32, dodge: 35, hide: 0, blows: [B('teeth', 'bites your {part}', 'bite', 3, 0.9, 0.1, { goes: LEGS })], breaks: 0.45, fights: 'back', attacks: ['sight'] },
  sewer_leech: { kg: 2, attack: 45, dodge: 20, hide: 0, blows: [B('mouth', 'fastens on your {part} and drinks', 'bite', 2.5, 1.0, 0.05, { goes: ['legs', 'feet', 'arms', 'hands'] })], breaks: 0.5, fights: 'back', attacks: ['sight'] },
  drowned_dead: { kg: 80, attack: 34, dodge: 10, hide: 2, blows: [B('hands', 'drags at your {part} with cold hands', 'bruise', 7, 1.6, 0.3), B('teeth', 'bites your {part}', 'bite', 6, 1.4, 0.3)], breaks: 0, fights: 'back', attacks: ['sight'] },
  risen_dead: { kg: 35, attack: 35, dodge: 10, hide: 4, blows: [B('hands', 'claws at your {part} with earth-black hands', 'cut', 4, 1.3, 0), B('bite', 'bites your {part}', 'bite', 5, 1.2, 0.1)], breaks: 0, fights: 'back', attacks: ['sight'] },
  // The fey (docs/design/fey.md): all but the centaur sooner gone than fought.
  dryad: { kg: 60, attack: 45, dodge: 30, hide: 3, blows: [B('branch', 'whips a branch across your {part}', 'bruise', 6, 1.4, 0)], breaks: 0.6, fights: 'cornered' },
  nymph_wood: { kg: 50, attack: 30, dodge: 55, hide: 0, blows: [B('nails', 'scratches your {part}', 'cut', 2, 1, 0)], breaks: 0.8, fights: 'cornered' },
  nymph_water: { kg: 50, attack: 35, dodge: 45, hide: 0, blows: [B('cold', 'puts a cold hand to your {part}', 'frostbite', 4, 1.3, 0)], breaks: 0.8, fights: 'cornered' },
  nymph_oasis: { kg: 50, attack: 35, dodge: 45, hide: 0, blows: [B('heat', 'lays a burning hand on your {part}', 'burn', 4, 1.3, 0)], breaks: 0.8, fights: 'cornered' },
  satyr: { kg: 75, attack: 45, dodge: 35, hide: 0, blows: [B('horns', 'butts your {part}', 'bruise', 6, 1.3, 0, { goes: ['torso', 'waist', 'head'] }), B('hoof', 'kicks your {part}', 'bruise', 7, 1.4, 0, { goes: ['legs', 'waist'] })], breaks: 0.5, fights: 'back' },
  centaur: { kg: 450, attack: 62, dodge: 30, hide: 1, blows: [B('hooves', 'strikes your {part} with his hooves', 'bruise', 13, 1.7, 0)], breaks: 0.35, fights: 'back' },
  brownie: { kg: 15, attack: 25, dodge: 50, hide: 0, blows: [B('broom', 'hits your {part} with a broom', 'bruise', 1, 1, 0)], breaks: 0.9, fights: 'cornered' },
  faerie: { kg: 45, attack: 60, dodge: 60, hide: 0, blows: [B('thorn', 'opens your {part} with a thing like a thorn', 'cut', 7, 1.1, 0.35)], breaks: 0.6, fights: 'back' },
  nixie: { kg: 50, attack: 50, dodge: 40, hide: 0, blows: [B('teeth', 'sinks her teeth in your {part}', 'bite', 6, 1.2, 0.2)], breaks: 0.6, fights: 'back' },
  boggart: { kg: 25, attack: 42, dodge: 45, hide: 1, blows: [B('claws', 'rakes your {part}', 'cut', 4, 1, 0.1)], breaks: 0.6, fights: 'back' },
  knocker: { kg: 25, attack: 38, dodge: 20, hide: 4, blows: [B('pick', 'swings his pick at your {part}', 'stab', 6, 1.6, 0.3, { goes: ['legs', 'waist'] })], breaks: 0.6, fights: 'cornered' },
  pixie: { kg: 0.1, attack: 25, dodge: 80, hide: 0, blows: [B('pin', 'sticks something like a pin in your {part}', 'stab', 1, 0.8, 0)], breaks: 0.95, fights: 'cornered' },
  will_o_wisp: { kg: 0.1, attack: 20, dodge: 85, hide: 0, blows: [B('cold', 'passes through your {part}, very cold', 'frostbite', 2, 1.2, 0)], breaks: 0.95, fights: 'cornered' },
  lich: { kg: 45, attack: 68, dodge: 35, hide: 6, blows: [B('staff', 'brings the butt of his sceptre down on your {part}', 'bruise', 9, 1.6, 0), B('touch', 'lays a cold hand on your {part}', 'bruise', 5, 1.2, 0, { venom: 0.5, goes: ['head', 'face', 'arms', 'hands'] })], breaks: 0, fights: 'back', attacks: ['sight'] },
  skeleton: { kg: 20, attack: 34, dodge: 15, hide: 3, blows: [B('blade', 'hacks at your {part} with a rusted blade', 'cut', 7, 1.6, 0.2), B('claws', 'rakes your {part} with bony fingers', 'cut', 3, 1.2, 0)], breaks: 0, fights: 'back', attacks: ['sight'] },
  wraith: { kg: 30, attack: 50, dodge: 45, hide: 0, blows: [B('touch', 'passes a cold hand through your {part}', 'frostbite', 5, 1.2, 0, { venom: 0.25 })], breaks: 0, fights: 'back', attacks: ['sight'] },
  minotaur: { kg: 400, attack: 60, dodge: 20, hide: 3, blows: [B('axe', 'hews your {part} with its great axe', 'cut', 15, 1.8, 0.5), B('horns', 'gores your {part} with its horns', 'stab', 12, 1.4, 0.45, { goes: ['waist', 'torso', 'legs'] })], breaks: 0, fights: 'back', attacks: ['sight'] },
  kobold: { kg: 18, attack: 25, dodge: 30, hide: 0, blows: [B('spear', 'jabs your {part} with a sharpened stick', 'stab', 3, 1.1, 0.2)], breaks: 0.6, fights: 'back', attacks: ['sight'] },
  goblin: { kg: 25, attack: 32, dodge: 30, hide: 0, blows: [B('knife', 'slashes your {part} with a notched knife', 'cut', 4, 1.0, 0.25)], breaks: 0.45, fights: 'back', attacks: ['sight'] },
  giant_centipede: { kg: 6, attack: 45, dodge: 30, hide: 2, blows: [B('fangs', 'bites your {part}', 'bite', 3, 0.9, 0.1, { venom: 0.15, goes: LEGS })], breaks: 0.4, fights: 'back', attacks: ['sight'] },
  deep_horror: { kg: 3000, attack: 65, dodge: 10, hide: 5, blows: [B('limbs', 'smashes your {part} with a limb like a tree', 'crush', 20, 2.2, 0.8), B('maw', 'closes a maw on your {part}', 'bite', 18, 1.8, 0.7, { goes: ['arms', 'legs', 'torso'] })], breaks: 0, fights: 'back', attacks: ['sight'] },
  cave_bat: { kg: 1.5, attack: 25, dodge: 60, hide: 0, blows: [B('teeth', 'bites your {part}', 'bite', 1, 0.8, 0, { goes: ['face', 'hands', 'head'] })], breaks: 0.8, fights: 'cornered' },
  deep_hound: { kg: 35, attack: 50, dodge: 40, hide: 1, blows: [B('teeth', 'bites your {part}', 'bite', 7, 1.1, 0.3, { goes: THROAT })], breaks: 0.35, fights: 'back', attacks: ['sight', 'pack'] },
  rock_lurker: { kg: 400, attack: 60, dodge: 5, hide: 5, blows: [B('maw', 'snaps its stone jaws on your {part}', 'bite', 15, 1.8, 0.6, { goes: ['legs', 'feet', 'torso'] }), B('claws', 'rakes your {part}', 'cut', 9, 1.4, 0.3)], breaks: 0.3, fights: 'back', attacks: ['sight', 'surprised'] },
  fungal_shambler: { kg: 150, attack: 35, dodge: 5, hide: 2, blows: [B('arms', 'clubs your {part} with a heavy arm', 'crush', 9, 2.0, 0.3), B('spores', 'bursts spores in your {part}', 'bruise', 2, 1.6, 0, { venom: 0.2, goes: ['face', 'head'] })], breaks: 0, fights: 'back', attacks: ['sight'] },
  umber_burrower: { kg: 1200, attack: 55, dodge: 10, hide: 5, blows: [B('mandibles', 'scissors your {part} in its mandibles', 'cut', 18, 1.8, 0.7), B('claws', 'batters your {part} with a digging claw', 'crush', 14, 1.6, 0.5)], breaks: 0.2, fights: 'back', attacks: ['sight'] },
  fire_salamander: { kg: 30, attack: 55, dodge: 35, hide: 2, blows: [B('jaws', 'bites your {part} with burning jaws', 'burn', 7, 1.1, 0.2)], breaks: 0.3, fights: 'back', attacks: ['sight'] },
  cave_crab: { kg: 2, attack: 25, dodge: 20, hide: 2, blows: [B('claws', 'nips your {part}', 'cut', 1.2, 1.0, 0, { goes: ['feet', 'legs', 'hands'] })], breaks: 0.6, fights: 'cornered' },
  glow_beetle: { kg: 0.4, attack: 5, dodge: 30, hide: 1, blows: [B('mandibles', 'nips your {part}', 'bite', 0.3, 1, 0, { goes: ['hands'] })], breaks: 0.9, fights: 'never' },
  cave_lizard: { kg: 500, attack: 30, dodge: 10, hide: 3, blows: [B('tail', 'lashes your {part} with its tail', 'crush', 12, 2.0, 0.5), B('jaws', 'bites your {part}', 'bite', 8, 1.5, 0.3)], breaks: 0.5, fights: 'cornered', attacks: ['pressed'] },
  rat: { kg: 0.3, attack: 25, dodge: 50, hide: 0, blows: [B('teeth', 'bites your {part}', 'bite', 0.8, 0.8, 0, { goes: ['hands', 'feet', 'legs'] })], breaks: 0.7, fights: 'cornered' },
};

const SIZE_KG: Record<AnimalSize, number> = { tiny: 0.3, small: 3, medium: 40, large: 250, huge: 1500 };

/** A beast's fighting, by its species (or a default by its size and body plan). */
export function fightOf(s: Species): BeastFight {
  const known = BEASTS[s.id];
  if (known) return known;
  const kg = SIZE_KG[s.size];
  const bird = s.plan === 'bird';
  return {
    kg, attack: 20, dodge: bird ? 50 : 30, hide: 0,
    blows: [bird ? B('beak', 'pecks your {part}', 'stab', Math.max(0.3, kg / 4), 0.9, 0, { goes: ['hands', 'arms'] }) : B('teeth', 'bites your {part}', 'bite', Math.max(0.5, Math.cbrt(kg) * 1.2), 1.2, 0.1)],
    breaks: 0.6, fights: s.diet === 'predator' ? 'back' : 'cornered',
  };
}

/** The body plan a species fights with. */
export function planOf(plan: BodyPlan): PlanId {
  return plan === 'bird' ? 'bird' : plan === 'serpent' ? 'serpent' : plan === 'biped' ? 'humanoid' : 'quad';
}
