/**
 * Sigils and names of power (docs/design/magic.md, Stage M7; the rules: rules/sigils.ts).
 *
 * - **Names known:** the people who have told the wanderer their name are remembered with their
 *   people and their home. Among a people who keep a hidden true name (one in four), the name they
 *   go by is not the true one: it is learnt from them (one who thinks well of the wanderer, 40 or
 *   more), or from one of their household (25 or more), in talk.
 * - **Drawing a sigil** (the Sigils window, from the cast window): an hour with a writing kit, and
 *   Reading 45 in the people's script; it gives a sigil of the one named. One drawn from a name
 *   that is not the true one is no less a sigil to look at: its maker may not know it is useless.
 * - **Through a sigil** (the named emit, cast at "the one named" in the cast window): a curse laid
 *   at any distance (it lies on them wherever they are); a scrying (where they are, how they are,
 *   what they do, what they think of the wanderer); a calling (the one named, if near enough to
 *   come, resists on their will, a little less for the sigil, and else comes: a friend gladly, one
 *   who hates the wanderer to fight). A sigil of a false name finds no one.
 * - **Found spell books** are written in a people's script (game/magic/magic.ts, `fill`): decoding a
 *   spell in one needs Reading 30 in it (game/magic/teaching.ts).
 *
 * Proposed numbers, to tune in play.
 */
import { Skills, type SpellData } from '../../actors/components/index';
import { Inventory } from '../../actors/items/inventory';
import { makeItem, type Item } from '../../actors/items/item';
import { CULTURES } from '@worldforge/core/names/cultures';
import { hidesNames, namedUse, SIGIL_READING, trueNameOf } from '../../rules/sigils';
import { fullName, healthOf } from '../../world/folk-fight';
import { opinionWords } from '../../world/opinions';
import type { Resident } from '../../world/population';
import { FieldWork } from '../field/fieldwork';
import { cap, cheb } from '../../util';

/** A name known: whose, the name they go by, their people, and their true name where it is hidden and has been learnt. */
export interface NameRec {
  id: string;
  name: string;
  given: string;
  culture?: number;
  homeName?: string;
  trueName?: string;
}

/** A person called: whom, and until when they come. */
interface Call {
  id: string;
  until: number;
}

export interface SigilsSave {
  names?: NameRec[];
}

/** How long a sigil takes to draw (s), how near the one called must be to come (tiles), and how long they try (s). */
const DRAW_S = 3600, CALL_NEAR = 90, CALL_S = 1800;
/** What a sigil adds to the spell against the will of the one named. */
const SIGIL_POWER = 3;

export class Sigils extends FieldWork {
  readonly names = new Map<string, NameRec>();
  private calls: Call[] = [];

  // ---- Names --------------------------------------------------------------------------------------

  /** The name a sigil of someone would be drawn from (their true one, where it is known or not hidden), and whether it is true. */
  drawnName(rec: NameRec): { name: string; truthful: boolean } {
    if (!hidesNames(rec.culture)) return { name: rec.name, truthful: true };
    return rec.trueName ? { name: rec.trueName, truthful: true } : { name: rec.name, truthful: false };
  }

  /** Remembers a person who has told the wanderer their name. */
  private remember(r: Resident): void {
    const old = this.names.get(r.p.id);
    this.names.set(r.p.id, { ...(old ?? {}), id: r.p.id, name: fullName(r), given: r.p.given, culture: r.p.culture, homeName: r.p.homeName ?? old?.homeName });
  }

  /** In talk (game/town/conversation.ts): whether a person would tell their own hidden true name, and does. */
  mayTellTrue(r: Resident): boolean {
    const rec = this.names.get(r.p.id);
    return !!rec && hidesNames(rec.culture) && !rec.trueName && this.s.people.opinions.of(r.p.id, this.g.time) >= 40;
  }

  tellTrue(r: Resident): string {
    const rec = this.names.get(r.p.id);
    if (!rec || !this.mayTellTrue(r)) return '';
    rec.trueName = trueNameOf(r.p.id, rec.culture);
    return `They look about, then lean close: "Among my people we do not say it, but you are a friend. My true name is ${rec.trueName}."`;
  }

  /** The names known of one's household whose true names they would tell (25 or more). */
  householdTrue(r: Resident): NameRec[] {
    if (this.s.people.opinions.of(r.p.id, this.g.time) < 25) return [];
    const kin = [...this.s.people.all()].filter((x) => x !== r && x.p.household === r.p.household).map((x) => x.p.id);
    return [...this.names.values()].filter((n) => kin.includes(n.id) && hidesNames(n.culture) && !n.trueName);
  }

  tellHousehold(r: Resident): string {
    const list = this.householdTrue(r);
    if (!list.length) return '';
    for (const n of list) n.trueName = trueNameOf(n.id, n.culture);
    return `They tell you, low: ${list.map((n) => `${n.given}'s true name is ${n.trueName}`).join('; ')}.`;
  }

  // ---- Drawing ----------------------------------------------------------------------------------

  /** The wanderer's reading of a people's script. */
  private reading(culture: number | undefined): number {
    return culture === undefined ? 0 : this.s.player?.get(Skills)?.d.languages[String(culture)]?.read ?? 0;
  }

  whyNotDraw(rec: NameRec): string | null {
    if (!this.inv?.d.items.some((i) => i.def === 'writing_kit')) return 'You need a writing kit to draw a sigil.';
    const read = this.reading(rec.culture);
    if (read < SIGIL_READING) return `You must read ${CULTURES[rec.culture ?? -1]?.name ?? 'their people\'s'} script well (Reading ${SIGIL_READING}; you have ${Math.floor(read)}).`;
    return null;
  }

  /** Draws a sigil of one named (an hour). Returns whether it was drawn. */
  async draw(id: string): Promise<boolean> {
    const rec = this.names.get(id), why = rec ? this.whyNotDraw(rec) : 'You do not know that name.';
    if (!rec || why) return void this.s.say(why ?? ''), false;
    if (!(await this.spend(DRAW_S, `Drawing the sigil of ${rec.given}`, `sigil:${id}`))) return false;
    const { name, truthful } = this.drawnName(rec);
    const it = makeItem('sigil', { name: `sigil of ${rec.given}` });
    it.named = { pid: id, name, truthful, ...(rec.culture !== undefined ? { culture: rec.culture } : {}) };
    this.stow([it]);
    this.s.say(`You draw the sigil of ${name}, letter by letter on its rings, and close it.`);
    return true;
  }

  /** The sigils carried. */
  carried(): Item[] {
    return (this.inv?.d.items ?? []).filter((i) => i.named);
  }

  // ---- Through a sigil ----------------------------------------------------------------------------

  /** A spell sent through a sigil (game/magic/magic.ts, after the roll). Returns the telling. */
  castNamed(sp: SpellData, power: number, uid: string): string {
    const g = this.g, it = this.s.player?.get(Inventory)?.get(uid), n = it?.named;
    const use = namedUse(sp);
    if (!n || !use) return `You cast ${sp.name}, but you hold no sigil to send it through.`;
    if (!n.truthful || this.s.people.dead.has(n.pid)) return `You cast ${sp.name} through the sigil of ${n.name}. It goes out, and finds no one.`;
    const rec = this.names.get(n.pid);
    const r = [...this.s.people.all()].find((x) => x.p.id === n.pid) ?? null;
    const who = rec?.given ?? n.name;
    if (use === 'curse') {
      if (r) return this.s.cursing.lay(sp, power + SIGIL_POWER, [{ kind: 'person', r }], [r.x, r.y]).replace(/^You cast [^:]+/, `You cast ${sp.name} through the sigil`);
      const t = sp.curse!;
      this.s.cursing.people.set(n.pid, { type: t.type, lift: t.lift, by: this.s.magic.casterName(), byId: 'player', at: g.time });
      return `You cast ${sp.name} through the sigil of ${n.name}. Far off, ${who} shudders, and does not know why.`;
    }
    if (use === 'scry') {
      const op = this.s.people.opinions.of(n.pid, g.time);
      const mind = `They are ${opinionWords(op)}.`;
      if (!r) return `You cast ${sp.name} through the sigil, and see ${who} far off${rec?.homeName ? `, about ${rec.homeName}` : ''}, going about their life. ${mind}`;
      const h = healthOf(r, g.time);
      const state = r.fight ? 'fighting' : r.plight === 'fleeing' ? 'running' : r.where === 'asleep' ? 'asleep' : 'going about their day';
      const d = cheb(r, g.px, g.py);
      return `You cast ${sp.name} through the sigil, and see ${who}: ${d <= 1 ? 'beside you' : `${d} paces off`}, ${state}${h.d.wounds.length ? ', and hurt' : ''}${this.s.epidemics.sick.has(n.pid) ? ', and sick' : ''}. ${mind}`;
    }
    // A calling.
    if (!r || cheb(r, g.px, g.py) > CALL_NEAR) return `You cast ${sp.name} through the sigil. Far off, ${who} feels a pull toward you, but you are too far for them to come.`;
    if (this.s.magic.resists({ kind: 'person', r }, Math.max(1, power - SIGIL_POWER))) return `You cast ${sp.name} through the sigil. ${cap(who)} feels the pull, and shakes it off.`;
    this.calls = [...this.calls.filter((c) => c.id !== r.p.id), { id: r.p.id, until: g.time + CALL_S }];
    r.kept = 'follow';
    return `You cast ${sp.name} through the sigil. Somewhere near, ${who} stops, turns, and starts toward you.`;
  }

  /** Each turn: the names of those met are remembered; those called come. */
  tick(now: number): void {
    for (const r of this.s.people.all()) if (this.s.people.opinions.has(r.p.id, 'name') && !this.names.has(r.p.id)) this.remember(r);
    const g = this.g;
    for (const c of [...this.calls]) {
      const r = [...this.s.people.all()].find((x) => x.p.id === c.id);
      if (!r || c.until <= now || r.fight || (r.plight && r.plight !== 'fleeing')) {
        if (r?.kept === 'follow') delete r.kept;
        this.calls = this.calls.filter((x) => x !== c);
        continue;
      }
      if (cheb(r, g.px, g.py) <= 1) {
        delete r.kept;
        this.calls = this.calls.filter((x) => x !== c);
        const op = this.s.people.opinions.of(r.p.id, now);
        if (op <= -20) {
          this.s.strife.start(r, 'brawl', 'player', now);
          this.s.say(`${cap(r.p.given)} comes up to you, white with anger: "You called me, did you? Then here I am."`);
        } else this.s.say(`${cap(r.p.given)} comes up to you, puzzled: "I felt I had to come. What is it?"`);
        continue;
      }
      // A step toward the wanderer.
      let best: [number, number] | null = null, bd = cheb(r, g.px, g.py);
      for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]]) {
        const nx = r.x + dx, ny = r.y + dy, d = cheb({ x: nx, y: ny }, g.px, g.py);
        if (d < bd && g.map.passableAt(nx, ny, r.z) && !this.s.people.at(nx, ny, r.z) && !(nx === g.px && ny === g.py)) [best, bd] = [[nx, ny], d];
      }
      if (best) this.s.people.shoved(r, { x: best[0], y: best[1], z: r.z });
    }
  }

  // ---- Saving -----------------------------------------------------------------------------------

  export(): SigilsSave {
    return this.names.size ? { names: [...this.names.values()].map((n) => ({ ...n })) } : {};
  }

  import(d: SigilsSave | undefined): void {
    this.names.clear();
    for (const n of d?.names ?? []) this.names.set(n.id, { ...n });
    this.calls = [];
  }
}
