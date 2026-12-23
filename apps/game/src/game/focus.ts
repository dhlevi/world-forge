/**
 * Focused senses (backlog N42; docs/design/npcs.md, Focused senses): the wanderer holds still for a moment
 * (Z) and attends, and the map darkens but for what they make out: things on the ground and what is easily
 * overlooked, the living in sight, tracks and blood by their Tracking, sounds and smells and where they
 * come from. What makes a sound or a smell in sight is shown where it is; out of sight, somewhere within a
 * ring of doubt, the smaller the keener the sense. Waiting (.) goes on listening; a step, a blow or
 * anything else taken up ends it. What is still hidden (a trap, a secret door, a cache) stays hidden:
 * those are searched for (S; game/below/hidden.ts). The rules are in rules/focus.ts, the picture in
 * game/draw/focus.ts. Not saved. Reached through the session (`session.focus`).
 */
import { hashString } from '@worldforge/core/gen/rng';
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';
import { GROUND_TILES, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { Skills, Traits } from '../actors/components';
import {
  ALIGHT, ATTEND_DB, BLAZE, FAINT_FROM, FOCUS_S, NOTABLE, PERSON_REACH, RIVER_LOUD, SOUNDING, SOUND_S, beastReach, itemSmell, objectSmell, pickedOut, smellDoubt, smellLevel, soundDoubt, tracksPicked,
  type Smell, type SmellTone,
} from '../rules/focus';
import { NOISY } from '../world/people-shared';
import { LOUD, directionWords, heardLevel, hearingThreshold, takesTracks, type Noise, type Track } from '../world/senses';
import { STORAGE } from './ground';
import type { PlaySession } from './session';

/** A sound or a smell made out: where it seems to come from, how far off that may be (0: seen), how strong (0 to 1). */
export interface Sign {
  kind: 'sound' | 'smell';
  what: string;
  x: number;
  y: number;
  /** The ring of doubt (tiles). */
  r: number;
  strength: number;
  /** On another level: above (1) or below (-1). */
  up?: number;
  tone?: SmellTone;
}

/** What a tile's tracks show to one attending. */
export interface TrackSign {
  blood: boolean;
  beast: boolean;
  own: boolean;
  /** Which way the newest go, if it can be read. */
  dir: Track['dir'] | null;
  /** 1 fresh to 0 nearly gone. */
  fresh: number;
}

/** What the renderer needs (game/draw/focus.ts). */
export interface FocusView {
  signs: Sign[];
  /** Tiles about within which things in sight are picked out. */
  reach: number;
  trackAt(x: number, y: number): TrackSign | null;
  /** Whether the object on a tile is picked out: a fire, or what is easily overlooked. */
  notable(x: number, y: number): 'notable' | 'fire' | null;
  /** Where the wind blows to (map tiles, y south), and how hard (m/s); 0 within doors and below. */
  wind: { x: number; y: number; ms: number };
}

/** How far about sounds and smells are looked for (tiles), and how many of each are shown. */
const FIELD = 45, MOST = 10;
const DAY = 86400;

export class Focus {
  private from: { x: number; y: number; z: number | null; wounds: number } | null = null;
  /** Passing sounds caught: by what and about where. */
  private passing: (Sign & { at: number })[] = [];
  private view: FocusView | null = null;

  constructor(private readonly s: PlaySession) {}

  /** What is made out now, for the renderer (null when not attending). */
  shown(): FocusView | null {
    return this.view;
  }

  get on(): boolean {
    return !!this.from;
  }

  /** How keen a sense is (10 the common run): the trait, by what use there is of the organ; a beast's form has its own nose. */
  private sense(id: 'eyesight' | 'hearing' | 'smell'): number {
    const v = this.s.player?.get(Traits)?.get(id) ?? 10, caps = this.s.health()?.capacities();
    if (id === 'hearing') return v * (caps?.hearing ?? 1);
    if (id === 'eyesight') return v * (caps?.sight ?? 1);
    return Math.max(v, SPECIES_BY_ID.get(this.s.shapes.form()?.species ?? '')?.smell ?? 0);
  }

  /** Attends, or stops (Z). */
  toggle(): void {
    if (this.on) {
      this.end();
      this.s.redraw();
      return;
    }
    const g = this.s.game, h = this.s.health();
    if (this.s.state.mode !== 'local' || this.s.state.dead) return;
    if (h?.senseless()) {
      g.say('You are in no state to attend to anything.');
      return;
    }
    this.passing = [];
    this.s.state.focused = true;
    this.from = { x: g.px, y: g.py, z: g.z, wounds: h?.d.wounds.length ?? 0 };
    g.time += FOCUS_S;
    g.refresh();
    if (!this.on) return;
    this.look();
    g.say(this.words());
    this.s.redraw();
  }

  /** Ends it; `why` is told. */
  end(why?: string): void {
    if (!this.from) return;
    this.from = null;
    this.view = null;
    this.passing = [];
    this.s.state.focused = false;
    if (why) this.s.game.say(why);
  }

  /** Each turn (game/session-turn.ts), after the sounds of it are heard: ended by a step, a wound or anything taken up; else what is made out is gathered anew. */
  run(): void {
    const f = this.from, g = this.s.game;
    if (!f) return;
    if (this.s.state.mode !== 'local' || this.s.state.dead || g.px !== f.x || g.py !== f.y || g.z !== f.z) return this.end();
    if ((this.s.health()?.d.wounds.length ?? 0) > f.wounds) return this.end('The blow breaks your attention.');
    if (g.activity === 'sleep' || g.hud.task || this.s.health()?.senseless()) return this.end();
    this.look();
  }

  /** How much fainter sounds are caught now (game/senses.ts, listen). */
  attending(): number {
    return this.on ? ATTEND_DB : 0;
  }

  /** A noise of this turn that is heard (game/senses.ts, listen), `over` the least that could be. */
  heard(n: Noise, over: number): void {
    if (!this.on || n.kind === 'step' || n.by === 'player') return;
    const sign = this.sound(n, n.what, over), now = this.s.game.time;
    this.passing = this.passing.filter((p) => now - p.at < SOUND_S && !(p.what === sign.what && Math.hypot(p.x - sign.x, p.y - sign.y) < 4 + p.r));
    this.passing.push({ ...sign, at: now });
  }

  /** Puts an unseen thing somewhere in its ring of doubt (the same place each time, heard from the same spot). */
  private put(x: number, y: number, r: number): { x: number; y: number } {
    if (r < 0.7) return { x, y };
    const g = this.s.game, h = hashString(`doubt:${x},${y}:${g.px},${g.py}`), a = ((h & 1023) / 1023) * Math.PI * 2, d = Math.sqrt(((h >>> 10) & 1023) / 1023) * r * 0.8;
    return { x: x + Math.cos(a) * d, y: y + Math.sin(a) * d };
  }

  private seen(x: number, y: number, z: number | null): boolean {
    return z === this.s.game.z && this.s.game.isVisible(x, y);
  }

  private sound(n: { x: number; y: number; z: number | null }, what: string, over: number): Sign {
    const g = this.s.game, d = Math.hypot(n.x - g.px, n.y - g.py);
    const r = this.seen(n.x, n.y, n.z) ? 0 : soundDoubt(d, over, this.sense('hearing'));
    const lv = (z: number | null) => z ?? g.map.level(n.x, n.y), up = n.z === g.z ? 0 : Math.sign(lv(n.z) - lv(g.z));
    return { kind: 'sound', what, ...this.put(n.x, n.y, r), r, strength: Math.max(0.25, Math.min(1, 0.3 + over / 45)), ...(up ? { up } : {}) };
  }

  /** Gathers all that is made out now. */
  private look(): void {
    const g = this.s.game, sky = this.s.skyNow, toward = (((sky.w.windFrom + 180) % 360) * Math.PI) / 180;
    const open = g.z === null && !this.s.indoors();
    const wind = { x: Math.sin(toward), y: -Math.cos(toward), ms: open ? sky.w.windMs : 0 };
    const hearing = this.sense('hearing'), thr = hearingThreshold(hearing) - ATTEND_DB, smell = this.sense('smell');
    const signs: Sign[] = this.passing.filter((p) => g.time - p.at < SOUND_S).map(({ at: _at, ...p }) => p);
    const listen = (x: number, y: number, z: number | null, loud: number, what: string) => {
      if (hearing <= 0.5) return;
      const over = heardLevel(g.map, { x, y, z, loud, kind: 'work', by: '', what }, { x: g.px, y: g.py, z: g.z }) - thr;
      if (over >= 0) this.add(signs, this.sound({ x, y, z }, what, over));
    };
    const sniff = (x: number, y: number, sm: Smell | null, share = 1) => {
      if (!sm) return;
      const dx = g.px - x, dy = g.py - y, d = Math.hypot(dx, dy);
      if (d < 1 && sm.tone === 'beast') return;
      // (No nose reaches past this, whatever the wind.)
      if (sm.reach * share * (smell / 10) * 1.9 < d) return;
      const level = smellLevel({ reach: sm.reach * share, d, smell, along: d ? (dx * wind.x + dy * wind.y) / d : 0, windMs: wind.ms, walls: this.walls(x, y) });
      if (level < 1) return;
      const r = this.seen(x, y, g.z) ? 0 : smellDoubt(d, level, smell);
      this.add(signs, { kind: 'smell', what: sm.what, ...this.put(x, y, r), r, strength: Math.min(1, 0.3 + level * 0.12), tone: sm.tone });
    };

    // The map about: what sounds and smells where it stands; the nearest running water.
    let river: { x: number; y: number; d: number } | null = null;
    for (let y = g.py - FIELD; y <= g.py + FIELD; y++) for (let x = g.px - FIELD; x <= g.px + FIELD; x++) {
      const o = OBJECT_TILES[g.map.objectAt(x, y, g.z)]?.name;
      if (o && o !== 'none') {
        const snd = SOUNDING[o];
        if (snd) listen(x, y, g.z, snd[0], snd[1]);
        sniff(x, y, objectSmell(o, sky.season));
      }
      if (GROUND_TILES[g.map.groundAt(x, y, g.z)]?.name === 'river') {
        const d = Math.hypot(x - g.px, y - g.py);
        if (!river || d < river.d) river = { x, y, d };
      }
    }
    if (river) listen(river.x, river.y, g.z, RIVER_LOUD, 'running water');
    // Fires loose on the land.
    if (g.z === null) for (const [x, y] of g.fireMarks().burn) {
      sniff(x, y, BLAZE);
      listen(x, y, null, 46, 'flames');
    }
    // What lies about (fainter shut away in a chest).
    for (const [x, y] of g.ground.tiles(g.z)) {
      if (Math.max(Math.abs(x - g.px), Math.abs(y - g.py)) > FIELD) continue;
      const share = (OBJECT_TILES[g.map.objectAt(x, y, g.z)]?.name ?? '') in STORAGE ? 0.4 : 1;
      for (const it of g.ground.at(x, y)) sniff(x, y, itemSmell(it), share);
    }
    // The living: their tread, their work, and (to a keen nose) their smell.
    const tread = (x: number, y: number, z: number | null) => {
      const gid = g.map.groundAt(x, y, z);
      return GROUND_TILES[gid]?.water ? LOUD.stepWater : takesTracks(gid, true) ? LOUD.stepSoft : LOUD.stepHard;
    };
    for (const p of g.people()) {
      if (Math.max(Math.abs(p.x - g.px), Math.abs(p.y - g.py)) > FIELD) continue;
      if (p.where === 'walking') listen(p.x, p.y, p.z, tread(p.x, p.y, p.z), 'footsteps');
      if (p.z === g.z) sniff(p.x, p.y, { reach: PERSON_REACH, what: 'people', tone: 'beast' });
    }
    for (const r of this.s.people.all()) {
      if (r.where !== 'work' || r.path || Math.max(Math.abs(r.x - g.px), Math.abs(r.y - g.py)) > FIELD) continue;
      const w = NOISY.find(([re]) => re.test(r.p.trade));
      if (w) listen(r.x, r.y, r.z, w[1], w[2]);
    }
    const track = this.s.hunt.level();
    for (const a of g.animals()) {
      const sp = SPECIES_BY_ID.get(a.species);
      if (!sp || Math.max(Math.abs(a.x - g.px), Math.abs(a.y - g.py)) > FIELD) continue;
      // Known by its smell or its tread to a keen nose, or to one who knows the woods.
      const known = this.seen(a.x, a.y, g.z) || smell >= 15 || track >= 40, big = sp.size === 'large' || sp.size === 'huge';
      if (a.moving && !a.sleeping && a.alt === 0) listen(a.x, a.y, g.z, tread(a.x, a.y, g.z) + (big ? 8 : sp.size === 'medium' ? 0 : -8), known ? `${/^[aeiou]/.test(sp.name) ? 'an' : 'a'} ${sp.name} moving` : big ? 'something heavy moving' : 'something moving');
      if (a.alt === 0) sniff(a.x, a.y, { reach: beastReach(sp.size), what: known ? sp.name : sp.home === 'kept' ? 'livestock' : 'a beast', tone: 'beast' });
    }
    const best = (k: Sign['kind']) => signs.filter((x) => x.kind === k).sort((a, b) => b.strength - a.strength).slice(0, MOST);
    const tracking = this.s.company.keep.eyes('tracking', this.s.player?.get(Skills)?.effective('tracking') ?? 0), near = tracksPicked(tracking), reach = pickedOut(this.sense('eyesight'));
    this.view = {
      signs: [...best('sound'), ...best('smell')], reach, wind,
      notable: (x, y) => {
        const o = OBJECT_TILES[g.map.objectAt(x, y, g.z)]?.name ?? '';
        return NOTABLE.has(o) ? 'notable' : ALIGHT.has(o) ? 'fire' : null;
      },
      trackAt: (x, y) => this.trackAt(x, y, tracking, near),
    };
  }

  /** One more sign, unless the same is made out close by already (then the stronger is kept). */
  private add(signs: Sign[], n: Sign): void {
    const i = signs.findIndex((o) => o.kind === n.kind && o.what === n.what && Math.hypot(o.x - n.x, o.y - n.y) <= 5 + Math.max(o.r, n.r));
    if (i < 0) signs.push(n);
    else if (signs[i].strength < n.strength || (signs[i].r > 0 && n.r === 0)) signs[i] = n;
  }

  /** Walls between a tile and the wanderer (to 4). */
  private walls(x: number, y: number): number {
    const g = this.s.game, dx = g.px - x, dy = g.py - y, n = Math.max(Math.abs(dx), Math.abs(dy));
    let w = 0;
    for (let i = 1; i < n && w < 4; i++) if (!g.map.transparentAt(Math.round(x + (dx * i) / n), Math.round(y + (dy * i) / n), g.z)) w++;
    return w;
  }

  private trackAt(x: number, y: number, tracking: number, near: number): TrackSign | null {
    const g = this.s.game, d = Math.hypot(x - g.px, y - g.py);
    if (d > near || !g.isVisible(x, y)) return null;
    const ts = this.s.people.tracks.at(x, y, g.z, g.time).filter((t) => !t.faint || (tracking >= FAINT_FROM && d <= 5 + tracking / 6));
    const t = ts[ts.length - 1];
    if (!t) return null;
    const prints = ts.filter((k) => !k.blood), p = prints[prints.length - 1];
    return {
      blood: ts.some((k) => k.blood), beast: !!p?.kind.startsWith('animal:'), own: (p ?? t).by === 'player',
      dir: p && (tracking >= 30 || p.snow) ? p.dir : null, fresh: Math.max(0, 1 - (g.time - t.t) / (2 * DAY)),
    };
  }

  /** What is made out, in words: three sounds and three smells at most, the plainest first. */
  words(): string {
    const v = this.view, g = this.s.game;
    if (!v) return '';
    const say = (k: Sign['kind']) => {
      const all = v.signs.filter((x) => x.kind === k), told = new Set<string>();
      for (const x of all) {
        const where = x.up ? `${x.up > 0 ? 'above' : 'below'} you` : directionWords({ x: g.px, y: g.py }, { x: Math.round(x.x), y: Math.round(x.y) });
        told.add(`${x.what} ${where}`);
      }
      return [...told].slice(0, 3).join(', ');
    };
    const sound = say('sound'), smell = say('smell');
    const parts = [sound && `You hear ${sound}.`, smell && `You smell ${smell}.`].filter(Boolean);
    return `You hold still and attend. ${parts.length ? parts.join(' ') : 'All is quiet, and there is nothing on the air.'}`;
  }

  /** What seems to come from a tile, in words, for the look (game/game.ts, describe). */
  sensedAt(x: number, y: number): string | null {
    const at = (this.view?.signs ?? []).filter((n) => Math.hypot(n.x - x, n.y - y) <= Math.max(0.8, n.r));
    if (!at.length) return null;
    return at.slice(0, 3).map((n) => `${n.kind === 'sound' ? 'You hear' : 'You smell'} ${n.what} ${n.up ? (n.up > 0 ? 'above here' : 'below here') : n.r < 1 ? 'here' : 'from somewhere about here'}.`).join(' ');
  }
}
