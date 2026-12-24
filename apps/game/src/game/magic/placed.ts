/**
 * Placed spells (docs/design/magic.md, Stage M4): a spell set on a tile, a door or a chest, hidden,
 * waiting for its condition (rules/cursing.ts, `WHEN_WORDS`).
 *
 * - **Setting:** cast with the placed emit on a tile beside the caster (or their own). A timed one
 *   lasts its time; a lasting one holds until dispelled, set with an anchor carried (a gemstone or
 *   a relic: rules/imbuing.ts), which is spent.
 * - **Going off:** someone crossing it (the wanderer as they step; people and beasts as they move),
 *   someone opening what is there (a door opened, or a thing taken from it), dusk or dawn; for
 *   anyone, or anyone but the one who set it. Then it rests a minute before it can go off again.
 * - **What it does:** a ward turns those who cross it back (the wanderer is thrown back, people
 *   turn and go, beasts take fright); a spell of sound is an alarm, heard about it and told to the
 *   one who set it wherever they are, waking them; anything else is cast on whoever set it off (or
 *   on the spot, a light at dusk).
 * - **Finding and dispelling:** searching (game/below/hidden.ts) finds one with Trapping against 15 and
 *   twice its power; Sense Magic finds all within its reach; Unbind of the Spirit dispels them on
 *   the tiles it reaches. One found is marked (a glyph) where the ground is bare.
 * - **The world's:** a mages' tower's outer doors are warded against those not let in, burning them
 *   and raising the house; some treasure in the places below is set with a glyph that goes off when
 *   it is taken.
 *
 * Proposed numbers, to tune in play.
 */
import { OBJECT_TILES, objectId } from '@worldforge/core/local/tiles';
import { check, type Mod } from '../../actors/checks';
import type { SpellData } from '../../actors/components/index';
import { itemName } from '../../actors/items/item';
import { propsOf } from '../../rules/magic';
import { anchorOf } from '../../rules/imbuing';
import { WHEN_WORDS } from '../../rules/cursing';
import { SIGIL_READING } from '../../rules/sigils';
import { Skills } from '../../actors/components/index';
import { LOUD } from '../../world/senses';
import { callName } from '../../world/folk-fight';
import { FieldWork } from '../field/fieldwork';
import { cap, cheb, chebXY } from '../../util';

/** A spell set on a tile. */
export interface Placed {
  id: number;
  x: number;
  y: number;
  z: number | null;
  spell: SpellData;
  power: number;
  owner: 'player' | 'npc';
  /** A house's door warded (game/town/households.ts): its building, whose people pass and who may let others in. */
  bid?: string;
  /** When it ends (game seconds; -1 lasting), and when it can next go off. */
  until: number;
  rest: number;
  found?: boolean;
  /** What lay on the tile at the last look: the object there, and how many things (for "open"). */
  obj?: number;
  n?: number;
}

/** How long a placed spell rests after it goes off (s), how near the wanderer they are watched (tiles), and how near a tower's doors are warded. */
const REST_S = 60, WATCH = 60, TOWER_NEAR = 24;
/** A tower's door glyph: a burning ward, raising the house. */
const TOWER_GLYPH: SpellData = { name: 'Glyph of Warding', effect: 'harm', elements: ['fire'], emit: 'placed', duration: 'lasting', power: 2, components: ['signs'], when: 'cross', who: 'others' };
/** The glyphs set on treasure below, and the chance a hoard has one. */
const HOARD_GLYPHS: SpellData[] = [
  { name: 'Glyph of Fire', effect: 'harm', elements: ['fire'], emit: 'placed', duration: 'lasting', power: 3, components: ['signs'], when: 'open', who: 'others' },
  { name: 'Glyph of Frost', effect: 'harm', elements: ['water'], form: 'frozen', emit: 'placed', duration: 'lasting', power: 3, components: ['signs'], when: 'open', who: 'others' },
  { name: 'Glyph of Sleep', effect: 'alter', elements: ['mind'], emit: 'placed', duration: 'lasting', power: 3, components: ['signs'], when: 'open', who: 'others' },
  { name: 'Glyph of Alarm', effect: 'create', elements: ['sound'], emit: 'placed', duration: 'lasting', power: 3, components: ['signs'], when: 'open', who: 'others' },
];
const HOARD_PCT = 0.2;

export class PlacedSpells extends FieldWork {
  list: Placed[] = [];
  private next = 1;
  /** The wanderer's tile at the last look (a ward throws them back to it). */
  private last: [number, number] | null = null;
  /** The sun's phase at the last look (for dusk and dawn). */
  private phase = '';
  /** An alarm that has rung for the wanderer, to stop their work or wake them (game/field/fieldcraft.ts). */
  private alarm: string | null = null;
  /** Towers' doors already warded (by tile). */
  private towers = new Set<string>();
  private towerAt = -1e9;

  // ---- Setting ----------------------------------------------------------------------------------

  /** Why a spell cannot be set now (null: it can): a lasting one needs an anchor carried. */
  whyNot(sp: SpellData): string | null {
    if (sp.duration !== 'lasting') return null;
    return this.anchor() ? null : 'A lasting spell must be set with an anchor: carry a gemstone or a relic.';
  }

  /** Spends the least anchor carried (a lasting spell, Permafrost, the raised dead); returns its name, or null if none. */
  spendAnchor(): string | null {
    const it = this.anchor();
    if (!it) return null;
    const name = itemName(it);
    if (it.qty > 1) it.qty--;
    else this.inv?.drop(it.uid);
    this.s.player?.changed();
    return name;
  }

  /** The anchor a lasting spell would spend (the least of those carried). */
  anchor() {
    return (this.inv?.d.items ?? []).filter((i) => anchorOf(i)).sort((a, b) => anchorOf(a)!.grade - anchorOf(b)!.grade)[0];
  }

  /** Sets a spell on a tile. Returns the telling. */
  set(sp: SpellData, power: number, x: number, y: number, lasts: number): string {
    const g = this.g;
    let anchor = '';
    if (sp.duration === 'lasting') {
      const it = this.anchor();
      if (!it) return `You cast ${sp.name}, but with nothing to anchor it, it will not hold.`;
      anchor = ` The ${itemName(it)} sinks into the ground with it.`;
      if (it.qty > 1) it.qty--;
      else this.inv?.drop(it.uid);
    }
    const obj = g.map.objectAt(x, y, g.z);
    this.list.push({ id: this.next++, x, y, z: g.z, spell: { ...sp, elements: [...sp.elements], components: [...sp.components] }, power, owner: 'player', until: sp.duration === 'lasting' ? -1 : g.time + lasts, rest: g.time + 5, found: true, obj, n: g.ground.at(x, y).length });
    this.s.player?.changed();
    const on = OBJECT_TILES[obj]?.name ?? 'none';
    const where = /door/.test(on) ? 'the door' : on === 'chest' ? 'the chest' : 'the ground';
    return `You set ${sp.name} on ${where}, to go off ${WHEN_WORDS[sp.when ?? 'cross']}${sp.who === 'others' ? ' (for anyone but you)' : ''}; its lines glow a moment and fade.${anchor}`;
  }

  /** Sets a glyph on a hoard below, now and then (game/below/below.ts). */
  guard(x: number, y: number, z: number | null, rnd: () => number): void {
    if (rnd() >= HOARD_PCT || this.list.some((p) => p.x === x && p.y === y && p.z === z)) return;
    const sp = HOARD_GLYPHS[Math.floor(rnd() * HOARD_GLYPHS.length)];
    const g = this.g;
    this.list.push({ id: this.next++, x, y, z, spell: sp, power: sp.power, owner: 'npc', until: -1, rest: 0, obj: g.map.objectAt(x, y, z), n: g.ground.at(x, y).length });
  }

  // ---- Going off --------------------------------------------------------------------------------

  /** Whether a placed spell is at work now. */
  private live(p: Placed): boolean {
    return (p.until < 0 || p.until > this.g.time) && p.rest <= this.g.time;
  }

  /** Whether the wanderer sets it off: not their own "anyone but me"; at a house, only when they are not let in. */
  private forPlayer(p: Placed): boolean {
    if (p.owner === 'player') return p.spell.who !== 'others';
    if (p.bid) return this.s.households.isPrivate(p.bid, null) && !this.s.households.permitted(p.bid);
    return true;
  }

  /** The wanderer has stepped onto a tile (game/game.ts, `onStep`). */
  stepped(x: number, y: number, z: number | null): void {
    for (const p of this.list) if (p.x === x && p.y === y && p.z === z && p.spell.when === 'cross' && this.live(p) && this.forPlayer(p)) this.fire(p, { kind: 'self' });
    this.last = [x, y];
  }

  /** An alarm that has rung for the wanderer, once (game/field/fieldcraft.ts stops work and sleep for it). */
  ring(why: string): void {
    this.alarm = why;
  }

  takeAlarm(): string | null {
    const a = this.alarm;
    this.alarm = null;
    return a;
  }

  /** Each look: spells run out; people and beasts cross them; doors are opened and things taken; dusk and dawn; towers' doors warded. */
  tick(now: number): void {
    const g = this.g;
    if (this.list.some((p) => p.until >= 0 && p.until <= now)) this.list = this.list.filter((p) => p.until < 0 || p.until > now);
    if (this.s.state.mode !== 'local') return;
    if (!this.last) this.last = [g.px, g.py];
    this.wardTowers(now);
    const phase = this.s.weather.sky(now).sun.phase;
    const turned = phase !== this.phase && (phase === 'dusk' || phase === 'dawn') && this.phase !== '' ? phase : null;
    this.phase = phase;
    for (const p of [...this.list]) {
      if (p.z !== g.z || cheb(p, g.px, g.py) > WATCH) continue;
      const when = p.spell.when;
      if (when === 'dusk' || when === 'dawn') {
        if (turned === when && this.live(p)) this.fire(p, this.whoAt(p.x, p.y, p.z, p) ?? null);
        continue;
      }
      if (when === 'open') {
        const obj = g.map.objectAt(p.x, p.y, p.z), n = g.ground.at(p.x, p.y).length;
        const was = OBJECT_TILES[p.obj ?? 0]?.name ?? 'none', is = OBJECT_TILES[obj]?.name ?? 'none';
        const opened = (was === 'door' || was === 'door_locked') && is === 'door_open';
        const taken = n < (p.n ?? 0);
        p.obj = obj;
        p.n = n;
        if ((opened || taken) && this.live(p)) {
          const near = cheb(p, g.px, g.py) <= 1 && this.forPlayer(p);
          const who = near ? { kind: 'self' as const } : this.whoAt(p.x, p.y, p.z, p, 1);
          if (who) this.fire(p, who);
        }
        continue;
      }
      // Crossing, by people and beasts (the wanderer's steps are told by `stepped`).
      if (!this.live(p)) continue;
      const who = this.whoAt(p.x, p.y, p.z, p);
      if (who && who.kind !== 'self') this.fire(p, who);
    }
  }

  /** Who is on a tile (or within a reach of it) to set a spell off: a person or a beast (the wanderer only where the spell is for them). */
  private whoAt(x: number, y: number, z: number | null, p: Placed, reach = 0): { kind: 'self' } | { kind: 'person'; r: import('../../world/population').Resident } | { kind: 'beast'; a: import('../../world/fauna').Animal } | null {
    const g = this.g;
    if (chebXY(g.px, g.py, x, y) <= reach && g.z === z && this.forPlayer(p) && p.spell.when !== 'cross') return { kind: 'self' };
    if (p.owner !== 'player') return null;
    for (const r of this.s.people.all()) if (r.z === z && chebXY(r.x, r.y, x, y) <= reach && r.where !== 'asleep') return { kind: 'person', r };
    if (z === this.s.fauna.lv) for (const a of this.s.fauna.all()) if (!a.health?.dead && chebXY(a.x, a.y, x, y) <= reach) return { kind: 'beast', a };
    return null;
  }

  /** A placed spell goes off, on whoever set it off (or on the spot). */
  private fire(p: Placed, who: { kind: 'self' } | { kind: 'person'; r: import('../../world/population').Resident } | { kind: 'beast'; a: import('../../world/fauna').Animal } | null): void {
    const g = this.g, sp = p.spell, props = new Set(propsOf(sp));
    p.rest = g.time + REST_S;
    const seen = g.isVisible(p.x, p.y) || who?.kind === 'self';
    const whom = who?.kind === 'person' ? cap(callName(who.r, this.s.people.opinions)) : who?.kind === 'beast' ? `The ${who.a.s.name}` : 'You';
    // An alarm: heard about it, and told to the one who set it, wherever they are.
    if (props.has('sonic') && (sp.effect === 'create' || sp.effect === 'alter')) {
      this.s.people.hearPlayer(g, { x: p.x, y: p.y, z: p.z, loud: LOUD.shout + 10, kind: 'shout', what: 'a ringing alarm' });
      if (p.owner === 'player') {
        const text = `Your ${sp.name} rings out${who?.kind === 'person' ? ` (${callName(who.r, this.s.people.opinions)} has set it off)` : who?.kind === 'beast' ? ` (a ${who.a.s.name} has set it off)` : ''}!`;
        this.s.say(text);
        this.alarm = text;
      } else this.s.say('A glyph flares, and a high ringing fills the air!');
      return;
    }
    // A ward turns those who cross it back.
    if (sp.effect === 'protect') {
      if (who?.kind === 'self') {
        const [lx, ly] = this.last ?? [g.px, g.py];
        if ((lx !== g.px || ly !== g.py) && g.map.passableAt(lx, ly, g.z)) {
          g.px = lx;
          g.py = ly;
        }
        this.s.say(`A ward flares as you cross it, and throws you back.`);
        g.refresh();
      } else if (who?.kind === 'person') {
        this.s.strife.flee(who.r, g, false);
        if (seen) this.s.say(`${whom} walks into a ward and recoils, and hurries away.`);
      } else if (who?.kind === 'beast') {
        this.s.fauna.scare(who.a, g);
        if (seen) this.s.say(`${whom} shies from something you cannot see, and bolts.`);
      }
      return;
    }
    if (!who && ['harm', 'bind', 'alter'].includes(sp.effect)) return;
    const struck = who ? [who] : [];
    const text = this.s.magic.apply(sp, p.power, struck, [[p.x, p.y]], [p.x, p.y], 'success');
    const what = text.replace(/^You cast [^:;]+[:;] ?/, '');
    if (p.owner === 'npc' && p.bid) this.s.people.hearPlayer(g, { x: p.x, y: p.y, z: p.z, loud: LOUD.shout + 10, kind: 'shout', what: 'a ringing alarm' });
    if (who?.kind === 'self') this.s.say(`A glyph flares under you! ${cap(what)}${p.owner === 'npc' && p.bid ? ' A ringing rises through the house.' : ''}`);
    else if (seen) this.s.say(`A glyph flares${who ? ` under ${whom.charAt(0).toLowerCase()}${whom.slice(1)}` : ''}! ${cap(what)}`);
    if (p.owner === 'npc' || p.found === false) this.mark(p);
    g.stopRun = true;
    this.s.redraw();
  }

  // ---- Finding and dispelling -------------------------------------------------------------------

  /** Marks one found (a glyph on the ground where it is bare). */
  private mark(p: Placed): void {
    const g = this.g;
    p.found = true;
    const o = g.map.objectAt(p.x, p.y, p.z);
    if ((OBJECT_TILES[o]?.name ?? 'none') === 'none' || o === 0) g.map.setObjectAt(p.x, p.y, p.z, objectId('glyph')!);
  }

  /** Searching (game/below/hidden.ts): each spell set by another within a reach, found on Trapping against 15 and twice its power. Returns how many. */
  search(reach: number, mods: Mod[]): number {
    const g = this.g, a = this.s.player;
    if (!a) return 0;
    let n = 0;
    for (const p of this.list) {
      if (p.found || p.z !== g.z || cheb(p, g.px, g.py) > reach) continue;
      if (!check(a, 'trapping', { difficulty: 15 + p.power * 2, mods, now: g.time }).ok) continue;
      this.mark(p);
      g.say(`You notice faint lines on ${this.whereWords(p)}: a spell has been set there.${this.makerWords(p)}`);
      n++;
    }
    return n;
  }

  /** Sense Magic (game/magic/magic.ts): every placed spell within a reach is found. Returns how many. */
  reveal(reach: number): number {
    const g = this.g;
    let n = 0;
    for (const p of this.list) if (p.z === g.z && cheb(p, g.px, g.py) <= reach) {
      if (!p.found) this.mark(p);
      n++;
    }
    return n;
  }

  /** Unbind of the Spirit on tiles: the spells set there are undone. Returns how many. */
  dispel(tiles: [number, number][], beats: (power?: number) => boolean = () => true): number {
    const g = this.g, keys = new Set(tiles.map(([x, y]) => `${x},${y}`));
    const gone = this.list.filter((p) => p.z === g.z && keys.has(`${p.x},${p.y}`) && beats(p.power));
    if (!gone.length) return 0;
    this.list = this.list.filter((p) => !gone.includes(p));
    for (const p of gone) if (OBJECT_TILES[g.map.objectAt(p.x, p.y, p.z)]?.name === 'glyph') g.map.setObjectAt(p.x, p.y, p.z, 0);
    return gone.length;
  }

  /** Whose figure a glyph bears (Stage M7): the head of the house warded, told to one who reads the script of the place well. */
  private makerWords(p: Placed): string {
    if (!p.bid) return '';
    const head = this.s.households.members(p.bid)[0];
    const read = head ? this.s.player?.get(Skills)?.reads(head.p.culture) ?? 0 : 0;
    return head && read >= SIGIL_READING ? ` Worked into it is the figure of a name: ${head.p.name}.` : '';
  }

  private whereWords(p: Placed): string {
    const on = OBJECT_TILES[this.g.map.objectAt(p.x, p.y, p.z)]?.name ?? 'none';
    return /door/.test(on) ? 'a door' : on === 'chest' ? 'a chest' : 'the ground';
  }

  // ---- The towers -------------------------------------------------------------------------------

  /** The outer doors of the mages' towers about the wanderer warded (once each; looked for every half minute). */
  private wardTowers(now: number): void {
    const g = this.g;
    if (g.z !== null || now - this.towerAt < 30) return;
    this.towerAt = now;
    for (let dy = -TOWER_NEAR; dy <= TOWER_NEAR; dy++) for (let dx = -TOWER_NEAR; dx <= TOWER_NEAR; dx++) {
      const x = g.px + dx, y = g.py + dy, k = `${x},${y}`;
      if (this.towers.has(k)) continue;
      const name = OBJECT_TILES[g.map.objectAt(x, y, null)]?.name;
      if (name !== 'door' && name !== 'door_open') continue;
      const bid = this.s.households.outerDoor(x, y);
      if (!bid || this.s.households.members(bid)[0]?.p.homeKind !== 'tower') continue;
      this.towers.add(k);
      this.list.push({ id: this.next++, x, y, z: null, spell: TOWER_GLYPH, power: TOWER_GLYPH.power, owner: 'npc', bid, until: -1, rest: 0 });
    }
  }

  // ---- Saving -----------------------------------------------------------------------------------

  export(): Placed[] {
    return this.list.map((p) => ({ ...p }));
  }

  import(d: Placed[] | undefined): void {
    this.list = (d ?? []).map((p) => ({ ...p }));
    this.next = Math.max(1, ...this.list.map((p) => p.id + 1));
    this.towers = new Set(this.list.filter((p) => p.bid).map((p) => `${p.x},${p.y}`));
  }
}
