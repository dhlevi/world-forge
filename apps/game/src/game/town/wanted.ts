/**
 * Wanted posters on the notice boards (from play, 19 December 2026; docs/design/justice.md): the
 * town's own outlaws, a face and a price each, the same through a week; and the wanderer's own
 * face, where they are wanted in the town, or broken out of a gaol of its realm. The face is drawn
 * as the town remembers it (clean of the dirt and wounds of the day, its scars kept).
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { personName } from '@worldforge/core/lore/names';
import { Body, Identity, hairText } from '../../actors/components/index';
import { portraitOf, type PortraitSpec } from '../draw/portrait';
import { moneyWords } from '../quests/words';
import type { SiteInfo } from '../../worker/protocol';
import type { PlaySession } from '../session';

/** A poster: written like any notice (screens/notices.ts), with a face and a price. */
export interface Poster {
  id: string;
  title: string;
  text: string;
  names: string[];
  portrait: PortraitSpec;
  /** The reward, in copper. */
  price: number;
  /** The wanderer's own. */
  self: boolean;
}

/** The town's own outlaws: how many on a board (a village's, a town's, a city's), their crimes and the price on each (copper). */
const OUTLAWS = { village: [0, 1], town: [1, 2], city: [2, 3] } as const;
const CRIMES: [string, number][] = [
  ['highway robbery', 120], ['the murder of a carter on the road', 300], ['horse theft', 80], ['setting fire to a barn', 150], ['poaching the lord\'s deer', 40],
  ['smuggling', 60], ['robbing the poor box of the temple', 50], ['desertion from the army', 90], ['passing false coin', 70], ['cutting purses at the market', 30],
];
const EPITHETS = ['the Crow', 'Red Hand', 'the Fox', 'One-Ear', 'the Weasel', 'Long Knife', 'Black Mag', 'the Miller\'s Boy', 'Crooked Tom', 'the Widow'];
const SKINS = ['#e8c4a0', '#d8b090', '#c49a6c', '#a87a50', '#8a5c3a', '#6a4428'];
const HAIRS = ['#2a2018', '#4a3020', '#6a4a2a', '#8a6a3a', '#b08a50', '#a04a2a', '#9a9a9a'];
const STYLES = ['short', 'long', 'tied', 'curly', 'loose', 'shaved'] as const;
const BEARDS = ['none', 'short', 'full', 'moustache', 'long'] as const;
const CLOTH = ['#6a5a46', '#4e5a3e', '#5a4a6a', '#7a3a2a', '#3a4a5a', '#7a6a50'];

/** The price on the wanderer's head here (copper): by the sentence a court would give, and a gaol broken. */
export function priceOnWanderer(s: PlaySession, siteId: string): number {
  const sen = s.law.wanted(siteId) ? s.law.sentence(siteId, s.justice.harshness()) : null;
  const f = s.prison.fugitive;
  let p = sen?.for ? 20 + sen.fine / 2 + sen.days * 4 + (sen.hang ? 150 : 0) : 0;
  if (f && (!f.realm || f.realm.id === s.desertion.here()?.id)) p += 40 + f.days * 4;
  return Math.round(Math.min(2000, p));
}

/** The posters up on a town's boards this week. */
export function postersFor(s: PlaySession, site: SiteInfo): Poster[] {
  const out: Poster[] = [];
  const mine = wandererPoster(s, site);
  if (mine) out.push(mine);
  const week = Math.floor(s.game.time / (7 * 86400));
  const rnd = mulberry32(hashString(`${s.o.settings.seed}#wanted#${site.id}#${week}`));
  const tier = site.tier === 'city' ? 'city' : site.tier === 'village' ? 'village' : 'town';
  const [lo, hi] = OUTLAWS[tier];
  const n = lo + Math.floor(rnd() * (hi - lo + 1));
  for (let i = 0; i < n; i++) out.push(outlaw(site, rnd, `${site.id}#${week}#${i}`));
  return out;
}

/** The wanderer's own poster, where they are wanted here (or broken out of a gaol of this realm). */
function wandererPoster(s: PlaySession, site: SiteInfo): Poster | null {
  const a = s.player;
  if (!a) return null;
  const price = priceOnWanderer(s, site.id);
  if (!price) return null;
  const sen = s.law.wanted(site.id) ? s.law.sentence(site.id, s.justice.harshness()) : null;
  const f = s.prison.fugitive, fled = !!f && (!f.realm || f.realm.id === s.desertion.here()?.id);
  const crimes = [sen?.for, fled ? `escaping from ${f!.prison}` : ''].filter(Boolean).join(', and ');
  const id = a.get(Identity)?.d, body = a.get(Body)?.d;
  const who = [id ? `${id.female ? 'a woman' : 'a man'} of ${id.people}` : 'a stranger', body ? hairText(body.hair, body.hairStyle) : ''].filter(Boolean).join(', with ');
  // Named where they are known (notorious here); else only described.
  const named = id && s.reputation.notorious() ? id.full : '';
  const face = portraitOf(a);
  // As the town remembers the face: clean, its scars kept, its eyes open.
  const portrait: PortraitSpec = { ...face, grime: 0, blood: 0, pallor: 0, shut: false, dead: false, marks: face.marks.filter((m) => m.kind === 'scar') };
  return {
    id: `wanted:self:${site.id}`,
    title: 'WANTED',
    text: `${named ? `${named}, ${who}` : cap(who)}, wanted for ${crimes}. ${moneyWords(price)} to whoever gives them up to the watch of ${site.name}.`,
    names: [site.name, ...(named ? [named] : [])],
    portrait, price, self: true,
  };
}

/** One of the town's own outlaws: a name, a byname, a crime, a face and a price. */
function outlaw(site: SiteInfo, rnd: () => number, key: string): Poster {
  const female = rnd() < 0.2;
  const ci = site.cultureIndex ?? 0;
  const name = personName(ci, female, mulberry32(hashString(`outlaw#${key}`))).full;
  const [crime, base] = CRIMES[Math.floor(rnd() * CRIMES.length)];
  const by = EPITHETS[Math.floor(rnd() * EPITHETS.length)];
  const price = Math.round(base * (0.8 + rnd() * 0.6));
  const hair = HAIRS[Math.floor(rnd() * HAIRS.length)];
  const style = STYLES[Math.floor(rnd() * STYLES.length)];
  const portrait: PortraitSpec = {
    kind: 'human', female, type: (['ectomorph', 'mesomorph', 'endomorph'] as const)[Math.floor(rnd() * 3)], skin: SKINS[Math.floor(rnd() * SKINS.length)],
    hair: { style, colour: hair }, beard: { style: female ? 'none' : BEARDS[Math.floor(rnd() * BEARDS.length)], colour: hair },
    wear: [{ shape: female ? 'dress' : 'tunic', colour: CLOTH[Math.floor(rnd() * CLOTH.length)] }],
    grime: 0.1 + rnd() * 0.3, blood: 0, pallor: 0, marks: rnd() < 0.4 ? [{ at: rnd() < 0.5 ? 'cheek.l' : 'brow.r', kind: 'scar', size: 0.5, id: 0 }] : [], lost: [],
    seed: hashString(key),
  };
  return {
    id: `wanted:${key}`,
    title: 'WANTED',
    text: `${name}, called ${by}, for ${crime}. ${moneyWords(price)} to whoever brings ${female ? 'her' : 'him'} to the watch of ${site.name}, or word of where ${female ? 'she' : 'he'} lies.`,
    names: [name, by, site.name],
    portrait, price, self: false,
  };
}

const cap = (t: string) => (t ? t[0].toUpperCase() + t.slice(1) : t);
