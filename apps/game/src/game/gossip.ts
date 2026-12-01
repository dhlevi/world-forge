/**
 * Gossip and nonsense on the notice boards (from play, 30 November 2026; backlog B4): besides the
 * work posted, the town's own notes pinned up, in its language, read as the work is (game/writing.ts;
 * screens/notices.ts). Two to four a week on each board, the same through the week:
 *
 * - **The town's own:** banns of marriage, a pet lost, things for sale, a debt called out in
 *   public, a warning about a dog, lessons offered, a complaint about the washing; with the names
 *   of the people about (their given names), or none.
 * - **Word of the places about** (game/talking.ts, `placeNews`): who has moved into a ruin, that
 *   one was cleared out, that a curse is lifted.
 * - **The watch:** where the wanderer is wanted, a notice of it (not by name: by the crime, and
 *   "a stranger").
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { CRIME_WORDS } from '../world/law';
import type { SiteInfo } from '../worker/protocol';
import type { PlaySession } from './session';

/** A note pinned up: its title and its words, and who put it up. */
export interface Gossip {
  id: string;
  title: string;
  text: string;
  by: string;
}

const ANIMALS = ['grey cat', 'black dog with a white ear', 'speckled hen', 'nanny goat', 'ginger tom', 'tame jackdaw'];
const PETS = ['Smudge', 'Pepper', 'Old Meg', 'Bramble', 'Sooty', 'Duchess', 'Turnip'];
const TRAITS = ['who bites', 'who will come for a whistle', 'who is very fat', 'who answers to nothing at all', 'with a bell on its collar'];
const FOR_SALE = ['a cart, one wheel short of a pair', 'a goat of good temper', 'a feather bed, hardly slept in', 'a fine sword, only a little rusted', 'a fiddle with three strings', 'a cradle, never used'];
const NONSENSE: ((a: string, b: string) => [string, string])[] = [
  (a, b) => ['To whoever took my washing', `Whoever took the washing from my line: I know it was you, ${b}. Bring it back and no more will be said. ${a}.`],
  (a) => ['Beware of the dog', `The dog at ${a}'s gate bites, and is not sorry. You have been warned.`],
  (a, b) => ['A debt', `${b} owes ${a} two silver since the spring. Let everyone know it.`],
  () => ['Letters taught', 'Letters taught, and sums, at the temple after the dawn prayers. Cheap.'],
  (a) => ['Prayers for the sick', `Prayers for ${a}'s mother, who is poorly. The priest asks it of all good folk.`],
  () => ['The well', 'The well by the square is not to be used for washing feet. By order.'],
  (a, b) => ['A wager', `${a} wagers ${b} cannot carry a barrel round the square. Come and see on the next market day.`],
  () => ['Lost', 'Lost: one good shoe, the left. No questions asked.'],
];

/** The notes pinned up on a town's boards this week. */
export function gossipFor(s: PlaySession, site: SiteInfo): Gossip[] {
  const g = s.game, week = Math.floor(g.time / (7 * 86400));
  const rnd = mulberry32(hashString(`${s.o.settings.seed}#gossip#${site.id}#${week}`));
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length) % xs.length];
  const folk = [...s.people.all()].filter((r) => r.p.template !== 'bandit' && r.p.age >= 16).map((r) => r.p.given);
  const names = folk.length >= 2 ? folk : ['Ada', 'Tam', 'Wyn', 'Garth'];
  const two = () => {
    const a = pick(names);
    let b = pick(names);
    for (let i = 0; i < 4 && b === a; i++) b = pick(names);
    return [a, b];
  };
  const out: Gossip[] = [];
  const add = (title: string, text: string, by: string) => out.push({ id: `gossip:${site.id}:${week}:${out.length}`, title, text, by });
  const n = 2 + Math.floor(rnd() * 3);
  for (let i = 0; i < n; i++) {
    const [a, b] = two();
    switch (Math.floor(rnd() * 4)) {
      case 0:
        add('Banns', `${a} and ${b} are to be wed at the temple, three days hence. Let any who know cause why not speak now.`, 'the temple');
        break;
      case 1:
        add('Lost', `Lost: a ${pick(ANIMALS)} called ${pick(PETS)}, ${pick(TRAITS)}. A reward to whoever brings it home to ${a}.`, a);
        break;
      case 2:
        add('For sale', `For sale: ${pick(FOR_SALE)}. Ask for ${a}.`, a);
        break;
      default: {
        const [title, text] = pick(NONSENSE)(a, b);
        add(title, text, a);
      }
    }
  }
  // Word of the places about, as a warning or good news.
  for (const t of s.talking.placeNews().slice(0, 1)) {
    const said = t.replace(/^They say /, '').replace(/, they say\./, '.').replace(/ I would not go near it\.| Somebody saw to it\.| It will not stay empty long, mark me\.| The birds have come back, folk say\./, '');
    add(/moved into/.test(t) ? 'Beware' : 'Good news', `${said.charAt(0).toUpperCase()}${said.slice(1)}`, 'a well-wisher');
  }
  // The watch's notice, where the wanderer is wanted.
  const town = s.justice.settlement();
  if (town && town.id === site.id && s.law.wanted(site.id)) {
    const crimes = [...new Set(s.law.unserved(site.id).map((c) => CRIME_WORDS[c.kind]))];
    add('Wanted', `Wanted for ${crimes.join(' and ')}: a stranger, lately seen about the town. A reward from the watch to any who bring word.`, 'the watch');
  }
  return out;
}
