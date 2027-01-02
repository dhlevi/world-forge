/**
 * What can be told of a person, as a card: a portrait and a few lines (docs/design/characters.md,
 * People in your life; npcs.md). For the people of the character's life (their ties, from
 * character creation) and for the residents met on the map, looked over (Shift+I, or a click).
 * A resident's card tells more once they have been spoken to.
 */
import { Epidemics } from '../sickness/epidemics';
import { drinkLooks, inDrink } from './tipplers';
import { Body, beardText, hairText, type Tie } from '../../actors/components/index';
import { Inventory } from '../../actors/items/inventory';
import { Health } from '../../actors/health';
import { defOf, itemName } from '../../actors/items/item';
import { opinionWords, type Told } from '../../world/opinions';
import { hashString } from '@worldforge/core/gen/rng';
import { COURTS } from '../../rules/fey';
import { LORDLY } from '../../rules/fey-courts';
import { lookOf } from '../draw/portrait-others';
import { folkForm, seemName } from '../../world/folk-fight';
import { doingWords, type Population, type Resident } from '../../world/population';
import { portraitOf, portraitOfTie, type PortraitSpec } from '../draw/portrait';
import { cap, an } from '../../util';

export interface PersonCard {
  name: string;
  portrait: PortraitSpec | null;
  /** Shown faded: the dead. */
  faded?: boolean;
  /** Who they are, under the name. */
  lines: string[];
  sections: { label: string; lines: string[] }[];
}

const BUILD = { ectomorph: 'lean', mesomorph: 'broad-shouldered', endomorph: 'heavy-set' };

/** Hair and beard in a line: "Hair in braids; clean-shaven." */
function looksLine(style: string, beard: string, female: boolean, build?: string): string {
  return `${cap([build, hairText('', style).trim(), female ? '' : beardText(beard)].filter(Boolean).join('; '))}.`;
}

// ---- The people of the character's life --------------------------------------------------------

const RELATION: Record<Tie['kind'], [string, string]> = {
  parent: ['Your father', 'Your mother'], sibling: ['Your brother', 'Your sister'], friend: ['A friend', 'A friend'], master: ['Your teacher', 'Your teacher'],
  contact: ['One who owes you a favour', 'One who owes you a favour'], rival: ['An enemy', 'An enemy'], debt: ['One you owe money', 'One you owe money'], feud: ['A feud', 'A feud'],
};

/** A card for each person among the ties (one a person, however many ties are to them), and the ties to no one by name. */
export function tieCards(ties: Tie[], people: string): { cards: PersonCard[]; others: Tie[] } {
  const byName = new Map<string, Tie[]>();
  for (const t of ties) if (t.name) byName.set(t.name, [...(byName.get(t.name) ?? []), t]);
  const cards = [...byName].map(([name, list]): PersonCard => {
    const t = list[0], w = t.who, dead = list.some((x) => x.alive === false);
    const lines = [RELATION[t.kind][w?.female ? 1 : 0]];
    if (w) lines.push(`${w.age < 13 ? (w.female ? 'A girl' : 'A boy') : w.female ? 'A woman' : 'A man'} of ${people}${dead ? '' : `, about ${w.age}`}${w.trade ? `; ${an(w.trade)}` : ''}.`);
    if (dead) lines.push('Dead.');
    const sections = [{ label: 'To you', lines: list.map((x) => x.text) }];
    if (w) sections.push({ label: 'Looks', lines: [looksLine(w.hairStyle, w.beard, w.female || w.age < 16, BUILD[w.type])] });
    if (w?.home && !dead) sections.push({ label: 'Where', lines: [`Last known to live in ${w.home}.`] });
    return { name, portrait: portraitOfTie(t), ...(dead ? { faded: true } : {}), lines, sections };
  });
  return { cards, others: ties.filter((t) => !t.name) };
}

// ---- The residents of the map ------------------------------------------------------------------

/** A resident's trade as a word or two ("a smith", "a girl"; nothing for those with none). */
function tradeWords(r: Resident): string {
  const p = r.p;
  return p.trade === 'child' ? (p.female ? 'a girl' : 'a boy') : p.trade === 'retired' || p.trade === 'helps at home' ? '' : an(p.trade);
}

/** A resident's name as the wanderer knows it: their own once told, else what they seem ("An old woman"). */
export function shownName(r: Resident, pop: Population): string {
  return pop.opinions.has(r.p.id, 'name') ? r.p.name : cap(seemName(r).replace(/^the (.*)$/, (_, w: string) => an(w)));
}

/** What the wanderer sees of a resident at a glance: who they are (as far as told), what they are about, and (if met) how they stand toward the wanderer. */
export function residentLines(r: Resident, pop: Population, t: number): string[] {
  const p = r.p, told = (w: Told) => pop.opinions.has(p.id, w), trade = told('trade') ? tradeWords(r) : '';
  const out = [`${shownName(r, pop)}${trade ? `, ${trade}` : ''}.`];
  const form = folkForm(r);
  out.push(form ? form.art : `One of ${p.people}${p.age >= 12 ? `, about ${Math.max(12, Math.round(p.age / 5) * 5)} years old` : ''}.`);
  const doing = doingOf(r);
  if (doing) out.push(doing);
  // What shows of their hurts at a glance (a lost arm, a limp).
  const hurt = r.actor.get(Health)?.shows(2) ?? [];
  if (hurt.length) out.push(`${hurt.join('; ')}.`);
  if (pop.opinions.knows(r.p.id, 'self')) out.push(`You have met; ${r.p.female ? 'she' : 'he'} is ${opinionWords(pop.opinions.of(r.p.id, t))}.`);
  return out;
}

/** What they are about; but those of the fair folk's courts have no work to go to, whatever their day is made of. */
function doingOf(r: Resident): string | null {
  const idle = !r.fight && !r.plight && Object.values(COURTS).some((c) => c.name === r.p.household);
  return idle ? null : doingWords(r);
}

/** The portrait of one of another shape than men (game/draw/portrait-others.ts), as they are now. */
function portraitOfOther(r: Resident, form: string): PortraitSpec | null {
  const seed = hashString(r.p.id), look = lookOf(form, { female: r.p.female, seed, dark: r.p.household === COURTS.unseelie.name, lord: r.p.role === LORDLY });
  return look && { ...portraitOf(r.actor, r.figure), unkempt: undefined, ...look, seed };
}

/**
 * A resident looked over: their portrait as they are dressed, their looks, and what they have told
 * the wanderer of themselves (from play, 27 November 2026: their name, trade, traits, family, past
 * and opinions are their own to tell, by how they regard the wanderer: game/town/conversation.ts).
 */
export function residentCard(r: Resident, pop: Population, t: number, drawn: { looks: string[]; toward: string[] } = { looks: [], toward: [] }): PersonCard {
  // One of another shape than a man's, for good or (with no portrait) for a while.
  const form = folkForm(r);
  if (form) return { name: shownName(r, pop), portrait: portraitOfOther(r, form.id), lines: [form.art, doingOf(r) ?? ''].filter(Boolean), sections: form.monster ? [{ label: 'What is said of them', lines: [form.monster.lore] }] : [] };
  const p = r.p, met = pop.opinions.knows(p.id, 'self'), body = r.actor.get(Body), told = (w: Told) => pop.opinions.has(p.id, w);
  const trade = told('trade') ? tradeWords(r) : '';
  const lines = [...(trade ? [`${cap(trade)}.`] : []), `One of ${p.people}${p.age >= 12 ? `, about ${Math.max(12, Math.round(p.age / 5) * 5)} years old` : ''}.`];
  const doing = doingOf(r);
  if (doing) lines.push(doing);
  const sections: PersonCard['sections'] = [];
  const looks = [looksLine(p.look.hairStyle, p.look.beard, p.female || p.age < 16, p.age >= 16 && body ? BUILD[body.type.id] : undefined)];
  // What shows of their dress, where they are.
  const shown = new Set(r.figure.wear.map((w) => w.shape));
  const worn = (r.actor.get(Inventory)?.worn() ?? []).filter((i) => shown.has(defOf(i).figure ?? '')).map((i) => itemName(i));
  if (worn.length) looks.push(`Wearing ${worn.length > 1 ? `${worn.slice(0, -1).join(', ')} and ${worn[worn.length - 1]}` : worn[0]}.`);
  // In drink of an evening (game/town/tipplers.ts): it shows.
  const drink = drinkLooks(inDrink(r, t), p.female);
  if (drink) looks.push(drink);
  // Sick (game/sickness/epidemics.ts): it shows.
  if (r.sick) looks.push(Epidemics.looks(r.sick.id, r.sick.stage));
  // Hurt: a lost limb, a fresh wound, a limp (actors/health.ts).
  for (const l of r.actor.get(Health)?.shows() ?? []) looks.push(`${l}.`);
  // How the wanderer finds them (C6: game/town/attraction.ts).
  looks.push(...drawn.looks);
  sections.push({ label: 'Looks', lines: looks });
  const known: string[] = [];
  if (told('family')) known.push(`${cap(p.role)} of ${p.household}${p.homeName ? `, at ${p.homeName}` : ''}.`);
  if (told('traits') && p.traits.length) known.push(`${cap(p.traits.join(' and '))}.`);
  if (told('history') && p.note) known.push(cap(p.note));
  sections.push({ label: 'What you know of them', lines: known.length ? known : [met ? 'Little: ask them about themselves (E, beside them).' : 'Nothing yet: you have not spoken (E, beside them).'] });
  if (told('family') && p.ties.length) sections.push({ label: 'The people in their life', lines: p.ties.map((x) => x.text) });
  if (met) sections.push({ label: 'Toward you', lines: [`${p.female ? 'She' : 'He'} is ${opinionWords(pop.opinions.of(p.id, t))}.`, ...drawn.toward] });
  return { name: shownName(r, pop), portrait: portraitOf(r.actor, r.figure), lines, sections };
}
