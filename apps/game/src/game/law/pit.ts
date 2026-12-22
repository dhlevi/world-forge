/**
 * The pit (docs/design/justice.md, J4 and J5): the cell deep under a prison keep where those caught
 * trying to escape are thrown, and those with the longest terms; behind a loose stone in its wall, an
 * old tunnel its other prisoner has scraped at for years (core dungeons/prison.ts, the pit;
 * worker/prison.ts, `pitOf`). The cellmate (a person in the cell, kept there) shares the secret once
 * they trust the wanderer, or once the stone is found; the two dig on by night, and break out
 * together. Back in the cell for the turnkey's rounds, or the tunnel is found and walled up.
 *
 * Part of the prison (game/law/prison.ts), whose data it keeps (`PrisonData`: inPit, stone, tunnel,
 * mate). Proposed numbers, to tune in play.
 */
import { objectId, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { Inventory } from '../../actors/items/inventory';
import { Skills } from '../../actors/components/index';
import { check } from '../../actors/checks';
import { background } from '../../app/errors';
import type { CourtView } from './court';
import type { Prison } from './prison';
import type { PlaySession } from '../session';

/** Terms of so many days and more are served in the pit. */
export const PIT_DAYS = 120;
/** How far the old tunnel has got (0 to 1) when the wanderer comes to it. */
export const PIT_START = 0.6;
/** A night's digging at the tunnel: with bare hands (and the digger's spoon), a knife, a pick or spade; twice that with the cellmate digging too. */
export const PIT_HANDS = 1 / 12, PIT_KNIFE = 1 / 8, PIT_TOOL = 1 / 4;
/** The chance a night of the tunnel being found (the stone hides it, and the pit's rounds are few). */
export const PIT_CAUGHT = 0.03;
/** Days added when the tunnel is found. */
export const PIT_FOUND_DAYS = 10;
/** Talking the cellmate round (Persuasion or Deception, the better): against this, less for each day shared. */
export const MATE_DC = 50, MATE_DAY = 8;
/** Searching the pit's cell finds the loose stone against this (Survival). */
export const STONE_DC = 40;

/** The prisoner who shares the pit's cell (saved with the prison's data). */
export interface Cellmate {
  id: string;
  name: string;
  female: boolean;
  age: number;
  /** Trusts the wanderer with the tunnel. */
  trusts: boolean;
  /** When they were first shut in together; the day they were last spoken with. */
  since: number;
  talkedDay?: number;
}

export class PrisonPit {
  /** Bringing the cellmate into the cell (async: their name), so as not to bring them twice. */
  private bringing = false;

  constructor(private readonly prison: Prison, private readonly s: PlaySession) {}

  private get g() {
    return this.s.game;
  }

  /** Whether the prison has a pit to throw the prisoner in. */
  has(): boolean {
    const d = this.prison.d;
    return !!d?.pit && d.kind === 'cell' && !d.condemned;
  }

  /**
   * Thrown in the pit (caught trying to escape, or for a long term): its cell with the tunnel, its door
   * locked on them, and the cellmate there. `why` is told. False if there is no pit.
   */
  throwIn(why: string): boolean {
    const d = this.prison.d, g = this.g;
    if (!d || !this.has()) return false;
    const pit = d.pit!;
    const first = !d.inPit;
    d.inPit = true;
    d.loose = false;
    d.missed = false;
    d.dug = 0;
    d.z = pit.z;
    d.tiles = pit.cell.tiles.map(([a, b]) => [a, b] as [number, number]);
    d.doors = [[pit.cell.door[0], pit.cell.door[1]]];
    d.tunnel ??= PIT_START;
    g.setFloor(pit.z);
    [g.px, g.py] = pit.cell.tiles[0];
    // Its door locked again, if it was opened.
    const locked = objectId('door_locked');
    if (locked !== undefined && OBJECT_TILES[g.map.objectAt(pit.cell.door[0], pit.cell.door[1], pit.z)]?.name !== 'door_locked') g.map.setObjectAt(pit.cell.door[0], pit.cell.door[1], pit.z, locked);
    this.prison.tell([`${why} You are taken down to the pit of ${d.prison} and shut in a cell there, behind a door with no window. ${first ? 'You are not alone in it: another prisoner looks up at you from the straw.' : 'Your cellmate looks up as the door shuts.'}`]);
    this.ensureMate();
    g.refresh();
    return true;
  }

  /** The cellmate in the cell (made the first time; brought again after a load). */
  ensureMate(): void {
    const d = this.prison.d;
    if (!d?.inPit || this.bringing || this.g.z !== d.pit?.z) return;
    if (d.mate && this.mate()) return;
    this.bringing = true;
    background(this.bringMate().finally(() => (this.bringing = false)), 'the pit');
  }

  private async bringMate(): Promise<void> {
    const d = this.prison.d, g = this.g;
    if (!d?.pit) return;
    const m = d.mate;
    const p = await this.s.events.folk('prisoner', 'prisoner', { rough: true, template: 'craft', ...(m ? { id: m.id, name: m.name, female: m.female, age: m.age } : { id: `gaol:mate:${d.prison}:${Math.floor(g.time)}`, age: 40 + Math.floor(g.dice.random() * 25) }) });
    if (this.prison.d !== d || !d.inPit) return;
    p.household = `the prisoners of ${d.prison}`;
    d.mate ??= { id: p.id, name: p.name, female: p.female, age: p.age, trusts: false, since: g.time };
    // Set down in the cell, on a tile the wanderer is not on.
    const spot = d.pit.cell.tiles.find(([x, y]) => x !== g.px || y !== g.py) ?? d.pit.cell.tiles[0];
    const r = this.s.people.bring(p, g, { x: spot[0], y: spot[1], z: d.pit.z }, 0, 0, () => g.dice.random()) ?? this.s.people.bring(p, g, { x: spot[0], y: spot[1], z: d.pit.z }, 0, 1, () => g.dice.random());
    if (r) r.kept = 'wait';
  }

  /** The cellmate as a person on the map (if they are there). */
  mate() {
    const id = this.prison.d?.mate?.id;
    return id ? [...this.s.people.everyone()].find((r) => r.p.id === id && r.present) ?? null : null;
  }

  /** The cellmate taken off the map (gone their own way, or the prisoner taken from the pit). */
  dropMate(): void {
    const r = this.mate();
    if (r) this.s.people.drop(r);
  }

  /** In the tunnel (out of the cell, behind the stone), and its tiles counted as the cell's. */
  inTunnel(x: number, y: number): boolean {
    const d = this.prison.d;
    if (!d?.inPit || !d.stone || !d.pit) return false;
    const [sx, sy] = d.pit.stone;
    return (x === sx && y === sy) || d.pit.tunnel.some(([a, b]) => a === x && b === y);
  }

  /** The stone found by the wanderer's own eye in passing (game/below/hidden.ts opens it): the secret is out. */
  watch(): void {
    const d = this.prison.d, g = this.g;
    if (!d?.inPit || d.stone || d.walled || !d.pit || g.z !== d.pit.z || !g.map.loaded(d.pit.stone[0], d.pit.stone[1])) return;
    if (OBJECT_TILES[g.map.objectAt(d.pit.stone[0], d.pit.stone[1], d.pit.z)]?.name === 'door_secret') return;
    this.found(false);
  }

  /** The stone found (or shown): the tunnel open to them, and the cellmate in on it. */
  private found(shown: boolean, note = ''): void {
    const d = this.prison.d!, g = this.g, m = d.mate;
    d.stone = true;
    if (m) m.trusts = true;
    const door = objectId('door');
    if (door !== undefined && OBJECT_TILES[g.map.objectAt(d.pit!.stone[0], d.pit!.stone[1], d.pit!.z)]?.name === 'door_secret') g.map.setObjectAt(d.pit!.stone[0], d.pit!.stone[1], d.pit!.z, door);
    const who = m?.name.split(' ')[0] ?? 'Your cellmate';
    this.prison.tell([
      shown
        ? `${who} looks at you a long while, then pulls a stone out of the wall low by the straw. Behind it a crawlway runs off into the dark. "Years I have been at it, with a spoon. It is nearly through to the old drain. Two dig faster than one."${note}`
        : `${note ? `${note.trim()} ` : ''}${m ? `${who} sees what you have found, and sighs. "Then you are in it with me. Years I have been at it, with a spoon; it is nearly through to the old drain."` : 'Behind the loose stone a crawlway runs off into the dark: someone has dug it, and nearly finished.'}`,
      `(About ${Math.round((d.tunnel ?? PIT_START) * 100)} in a hundred of the way. Be back in the cell, the stone in its place, at the turnkey's rounds.)`,
    ]);
    g.refresh();
  }

  /** At the turnkey's round: one found in the tunnel is caught, and the tunnel walled up. Returns whether. */
  atRound(): boolean {
    const d = this.prison.d, g = this.g;
    if (!d?.inPit || !this.inTunnel(g.px, g.py) || g.z !== d.pit?.z) return false;
    this.walledUp('The turnkey finds the cell empty and the stone pulled out of the wall; they drag you out of the tunnel by the feet.');
    return true;
  }

  /** The tunnel found: walled up, the prisoner beaten, days added. */
  private walledUp(how: string): void {
    const d = this.prison.d!, g = this.g;
    d.walled = true;
    d.stone = false;
    d.tunnel = 0;
    d.until += PIT_FOUND_DAYS * 86400;
    const wall = objectId('wall_stone');
    if (wall !== undefined) g.map.setObjectAt(d.pit!.stone[0], d.pit!.stone[1], d.pit!.z, wall);
    [g.px, g.py] = d.pit!.cell.tiles[0];
    this.s.health()?.hurt({ kind: 'bruise', sev: 3 + g.dice.random() * 4, cause: 'a beating by the turnkeys', now: g.time });
    this.prison.tell([`${how} Masons wall up the tunnel's mouth, and you are beaten for it: ${PIT_FOUND_DAYS} days are added to your term.`]);
    this.s.host.court?.();
    g.refresh();
  }

  /** The ways out of the pit's cell, for the dialog. */
  ways(): CourtView['options'] {
    const d = this.prison.d!, m = d.mate, g = this.g;
    const out: CourtView['options'] = [];
    const today = Math.floor(g.time / 86400);
    if (m) out.push({ id: 'mate', label: `Talk with your cellmate, ${m.name.split(' ')[0]}${m.trusts ? '' : ' (Persuasion or Deception)'}`, why: m.talkedDay === today ? 'You have talked today.' : null });
    if (d.stone && !d.walled) {
      const two = !!m?.trusts;
      out.push({ id: 'tunnel', label: `Dig at the tunnel through the night${two ? `, with ${m!.name.split(' ')[0]}` : ''} (${Math.round((d.tunnel ?? PIT_START) * 100)} in a hundred through)`, why: null });
    }
    return out;
  }

  /** Talking with the cellmate: a day's company; once trusted, the stone shown. */
  talk(): void {
    const d = this.prison.d!, g = this.g, a = this.s.player, m = d.mate;
    if (!m || !a) return;
    m.talkedDay = Math.floor(g.time / 86400);
    this.s.people.opinions.meet(m.id, m.name, g.time);
    this.prison.wait(1);
    if (m.trusts) {
      this.prison.tell([`You pass the hour talking with ${m.name.split(' ')[0]} in the dark, of the world outside and what you will do there.`]);
      return;
    }
    const sk = a.get(Skills);
    const skill = (sk?.effective('persuasion') ?? 0) >= (sk?.effective('deception') ?? 0) ? 'persuasion' : 'deception';
    const days = Math.floor((g.time - m.since) / 86400);
    const r = check(a, skill, { difficulty: Math.max(10, MATE_DC - days * MATE_DAY), now: g.time });
    const name = skill === 'persuasion' ? 'Persuasion' : 'Deception';
    this.s.people.opinions.add(m.id, m.name, 'shares a cell with me', r.ok ? 10 : 3, g.time, 30);
    if (r.ok) return this.found(true, ` (${name}: ${r.grade})`);
    this.prison.tell([`${m.name.split(' ')[0]} talks a little, of the warden and the damp, but watches you, and says nothing of any way out (${name}: ${r.grade}). Another day, perhaps.`]);
  }

  /** The pit's cell searched: the loose stone, against Survival. Returns whether there was anything to search for. */
  search(): boolean {
    const d = this.prison.d!, a = this.s.player, g = this.g;
    if (!d.inPit || d.stone || d.walled || !a) return false;
    d.searchedDay = Math.floor(g.time / 86400);
    const r = check(a, 'survival', { difficulty: STONE_DC, now: g.time });
    this.prison.wait(1);
    if (r.ok) this.found(false, `Low in the wall by the straw, a stone moves under your hand (Survival: ${r.grade}).`);
    else this.prison.tell([`You go over the cell inch by inch, and find nothing (Survival: ${r.grade}).`]);
    return true;
  }

  /** A night at the tunnel's end: nearer the drain; found now and then; through, out beyond the walls, the cellmate with them. */
  dig(): void {
    const d = this.prison.d!, g = this.g, inv = this.s.player?.get(Inventory), m = d.mate;
    const tool = inv?.d.items.some((it) => it.def === 'pick' || it.def === 'spade' || it.def === 'shovel' || it.def === 'wooden_spade');
    const knife = inv?.d.items.some((it) => it.def === 'knife');
    const hour = Math.floor(g.time / 3600) % 24;
    // To the night (after the evening round), then the night's work, back before the morning's.
    this.prison.wait(hour >= 22 || hour < 2 ? 0 : 22 - hour);
    this.prison.wait(6);
    if (this.prison.d !== d) return;
    if (g.dice.random() < PIT_CAUGHT) return this.walledUp('A lamp in the crawlway behind you: the turnkeys have heard the digging.');
    const two = !!m?.trusts;
    d.tunnel = Math.min(1, (d.tunnel ?? PIT_START) + (tool ? PIT_TOOL : knife ? PIT_KNIFE : PIT_HANDS) * (two ? 2 : 1));
    if (d.tunnel < 1) {
      this.prison.tell([`You${two ? ` and ${m!.name.split(' ')[0]} take turns at the face` : ' scrape at the face'} through the night, and carry the spoil back to the straw before morning. (About ${Math.round(d.tunnel * 100)} in a hundred of the way through.)`]);
      return;
    }
    this.prison.breakOut('tunnel');
  }

  /** Out by the tunnel: the cellmate's farewell (they go their own way, grateful), and off the map. */
  parting(): string {
    const d = this.prison.d, m = d?.mate;
    if (!m?.trusts) return '';
    this.s.people.opinions.add(m.id, m.name, 'broke out of the pit with me', 40, this.g.time, 365);
    this.dropMate();
    const she = m.female ? 'she' : 'he';
    return ` ${m.name.split(' ')[0]} comes up out of the drain behind you, laughing under ${m.female ? 'her' : 'his'} breath, clasps your hand, and then ${she} is gone into the dark.`;
  }
}
