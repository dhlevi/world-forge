/**
 * The life brought into play (docs/design/quests.md, The task log; characters.md, People in your
 * life; stage Q3). When a game begins or is loaded, the people of the character's ties are placed in
 * the world as residents of their towns (worker/ties.ts) and remembered as the character knows
 * them; when a new game begins, the start chosen at creation becomes its first quest, and the ties
 * give two to four obligations besides: debts (the creditor's terms, with interest, the creditor's
 * men and the law if left unpaid), a favour owed, a love who waits or was lost, a rival or a feud, and
 * family at home or a dead parent's affairs. A quiet start keeps the obligations without a quest; a
 * clean slate has neither.
 *
 * Proposed numbers, to tune in play.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { History, type Tie } from '../../actors/components/history';
import { Identity } from '../../actors/components/identity';
import { debtOf, isLost, isLove, tieKey, type StartHook } from '../../actors/creation/hooks';
import type { Told } from '../../world/opinions';
import type { TieFolk, TiePlaced } from '../../worker/protocol';
import { TEMPLATE_BY_ID } from '../quests/templates';
import type { Obligation, Quest, RoleRef } from '../quests';
import type { PlaySession } from '../session';

/** How the character regards each kind of tie at the start (their own opinion of the wanderer), and what each has told. */
const REGARD: Record<string, number> = { parent: 45, sibling: 45, love: 60, lost: 40, master: 30, contact: 25, friend: 35, debt: -5, rival: -30, feud: -30 };
const KNOWN: Record<string, Told[]> = {
  parent: ['name', 'trade', 'family', 'history', 'opinions', 'traits'], sibling: ['name', 'trade', 'family', 'history', 'opinions', 'traits'],
  love: ['name', 'trade', 'family', 'history', 'traits'], friend: ['name', 'trade', 'family', 'traits'], master: ['name', 'trade', 'history'],
  contact: ['name', 'trade'], debt: ['name', 'trade'], rival: ['name', 'trade'], feud: ['name'],
};
/**
 * What trouble at home costs (copper: the family's debt, or blood money in a feud), by the family's
 * standing (quest depth, from review, 10 December 2026): a peasant family owes what a peasant family
 * can run up; a noble house, a noble's debts. The day's roll moves it a quarter either way.
 */
export const FAMILY_STAKE: Record<string, number> = { peasant: 60, townsfolk: 90, clergy: 90, craftsman: 140, merchant: 260, minor: 420, noble: 800 };

/** At most so many obligations at the start, the first quest among them. */
const MOST = 4;

export class Life {
  /** Where the people of the character's life live (by tie key), as placed in the world. */
  readonly people = new Map<string, TiePlaced>();

  /** Where some of them live now, driven from their homes by a war (by tie key), and others so driven whom the wanderer knows (game/war/aftermath.ts). */
  readonly moved = new Map<string, string>();
  settlers: () => TieFolk[] = () => [];

  constructor(private readonly s: PlaySession) {}

  private get history(): History | undefined {
    return this.s.player?.get(History);
  }

  /** The settlement a tie lives in (its own, or the home's by name, or where the game began). */
  private siteOf(t: Tie): string {
    const now = t.name ? this.moved.get(tieKey(t)) : undefined;
    if (now) return now;
    if (t.who?.site) return t.who.site;
    const byName = t.who?.home ? this.s.o.sites?.find((x) => x.name === t.who!.home) : undefined;
    return byName?.id ?? this.s.o.site.id;
  }

  /** The people placed again, some of them having moved. */
  async place(): Promise<TiePlaced[]> {
    const placed = (await this.s.world.ties?.(this.folk())) ?? [];
    this.people.clear();
    for (const p of placed) this.people.set(p.key, p);
    return placed;
  }

  /** The living ties, as people to place in the world; and the settlers. */
  folk(): TieFolk[] {
    const out: TieFolk[] = this.settlers();
    for (const t of this.history?.d.ties ?? []) {
      if (t.alive === false) continue;
      // A friend who is kin (a sibling who stood by you) is the same person, placed once.
      if (t.kind !== 'parent' && t.kind !== 'sibling' && t.name && (this.history?.d.ties ?? []).some((x) => (x.kind === 'parent' || x.kind === 'sibling') && x.name === t.name)) continue;
      const unnamed = !t.name && (t.kind === 'feud' || t.kind === 'debt');
      if (!t.name && !unnamed) continue;
      const w = t.who;
      out.push({
        key: tieKey(t), kind: t.kind, siteId: this.siteOf(t),
        ...(t.name ? { name: t.name, given: t.name.split(' ')[0] } : {}),
        ...(w ? { female: w.female, age: w.age, ...(w.trade ? { trade: w.trade } : {}), look: { skin: w.skin, hair: w.hair, hairStyle: w.hairStyle, beard: w.beard, cloth: w.cloth } } : {}),
        ...(t.kind === 'parent' || t.kind === 'sibling' ? { family: true } : {}),
      });
    }
    return out;
  }

  /**
   * Brings the life into play: the people placed and remembered, and for a new game its first
   * quest and its obligations.
   */
  async begin(isNew: boolean): Promise<void> {
    if (!this.s.world.ties || !this.folk().length) {
      if (isNew) await this.obligations([]);
      return;
    }
    const placed = await this.place();
    // Remembered as the character knows them: their names, and what they think of the wanderer.
    const ops = this.s.people.opinions, now = this.s.game.time;
    for (const t of this.history?.d.ties ?? []) {
      const p = this.people.get(tieKey(t));
      if (!p || ops.knows(p.key, 'self')) continue;
      const kind = isLove(t) ? 'love' : isLost(t) ? 'lost' : t.kind;
      ops.add(p.key, p.name, kindWhy(kind), REGARD[kind] ?? 0, now, 365);
      ops.learn(p.key, p.name, KNOWN[kind === 'lost' ? 'love' : kind] ?? ['name'], now);
    }
    // The family's home, and a love's, are known.
    this.s.whereabouts.knowHomes();
    if (isNew) await this.obligations(placed);
  }

  /** What trouble at home costs this family (FAMILY_STAKE), moved by a roll (0 to 1). */
  stake(roll: number): number {
    const base = FAMILY_STAKE[this.s.player?.get(Identity)?.d.standing ?? 'townsfolk'] ?? 90;
    return Math.round((base * (0.75 + 0.5 * roll)) / 5) * 5;
  }

  /** A tie's person as a quest role (with their household to take their part, if they die). */
  role(t: Tie): RoleRef | null {
    const p = this.people.get(tieKey(t));
    if (!p) return null;
    const kin = t.kind === 'parent' || t.kind === 'sibling';
    const heirs = kin ? (this.history?.d.ties ?? []).filter((x) => x !== t && (x.kind === 'parent' || x.kind === 'sibling')).map((x) => this.people.get(tieKey(x))).filter((x): x is TiePlaced => !!x).map((x) => ({ id: x.key, name: x.trade, given: x.given })) : undefined;
    return { kind: 'person', id: p.key, name: p.trade, given: p.given, siteId: p.siteId, siteName: p.siteName, lon: p.lon, lat: p.lat, ...(heirs?.length ? { heirs } : {}) };
  }

  /** The first quest and the obligations of a new life (none for a clean slate). */
  private async obligations(placed: TiePlaced[]): Promise<void> {
    void placed;
    const h = this.history;
    if (!h) return;
    const start: StartHook = h.d.start ?? { id: 'quiet', kind: 'quiet', label: '', about: '' };
    if (start.kind === 'clean') return;
    const ties = h.d.ties, q = this.s.quests, seed = hashString(`${this.s.o.settings.seed}#life#${tieKey(ties[0] ?? { kind: 'friend', text: '' })}`);
    const rnd = mulberry32(seed);
    const made: Quest[] = [];
    const used = new Set<string>();
    const town = this.s.o.site.name;
    const living = ties.filter((t) => (t.kind === 'parent' || t.kind === 'sibling') && t.alive !== false && this.people.has(tieKey(t)));
    const add = (ob: Obligation | null, t?: Tie) => {
      if (!ob || made.length >= MOST) return;
      if (t) used.add(tieKey(t));
      const quest = q.fromObligation(ob);
      if (quest) made.push(quest);
    };
    /** The obligation a tie gives (featured: the first quest, with its urgency). */
    const obligationOf = (t: Tie, featured: boolean): Obligation | null => {
      const party = this.role(t);
      const key = tieKey(t);
      const words: Record<string, string> = { town: party?.siteName ?? town };
      if (debtOf(t) !== null && party) {
        return { id: `ob:${key}`, template: 'tpl_creditor_terms', party, amount: debtOf(t)!, what: t.name ? `the debt to ${t.name}` : 'the family\'s debts', words, ...(featured ? { dueDays: 7, featured } : {}) };
      }
      if (t.kind === 'contact' && party) return { id: `ob:${key}`, template: 'tpl_favour', party, amount: 20 + Math.round(rnd() * 40), what: 'a favour owed', words, featured };
      if (isLove(t) && party) return { id: `ob:${key}`, template: 'tpl_love_waits', party, amount: 0, what: 'word for a love', words: { ...words, why: featured ? ', and has written asking me to come back' : '' }, featured };
      if (isLost(t) && t.name && living[0]) {
        // The dead are not in the world: their part is their memory, and their grave.
        const kin = this.role(living[0]);
        const love: RoleRef = party ?? { kind: 'site', id: key, name: t.name, siteId: kin?.siteId ?? null, siteName: kin?.siteName };
        return kin ? { id: `ob:${key}`, template: 'tpl_lost_love', party: love, kin, amount: 0, what: 'a love lost', words, flags: t.alive !== false ? ['alive'] : [], featured } : null;
      }
      if (t.kind === 'rival' && party) {
        const since = /since (your|my) (.*)\.$/.exec(t.text)?.[2];
        return { id: `ob:${key}`, template: 'tpl_rival', party, amount: 0, what: 'a rival', words: { ...words, since: since ? `my ${since}` : 'long ago', why: featured ? ', and it must be answered' : '' }, featured };
      }
      if (t.kind === 'feud' && party) {
        const house = this.people.get(key)?.household ?? 'another family';
        return { id: `ob:${key}`, template: 'tpl_feud', party, amount: 100 + Math.round(rnd() * 100), what: 'a feud', words: { ...words, house, why: featured ? ', and blood has been spilt again' : '' }, featured };
      }
      return null;
    };
    const familyOb = (featured: boolean, dead?: Tie): Obligation | null => {
      const kin = living[0] && this.role(living[0]);
      if (!kin) return null;
      if (dead?.name) return { id: `ob:affairs:${tieKey(dead)}`, template: 'tpl_parent_affairs', party: kin, kin, amount: 20 + Math.round(rnd() * 60), what: 'a parent\'s affairs', words: { town: kin.siteName ?? town, parent: dead.name }, featured };
      const ill = living.find((t) => t.kind === 'parent');
      // An ill parent: their bedside, and the herbs they need (wherever the family is).
      if (featured && ill?.name) return { id: `ob:ill:${kin.id}`, template: 'tpl_family_ill', party: kin, kin, amount: 0, what: 'a parent ill', words: { town: kin.siteName ?? town, parent: ill.name }, featured };
      // Word home is owed only by one far from it (from play, 2 December 2026: pointless at home).
      if (!kin.siteId || kin.siteId === this.s.o.site.id) return null;
      return { id: `ob:family:${kin.id}`, template: 'tpl_family_visit', party: kin, kin, amount: this.stake(rnd()), what: 'family at home', words: { town: kin.siteName ?? town, why: 'My family waits to hear how I fare.' }, featured };
    };

    // The first quest: the start chosen.
    const tieFor = (k?: string) => ties.find((t) => tieKey(t) === k);
    switch (start.kind) {
      case 'debt': case 'love': case 'lost': case 'rival': case 'feud': {
        const t = tieFor(start.tie);
        if (t) add(obligationOf(t, true), t);
        break;
      }
      case 'family':
        add(familyOb(true));
        used.add('family');
        break;
      case 'affairs':
        add(familyOb(true, tieFor(start.tie)));
        used.add('family');
        break;
      case 'omen':
        await this.omen(made);
        break;
      case 'work':
        await this.work(made);
        break;
    }
    // The obligations besides: debts, a favour, a love, a rival or feud, and family.
    const order = [
      ...ties.filter((t) => debtOf(t) !== null),
      ...ties.filter((t) => t.kind === 'contact').slice(0, 1),
      ...ties.filter((t) => isLove(t) || isLost(t)).slice(0, 1),
      ...ties.filter((t) => t.kind === 'rival' || t.kind === 'feud').slice(0, 1),
    ];
    for (const t of order) if (!used.has(tieKey(t)) && this.people.has(tieKey(t))) add(obligationOf(t, false), t);
    if (!used.has('family')) {
      const dead = ties.find((t) => t.kind === 'parent' && t.alive === false && t.name);
      add(familyOb(false, dead));
    }
    if (made.length) this.s.game.say(`What you carry with you from your old life is in your journal (Shift+Q)${made.some((x) => x.featured) ? `, and first of all: ${made.find((x) => x.featured)!.title}` : ''}.`);
  }

  /** The ties of the life. */
  ties(): Tie[] {
    return this.history?.d.ties ?? [];
  }

  /** The living family in the world (parents and siblings). */
  family(): Tie[] {
    return this.ties().filter((t) => (t.kind === 'parent' || t.kind === 'sibling') && t.alive !== false && this.people.has(tieKey(t)));
  }

  /**
   * A rival or the head of a feuding house met again (game/events.ts): a quest to settle it with
   * them, unless one is in hand or it was settled in peace.
   */
  enmity(t: Tie, why: string): Quest | null {
    const party = this.role(t), key = tieKey(t), q = this.s.quests;
    if (!party) return null;
    const tpl = t.kind === 'feud' ? 'tpl_feud' : 'tpl_rival';
    const mine = q.list.filter((x) => x.template === tpl && x.giver.id === key);
    if (mine.some((x) => x.state === 'active' || (x.state === 'done' && /peace|wergild|warn/.test(x.facts[x.facts.length - 1]?.why ?? '')))) return null;
    const since = /since (your|my) (.*)\.$/.exec(t.text)?.[2];
    const words: Record<string, string> = { town: party.siteName ?? this.s.o.site.name, why, since: since ? `my ${since}` : 'long ago', house: this.people.get(key)?.household ?? 'another family' };
    return q.fromObligation({ id: `ob:${key}:${Math.floor(this.s.game.time)}`, template: tpl, party, amount: 100 + (hashString(key) % 100), what: t.kind === 'feud' ? 'a feud' : 'a rival', words });
  }

  /**
   * A letter from the life (game/events.ts, word from the life): from home that a parent is ill, a
   * creditor's reminder, a love writing again, or a contact asking a favour in return. Returns what it
   * says and what follows from it, or null if there is no one to write.
   */
  letter(roll: () => number): { from: string; text: string; then: () => Quest | null } | null {
    const q = this.s.quests, ties = this.ties(), now = this.s.game.time;
    const opts: { from: string; text: string; then: () => Quest | null }[] = [];
    const active = (tpl: string, id?: string) => q.active().some((x) => x.template === tpl && (!id || x.giver.id === id));
    const parent = ties.find((t) => t.kind === 'parent' && t.alive !== false && this.people.has(tieKey(t)));
    const kin = this.family()[0];
    if (parent && kin && !active('tpl_family_ill')) {
      const role = this.role(kin)!;
      opts.push({ from: role.given ?? 'home', text: `${parent.name} has fallen ill, and asks for you. The physician wants healing herbs for the fever. Come home to ${role.siteName} if you can.`, then: () => q.fromObligation({ id: `ob:ill:${role.id}:${Math.floor(now)}`, template: 'tpl_family_ill', party: role, kin: role, amount: 0, what: 'a parent ill', words: { town: role.siteName ?? '', parent: parent.name ?? 'Your parent' } }) });
    }
    // Trouble at home (quest depth, from 10 December 2026): asked to come home, to find it waiting.
    if (kin && !active('tpl_family_visit')) {
      const role = this.role(kin)!;
      if (role.siteId && role.siteId !== this.s.justice.settlement()?.id) opts.push({ from: role.given ?? 'home', text: `There is trouble at home, and it is more than we can bear alone. Come home to ${role.siteName} as soon as you can, and I will tell you all of it.`, then: () => q.fromObligation({ id: `ob:family:${role.id}:${Math.floor(now)}`, template: 'tpl_family_visit', party: role, kin: role, amount: this.stake(roll()), what: 'trouble at home', deep: true, words: { town: role.siteName ?? '', why: 'There is trouble at home, and the family has asked me to come.' } }) });
    }
    const debt = q.active().find((x) => x.template === 'tpl_creditor_terms');
    if (debt) {
      const who = debt.roles.creditor ?? debt.giver;
      opts.push({ from: who.given ?? who.name, text: `${who.given ?? who.name} has not forgotten the ${debt.words.amount} you owe, and would have it soon.`, then: () => {
        if (who.kind === 'person') this.s.people.opinions.add(who.id, who.name, 'waits to be paid', -3, now, 30);
        return null;
      } });
    }
    const love = ties.find((t) => isLove(t) && this.people.has(tieKey(t)));
    if (love && !active('tpl_love_waits')) {
      const role = this.role(love)!;
      opts.push({ from: role.given ?? love.name ?? 'someone', text: `I think of you, and wonder where the road has taken you. Come back to ${role.siteName} when you can.`, then: () => q.fromObligation({ id: `ob:${role.id}:${Math.floor(now)}`, template: 'tpl_love_waits', party: role, amount: 0, what: 'word for a love', words: { town: role.siteName ?? '', why: ', and has written again' } }) });
    }
    const contact = ties.find((t) => t.kind === 'contact' && this.people.has(tieKey(t)));
    const letterTpl = TEMPLATE_BY_ID.get('job_letter');
    if (contact && letterTpl && !q.active().some((x) => x.giver.id === tieKey(contact) && x.template === 'job_letter')) {
      const role = this.role(contact)!;
      opts.push({ from: role.given ?? contact.name ?? 'someone', text: `I would ask a favour of you in return, old friend: a sealed letter, to be carried for me. It waits for you with this one.`, then: () => {
        const h = this.s.quests.hereKey();
        const made = q.make(letterTpl, role, q.countryOf(h.key), hashString(`${role.id}#letter#${Math.floor(now / 86400)}`), h);
        if (made) q.take(made);
        return made;
      } });
    }
    return opts.length ? opts[Math.floor(roll() * opts.length)] : null;
  }

  /** The Omen's start: the ruin nearest the home that seems to answer the cards. */
  private async omen(made: Quest[]): Promise<void> {
    const h = this.history, site = this.s.o.site;
    const c = await this.s.quests.prepare(site.id, site.lon, site.lat);
    const t = TEMPLATE_BY_ID.get('tpl_omen');
    if (!t || !c || !h?.d.omen) return;
    const giver: RoleRef = { kind: 'site', id: 'omen', name: 'the cards', siteId: null };
    const q = this.s.quests.make(t, giver, c, hashString(`${this.s.o.settings.seed}#omen`), { lon: site.lon, lat: site.lat }, { words: { omen: h.d.omen } });
    if (!q) return;
    q.featured = true;
    this.s.quests.take(q);
    made.push(q);
  }

  /** Looking for work: the first notice on the board of the town where the life begins. */
  private async work(made: Quest[]): Promise<void> {
    const site = this.s.o.site;
    await this.s.quests.prepare(site.id, site.lon, site.lat);
    const r = await this.s.world.site(site.id, { lon: site.lon, lat: site.lat });
    const notice = r.site ? this.s.quests.notices(r.site)[0] : undefined;
    if (!notice) return;
    notice.featured = true;
    this.s.quests.take(notice);
    made.push(notice);
  }
}

function kindWhy(kind: string): string {
  return ({ parent: 'my own child', sibling: 'my own blood', love: 'the one I love', lost: 'the one I loved', master: 'once my pupil', contact: 'did me a good turn', debt: 'owes me money', rival: 'an old enmity', feud: 'of the family we are at feud with', friend: 'an old friend' } as Record<string, string>)[kind] ?? 'from the old days';
}
