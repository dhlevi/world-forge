/**
 * A notice board (docs/design/quests.md; game/quests.ts): the town's own troubles posted for anyone
 * to take up, the same through a week, standing in the square by the well or fountain. Anyone can
 * look at it; each notice is written in the town's language and script (game/town/writing.ts), and what
 * is made of it goes by how well that language is read: under 10, only the letters; 10 to 24, the
 * letters sounded out (with the words known from speaking it); 25 and over, read, with the words
 * understood in English among the rest; 60 and over, all of it. A notice is taken up once it is
 * read, or sounded out by one who speaks the language well enough to follow most of it.
 *
 * Below the work, the town's gossip and nonsense pinned up (game/town/gossip.ts), read the same way;
 * and its wanted posters (game/town/wanted.ts): a face anyone can see, and a price; the wanderer's
 * own among them, where they are wanted.
 */
import { reactive } from 'vue';
import { Screen } from '../engine/screens';
import { Skills } from '../actors/components';
import type { Contract, Offer } from '../game/story/contracts';
import type { Kind } from '../rules/contracts';
import type { Quest } from '../game/quests';
import { readerWith } from '../game/town/lettered';
import { gossipFor, type Gossip } from '../game/town/gossip';
import { postersFor, type Poster } from '../game/town/wanted';
import { readIn, written, type Written } from '../game/town/writing';
import type { SiteInfo, SitePlace } from '../worker/protocol';
import type { PlayScreen } from './play';
import NoticesView from './views/NoticesView.vue';
import { scrollKeys, scroller } from './scroll-keys';

/** Anything pinned to the board: a notice of work, or the town's gossip. */
export type Note = { id: string; title: string; text: string; names?: string[]; roles?: Quest['roles'] };

/** The names in a notice (its people and places), written as names (game/town/writing.ts, markNames). */
function namesIn(q: Note): string[] {
  if (q.names) return q.names;
  const out: string[] = [];
  for (const r of Object.values(q.roles ?? {})) {
    if (!r) continue;
    if (r.given) out.push(r.given);
    if (r.siteName) out.push(r.siteName);
  }
  return out;
}

export class NoticesScreen extends Screen {
  readonly view = NoticesView;
  popup = true;
  readonly state = reactive({ version: 0, said: '', shown: {} as Record<string, boolean> });
  private cache = new Map<string, { text: Written; title: Written }>();

  constructor(readonly play: PlayScreen, readonly site: SiteInfo, readonly place?: SitePlace) {
    super();
    this.reader = readerWith(play.session, site.cultureIndex)?.given ?? null;
  }

  private get skills(): Skills | undefined {
    return this.play.player?.get(Skills);
  }

  /** One of the company who can read this board out, by name. */
  readonly reader: string | null;

  /** Whether the wanderer can read at all. */
  get literate(): boolean {
    return !!this.skills?.literate();
  }

  /** The notices up this week (empty until the country about is known). */
  get notices(): Quest[] {
    void this.state.version;
    return this.play.session.quests.notices(this.site, this.place);
  }

  /** The gossip and nonsense pinned up besides (the same through the week). */
  get pinned(): Gossip[] {
    void this.state.version;
    return (this.gossip ??= gossipFor(this.play.session, this.site));
  }
  private gossip: Gossip[] | null = null;

  /** The wanted posters up (the town's outlaws this week, and the wanderer, where they are wanted). */
  get wanted(): Poster[] {
    void this.state.version;
    return (this.posters ??= postersFor(this.play.session, this.site));
  }
  private posters: Poster[] | null = null;

  /** Whether the board is still being read (the country about not yet known). */
  get reading(): boolean {
    void this.state.version;
    return !this.play.session.quests.countryOf(this.site.id);
  }

  /** Whether a notice is one the wanderer could not have read all of alone. */
  helped(q: Note): boolean {
    return !!this.reader && written(q.text, this.site.cultureIndex, this.skills, { names: namesIn(q) }).reading !== 'all';
  }

  /** A notice as written, and what the wanderer makes of it. */
  writing(q: Note): { text: Written; title: Written } {
    let w = this.cache.get(q.id);
    if (!w) {
      const names = namesIn(q);
      w = { text: written(q.text, this.site.cultureIndex, this.skills, { names }), title: written(q.title, this.site.cultureIndex, this.skills, { size: 26, names }) };
      // One of the company who reads the town's tongue reads it out, to one who cannot (game/town/lettered.ts).
      const by = w.text.reading !== 'all' ? this.reader : null;
      if (by) w = { text: { ...w.text, reading: 'all', read: q.text, understood: 1 }, title: { ...w.title, reading: 'all', read: q.title, understood: 1 } };
      this.cache.set(q.id, w);
    }
    return w;
  }

  /** What is scrawled under a notice by now, by others in the trade (game/story/rivals.ts). */
  trade(q: Quest): string | null {
    void this.state.version;
    return this.play.session.rivals.board(q)?.line ?? null;
  }

  /** Why a notice cannot be read (or sounded out), if it cannot. */
  why(q: Note): string | null {
    const w = this.writing(q).text;
    if (w.reading !== 'none') return null;
    return !this.literate && !w.tongue ? 'You cannot read.' : `It is written in ${w.tongue ?? 'a tongue you do not know'}, and you do not know its letters.`;
  }

  /** Why a notice read cannot be taken up, if it cannot: too little of it was understood. */
  whyNotTake(q: Note): string | null {
    // Those who post work will not deal with a known villain (game/law/reputation.ts).
    const shunned = this.play.session.reputation.shunned(this.play.session.reputation.scopeOf(this.site.id));
    if (shunned) return `Whoever posted it will have nothing to do with ${shunned}.`;
    const theirs = this.play.session.rivals.whyNot(q as Quest);
    if (theirs) return theirs;
    const w = this.writing(q).text;
    if (w.reading === 'all' || w.reading === 'some') return null;
    return w.reading === 'letters' && w.understood >= 0.6 ? null : 'You can sound out its letters, but not follow what it says.';
  }

  enter(): void {
    const q = this.play.session.quests;
    if (!q.countryOf(this.site.id)) void q.prepare(this.site.id, this.site.lon, this.site.lat).then(() => this.state.version++);
  }

  /** Reads a notice (a minute; reading teaches a little of the language). */
  read(q: Note): void {
    if (this.why(q) || this.state.shown[q.id]) return;
    this.state.shown[q.id] = true;
    this.play.advance(60);
    if (written(q.text, this.site.cultureIndex, this.skills).reading !== 'none') readIn(this.skills, this.site.cultureIndex);
    if ((q as Partial<Poster>).self) this.play.say('Your own face looks back at you from the board.');
  }

  take(q: Quest): void {
    if (!this.state.shown[q.id] || this.why(q) || this.whyNotTake(q)) return;
    this.state.said = this.play.session.quests.take(q);
    this.play.say(this.state.said);
    this.state.version++;
  }

  // ---- Notices of the wanderer's own (game/story/contracts.ts) ------------------------------------------------

  /** Whether the wanderer is writing one; and what is in it. */
  readonly draft = reactive({ on: false, kind: 'fetch' as Kind, def: 'log', n: 4, to: '', offer: '', uids: [] as string[], pay: 0, asked: '' });

  get own(): { c: Contract; line: string }[] {
    void this.state.version;
    const k = this.play.session.contracts;
    return k.at(this.site.id).map((c) => ({ c, line: k.line(c) }));
  }
  /** What can be asked of each kind: the kinds there is anything for. */
  get kinds(): Kind[] {
    void this.state.version;
    const l = new Set(this.asked.map((o) => o.kind));
    return (['fetch', 'carry', 'clear', 'pass', 'find', 'guard'] as Kind[]).filter((k) => k === 'fetch' || (k === 'carry' ? this.places(true).length > 0 : l.has(k)));
  }
  get asked(): Offer[] {
    void this.state.version;
    return this.play.session.contracts.offers(this.site);
  }
  places(sending: boolean) {
    void this.state.version;
    return this.play.session.contracts.places(this.site, sending);
  }
  loose() {
    void this.state.version;
    return this.play.session.contracts.loose();
  }
  pick(kind: Kind): void {
    Object.assign(this.draft, { kind, offer: this.asked.find((o) => o.kind === kind && !o.why)?.id ?? '', to: kind === 'fetch' || kind === 'carry' ? this.places(kind === 'carry')[0]?.id ?? '' : '', uids: [], asked: '' });
  }
  /** What is written so far, as an offer; the pay set to what is usual when it changes. */
  get offer(): Offer | null {
    const d = this.draft, k = this.play.session.contracts;
    void this.state.version;
    return d.kind === 'fetch' ? k.fetch(this.site, d.def, d.n, d.to) : d.kind === 'carry' ? k.carry(this.site, d.uids, d.to) : this.asked.find((o) => o.id === d.offer) ?? null;
  }
  /** One of the company who writes it for the wanderer, by name. */
  get scribe(): string | null {
    const w = this.play.session.contracts.writer(this.site);
    return w && w !== 'self' ? w.given : null;
  }
  whyNotPost(): string | null {
    return this.play.session.contracts.whyNot(this.offer, this.draft.pay, this.site);
  }
  post(): void {
    this.state.said = this.play.session.contracts.post(this.site, this.offer, this.draft.pay, [...this.draft.uids]);
    this.draft.on = false;
    this.play.advance(10 * 60);
    this.play.say(this.state.said);
    this.state.version++;
  }
  settle(c: Contract): void {
    const k = this.play.session.contracts;
    this.state.said = c.state === 'up' ? k.takeDown(c) : k.collect(c);
    this.play.say(this.state.said);
    this.state.version++;
  }

  key(e: KeyboardEvent): boolean {
    // (Writing: the keys are the pen's.)
    if (this.draft.on) {
      if (e.code === 'Escape') this.draft.on = false;
      return e.code === 'Escape';
    }
    if (scrollKeys(e, scroller('.notices'))) return true;
    if (e.code === 'Escape' || e.code === 'Enter') this.close();
    const n = /^Digit([1-9])$/.exec(e.code)?.[1];
    if (n) {
      // After the work, the gossip, then the wanted posters: read only.
      const gi = Number(n) - 1 - this.notices.length;
      if (gi >= 0) {
        const gp = gi < this.pinned.length ? this.pinned[gi] : this.wanted[gi - this.pinned.length];
        if (gp) this.read(gp);
        return true;
      }
      const q = this.notices[Number(n) - 1];
      if (!q) return true;
      if (!this.state.shown[q.id]) this.read(q);
      else if (q.state === 'offered') this.take(q);
    }
    return true;
  }
}
