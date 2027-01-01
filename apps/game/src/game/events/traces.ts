/**
 * What events leave behind them (docs/design/quests.md, What is left; backlog N62; rules/traces.ts): the carter's cart, a house burnt out, a
 * grave, an empty fold, an army's old camp. Each is a place, on the ground and on the travel map, that ages and in the end is gone; there is
 * something to be done at each. The villages a great foe has burnt, and those fallen, are marked beside them.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { TILE_M } from '@worldforge/core/local/chunk';
import { objectId } from '@worldforge/core/local/tiles';
import { check, DC } from '../../actors/checks';
import { Skills } from '../../actors/components/index';
import { itemName, makeItem, type Item } from '../../actors/items/item';
import { AT, FINDS, LAID, PASSED_KM, PICKED_D, TRACES, type TraceIcon, type TraceKind } from '../../rules/traces';
import { cap, cheb, DAY, kmBetween, listAnd } from '../../util';
import { open } from '../quests/deeds';
import type { PlaySession } from '../session';

export interface Trace {
  id: string;
  kind: TraceKind;
  lon: number;
  lat: number;
  t: number;
  /** Whose it is or was, in words ("a carter called Arn"), and what is said of how it came to be. */
  who?: string;
  why?: string;
  /** Still held by those it belongs to (the event is on): no mark of it yet, and nothing to be done there. */
  held?: boolean;
  /** Known of; laid on the ground, and what was there before; searched, or paid respects to. */
  known?: boolean;
  at?: { x: number; y: number };
  was?: [number, number, number][];
  done?: boolean;
}
export interface TraceMark { id: string; name: string; note: string; lon: number; lat: number; icon: TraceIcon }

export class Traces {
  list: Trace[] = [];
  static readonly IDS: ReadonlySet<string> = new Set(['trace:search', 'trace:mend', 'trace:wood', 'trace:raise', 'trace:respects', 'trace:signs']);

  constructor(private readonly s: PlaySession) {}

  private get now(): number {
    return this.s.game.time;
  }
  private days(x: Trace): number {
    return (this.now - x.t) / DAY;
  }

  // ---- Left ----------------------------------------------------------------------------------------------

  /** Something left at a tile (by an event, `id` its own): there to be seen at once if the tile is by. */
  leave(kind: TraceKind, at: { x: number; y: number }, o: Partial<Trace> = {}): Trace {
    const ll = this.s.travel.frame.toLL([(at.x + 0.5) * TILE_M, -(at.y + 0.5) * TILE_M]), x: Trace = { id: `tr${this.list.length}-${Math.floor(this.now)}`, kind, lon: ll[0], lat: ll[1], t: this.now, ...o };
    this.list = this.list.filter((y) => y.id !== x.id);
    this.list.push(x);
    this.lay(x, at);
    return x;
  }
  /** Those it belonged to are gone from it: it is anybody's. */
  release(id: string): void {
    const x = this.list.find((y) => y.id === id);
    if (x?.held) Object.assign(x, { held: undefined, t: this.now, known: true });
  }
  /** Gone: mended and driven off, built up again, or fallen to nothing. */
  clear(id: string): void {
    const x = this.list.find((y) => y.id === id), g = this.s.game;
    if (!x) return;
    for (const [tx, ty, was] of x.was ?? []) g.map.setObjectAt(tx, ty, null, was);
    this.list = this.list.filter((y) => y !== x);
    if (x.was?.length) g.refresh();
  }
  private lay(x: Trace, at?: { x: number; y: number }): void {
    const g = this.s.game, e = { s: this.s };
    if (x.at || this.s.state.mode !== 'local' || g.z !== null) return;
    const p = this.s.travel.frame.fromLL(x.lon, x.lat), c = at ?? { x: Math.floor(p[0] / TILE_M), y: Math.floor(-p[1] / TILE_M) };
    if (cheb(c, g.px, g.py) > LAID || !g.map.loaded(c.x, c.y)) return;
    // The nearest open ground with room for the most of it.
    let best: { x: number; y: number } | null = null, most = 0;
    const set = TRACES[x.kind].set, room = (bx: number, by: number) => set.filter(([dx, dy]) => open(e, bx + dx, by + dy) && !(bx + dx === g.px && by + dy === g.py) && !this.s.people.at(bx + dx, by + dy, null)).length;
    for (let r = 0; r <= 12 && most < set.length; r += 2) for (let a = 0; a < (r ? 8 : 1); a++) {
      const bx = c.x + Math.round(Math.cos((a * Math.PI) / 4) * r), by = c.y + Math.round(Math.sin((a * Math.PI) / 4) * r), n = room(bx, by);
      if (n > most) [best, most] = [{ x: bx, y: by }, n];
    }
    if (!best) return;
    x.at = best;
    x.was = [];
    for (const [dx, dy, name] of set) {
      const id = objectId(name), tx = best.x + dx, ty = best.y + dy;
      if (!id || !open(e, tx, ty) || (tx === g.px && ty === g.py) || this.s.people.at(tx, ty, null)) continue;
      x.was.push([tx, ty, g.map.objectAt(tx, ty, null)]);
      g.map.setObjectAt(tx, ty, null, id);
    }
    g.refresh();
  }

  // ---- As time goes by -----------------------------------------------------------------------------------------

  /** Each turn on foot: what is by laid, and come upon. */
  turn(): void {
    const g = this.s.game;
    if (g.z !== null) return;
    for (const x of this.list) {
      this.lay(x);
      if (!x.known && !x.held && x.at && cheb(x.at, g.px, g.py) < 16 && (x.was ?? []).some(([tx, ty]) => g.isVisible(tx, ty))) {
        x.known = true;
        g.say(TRACES[x.kind].seen);
      }
    }
  }
  /** A step of travel: something passed, and seen from the way. */
  passed(): void {
    const [lon, lat] = this.s.travel.party();
    for (const x of this.list) if (!x.known && !x.held && kmBetween(lon, lat, x.lon, x.lat) < PASSED_KM) {
      x.known = true;
      this.s.game.say(`You pass ${TRACES[x.kind].name}, ${this.age(x)}. (Marked on the map.)`);
    }
  }
  tick(): void {
    for (const x of [...this.list]) if (!x.held && this.days(x) > TRACES[x.kind].days) this.clear(x.id);
  }
  private age(x: Trace): string {
    return TRACES[x.kind].ages.filter(([d]) => this.days(x) >= d).pop()![1];
  }

  /** For the travel map: what is known, and the villages burnt and fallen. */
  marks(): TraceMark[] {
    const s = this.s;
    return [
      ...this.list.filter((x) => x.known && !x.held).map((x) => ({ id: x.id, name: cap(TRACES[x.kind].name), note: `${this.age(x)}${x.why ? `; ${x.why}` : ''}`, lon: x.lon, lat: x.lat, icon: x.kind })),
      ...s.menaces.d.list.filter((m) => m.known).flatMap((m) => m.burnt.map((b) => ({ id: `burnt:${b.id}`, name: b.name, note: `burnt by ${m.who.by}'s men`, lon: b.lon, lat: b.lat, icon: 'village' as const }))),
      ...s.aftermath.marks(),
      ...[s.cataclysm.d.now, ...s.cataclysm.d.past].filter((c) => c?.known).flatMap((c) => (c!.fallen ?? []).map((b) => ({ id: `fallen:${b.id}`, name: b.name, note: `fallen to ${c!.name}`, lon: b.lon, lat: b.lat, icon: 'village' as const }))),
    ];
  }
  /** What is said of them in the country about. */
  news(): string[] {
    const [lon, lat] = this.s.travel.party();
    return this.list.filter((x) => !x.held && this.days(x) > 0.5 && this.days(x) < 40 && kmBetween(lon, lat, x.lon, x.lat) < 25).slice(-2).map((x) => ({
      cart: `There is a cart left out on the road. ${cap(x.who ?? 'Whoever had it')} walked home, they say, and is still walking about it.`,
      burnt: `${cap(x.who ?? 'Somebody')} lost the house and all that was in it. They are sleeping at a cousin's, seven to a bed.`,
      grave: `They buried somebody by the way. ${x.who ? `${cap(x.who)}, it was.` : 'Nobody knew the name.'} Lay there a day and a night, and people went by.`,
      fold: 'A whole flock gone in a night, over the hill. The child had been up and down the road asking for help.',
      camp: 'The soldiers have gone on. They took two geese and a gate.',
    })[x.kind]);
  }

  // ---- What can be done there -------------------------------------------------------------------------------------

  private by(x: number, y: number): Trace | undefined {
    const g = this.s.game;
    return g.z !== null ? undefined : this.list.find((t) => t.at && !t.held && cheb(t.at, x, y) <= AT && cheb(t.at, g.px, g.py) <= AT + 2);
  }
  actions(x: number, y: number): { id: string; label: string; why: string | null }[] {
    const t = this.by(x, y), out: { id: string; label: string; why: string | null }[] = [];
    if (!t) return out;
    const add = (id: string, label: string, why: string | null = null) => void out.push({ id: `trace:${id}`, label, why });
    if (t.kind === 'cart' || t.kind === 'camp') add('search', `Look through what was left (ten minutes)`, t.done ? 'You have been through it.' : null);
    if (t.kind === 'burnt') {
      add('search', 'Rake through the ashes (half an hour)', t.done ? 'You have been through it.' : null);
      add('raise', 'Help build it up again (Carpentry or Masonry, a day\'s work)');
    }
    if (t.kind === 'cart') {
      add('mend', 'Put the wheel back on, and have the cart (Carpentry, two hours)');
      add('wood', 'Break it up for firewood (an hour)');
    }
    if (t.kind === 'grave') add('respects', 'Stand by it a while', t.done ? 'You have done that.' : null);
    if (t.kind === 'fold') add('signs', 'Read the ground (Tracking)', t.done ? 'You have read what there is to read.' : null);
    return out;
  }
  async act(id: string, x: number, y: number): Promise<void> {
    const t = this.by(x, y), s = this.s, g = s.game, a = s.player, what = id.slice(6);
    if (!t || !a || this.actions(x, y).find((o) => o.id === id)?.why !== null) return;
    const work = async (min: number, label: string) => (await s.field.work(min * 60, label, { key: `${id}:${t.id}` })).done, sk = a.need(Skills);
    const put = (list: Item[]) => list.length && g.ground.put(g.px, g.py, list);
    switch (what) {
      case 'search': {
        if (!(await work(t.kind === 'burnt' ? 30 : 10, 'Looking through it'))) return;
        t.done = true;
        const r = mulberry32(hashString(`${s.o.settings.seed}#${t.id}#finds`)), late = t.kind !== 'burnt' && this.days(t) > PICKED_D;
        const got = FINDS[t.kind as 'cart'].flatMap(([def, p, n]) => (r() < p * (late ? 0.2 : 1) ? [makeItem(def, { qty: 1 + Math.floor(r() * n) })] : []));
        put(got);
        return g.say(got.length ? `You find ${listAnd(got.map((i) => itemName(i, true)))}. (At your feet.)` : late ? 'Others have been before you, and were thorough.' : 'There is nothing in it worth bending down for.');
      }
      case 'mend': {
        if (!(await work(120, 'Mending the cart'))) return;
        if (!check(a, 'carpentry', { difficulty: DC.routine, now: this.now }).ok) return g.say('You have it on, and it runs a yard, and it comes off again and goes away down the road by itself.');
        this.clear(t.id);
        put([makeItem('handcart')]);
        return g.say('It goes on, and it stays on. What is left of the cart is light enough to be pushed by one person, and there is nobody here but you. (A handcart, at your feet.)');
      }
      case 'wood':
        if (!(await work(60, 'Breaking up the cart'))) return;
        this.clear(t.id);
        put([makeItem('firewood', { qty: 4 }), makeItem('nails')]);
        return g.say('It comes apart more easily than you would like, for something people trusted their living to. (Firewood and nails, at your feet.)');
      case 'raise': {
        if (!(await work(480, 'Building'))) return;
        const skill = sk.effective('masonry') > sk.effective('carpentry') ? 'masonry' : 'carpentry', ok = check(a, skill, { difficulty: DC.routine, now: this.now, learn: 3 }).ok, town = s.justice.settlement();
        if (town) s.law.deed(town, 'helped build up a house that burnt', ok ? 20 : 10, this.now);
        s.reputation.deed('hero', ok ? 5 : 2, 3, undefined, undefined, 'built up a house that burnt');
        if (ok) this.clear(t.id);
        return g.say(ok ? `Others come, when they see somebody has started. By evening there are walls, and by dark there is a beam up. ${cap(t.who ?? 'The household')} stands in what will be the doorway and tries it for width.` : 'You get one wall up, and it is not the right one. They thank you all the same. It wants another day.');
      }
      case 'respects':
        if (!(await work(10, 'Standing by a grave'))) return;
        t.done = true;
        s.world.bus.send('actor.moodlet', { id: 'grave', text: t.why?.includes('you') ? 'Stood by the grave of one you left' : 'Stood by a grave', value: t.why?.includes('you') ? -3 : 1, until: this.now + DAY }, { to: a.id });
        return g.say(t.why?.includes('you') ? `${cap(t.who ?? 'Somebody')}. You had heard the voice, and gone on. There is not much to say to that, and nobody to say it to.` : `${cap(t.who ?? 'Somebody')}, the stone says. The wind goes over. You set it a little straighter.`);
      case 'signs': {
        if (!(await work(15, 'Reading the ground'))) return;
        const ok = check(a, 'tracking', { difficulty: DC.easy, now: this.now }).ok;
        t.done = ok;
        return g.say(ok ? `${cap(t.who ?? 'Beasts')} did this: in by the low hurdle, and out the same way, heavier. They went toward the high ground, and they will be back for the next flock.` : 'It has been trodden over since, by sheep, and people, and rain.');
      }
    }
  }

  export(): Trace[] | undefined {
    return this.list.length ? structuredClone(this.list) : undefined;
  }
  import(d: Trace[] | undefined): void {
    this.list = structuredClone(d ?? []);
  }
}
