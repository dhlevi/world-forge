/**
 * The picture of focused senses (backlog N42; game/wanderer/focus.ts): the map darkened, and over it, bright, what
 * the wanderer makes out. Things and the living in sight are their own pictures drawn again over a soft
 * glow; tracks in amber (a beast's), blue (a person's) and red (blood), with their way where it can be
 * read; sounds as rings spreading from where they come from; smells as wisps drifting down the wind. What
 * is heard or smelt but not seen has a faint disc over all the ground it may lie in, and what is off the
 * screen is marked at its edge.
 */
import { Container, Graphics, Sprite, Text, Texture } from 'pixi.js';
import type { FocusView, Sign } from '../wanderer/focus';
import type { Game } from '../game';
import type { SmellTone } from '../../rules/focus';
import { TILE_PX } from './tileset';

/** What the rest of the map is multiplied by. */
const DARK = [0x50, 0x58, 0x6e] as const;
/** How long the change to it takes (ms), and a ring's spreading and a wisp's drifting. */
const FADE_MS = 450, RING_MS = 2200, WISP_MS = 3400;
const SOUND = 0x9fd8ff;
const SMELLS: Record<SmellTone, number> = { smoke: 0xb8b4b0, rot: 0x9ab03c, food: 0xf0b860, beast: 0xc89468, sweet: 0xe8a0d8, sulphur: 0xe8dc50, blood: 0xd84a40 };
const GLOW = { thing: 0xffe08a, person: 0x9ac8ff, beast: 0xffb070, notable: 0xa0f0b0, fire: 0xff9a50 };

/** Something in sight to be picked out: the sprite it is drawn with, what glow it has (plain: none), and its tile on the screen. */
export interface Lit {
  sprite: Sprite;
  kind: keyof typeof GLOW | 'plain';
  sx: number;
  sy: number;
}

export class FocusLayer {
  readonly layer = new Container();
  private glow = new Graphics();
  private marks = new Graphics();
  private waves = new Graphics();
  private copies = new Container();
  private labels = new Container();
  private pool: Sprite[] = [];
  private texts: Text[] = [];
  private view: FocusView | null = null;
  private ox = 0;
  private oy = 0;
  /** The part of the map on the screen (map pixels). */
  private box = { x0: 0, y0: 0, x1: 0, y1: 0 };
  private k = 0;
  private last = 0;

  constructor() {
    this.layer.addChild(this.glow, this.marks, this.copies, this.waves, this.labels);
  }

  /** How bright the rest of the map is drawn now. */
  tint(): number {
    const f = (c: number) => Math.round(255 + (c - 255) * this.k);
    return (f(DARK[0]) << 16) | (f(DARK[1]) << 8) | f(DARK[2]);
  }

  /** Draws what is made out this turn. `lit`: what is in sight, with its sprites; `vis`: the screen's tiles in sight. */
  draw(game: Game, lit: Lit[], vis: Uint8Array, o: { cols: number; ox: number; oy: number; zoom: number; width: number; height: number }): void {
    const v = (this.view = game.focus()), T = TILE_PX;
    this.ox = o.ox;
    this.oy = o.oy;
    this.box = { x0: T, y0: T, x1: T + o.width / o.zoom, y1: T + o.height / o.zoom };
    this.glow.clear();
    this.marks.clear();
    this.waves.clear();
    let n = 0, t = 0;
    if (v) {
      const near = (sx: number, sy: number) => Math.hypot(sx - o.ox - game.px, sy - o.oy - game.py) <= v.reach;
      for (let i = 0; i < vis.length; i++) if (vis[i]) this.track(v, i % o.cols, Math.floor(i / o.cols));
      for (const l of lit) {
        if (!l.sprite.visible || !near(l.sx, l.sy)) continue;
        const cx = l.sx * T + T / 2, cy = l.sy * T + T / 2 + 1;
        if (l.kind !== 'plain') for (const [r, a] of [[0.95, 0.1], [0.72, 0.14], [0.5, 0.2]]) this.glow.circle(cx, cy, T * r).fill({ color: GLOW[l.kind], alpha: a });
        const c = (this.pool[n] ??= this.copies.addChild(new Sprite())), s = l.sprite;
        n++;
        c.texture = s.texture;
        c.anchor.copyFrom(s.anchor);
        c.scale.copyFrom(s.scale);
        c.position.copyFrom(s.position);
        c.rotation = s.rotation;
        c.tint = brighter(s.tint);
        c.visible = true;
      }
      t = this.names(v, o.zoom);
    }
    // (Pictures let go of: the figures' may be destroyed.)
    for (let i = n; i < this.pool.length; i++) {
      this.pool[i].visible = false;
      this.pool[i].texture = Texture.EMPTY;
    }
    for (let i = t; i < this.texts.length; i++) this.texts[i].visible = false;
  }

  private track(v: FocusView, sx: number, sy: number): void {
    const t = v.trackAt(sx - this.ox, sy - this.oy);
    if (!t) return;
    const T = TILE_PX, x = sx * T, y = sy * T, a = 0.35 + 0.6 * t.fresh, G = this.marks;
    if (t.blood) for (const [dx, dy, r] of [[7, 8, 1.8], [11, 5, 1.2], [4, 12, 1.1]]) G.circle(x + dx, y + dy, r).fill({ color: 0xff4a3a, alpha: a });
    const color = t.own ? 0x9a9a9a : t.beast ? 0xffb84a : 0x8ac4ff, k = t.own ? a * 0.5 : a;
    if (!t.dir) {
      if (!t.blood) {
        G.ellipse(x + 5, y + 6, 1.3, 2.1).fill({ color, alpha: k });
        G.ellipse(x + 10, y + 10, 1.3, 2.1).fill({ color, alpha: k });
      }
      return;
    }
    // Which way: an arrowhead.
    const [ux, uy] = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }[t.dir], cx = x + T / 2, cy = y + T / 2;
    G.poly([cx + ux * 5, cy + uy * 5, cx - ux * 3 - uy * 3.5, cy - uy * 3 - ux * 3.5, cx - ux * 1, cy - uy * 1, cx - ux * 3 + uy * 3.5, cy - uy * 3 + ux * 3.5]).fill({ color, alpha: k });
  }

  /** Where a sign is drawn: its place, or (off the screen) the edge toward it. */
  private at(s: Sign): { x: number; y: number; off: boolean } {
    const T = TILE_PX, x = (s.x + this.ox) * T + T / 2, y = (s.y + this.oy) * T + T / 2, m = 14, b = this.box;
    const ex = Math.max(b.x0 + m, Math.min(b.x1 - m, x)), ey = Math.max(b.y0 + m, Math.min(b.y1 - m, y));
    return { x: ex, y: ey, off: Math.hypot(ex - x, ey - y) > T * 0.6 };
  }

  /** The words by each sign, kept from lying over one another. Returns how many. */
  private names(v: FocusView, zoom: number): number {
    const taken: [number, number, number, number][] = [], b = this.box;
    let n = 0;
    for (const s of v.signs) {
      const p = this.at(s);
      let tx = this.texts[n];
      if (!tx) {
        tx = new Text({ text: '', style: { fontFamily: 'Georgia, serif', fontSize: 11, fill: 0xffffff, stroke: { color: 0x0c0c12, width: 3 } }, resolution: 3 });
        tx.anchor.set(0.5, 0);
        this.texts.push(tx);
        this.labels.addChild(tx);
      }
      tx.text = `${s.what}${s.up ? (s.up > 0 ? ' (above)' : ' (below)') : ''}`;
      tx.tint = s.kind === 'sound' ? SOUND : SMELLS[s.tone ?? 'smoke'];
      // (The same size on the screen at any zoom.)
      tx.scale.set(1.1 / zoom);
      const w = tx.width, h = tx.height, x = Math.max(b.x0 + w / 2 + 2, Math.min(b.x1 - w / 2 - 2, p.x));
      let y = p.y + 6;
      if (y + h > b.y1) y = p.y - 8 - h;
      const step = y < p.y ? -h : h;
      for (let k = 0; k < 6 && taken.some(([ax, ay, aw, ah]) => Math.abs(ax - x) < (aw + w) / 2 && y < ay + ah && ay < y + h); k++) y += step;
      taken.push([x, y, w, h]);
      tx.position.set(x, y);
      tx.visible = true;
      n++;
    }
    return n;
  }

  /** The rings and the wisps, moved on by the clock; the darkening and its lifting. Returns whether the tint changed. */
  animate(now: number): boolean {
    const dt = Math.min(100, now - this.last), was = this.k, v = this.view, T = TILE_PX;
    this.last = now;
    this.k = Math.max(0, Math.min(1, this.k + (v ? dt : -dt) / FADE_MS));
    this.layer.alpha = this.k;
    this.layer.visible = this.k > 0;
    const G = this.waves;
    if (!v) return this.k !== was;
    G.clear();
    v.signs.forEach((s, i) => {
      const p = this.at(s), doubt = p.off ? 0 : s.r * T, color = s.kind === 'sound' ? SOUND : SMELLS[s.tone ?? 'smoke'];
      if (doubt > T * 0.7) G.circle(p.x, p.y, doubt).fill({ color, alpha: 0.07 }).circle(p.x, p.y, doubt).stroke({ color, width: 0.6, alpha: 0.28 });
      if (p.off) {
        // An arrowhead at the screen's edge, toward it.
        const a = Math.atan2((s.y + this.oy) * T + T / 2 - p.y, (s.x + this.ox) * T + T / 2 - p.x), at = (r: number, d: number) => [p.x + Math.cos(a + d) * r, p.y + Math.sin(a + d) * r];
        G.poly([...at(8, 0), ...at(5, 2.4), ...at(5, -2.4)]).fill({ color, alpha: 0.85 });
        return;
      }
      if (s.kind === 'sound') {
        for (const o of [0, 1 / 3, 2 / 3]) {
          const u = (now / RING_MS + o + i * 0.17) % 1;
          G.circle(p.x, p.y, 2 + u * T * (0.8 + 1.3 * s.strength)).stroke({ color, width: 1.3, alpha: (1 - u) * (0.35 + 0.6 * s.strength) });
        }
        return;
      }
      // Wisps: down the wind, or up and about where there is none.
      const blow = Math.min(1, v.wind.ms / 5), len = T * (1.2 + 2.6 * blow) * (0.6 + s.strength * 0.6);
      for (let j = 0; j < 6; j++) {
        const u = (now / WISP_MS + j / 6 + i * 0.13) % 1, sway = Math.sin(u * 7 + j * 2.1 + i) * T * 0.28;
        const ux = v.wind.x * blow, uy = v.wind.y * blow - (1 - blow) * 0.7;
        G.circle(p.x + ux * len * u - uy * sway, p.y + uy * len * u + ux * sway, 1.4 + u * 3).fill({ color, alpha: Math.sin(u * Math.PI) * (0.2 + 0.4 * s.strength) });
      }
    });
    return this.k !== was;
  }
}

/** A tile's light, lifted halfway to full. */
function brighter(c: number): number {
  const f = (s: number) => Math.min(255, Math.round((((c >> s) & 255) + 255) / 2));
  return (f(16) << 16) | (f(8) << 8) | f(0);
}
