/**
 * The checks of the task types (docs/design/quests.md, the task types; stage Q2b): one for each
 * type, so a new type is a new entry here and its name in `BUILT_TYPES` (game/quests/model.ts).
 *
 * | Type | Checked |
 * | --- | --- |
 * | explore | each turn: a place reached, or leads followed (TURN_CHECKS) |
 * | investigate | each turn at a sure lead: a clue check every half hour, until enough (TURN_CHECKS) |
 * | survive | each turn: so long lived through (TURN_CHECKS) |
 * | defeat | when a beast dies of the wanderer's doing (countKill); a contract's beast placed at its lair as the wanderer comes near (TURN_CHECKS; game/quests/contract.ts) |
 * | collect | things carried, handed over to the role named (HANDOVERS) |
 * | retrieve | beasts driven home, handed over to the role named (HANDOVERS) |
 * | deliver | a thing carried, handed to a person or left in their town (HANDOVERS) |
 * | talk | with a person or at a place, with options that branch (HANDOVERS) |
 * | defeat at a place | each turn: every resident group found there dead (game/quests/places.ts) |
 * | lift | each turn: the place's dead laid to rest, or its curse lifted (game/quests/places.ts) |
 * | retrieve from a place | the thing planted there, found and handed over (HANDOVERS; game/quests/places.ts) |
 * | dispose | by the skill menu, where the wanderer stands (game/quests/places.ts, `dispose`); nothing to check each turn |
 * | escort | each turn: the person follows, waits, goes on alone, or arrives (TURN_CHECKS); asked in a talk to wait, come, or go alone (HANDOVERS); game/quests/escort.ts |
 * | protect | each turn: a spot held for so long against those who come for it (TURN_CHECKS; game/quests/deeds.ts) |
 * | rescue | one held at a spot or in a ruin, freed by the skill menu; their captors placed each turn (game/quests/deeds.ts) |
 * | sabotage | stores spoilt, or a thing left at a house, by the skill menu; those who watch them each turn (game/quests/deeds.ts) |
 * | perform, work | with the person or at the place it is for, at its hours (HANDOVERS; game/quests/labour.ts) |
 *
 * `CHECKED_TYPES` is every type with a check; the tests hold it equal to `BUILT_TYPES`.
 */
import { answers, WANTED_KM } from '../../actors/items/charts';
import { check } from '../../actors/checks';
import type { Inventory } from '../../actors/items/inventory';
import { defOf, type Item } from '../../actors/items/item';
import { Identity, Skills } from '../../actors/components';
import { QUALITIES } from '../../actors/items/defs';
import { cap } from '../../util';
import type { QuestEngine } from './engine';
import { lurk } from './contract';
import { carriedPlant, clears, lifts } from './places';
import { protect, rescue, sabotage } from './deeds';
import { escort, escortTalk } from './escort';
import { labour } from './labour';
import { metres } from './geo';
import { isRole, whoOf, type QTask, type Quest, type QuestOption, type QuestWho, type TaskType } from './model';
import { moneyWords, num } from './words';

/** A check run each turn on a task not yet done, with where the wanderer is. */
export type TurnCheck = (e: QuestEngine, q: Quest, k: QTask, here: { lon: number; lat: number }) => void;

/** Explore: leads followed, or a place reached and seen. */
const explore: TurnCheck = (e, q, k, here) => {
  if (k.leads) return followLeads(e, q, k, here);
  if (k.lon === undefined || k.lat === undefined || metres(here, { lon: k.lon, lat: k.lat }) > (k.radiusM ?? 150)) return;
  k.done = true;
  e.fact(q, { act: 'reached', where: k.label.replace(/ seen$/, '') });
  e.s.game.say(`You have seen ${k.label.replace(/ seen$/, '').replace(/^The /, 'the ')} for yourself.`);
};

/** Investigate: clues found at the sure lead. */
const investigate: TurnCheck = (e, q, k, here) => {
  if (k.leads) followLeads(e, q, k, here);
};

/** Survive: so long lived through, from when the part began. */
const survive: TurnCheck = (e, q, k) => {
  if (k.since === undefined || e.s.game.time - k.since < (k.seconds ?? 0)) return;
  k.done = true;
  e.fact(q, { act: 'survived', what: k.label });
  if (k.clue?.flag && q.deep && !q.flags.includes(k.clue.flag)) q.flags.push(k.clue.flag);
  e.s.game.say(`${cap(k.label)}: you have.`);
};

/** A great foe, or one of theirs, brought down, by whoever it was (game/story/menaces.ts). */
const foeDown = (e: QuestEngine, q: Quest, k: QTask): void => {
  if (!e.s.menaces.down(k.foe!.id, k.foe!.camp)) return;
  k.done = true;
  e.fact(q, { act: 'brought-down', what: e.s.menaces.nameOf(k.foe!.id, k.foe!.camp) });
};

/** The checks run each turn, by type. */
export const TURN_CHECKS: Partial<Record<TaskType, TurnCheck>> = {
  explore, investigate, survive, escort, protect, rescue, sabotage,
  // At a place (game/quests/places.ts): cleared of all that lives there; or a beast waiting at its lair (a contract).
  defeat: (e, q, k, here) => (k.foe ? foeDown(e, q, k) : k.place ? clears(e, q, k) : lurk(e, q, k, here)),
  lift: (e, q, k) => lifts(e, q, k),
  dispose: () => {},
};

/** Defeat: a beast of the kind killed (or dead of wounds dealt) counts toward the task. */
export function countKill(e: QuestEngine, q: Quest, k: QTask, species: string, name: string, at?: { lon: number; lat: number }): void {
  if (k.type !== 'defeat' || k.done || !k.species?.includes(species)) return;
  // Killed somewhere else: not the ones wanted (from play, 2 December 2026: rats in another town).
  if (k.near && at && metres(at, k.near) > k.near.m) return;
  k.got = (k.got ?? 0) + 1;
  e.fact(q, { act: 'killed', what: name, n: k.got, of: k.count });
  if (k.got >= (k.count ?? 1)) {
    k.done = true;
    e.s.game.say(`${cap(k.label)}: that is done for "${q.title}".`);
  }
}

/**
 * A task done when the wanderer hands over or says a thing: what it offers with someone (a person
 * talked to) or at a place, and the doing of it. `act` returns why it cannot be done (nothing
 * changed; '' to say nothing), or null when done.
 */
export interface Handover {
  offer(e: QuestEngine, q: Quest, k: QTask, who: QuestWho, id: string): QuestOption[];
  act(e: QuestEngine, q: Quest, k: QTask, opt?: string): string | null;
}


/**
 * What a collect task's pattern is tried against: an item's kind, and for alchemy's goods what they
 * are (docs/design/alchemy.md, Stage A4b): "ingredient|ing:plant:yarrow" (fresh or dried alike, by
 * the ingredient), "brew|mend=3|ease=1" (a potion's effects, each at its strength rounded).
 */
export function questKey(i: Item): string {
  if (i.ing) return `${i.def}|ing:${i.ing}`;
  if (i.potion) return `${i.def}|${i.potion.effects.map((e) => `${e.id}=${Math.round(e.str)}`).join('|')}`;
  // A piece of jewellery by its metal (crafting.md, Jewellery): "ring|gold"; one bought, of no stuff told, is silver.
  if (defOf(i).kind === 'jewellery') return `${i.def}|${i.stuff ?? 'silver'}`;
  return i.def;
}

/**
 * The things carried that count toward a collect task, and how many (a carcass counts three). For a
 * make task, only things of the wanderer's own making (`maker`), as good as asked or better
 * (docs/design/factions.md, Stage F3).
 */
export function carriedFor(inv: Inventory | undefined, k: QTask, maker?: string): { items: Item[]; n: number } {
  if (!inv || !k.match) return { items: [], n: 0 };
  if (k.type === 'make' && !maker) return { items: [], n: 0 };
  const re = new RegExp(k.match), least = QUALITIES.indexOf(k.quality ?? 'poor');
  const items = inv.d.items.filter((i) => re.test(questKey(i)) && !i.quest && (!k.chart || answers(i.chart, k.chart)) && (k.type !== 'make' || (i.maker === maker && QUALITIES.indexOf(i.quality) >= least)));
  return { items, n: items.reduce((x, i) => x + (i.def === 'carcass' ? 3 : i.qty), 0) };
}

/** The name of the thing a deliver task gave into the wanderer's hands, if still carried. */
function itemName(e: QuestEngine, k: QTask): string | undefined {
  const it = e.inv?.d.items.find((i) => i.uid === k.item);
  return it?.name ? `the ${it.name}` : undefined;
}

/** Talk: with the one in the role, by its options (one tried with a skill may fail, and branch). */
const talk: Handover = {
  offer(e, q, k, who, id) {
    if (!isRole(k.role ? q.roles[k.role] : null, who)) return [];
    if (!k.options?.length) return [{ id, label: k.label }];
    return k.options.map((o) => ({ id: `${id}:${o.id}`, label: o.label, why: o.needsCopper && (e.inv?.money() ?? 0) < o.needsCopper ? `You have ${moneyWords(e.inv?.money() ?? 0)}.` : null }));
  },
  act(e, q, k, opt) {
    const inv = e.inv, s = e.s;
    const o = k.options?.find((x) => x.id === opt);
    if (k.options?.length && !o) return '';
    if (o?.needsCopper) {
      if (!inv || !inv.pay(o.needsCopper)) return 'You have not the coin.';
      s.player?.changed();
    }
    const them = k.role ? q.roles[k.role] : q.giver;
    let outcome = o?.id;
    // An option tried with a skill: failing, it goes another way.
    if (o?.check && s.player) {
      const r = check(s.player, o.check.skill, { difficulty: o.check.dc, now: s.game.time });
      if (!r.ok) outcome = `${o.id}:fail`;
    }
    const failed = !!outcome?.endsWith(':fail');
    k.outcome = outcome;
    k.done = true;
    e.fact(q, { act: 'talked', who: whoOf(them), what: o?.label ?? k.label, why: failed ? 'failed' : undefined });
    if (o?.gain && inv && !failed) {
      inv.earn(o.gain);
      s.player?.changed();
      e.say(`${cap(whoOf(them))} gives you ${moneyWords(o.gain)}.`);
    }
    if (o?.regard && them?.kind === 'person' && !failed) s.people.opinions.add(them.id, them.name, o.regard > 0 ? 'we have made our peace' : 'threatened me', o.regard, s.game.time, 120);
    if (o?.id === 'word' && them?.siteId) s.law.deed({ id: them.siteId, name: them.siteName ?? '' }, `${whoOf(them)} speaks well of you`, 10, s.game.time);
    if (o?.id === 'word' && them?.siteId) s.reputation.deed('hero', 2, 2, s.reputation.scopeOf(them.siteId));
    if (failed) e.say(`${cap(whoOf(them))} will have none of it.`);
    if (o?.id === 'refuseAndDefy') e.say(`${cap(whoOf(them))} will not forget this.`);
    return null;
  },
};

/** The wanderer's name, for a make task's things of their own making. */
function makerOf(e: QuestEngine): string | undefined {
  return e.s.player?.get(Identity)?.name;
}

/** How many are carried of those wanted (of the wanderer's own making, for a make task). */
function wantWords(k: QTask, n: number): string {
  if (k.chart) return `You have no map of your own drawing with its middle within ${WANTED_KM} km of there${k.quality === 'common' ? ', and true enough to go by' : ''}.`;
  return k.type === 'make' ? `You have ${n} of the ${k.count ?? 1} wanted of your own making${k.quality && k.quality !== 'poor' && k.quality !== 'common' ? `, ${k.quality === 'fine' ? 'finely made' : "a master's work"}` : ''}.` : `You have ${n} of the ${k.count} wanted.`;
}

/** Collect: so many of a kind carried, handed over to the role named (and make: of the wanderer's own making). */
const collect: Handover = {
  offer(e, q, k, who, id) {
    if (!k.deliverTo || !isRole(q.roles[k.deliverTo], who)) return [];
    const n = carriedFor(e.inv, k, makerOf(e)).n;
    return [{ id, label: `Hand over ${k.label.charAt(0).toLowerCase()}${k.label.slice(1)}`, why: n < (k.count ?? 1) ? wantWords(k, n) : null }];
  },
  act(e, q, k) {
    const inv = e.inv, c = carriedFor(inv, k, makerOf(e));
    if (!inv || c.n < (k.count ?? 1)) return wantWords(k, c.n);
    let left = k.count ?? 1;
    for (const it of c.items) {
      if (left <= 0) break;
      const take = it.def === 'carcass' ? 3 : Math.min(left, it.qty);
      if (it.def === 'carcass' || take >= it.qty) inv.drop(it.uid);
      else it.qty -= take;
      left -= take;
    }
    k.done = true;
    e.fact(q, { act: 'handed', what: k.label, who: whoOf(q.roles[k.deliverTo!]) });
    e.s.player?.changed();
    return null;
  },
};

/** Retrieve from a place (game/quests/places.ts): the thing found there, handed to the one who wants it. */
const fetched: Handover = {
  offer(e, q, k, who, id) {
    if (!k.deliverTo || !isRole(q.roles[k.deliverTo], who)) return [];
    return [{ id, label: `Hand over the ${k.plant?.name ?? 'thing'}`, why: carriedPlant(e, q, k) ? null : `You have not found the ${k.plant?.name ?? 'thing'} yet.` }];
  },
  act(e, q, k) {
    const it = carriedPlant(e, q, k);
    if (!it || !e.inv) return `You have not found the ${k.plant?.name ?? 'thing'} yet.`;
    e.inv.drop(it.uid);
    k.done = true;
    e.fact(q, { act: 'handed', what: `the ${it.name}`, who: whoOf(q.roles[k.deliverTo!]) });
    e.s.player?.changed();
    return null;
  },
};

/** Retrieve: beasts found, rounded up and driven home, handed over to the role named (or a thing fetched from a place). */
const retrieve: Handover = {
  offer(e, q, k, who, id) {
    if (k.plant) return fetched.offer(e, q, k, who, id);
    if (!k.deliverTo || !isRole(q.roles[k.deliverTo], who)) return [];
    const r = k.role ? q.roles[k.role] : null;
    return [{ id, label: k.label, why: r?.state === 'driven' ? null : r?.state === 'found' ? 'They are not with you: you must round them up first.' : 'You have not found them yet.' }];
  },
  act(e, q, k, opt) {
    if (k.plant) return fetched.act(e, q, k, opt);
    const r = k.role ? q.roles[k.role] : null;
    if (r?.state !== 'driven') return 'You have not brought them.';
    r.state = 'delivered';
    k.done = true;
    e.fact(q, { act: 'brought', what: whoOf(r), who: whoOf(q.roles[k.deliverTo!]) });
    return null;
  },
};

/** Deliver: a thing carried, handed to the person in the role, or left anywhere fit in their town. */
const deliver: Handover = {
  offer(e, q, k, who, id) {
    const target = k.role ? q.roles[k.role] : null;
    if (!target) return [];
    const toTown = target.kind === 'site' && who.siteId === target.id && !!who.handover;
    if (!toTown && !isRole(target, who)) return [];
    return [{ id, label: toTown ? `Leave ${itemName(e, k) ?? 'what you carry'} here, to be delivered` : `Hand over ${itemName(e, k) ?? 'what you carry'}` }];
  },
  act(e, q, k) {
    const inv = e.inv, r = k.role ? q.roles[k.role] : null;
    k.done = true;
    const it = inv?.d.items.find((i) => i.uid === k.item);
    if (it && inv) inv.drop(it.uid);
    e.fact(q, { act: 'delivered', where: whoOf(r) });
    e.say(`You hand over ${it?.name ? `the ${it.name}` : 'what you carried'}.`);
    return null;
  },
};

/** The tasks done by handing over or saying a thing, by type. */
export const HANDOVERS: Partial<Record<TaskType, Handover>> = { talk, collect, make: collect, retrieve, deliver, escort: escortTalk, perform: labour, work: labour };

/** Every task type with a check of some kind (held equal to `BUILT_TYPES` by the tests). */
export const CHECKED_TYPES: ReadonlySet<TaskType> = new Set<TaskType>([...Object.keys(TURN_CHECKS), ...Object.keys(HANDOVERS), 'defeat'] as TaskType[]);

/** Leads followed: a false one ruled out by what is found there; the sure one found, with a clue check. */
function followLeads(e: QuestEngine, q: Quest, k: QTask, here: { lon: number; lat: number }): void {
  const a = e.s.player;
  for (const l of k.leads ?? []) {
    if (metres(here, l) > l.radiusM) continue;
    if (!l.followed) {
      l.followed = true;
      if (!l.sure) {
        l.found = q.words.kept ? `nothing of the ${q.words.kept} came this way; the tracks here are only of deer` : `the tracks here are old, and of something else: they lead nowhere`;
        e.fact(q, { act: 'false-lead', what: l.text, why: l.found });
        e.s.game.say(`${cap(l.found)}. That lead was wrong.`);
        continue;
      }
    }
    if (!l.sure) continue;
    // The sure lead: the place is found (Explore), and a clue may tell more (each half hour there).
    const prize = k.role ? q.roles[k.role] : null;
    if (k.type === 'explore' && !k.done) {
      k.done = true;
      if (prize?.kind === 'beasts') {
        l.found = prize.state === 'dead' ? `what is left of the ${q.words.kept}: torn, and long dead` : `the ${q.words.kept}, ${num(prize.count ?? 1)} of them, grazing where they have strayed`;
        if (prize.state !== 'dead') prize.state = 'found';
      } else l.found = `${whoOf(prize)}, seen for yourself`;
      e.fact(q, { act: 'found', what: l.found });
      e.s.game.say(`You find ${l.found}.`);
    }
    const due = (k as QTask & { lastTry?: number }).lastTry;
    if (k.clue && a && (due === undefined || e.s.game.time - due >= 1800) && !(k.type === 'investigate' && k.done) && !(k.type === 'explore' && (k.score ?? 0) > 0)) {
      (k as QTask & { lastTry?: number }).lastTry = e.s.game.time;
      const skill = k.clue.skills.reduce((best, s2) => (skillOf(e, s2) > skillOf(e, best) ? s2 : best), k.clue.skills[0]);
      const r = check(a, skill, { difficulty: k.clue.dc, now: e.s.game.time });
      if (r.ok) {
        k.score = (k.score ?? 0) + 1;
        const obstacle = q.words.obstacles ?? 'beasts';
        const said = k.clue.said ? k.clue.said : k.type === 'investigate'
          ? `signs of ${obstacle} denning at ${q.words.deeperCause ?? 'the place'}: bones, and wool caught on the thorns`
          : q.deep && q.roles.deeperCause
            ? `the tracks of ${obstacle} among the hoofprints, and more of them going toward ${q.words.deeperCause}`
            : 'no more than strays leave behind';
        if (k.clue.flag && q.deep && q.roles.deeperCause && k.type === 'explore') q.flags.push(k.clue.flag);
        e.fact(q, { act: 'clue', what: said.replace(/\.$/, '') });
        e.s.game.say(`Reading the ground, you find ${said.replace(/\.$/, '')}.`);
        if (k.type === 'investigate' && k.score >= (k.clue.need ?? 1)) k.done = true;
      } else if (k.type === 'investigate') e.s.game.say('You search, but find nothing yet. You could look a while longer.');
    }
  }
}

/** The wanderer's level in a skill, as used now. */
function skillOf(e: QuestEngine, id: string): number {
  return e.s.player?.get(Skills)?.effective(id) ?? 0;
}
