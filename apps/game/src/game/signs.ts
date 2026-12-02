/**
 * Signs over the doors (backlog B3): workshops, inns, taverns and shops hang out a sign, as they
 * did when few could read: a picture anyone can make out (a horseshoe, three golden balls, a bush
 * on a pole), and under it words in the town's language and script (game/writing.ts), read and
 * understood as well as the wanderer reads that language. Seen in the in-town view
 * (screens/place-scene.ts), and on foot, coming to the door (game/session.ts, lookHere).
 */
import { Skills } from '../actors/components';
import type { Actor } from '../actors/actor';
import { readIn, written } from './writing';
import type { SitePlace } from '../worker/protocol';

interface SignDef {
  /** What is painted or hung (anyone can make it out). */
  picture: string | ((name: string) => string);
  /** The words under it (null: the place's own name). */
  words: string | null;
}

/** An inn's or a tavern's picture: its name painted, where its name is a thing that can be painted. */
function painted(name: string): string {
  const m = /^the (.+)$/i.exec(name.trim());
  const thing = m?.[1] ?? '';
  return thing && !/'s\b|\binn\b|\btavern\b|\bhouse\b/i.test(thing) ? `a painted ${thing.toLowerCase()}` : 'a bush tied to a pole, the old sign of ale sold';
}

const SIGNS: Record<string, SignDef> = {
  inn: { picture: painted, words: null },
  tavern: { picture: painted, words: null },
  smithy: { picture: 'an iron horseshoe', words: 'smith' },
  bakery: { picture: 'a carved wheatsheaf, gilded', words: 'bread baked here' },
  apothecary: { picture: 'a pestle and mortar', words: 'herbs and remedies' },
  tailor: { picture: 'a pair of shears', words: 'tailor' },
  butcher: { picture: 'a bull\'s head, painted', words: 'butcher' },
  pawnshop: { picture: 'three golden balls', words: 'money lent on pledges' },
  chandlery: { picture: 'a ship\'s lantern', words: 'ship chandler' },
  stables: { picture: 'a horse\'s head', words: 'stabling and horses for hire' },
  bathhouse: { picture: 'a painted bath tub, steaming', words: 'hot baths' },
  winepress: { picture: 'a bunch of grapes', words: 'wine sold here' },
  foundry: { picture: 'a bell', words: 'bells and pots cast' },
  hospital: { picture: 'a red cross on white', words: null },
};

/** A place's sign (null: it has none). */
export function signOf(p: SitePlace): { picture: string; words: string } | null {
  const d = p.role ? SIGNS[p.role] : undefined;
  if (!d) return null;
  return { picture: typeof d.picture === 'function' ? d.picture(p.name) : d.picture, words: d.words ?? p.name };
}

/**
 * The sign as the wanderer sees it, in words: the picture, and the words as they read them (all,
 * some, sounded out, or not at all). Reading it teaches a little of the language.
 */
export function signLine(p: SitePlace, culture: number | null | undefined, reader: Actor | null | undefined): string | null {
  const s = signOf(p);
  if (!s) return null;
  const sk = reader?.get(Skills);
  const w = written(s.words, culture, sk);
  const head = `A sign hangs over the door: ${s.picture}`;
  if (!w.tongue) return w.read ? `${head}, and the words "${cap(w.read)}".` : `${head}, and words you cannot read.`;
  readIn(sk, culture);
  switch (w.reading) {
    case 'all': return `${head}, and in ${w.tongue}, "${w.said}": "${cap(w.read ?? s.words)}".`;
    case 'some': return `${head}, and in ${w.tongue}, "${w.said}". You make out "${w.read}".`;
    case 'letters': return `${head}, and letters you sound out as "${w.said}"${w.understood > 0 ? `: "${w.read}"` : ''}.`;
    default: return `${head}, and words in the ${w.tongue} script you cannot read.`;
  }
}

const cap = (t: string) => (t ? t[0].toUpperCase() + t.slice(1) : t);
