/**
 * The cursed seen (21 December 2026; the user's ask, after Stage V2): vampires and weres, the
 * wanderer among them, are known for what they are only where someone saw them; otherwise it is as
 * good as a disguise. Held by the casting (game/magic/magic.ts, `Spellcasting.sightings`).
 *
 * - **A sighting** is kept by the town: of a vampire or a were, who it was (a person's id, the
 *   wanderer, or '' for one not known), whether they were known by face ("outed"), and when.
 *   - **Outed**: one of the folk seen fighting with fangs or feeding, or changing under the moon, or
 *     named by the wanderer (who knows them for one: True Seeing, a tower's master, kin, one risen);
 *     the wanderer seen drinking, seen changing, or known by face by one who has met them.
 *   - **Not known by face**: the wanderer's monstrous face from Starved on (a disguise: "the vampire of
 *     the town"), the beast unseen at its change; a vampire's pale sleepers.
 * - **The outed** are set on by the watch wherever they see them in that town, and the folk who see
 *   them run crying for the watch.
 * - **The talk**: the town talks of its sightings (and the towns about of theirs); the watch post a
 *   bounty on the town's vampire or were (game/quests/tpl-places.ts: `watch_vampire`, `watch_were`),
 *   paid for one of its kind destroyed; and the hunters come (game/events/slayers.ts), and search out
 *   a hidden one.
 */
import { SIGHTING_DAYS, RUMOUR_DAYS, HUNTERS_SEARCH } from '../../rules/vampirism';
import { chebXY } from '../../util';
import { callName, healthOf, isWatch } from '../../world/folk-fight';
import type { Resident } from '../../world/population';
import type { PlaySession } from '../session';

const DAY = 86400;
export type CursedKind = 'vampire' | 'were';

export interface Sighting {
  town: string;
  townName: string;
  kind: CursedKind;
  /** A person's id, 'wanderer', or '' (not known who). */
  who: string;
  /** The name told of them (a person's, or none). */
  name?: string;
  outed: boolean;
  at: number;
  dead?: boolean;
}

export interface SightingsSave {
  list?: Sighting[];
}

export class Sightings {
  list: Sighting[] = [];
  /** The next search of a company of hunters, by its event id; those already set running (not saved). */
  private searchAt = new Map<string, number>();
  private fled = new Set<string>();
  private watchSet = new Set<string>();

  constructor(private readonly s: PlaySession) {}

  private get g() {
    return this.s.game;
  }

  private town(): { id: string; name: string } | null {
    return this.s.justice.settlement();
  }

  /** What one of the folk is, if cursed: a vampire, or a were. */
  kindOf(r: Resident): CursedKind | null {
    return this.s.magic.vamp.folk.isVampire(r) ? 'vampire' : this.s.magic.lycan.folk.isWere(r) ? 'were' : null;
  }

  /** A sighting in the town about (none out of a town). Returns whether it newly outed them. */
  seen(kind: CursedKind, who: string, outed: boolean, name?: string): boolean {
    const t = this.town(), now = this.g.time;
    if (!t) return false;
    const was = this.list.find((x) => x.town === t.id && x.kind === kind && x.who === who && !x.dead);
    if (was) {
      const fresh = outed && !was.outed;
      was.at = now;
      was.outed = was.outed || outed;
      if (name) was.name = name;
      return fresh;
    }
    this.list.push({ town: t.id, townName: t.name, kind, who, ...(name ? { name } : {}), outed, at: now });
    return outed;
  }

  /** Whether one is known by face for what they are in the town about. */
  outed(who: string, kind?: CursedKind): boolean {
    const t = this.town();
    return !!t && this.list.some((x) => x.town === t.id && x.who === who && x.outed && !x.dead && (!kind || x.kind === kind));
  }

  /** The live sightings of a kind in the town about (lately). */
  haunted(kind: CursedKind): Sighting[] {
    const t = this.town(), now = this.g.time;
    return t ? this.list.filter((x) => x.town === t.id && x.kind === kind && !x.dead && now - x.at < SIGHTING_DAYS * DAY) : [];
  }

  /** One of the cursed slain (game/law/justice.ts, personDied; the wanderer cured or dead): their sightings end. Returns their kind, if they were seen as one. */
  slain(who: string): CursedKind | null {
    let kind: CursedKind | null = null;
    for (const x of this.list) if (x.who === who && !x.dead) {
      x.dead = true;
      kind = x.kind;
    }
    return kind;
  }

  /** The wanderer cured: the towns' tales of them are let go (the watch no longer set on them). */
  forget(who: string, kind: CursedKind): void {
    this.list = this.list.filter((x) => !(x.who === who && x.kind === kind));
  }

  /** Outs one of the folk where others see them: the watch come, the rest run. Returns whether it was news. */
  out(r: Resident, kind: CursedKind, why: string): boolean {
    const fresh = this.seen(kind, r.p.id, true, r.p.name);
    if (fresh && this.g.isVisible(r.x, r.y)) this.g.say(`"${kind === 'vampire' ? 'Vampire' : 'Were'}!" The cry goes up: ${callName(r, this.s.people.opinions)} ${why}.`, undefined, 'hurt');
    return fresh;
  }

  /** The wanderer known by face for what they are, in the town about. */
  outWanderer(kind: CursedKind, why: string): void {
    if (this.seen(kind, 'wanderer', true)) this.g.say(`${why}: here, now, they know you for ${kind === 'vampire' ? 'one of the dead that walk' : 'a were'}.`, undefined, 'hurt');
  }

  // ---- As time passes -------------------------------------------------------------------------------

  tick(now: number): void {
    const g = this.g, s = this.s;
    if (s.state.mode !== 'local' || !this.town()) return;
    const people = [...s.people.all()].filter((r) => r.present && r.z === g.z && !healthOf(r, now).dead);
    // The outed among the folk: the watch set on them; the rest run.
    for (const r of people) {
      const k = this.kindOf(r);
      if (!k) continue;
      // A vampire fighting bares its fangs, and is seen for what it is.
      if (k === 'vampire' && r.fight && this.s.justice.witnesses(r).length) this.out(r, 'vampire', 'bares long fangs in the fight');
      if (!this.outed(r.p.id, k)) continue;
      for (const w of this.s.justice.witnesses(r)) {
        if (w.plight || chebXY(w.x, w.y, r.x, r.y) > 10) continue;
        // The watch and the hunters come to kill it (one coming to take it in hand, to kill now).
        if (isWatch(w) || /hunter|slayer/.test(w.p.trade)) {
          if (!w.fight || (w.fight.foe === r.p.id && w.fight.intent !== 'kill')) s.strife.start(w, 'kill', r.p.id, now);
        } else if (w.fight) continue;
        else if (!this.fled.has(w.p.id) && chebXY(w.x, w.y, r.x, r.y) <= 6 && !this.kindOf(w)) {
          this.fled.add(w.p.id);
          s.strife.flee(w, g, true, { x: r.x, y: r.y });
        }
      }
    }
    // The wanderer, where they are known by face: the watch set on them on sight, the rest run.
    for (const kind of ['vampire', 'were'] as CursedKind[]) {
      if (!this.outed('wanderer', kind) || s.state.dead) continue;
      for (const w of s.justice.seers(g.px, g.py, g.z)) {
        if (w.fight || w.plight || this.kindOf(w)) continue;
        if (isWatch(w) || /hunter|slayer/.test(w.p.trade)) {
          if (this.watchSet.has(w.p.id)) continue;
          this.watchSet.add(w.p.id);
          s.strife.start(w, 'kill', 'player', now);
          if (w.fight && g.isVisible(w.x, w.y)) g.say(`"That is the ${kind}!" ${callName(w, s.people.opinions)} cries, and comes at you.`, undefined, 'hurt');
        } else if (!this.fled.has(w.p.id) && chebXY(w.x, w.y, g.px, g.py) <= 6) {
          this.fled.add(w.p.id);
          s.strife.flee(w, g, true, { x: g.px, y: g.py });
        }
      }
    }
  }

  /**
   * A company of hunters in a town (game/events/slayers.ts): they set on the outed of their prey
   * they see; a hidden one in the town they search out (a chance an hour), and out it.
   */
  hunt(eventId: string, hunters: Resident[], kind: CursedKind): void {
    const g = this.g, s = this.s, now = g.time;
    if (!hunters.length || !this.town()) return;
    const prey = [...s.people.all()].filter((r) => r.present && r.z === g.z && this.kindOf(r) === kind && !healthOf(r, now).dead);
    for (const r of prey) {
      if (!this.outed(r.p.id, kind)) {
        const next = this.searchAt.get(eventId) ?? now + 1800;
        if (now < next) {
          this.searchAt.set(eventId, next);
          continue;
        }
        this.searchAt.set(eventId, now + 3600);
        if (g.dice.random() >= HUNTERS_SEARCH) continue;
        this.seen(kind, r.p.id, true, r.p.name);
        g.say(`Word runs through ${this.town()!.name}: the hunters have found ${kind === 'vampire' ? 'one of the dead that walk' : 'a were'} among the folk: ${r.p.name}, the ${r.p.trade}.`, undefined, 'hurt');
      }
      for (const h of hunters) if (!h.fight && !h.plight) s.strife.start(h, 'kill', r.p.id, now);
    }
  }

  // ---- The talk ---------------------------------------------------------------------------------------

  /** What the folk say (game/town/talking.ts): this town's sightings, and the towns about. */
  rumours(): string[] {
    const t = this.town(), now = this.g.time, out: string[] = [];
    const recent = this.list.filter((x) => now - x.at < RUMOUR_DAYS * DAY);
    for (const x of recent) {
      const them = x.kind === 'vampire' ? 'one of the dead that walk' : 'a were';
      if (t && x.town === t.id) {
        if (x.dead) out.push(x.kind === 'vampire' ? `The vampire that walked among us is destroyed, praise be${x.name && x.who !== 'wanderer' ? `: it was ${x.name}` : ''}.` : `The were is dead at last, they say${x.name && x.who !== 'wanderer' ? `: it was ${x.name}` : ''}.`);
        else if (x.outed && x.who === 'wanderer') out.push(`They say the stranger who came lately is ${them}. The watch would pay to see it dead.`);
        else if (x.outed && x.name) out.push(`They say ${x.name} is ${them}, and the watch are hunting ${x.kind === 'vampire' ? 'the thing' : 'them'}.`);
        else out.push(x.kind === 'vampire' ? 'Something with a grey face and red eyes was seen in the lanes by night. A vampire, folk say, and they bar their doors.' : 'A great beast was seen running on two legs under the moon. A were, folk say: one of us, by day.');
      } else if (!x.dead) out.push(`In ${x.townName}, they say, ${them} walks among the folk${x.outed && x.name && x.who !== 'wanderer' ? `: ${x.name}` : ''}.`);
    }
    return [...new Set(out)].slice(0, 3);
  }

  // ---- Saving ---------------------------------------------------------------------------------------

  export(): SightingsSave {
    return this.list.length ? { list: this.list.map((x) => ({ ...x })) } : {};
  }

  import(d: SightingsSave | undefined): void {
    this.list = (d?.list ?? []).map((x) => ({ ...x }));
    this.searchAt.clear();
    this.fled.clear();
    this.watchSet.clear();
  }
}

