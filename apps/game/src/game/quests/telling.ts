/**
 * The telling of a quest (docs/design/quests.md, Facts kept apart from the telling, and What the
 * player sees): what has happened, told in the first person from the plain facts kept, and what is
 * left to do and the leads, for the journal. Kept apart from the engine (game/quests.ts) so that a
 * grammar of telling chosen by the character's traits can take its place later without touching
 * what happens.
 */
import { an } from '../../util';
import type { Fact, Lead, Mark, Part, QTask, Quest } from './model';
import { whoOf } from './model';
import { hourWords, moneyWords, num } from './words';

/** How a quest ended, by the way its last talk went. */
const OUTCOME_WORDS: Record<string, string> = {
  payInFull: '; the debt is paid', refuseAndDefy: '; I paid nothing', negotiateTerms: '; the debt is cleared by the errand',
  peace: '; we have made our peace', 'peace:fail': '; there is no peace between us', warn: '; they will keep their distance', 'warn:fail': '; they were not frightened off',
  leave: '; I walked away, and nothing is settled', inherit: '; I took what was left to me', waive: '; I left it all to the family', coin: '; the favour is spent', word: '; the favour is spent',
  wergild: '; the blood money is paid, and the feud is ended', pardon: '; I bought my pardon', served: '; I served out my term', deed: '; I was pardoned for what I have done', sentence: '; I served my sentence for it', fled: '; I left the realm behind for good', defy: '; the feud goes on', alone: '; they went the rest of the way alone, and owed me nothing',
};

/** The marks in words. */
export const MARK_WORDS: Record<Mark, string> = { fast: 'quickly done', clean: 'cleanly done', thorough: 'thoroughly done', secret: 'done unseen' };

/** One fact in words. */
export function tellFact(f: Fact): string {
  switch (f.act) {
    case 'carried': return `I carry this from my old life: "${f.what}".`;
    case 'took': return `I took on the work "${f.what}" for ${f.who}${f.pay ? `, for ${moneyWords(f.pay)}` : ''}.`;
    case 'part': return `${f.what}.`;
    case 'skipped': return `${f.what} came to nothing.`;
    case 'killed': return `${an(f.what ?? 'thing')} killed${f.of && f.of > 1 ? ` (${f.n} so far)` : ''}.`;
    case 'reached': return `I reached ${f.where} and saw it for myself.`;
    case 'found': return `I found ${f.what}.`;
    case 'false-lead': return `I followed a lead (${f.what?.charAt(0).toLowerCase()}${f.what?.slice(1)}), but ${f.why}.`;
    case 'clue': return `I found ${f.what}.`;
    case 'learnt': return `I learned ${f.what}.`;
    case 'hint': return 'Something about it did not add up: there may be more to it than it seems.';
    case 'bound': return `${f.who}, the ${f.what} of ${f.where}, is the one to see; I was told where they live.`;
    case 'rounded': return `I rounded up ${f.what}.`;
    case 'brought': return `I brought ${f.what} home.`;
    case 'handed': return `I handed over ${f.what?.charAt(0).toLowerCase()}${f.what?.slice(1)} to ${f.who}.`;
    case 'delivered': return `I handed over what I carried in ${f.where}.`;
    case 'talked': return `I spoke with ${f.who}: "${f.what}"${f.why === 'failed' ? ', but it did not go as I hoped.' : ''}`;
    case 'interest': return `What I owe ${f.who} has grown to ${f.what}.`;
    case 'dunned': return `${f.who} sent men asking after me.`;
    case 'law': return `${f.who} went to the law in ${f.where}: I am wanted there for the debt.`;
    case 'survived': return `${f.what}: I lived through it.`;
    case 'pivot': return `${f.why}, so there is no more to "${f.what}".`;
    case 'grew': return `It is more than it seemed (now ${an(f.what ?? 'thing')}).`;
    case 'clock': return f.what === 'herdLost' ? 'Too long has passed: whatever took them will not have left them alive.' : 'Time has passed.';
    case 'reassigned': return `${f.what} is dead, and ${f.who} has taken the matter up.`;
    case 'done': return `Done${f.pay ? `, and paid ${moneyWords(f.pay)}` : ''}${OUTCOME_WORDS[f.why ?? ''] ?? ''}.`;
    case 'gave-up': return 'I gave it up.';
    case 'overtaken': return `${f.why}, and the work with them.`;
    case 'waived': return `${f.why}; the debt is no more.`;
    case 'expired': return 'The time ran out.';
    case 'failed': return `${f.why}, and the work has failed.`;
    case 'set-out': return `I set out for ${f.where} with ${f.who}.`;
    case 'waits': return `${f.who} waits for me where I left them.`;
    case 'hired': return `${f.who} saw to it for you, for money: ${(f.what ?? 'the work').replace(/^[A-Z]/, (c) => c.toLowerCase())}.`;
    case 'brought-down': return `${f.what} was brought down.`;
    case 'holding': return `I took up my watch at ${f.where}.`;
    case 'held': return `They came for ${f.where}, and were beaten off.`;
    case 'half-lost': return `They got something of what they came for from ${f.where}.`;
    case 'kept': return `My watch at ${f.where} was over, and it stood.`;
    case 'freed': return `I freed ${f.who}.`;
    case 'noticed': return `I was seen at ${f.where}.`;
    case 'planted': return `I left it at ${f.where}, and nobody saw.`;
    case 'spoilt': return `I left nothing worth having at ${f.where}.`;
    case 'performed': return f.why === 'poor' ? 'I did what I was asked, though not well.' : 'I did what I was asked, and it went well.';
    case 'worked': return `I did the work${(f.n ?? 1) > 1 ? `, ${num(f.n!)} days of it` : ''}${f.why === 'poor' ? ', though not all of it well' : ', and did it well'}.`;
    case 'alone': return `${f.who} went on alone for ${f.where}.`;
    case 'arrived-alone': return `${f.who} came to ${f.where} alone${f.why === 'robbed' ? ', robbed on the way' : ''}.`;
    case 'escorted': return `I brought ${f.who} safely to ${f.where}.`;
    case 'ward-robbed': return `Robbers took what ${f.who} carried, as well as mine.`;
    default: return `${f.act}.`;
  }
}

/** What the telling needs of the game now (game/quests.ts gives it). */
export interface TellingContext {
  /** Game seconds. */
  now: number;
  /** How many of what a collect task wants are carried. */
  carried(k: QTask): number;
  /** Where a great foe, or one of theirs, is to be found (game/story/menaces.ts). */
  foe?(f: NonNullable<QTask['foe']>): string;
  /** How far and which way a place lies, in words. */
  distWords(p: { lon?: number; lat?: number }): string;
  /** Where a person is known to live, if known (game/town/whereabouts.ts). */
  home(personId: string): { siteName: string; fuzzM?: number } | null | undefined;
}

/** A quest's facts in words, each with its day. */
export function tellQuest(q: Quest): string[] {
  const day = (t: number) => `Day ${Math.floor(t / 86400) + 1}`;
  return q.facts.map((f) => `${day(f.t)}: ${tellFact(f)}`);
}

/** To whom a thing is brought: a role, or the giver. */
export function toWhom(q: Quest, role?: string): string {
  const r = role ? q.roles[role] : q.giver;
  return r?.kind === 'place' ? `${r.name}, in ${r.siteName}` : r?.kind === 'person' ? `${whoOf(r)} (${r.siteName ?? 'the country'})` : whoOf(r);
}

/** What is left to do in the part under way, in words. */
export function todoLines(q: Quest, part: Part | undefined, c: TellingContext): string[] {
  if (!part) return [];
  return part.tasks.map((k) => {
    const opt = k.optional ? ' (if you can)' : '';
    if (k.done) return `${k.label}: done.`;
    switch (k.type) {
      case 'collect':
      case 'make': return `${k.label}, to ${toWhom(q, k.deliverTo)}${opt}: you carry ${Math.min(c.carried(k), k.count ?? 1)}.`;
      case 'defeat': {
        if (k.foe) return `${k.label}${opt}: ${c.foe?.(k.foe) ?? 'where, nobody can say'}.`;
        // Where to find it (from review, 11 December 2026): where it lairs, and where it comes by night.
        const where = k.lair ? (k.byNight ? ` It comes by night to ${k.lair.name ?? 'the place'}, ${c.distWords(k.lair)}: wait for it there after dark.` : ` It lairs at ${k.lair.name ?? 'its place'}, ${c.distWords(k.lair)}: hunt it there.`) : '';
        const also = k.ambush ? ` Or wait for it after dark at ${k.ambush.name ?? 'where it struck'}, ${c.distWords(k.ambush)}.` : '';
        return `${k.label}${opt}: ${k.got ? `${num(k.got)} of ${num(k.count ?? 1)} so far` : 'not yet'}.${where}${also}`;
      }
      case 'retrieve': {
        const r = k.role ? q.roles[k.role] : null;
        return `${k.label}${r?.state === 'found' ? ' (they are found; round them up)' : r?.state === 'driven' ? ' (you have them with you)' : ''}.`;
      }
      case 'deliver': return k.siteId ? `${k.label}, and leave it at an inn, tavern, market or hall there.` : `${k.label}.`;
      case 'survive': return `${k.label}: ${Math.max(0, Math.ceil(((k.since ?? 0) + (k.seconds ?? 0) - c.now) / 86400))} days more.`;
      case 'explore': return k.leads ? `${k.label}: follow the leads.` : `${k.label.replace(/ seen$/, '')}: go and see it, ${c.distWords(k)}.`;
      case 'protect': {
        if (k.since === undefined) return `${k.label}: go there${k.between ? ', and be there after dark' : ''}, ${c.distWords(k.spot ?? {})}.`;
        const left = Math.max(0, Math.ceil((k.since + (k.seconds ?? 0) - c.now) / 3600));
        return `${k.label}: ${left ? `${num(left)} hour${left === 1 ? '' : 's'} more` : 'until they are beaten off'}.`;
      }
      case 'rescue': return `${k.label}: ${k.spot?.name ?? k.at?.name ?? 'the place'}, ${c.distWords(k.spot ?? k.at ?? {})}.${k.held?.how === 'bound' ? ' (By night, all but one of them sleep.)' : ' (Beyond the first of its rooms.)'}`;
      case 'sabotage': return k.spot ? `${k.label}, ${c.distWords(k.spot)}${k.spot.stores && k.got ? `: ${num(k.spot.stores.length)} left` : ''}. (By night, all but one of them sleep.)` : `${k.label}, by the skill menu, close by the house${k.role && c.home(q.roles[k.role]?.id ?? '') ? ' (marked on the town\'s plan)' : ''}.`;
      case 'perform':
      case 'work': return `${k.label}, for ${toWhom(q, k.role)}${k.between ? `, between ${hourWords(k.between[0])} and ${hourWords(k.between[1])}` : ''}${(k.count ?? 1) > 1 ? `: ${k.got ? num(k.got) : 'none'} of the ${num(k.count!)} days done` : ''}.`;
      case 'investigate': return `${k.label}: search there.`;
      case 'escort': {
        const es = q.escort;
        const how = !es ? 'they will go with you' : es.mode === 'wait' ? 'they wait where you left them' : es.mode === 'alone' ? 'they have gone on alone' : es.apart !== undefined ? 'they have fallen behind: go back for them' : 'they go with you';
        return `${k.label}, ${c.distWords(k.deliverTo ? q.roles[k.deliverTo] ?? {} : {})}: ${how}.`;
      }
      case 'talk': {
        const r = k.role ? q.roles[k.role] : null;
        if (r?.kind !== 'person') return `${k.label}${opt}.`;
        const w = c.home(r.id);
        return `${k.label}${opt}. ${w ? (w.fuzzM ? `You were told roughly where they live in ${w.siteName} (marked on its plan).` : `You know where they live in ${w.siteName} (marked on its plan).`) : `Ask the townsfolk of ${r.siteName ?? 'their town'}, or at an inn, where they live.`}`;
      }
      default: return `${k.label}${opt}.`;
    }
  });
}

/** The leads of a part: where they point, and what was found. */
export function leadLines(part: Part | undefined, c: TellingContext): { text: string; where: string; found?: string }[] {
  return (part?.tasks ?? []).flatMap((k) => (k.leads ?? []).map((l: Lead) => ({ text: l.text, where: c.distWords(l), ...(l.found ? { found: l.found } : {}) })));
}
