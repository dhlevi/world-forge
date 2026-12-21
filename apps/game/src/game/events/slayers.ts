/**
 * Hunters of the things the people fear (docs/design/justice.md, J9; from play, 21 December 2026;
 * decided with the user: the hunters, their work, and an order to join).
 *
 * - **Who, and where:** a company of three (a captain and two), of four kinds, each where its prey is:
 *   - **witch-finders**, where witchcraft is forbidden (the place's magic: game/magic/magic.ts, `regard`);
 *   - **mage-hunters**, where sorcery is forbidden;
 *   - **vampire hunters**, where the undead haunt the country (its beasts: vampires, ghouls, wights);
 *   - **were-hunters**, in the wilds and on the roads, the more where wolves and werewolves run, and
 *     the more for one who bears the curse (game/magic/lycanthropy.ts).
 * - **The wanderer:** witch-finders and mage-hunters come to take one charged here with that magic,
 *   or known for a mage where it is forbidden (to the court: yield, or fight them). Were-hunters
 *   know the bite on one cursed, a chance on meeting (silver held to the skin), and at once one in
 *   the beast's shape: then they come to kill.
 * - **Talk:** what they hunt and how it is fought (the were's cures among it); work, a contract (as
 *   the boards give: a lair of the undead cleared, a beast's bounty); and asking to join their order
 *   (a faction: game/law/factions.ts), for one who can fight or track, and is not their prey.
 *
 * Proposed numbers, to tune in play.
 */
import type { Resident } from '../../world/population';
import { HUNTERS_FIND } from '../../rules/vampirism';
import { Skills } from '../../actors/components/index';
import { PRACTICE } from '../../rules/teaching';
import { TEMPLATE_BY_ID } from '../quests/templates';
import type { QuestOption, RoleRef } from '../quests';
import type { EventData, EventPerson, Events } from '../events';
import type { EventKindDef } from './kind';
import type { Faction } from '../../world/factions';
import { chebXY } from '../../util';

export type Prey = 'witch' | 'mage' | 'vampire' | 'were';

/** How often a company comes (weights), and how long before the same comes again (days). */
export const SLAYERS_W = { town: 2, road: 1.5, wilds: 1 }, SLAYERS_AGAIN_D = 5;
/** A were-hunter's silver finds the bite on one cursed, at meeting; the skill (any of fighting or tracking) an order asks. */
export const SILVER_FINDS = 0.35, JOIN_SKILL = 20;

const WORDS: Record<Prey, { order: string; band: string; one: string; lead: string; looks: string; lore: string; work: string[] }> = {
  witch: {
    order: 'the Witch-finders', band: 'witch-finders', one: 'witch-finder', lead: 'witch-finder general', looks: 'in black, with books of the faith at their belts and iron pricks for the witch-mark',
    lore: 'A witch works through the old ways: charms, curses, the spirits of the hedge. We look for the mark, the familiar, the spoiled milk and the sick child. Most who are named are not witches. Some are.',
    work: ['job_clear', 'job_bounty'],
  },
  mage: {
    order: 'the Mage-hunters', band: 'mage-hunters', one: 'mage-hunter', lead: 'captain of the mage-hunters', looks: 'in grey mail, cold iron at their wrists and a gag of leather at the captain\'s belt',
    lore: 'A sorcerer needs words and hands. Gag the one and bind the other, and the most dangerous of them is a frightened man. Cold iron troubles their works; distance troubles them more.',
    work: ['job_clear', 'job_bounty'],
  },
  vampire: {
    order: 'the Order of the Stake', band: 'vampire hunters of the Order of the Stake', one: 'vampire hunter', lead: 'master of the hunt', looks: 'with stakes of ash, silvered blades and garlands of garlic, and pale from keeping the night watches',
    lore: 'The dead that walk hate the sun and running water, and must be asked in. A stake holds them; fire and the sun finish them. Never meet one by night on its own ground.',
    work: ['job_clear'],
  },
  were: {
    order: 'the Silver Hounds', band: 'huntsmen of the Silver Hounds', one: 'were-hunter', lead: 'huntsman of the Silver Hounds', looks: 'with silvered spears, wolfsbane at their hats and hounds that will not stop growling',
    lore: 'The were is a man by day and a beast under the full moon, and the bite passes it on. Silver burns them; nothing else bites deep. The bitten can be saved: a great priest\'s unbinding, the death of the one that bit them before the third full moon, a wolfsbane draught drunk early (it may kill), or a temple\'s long rite.',
    work: ['job_bounty', 'job_clear'],
  },
};

const near = (ev: Events, e: EventData, d = 2) => {
  const g = ev.s.game, r = ev.resident(e.people[0].p.id);
  return r && r.z === g.z && chebXY(r.x, r.y, g.px, g.py) <= d ? r : null;
};

/** The prey a company may hunt here, by what the place forbids and what haunts the country. */
export function preyHere(ev: Events, where: 'road' | 'wilds' | 'town'): Prey[] {
  const s = ev.s, out: Prey[] = [];
  const site = s.settlementSite();
  for (const [school, stance] of Object.entries(site?.magic ?? {})) {
    if (stance !== 'forbidden') continue;
    const word = PRACTICE[school];
    if (word === 'witchcraft' && !out.includes('witch')) out.push('witch');
    else if (word === 'sorcery' && !out.includes('mage')) out.push('mage');
  }
  const beasts = s.quests.countryOf(s.quests.hereKey().key)?.beasts ?? [];
  // The dead that walk about, a vampire hidden in the town (its pale sleepers), or one in the wanderer's own blood (Stage V2).
  if (beasts.some((b) => /vampire|ghoul|wight|revenant/.test(b.id)) || s.magic.vamp.vampire() || (where === 'town' && (s.magic.vamp.folk.haunted() || s.magic.sightings.haunted('vampire').length > 0))) out.push('vampire');
  // (In a town only where a were has been seen: game/magic/sightings.ts.)
  if ((where !== 'town' && (beasts.some((b) => /wolf/.test(b.id)) || s.magic.lycan.cursed())) || (where === 'town' && s.magic.sightings.haunted('were').length > 0)) out.push('were');
  return out;
}

/** The order a company belongs to: one to each kind of prey in each realm. */
function orderOf(ev: Events, prey: Prey): Faction {
  const realm = ev.s.desertion.here();
  return { id: `order:slayers-${prey}@${realm?.id ?? 'wild'}`, kind: 'order', name: `${WORDS[prey].order}${realm ? ` of ${realm.name}` : ''}` };
}

const preyOf = (e: EventData): Prey => (e.tie?.split('|')[0] ?? 'were') as Prey;

export const SLAYERS: EventKindDef = {
  async place(ev, e, say) {
    const prey = preyHere(ev, e.where === 'town' ? 'town' : e.where === 'road' ? 'road' : 'wilds');
    if (!prey.length) return false;
    // One who bears the curse draws the were-hunters.
    // One named here for witchcraft or sorcery draws the witch-finders or mage-hunters (game/law/denounce.ts).
    const place = ev.s.justice.settlement();
    const named: Prey | undefined = place && ev.s.law.charged(place.id, 'witchcraft') && prey.includes('witch') ? 'witch' : place && ev.s.law.charged(place.id, 'sorcery') && prey.includes('mage') ? 'mage' : undefined;
    const p = named ?? (ev.s.magic.lycan.cursed() && prey.includes('were') ? 'were' : ev.s.magic.vamp.vampire() && prey.includes('vampire') ? 'vampire' : prey[e.seed % prey.length]);
    e.tie = `${p}|`;
    const w = WORDS[p];
    const lead = { part: 'captain', p: await ev.folk('slayer', w.lead, { rough: true, template: 'guard' }) };
    const men: EventPerson[] = [];
    for (let i = 0; i < 2; i++) men.push({ part: 'slayer', p: await ev.folk('slayer', w.one, { rough: true, template: 'guard' }) });
    e.people.push(lead);
    const r = ev.setDown(e, lead, 12, 22, true);
    if (!r) return false;
    for (const x of men) {
      e.people.push(x);
      const rx = ev.s.people.summon(x.p, ev.s.game, { x: r.x, y: r.y, z: null }, 1, 3, () => ev.s.game.dice.random());
      if (rx) x.p.plan = [{ from: 0, to: 24, act: 'work', place: 'out', at: { x: ev.s.game.px, y: ev.s.game.py, z: null } }];
    }
    say(`A company of ${w.band} comes ${r ? ev.dir(r).replace('to the', 'from the') : ''}, ${w.looks}.`);
    return true;
  },
  tick(ev, e) {
    const g = ev.s.game, s = ev.s, prey = preyOf(e);
    if (e.done === 'seize') {
      if (e.people.map((x) => ev.resident(x.p.id)).every((y) => !y?.fight)) ev.end(e);
      return;
    }
    // In a town, they hunt its vampire or were: the known set on, a hidden one searched out (game/magic/sightings.ts).
    if ((prey === 'vampire' || prey === 'were') && e.where === 'town' && e.done !== 'seize') {
      const hs = e.people.map((y) => ev.resident(y.p.id)).filter((y): y is Resident => !!y);
      s.magic.sightings.hunt(e.id, hs, prey);
      if (hs.some((y) => y.fight && y.fight.foe !== 'player')) return;
    }
    // The wanderer known by face here for the very thing they hunt: no questions asked.
    if ((prey === 'vampire' || prey === 'were') && s.magic.sightings.outed('wanderer', prey) && near(ev, e, 8)) {
      e.done = 'seize';
      e.ends = g.time + 3600;
      for (const y of e.people) {
        const ry = ev.resident(y.p.id);
        if (ry) s.strife.start(ry, 'kill', 'player', g.time);
      }
      g.say(`"There! That is the ${prey}!" The hunters close on you with ${prey === 'vampire' ? 'stakes and silver' : 'silvered spears'}.`, undefined, 'hurt');
      return;
    }
    for (const y of e.people) if (!e.done) y.p.plan[0].at = { x: g.px, y: g.py, z: null };
    // The beast in sight: the were-hunters know it at once.
    const beast = prey === 'were' && !!s.magic.lycan.me?.changed && !!near(ev, e, 10);
    const r = near(ev, e, 3);
    if (!r && !beast) return;
    if (e.done && !beast) return;
    e.done = e.done ?? 'met';
    e.ends = Math.min(e.ends, g.time + 1800);
    const lead = ev.resident(e.people[0].p.id);
    const name = lead?.p.given ?? 'The captain';
    const seize = (intent: 'arrest' | 'kill', said: string) => {
      e.done = 'seize';
      e.ends = g.time + 3600;
      for (const y of e.people) {
        const ry = ev.resident(y.p.id);
        if (ry) s.strife.start(ry, intent, 'player', g.time);
      }
      g.say(said, undefined, 'hurt');
    };
    if (prey === 'witch' || prey === 'mage') {
      const place = s.justice.settlement();
      const kind = prey === 'witch' ? 'witchcraft' : 'sorcery';
      if ((place && s.law.charged(place.id, kind)) || s.reputation.known('mage') >= 15) {
        return seize('arrest', `"${prey === 'witch' ? 'Witch' : 'Sorcerer'}," says ${name}, and the word is enough: they close about you, irons ready. "You will answer for your ${kind}." (Yield to go quietly.)`);
      }
      g.say(`${name} looks you over long and hard, then nods you on. "Keep to the faith, stranger. We are watching." (Talk to ${name}.)`);
      return;
    }
    if (prey === 'were' && s.magic.lycan.cursed()) {
      if (beast || g.dice.random() < SILVER_FINDS) return seize('kill', beast ? `"There! The beast!" cries ${name}. The Silver Hounds level their spears and come for you.` : `${name} takes your wrist, friendly enough, and touches a silver ring to it. The skin smokes. "Bitten," the huntsman breathes, and the spears come down. "Better dead than a beast."`);
    }
    // One of the dead that walk, met by the Order of the Stake (Stage V2): the thirst in the face, or a mirror and a silver coin.
    if (prey === 'vampire' && s.magic.vamp.vampire()) {
      const st = s.magic.vamp.stage();
      if ((st && st.id !== 'sated') || g.dice.random() < HUNTERS_FIND) return seize('kill', st && st.id !== 'sated' ? `${name} takes one look at your face and draws a stake. "Dead and walking," the hunter says. "Take it!"` : `${name} offers you a hand, a silver ring on it; your skin smokes where it touches. "One of them," the hunter breathes. "Stakes!"`);
    }
    g.say(`${name} raises a hand in greeting: hunters of ${prey === 'vampire' ? 'the dead that walk' : prey === 'were' ? 'weres' : 'what the faith forbids'}, passing through. (Talk to ${name}.)`);
  },
  options(ev, e, x): QuestOption[] {
    if (x.part !== 'captain' || e.done === 'seize') return [];
    const prey = preyOf(e), f = orderOf(ev, prey);
    const out: QuestOption[] = [{ id: `ev:${e.id}:lore`, label: `Ask what they hunt, and how it is fought` }];
    if (!e.quest) out.push({ id: `ev:${e.id}:work`, label: 'Ask whether they have work for another hunter' });
    if (!ev.s.factions.book.isMember(f.id)) out.push({ id: `ev:${e.id}:join`, label: `Ask to join ${f.name}`, why: whyNot(ev, prey) ?? null });
    return out;
  },
  acts: {
    lore(ev, e) {
      const x = e.people[0], prey = preyOf(e);
      const pale = prey === 'vampire' && ev.s.magic.vamp.folk.haunted() ? ' And there are pale sleepers in this town: one of them is here, among these people, smiling by day.' : '';
      return `${x.p.given} considers you. "${WORDS[prey].lore}${pale}"`;
    },
    work(ev, e) {
      const x = e.people[0], prey = preyOf(e), f = orderOf(ev, prey);
      const h = ev.s.quests.hereKey(), country = ev.s.quests.countryOf(h.key);
      const giver: RoleRef = { kind: 'person', id: x.p.id, name: WORDS[prey].one, given: x.p.given, means: 'middling', siteId: null, siteName: f.name };
      for (const id of WORDS[prey].work) {
        const t = TEMPLATE_BY_ID.get(id);
        const q = t ? ev.s.quests.make(t, giver, country, e.seed, h) : null;
        if (!q) continue;
        ev.s.quests.take(q);
        e.quest = q.id;
        ev.s.factions.book.deed(f, 'took a contract of ours', 3, ev.s.game.time);
        return `"There is always work." ${x.p.given} tells you of it. (${q.title})`;
      }
      return `"Not today. If we find more than we can kill, we will remember your face."`;
    },
    join(ev, e) {
      const x = e.people[0], prey = preyOf(e), f = orderOf(ev, prey);
      const why = whyNot(ev, prey);
      if (why) return why;
      ev.s.factions.book.join(f, 'asked', ev.s.game.time);
      return `${x.p.given} grips your arm. "Then you are one of ${f.name}. Our houses will know you, and our work will find you." You are made one of ${f.name}.`;
    },
  },
};

/** Why one may not join a company's order: its prey, or no skill with a weapon or in tracking. */
function whyNot(ev: Events, prey: Prey): string | undefined {
  const s = ev.s, sk = s.player?.get(Skills);
  if ((prey === 'witch' || prey === 'mage') && s.reputation.known('mage') >= 15) return 'They know you for a worker of magic; they will not have you.';
  if (prey === 'were' && s.magic.lycan.cursed()) return 'You bear the very curse they hunt; you dare not let them look too closely.';
  if (prey === 'vampire' && s.magic.vamp.cursed()) return 'You are the very thing they hunt; you dare not let them look too closely.';
  const best = Math.max(0, ...['longblades', 'shortblades', 'polearms', 'axes', 'archery', 'tracking'].map((k) => sk?.effective(k) ?? 0));
  if (best < JOIN_SKILL) return 'They take only those who can fight or track (a weapon, archery or Tracking).';
  return undefined;
}
