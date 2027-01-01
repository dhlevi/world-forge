/**
 * Draws the map round the wanderer with PixiJS: a ground layer and an object layer of sprites,
 * one per screen tile, given new pictures each time the view changes. Tiles in sight are drawn
 * as they are; tiles seen before are dimmed; the rest is dark.
 *
 * Where kinds of ground meet on one level, the later terrain spreads a ragged edge over the other
 * (game/draw/terrain.ts), drawn on a grid offset by half a tile. Over the ground, small decorations lie
 * on open ground (game/draw/decor.ts). A tile's picture may be
 * larger than the tile (a tree rising above it) or animated (water, fire): sprites are placed by
 * the look's offset, drawn row by row from the top so that what stands lower on the screen is in
 * front, and animated pictures are turned over by the ticker.
 *
 * Height shows as levels (game/draw/levels.ts). Normally the land is drawn as one surface: ground
 * lower than the wanderer's is darker, a level at a time, and a line marks each change of level
 * (a ramp) or a rock face (a cliff). Looking up or down (`view`) draws a slice at that level, as
 * in Dwarf Fortress: ground above the slice is solid earth, ground below it is seen through the
 * open air, darker the further down.
 *
 * Walls, doors and furniture are seen straight down (top-down, as in RimWorld): what stands tall
 * casts a short shadow on the ground to its south, the light being taken to fall from the north.
 *
 * The wanderer is a figure facing the way they last moved; a single step is shown as a short
 * walk from tile to tile, the view following (the map is drawn a tile wider all round for it).
 *
 * Roofs (core local/roofs.ts) cover buildings as an option: off, on, or (the default) on unless
 * the wanderer is inside, with a roof faded over whatever of the inside is in sight through a
 * door or window. Looking up and down, a roof shows in the slice at its own level.
 *
 * Floors above and below the ground (game/map.ts: upper storeys, cellars) are drawn in a slice
 * at their level: the floor the wanderer stands on is always drawn as a slice, with the ground
 * below seen darker through the open air (out of the windows). A floor not yet explored is
 * dark inside its outer walls; below the land (cellars, caves, dungeons), it is only the earth.
 *
 * Trees stand across levels (game/draw/trees.ts): on the surface a tree is its trunk and roots, with
 * the ground under its leaves in shade; in a slice above the ground, its trunk, branches and
 * leaves at that level.
 *
 * The hour and the season show too (game/weather/weather.ts): tiles are tinted by how lit they are and by
 * what (the sky's colour at dawn, by day, at dusk and by night, or the warm light of a fire), snow
 * lies over open ground, and the broadleaf trees and the grass turn with the seasons.
 */
import { Application, Container, Graphics, Sprite, Text, Texture, type Ticker } from 'pixi.js';
// Pixi builds its shaders without eval with this; the desktop app's page allows no eval.
import 'pixi.js/unsafe-eval';
import { GROUND_TILES, OBJECT_TILES, joinsWith, objectId, standsTall, type Facing, type Season, type TileDef } from '@worldforge/core/local/tiles';
import { GREAT_TRUNK, TREE_KINDS, TRUNK_PART } from '@worldforge/core/local/trees';
import { PART_NAMES, TreeView, treeAt, treeKindOf } from './trees';
import { inView } from '../ground';
import { FocusLayer, type Lit } from './focus';
import { MORE_FRAME, itemFrames, itemTint } from './item-looks';
import { TILE_PX, Tileset, N, E, S, W, type Look } from './tileset';
import { ICE_DECOR, ICE_SAFE, WET_DECOR, wetAt, type GroundWet } from '../weather/wet';
import { decorAt } from './decor';
import { Glides } from './glide';
import { levelOf, stepBetween } from './levels';
import { covers, roofPlane, type Roof } from '@worldforge/core/local/roofs';
import type { RoofMode } from './roofs-mode';
import { TERRAIN_OF, blendsAt } from './terrain';
import { WAYS_IN, type Game, type Fx } from '../game';

/** How long each effect shows (ms; a missile's flight is added to its own). */
const FX_MS: Record<Fx['kind'], number> = { float: 2400, shot: 0, flash: 320, lunge: 220, bubble: 0 };
import { FigureArt } from './figure-art';
import { chebXY } from '../../util';

const REMEMBERED = 0x6a6e82;
/** How much of a roof shows over the inside of a building seen through a door or window. */
const ROOF_SEEN_THROUGH = 0.3;
/** The inside of a building's upper storeys, not yet explored. */
const UNEXPLORED = 0x16130f;

/** Snow this deep (cm) covers ground with no snow of its own drawn: the snow tile is drawn instead. */
const DEEP_SNOW_CM = 15;
const SNOW_ID = GROUND_TILES.findIndex((d) => d.name === 'snow');
const SNOW_TERRAIN = TERRAIN_OF[SNOW_ID];
/** How long a step takes to show (ms). */
const STEP_MS = 130;
/** Solid ground above a slice. */
const EARTH = 0x4a4034;
/** How much the leaves above darken the ground under them, on the surface. */
const CANOPY_SHADE = 0.8;
const TRUNK_ID = objectId(TRUNK_PART)!;
/** Tree kinds whose leaves turn with the seasons. */
const SEASON_KINDS = new Set(['broadleaf', 'birch']);
/** How much darker each level below is, on the surface and in a slice. */
const BELOW_SURFACE = 0.13, BELOW_SLICE = 0.72;
/** Open air on a level of the deep (U11), and how many levels down through it the floor below is looked for. */
const AIR_ID = GROUND_TILES.findIndex((t) => t.name === 'air'), AIR_DEPTH = 12;
const FIRE = 0xffc890;
const SEASON_TREES = new Set(['tree_broadleaf', 'tree_birch', 'bush']);
const GRASSY = new Set(['grass', 'grass_lush', 'grass_dry']);

/** A colour scaled toward black (level 1: as it is). */
function shade(c: number, level: number): number {
  const k = Math.max(0, Math.min(1, level));
  const r = ((c >> 16) & 255) * k, g = ((c >> 8) & 255) * k, b = (c & 255) * k;
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
}
/** The one side roots are drawn reaching in from (frames are for one side; the first of several). */
function rootSide(sides: number): number {
  return sides & 1 ? 1 : sides & 2 ? 2 : sides & 4 ? 4 : 8;
}

/** Two colours multiplied (tints combine so). */
function mul(a: number, b: number): number {
  const r = (((a >> 16) & 255) * ((b >> 16) & 255)) / 255, g = (((a >> 8) & 255) * ((b >> 8) & 255)) / 255, bl = ((a & 255) * (b & 255)) / 255;
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(bl);
}

export class Renderer {
  readonly app = new Application();
  private ground = new Container();
  /** Soft edges between kinds of ground, a pool of sprites used as needed. */
  private blends = new Container();
  private bs: Sprite[] = [];
  private decor = new Container();
  /** Objects, and the wanderer among them, sorted by row (zIndex) so that lower rows are in front. */
  private objects = new Container({ sortableChildren: true });
  private gs: Sprite[] = [];
  private ds: Sprite[] = [];
  private os: Sprite[] = [];
  /** Tree parts on the level of a slice, one sprite a tile, over everything else. */
  private canopy = new Container();
  private cs: Sprite[] = [];
  /** Sprites showing an animated look, and the look (turned over by the ticker). */
  private animated: { sprite: Sprite; look: Look }[] = [];
  private snow = new Container();
  private ss: Sprite[] = [];
  /** The look of the hour and season: the sky's colour, snow lying (cm), the season. */
  look: { sky: number; snowCm: number; season: Season; light: number; wet?: GroundWet | null } = { sky: 0xffffff, snowCm: 0, season: 'summer', light: 1 };
  private player = new Sprite();
  /** The mount under the wanderer (game/travel/riding.ts), and how it is drawn. */
  private saddle = new Sprite();
  private steed: { stand: ReturnType<Tileset['animalLook']>; walk: ReturnType<Tileset['animalLook']>; x: number; y: number } | null = null;
  /** The people about (world/population.ts), a pool of sprites among the objects. */
  private folk: Sprite[] = [];
  /** The animals (world/fauna.ts): on the ground among the objects; birds aloft or perched over the trees, with their shadows. */
  private beasts: Sprite[] = [];
  /** The flames of a fire (game/weather/fires.ts), as magic's flames are drawn. */
  private fireSprites: Sprite[] = [];
  private aloft = new Container();
  private flyers: Sprite[] = [];
  private birdShadows = new Graphics();
  /** People and beasts on their way from tile to tile (game/draw/glide.ts), and their sprites as last drawn: over which tile, and for a person how they look standing and walking. */
  private glides = new Glides(STEP_MS);
  private gliders: { who: object; sprite: Sprite; x: number; y: number; stand?: Look; walk?: Look }[] = [];
  /** The step being shown: the way it went, and when it began (the map slides behind the wanderer). */
  private slide: { dx: number; dy: number; t0: number } | null = null;
  /** The game's step count and place at the last drawing (to tell a single step from a jump). */
  private lastStep = { steps: -1, x: 0, y: 0 };
  /** How the wanderer stands, and where (tile pixels), for the ticker. */
  private me = { x: 0, y: 0, facing: 's' as Facing, flip: false, standing: null as Look | null, walking: null as Look | null };
  private cursor = new Graphics();
  /** Rings round the ways in from the land (cave mouths, dungeons' steps) seen, so they stand out. */
  private marks = new Graphics();
  /** What the wanderer makes out while attending (game/wanderer/focus.ts), over the darkened map. */
  private focus = new FocusLayer();
  /** What is in sight to be picked out then, as drawn. */
  private lit: Lit[] = [];
  private bubbleLayer = new Container();
  private bubbleG = new Graphics();
  private bubbleTexts: Text[] = [];
  /**
   * What happens shown over the map (game/game.ts, Fx): words rising over a tile (a hit, a miss), a
   * missile in flight, a flash where a blow lands; the wanderer's lunge is in the place of the
   * figure. Drawn each frame by the ticker, and let go when done.
   */
  private fxLayer = new Container();
  private fxG = new Graphics();
  private fxTexts: Text[] = [];
  /** The numbers over those that could be aimed at. */
  private tgtTexts: Text[] = [];
  /** The game last drawn (its effects are drawn each frame). */
  private shown: Game | null = null;
  /** Lines where the level changes. */
  private edges = new Graphics();
  /** Shadows cast by walls and other tall things on the ground to their south. */
  private shadows = new Graphics();
  /** Levels looked up (positive) or down from the wanderer's (0: the surface). */
  view = 0;
  /** Roofs: never, always, or unless the wanderer is inside (fading over what is seen inside). */
  roofs: RoofMode = 'auto';
  /** One roof sprite a screen tile, among the objects (over the furniture, behind a figure in front). */
  private rs: Sprite[] = [];
  private solidTex: Texture = Texture.EMPTY;
  private cols = 0;
  private rows = 0;
  zoom = 2;
  /** A map tile clicked. */
  onClick: (tx: number, ty: number) => void = () => {};

  /** Layered figures put together for drawing. */
  private figures: FigureArt;

  constructor(private tiles: Tileset) {
    this.figures = new FigureArt(tiles, () => this.app.renderer);
  }

  async init(el: HTMLElement): Promise<void> {
    await this.app.init({ resizeTo: el, background: '#07080b', antialias: false, autoDensity: true, resolution: window.devicePixelRatio || 1 });
    el.appendChild(this.app.canvas);
    this.app.stage.addChild(this.ground, this.blends, this.decor, this.snow, this.shadows, this.birdShadows, this.edges, this.objects, this.canopy, this.aloft, this.marks, this.focus.layer, this.cursor, this.fxLayer);
    this.fxLayer.addChild(this.fxG);
    this.solidTex = this.solidTexture();
    this.bubbleLayer.addChild(this.bubbleG);
    this.fxLayer.addChild(this.bubbleLayer);
    this.objects.addChild(this.saddle, this.player);
    this.app.ticker.add(this.animate);
    this.itemLook = { tex: [this.glyphTexture('*', '#f3d27a')], ms: 0, dx: 0, dy: 0, tint: 0xffffff };
    this.app.stage.eventMode = 'static';
    this.app.stage.hitArea = this.app.screen;
    // The main button only: a right-click is the skill menu's (components/PlayView.vue).
    this.app.stage.on('pointertap', (e) => {
      if (e.button === 0) this.onClick(...this.tileAt(e.global.x, e.global.y));
    });
  }

  /** The map tile at a point of the picture (CSS pixels from its corner). */
  tileAt(x: number, y: number): [number, number] {
    // The map is drawn from a tile above and to the left of the screen's corner.
    const s = TILE_PX * this.zoom;
    return [Math.floor(x / s) + 1 - this.ox, Math.floor(y / s) + 1 - this.oy];
  }

  /** A map tile's corner on the picture (CSS pixels), and its size there. */
  screenOf(tx: number, ty: number): { x: number; y: number; size: number } {
    const s = TILE_PX * this.zoom;
    return { x: (tx + this.ox - 1) * s, y: (ty + this.oy - 1) * s, size: s };
  }

  private itemLook: Look | null = null;

  /** Turns over the pictures of animated looks (all in step, by the clock). */
  private animate = (_t: Ticker): void => {
    const now = performance.now();
    this.drawFx(now);
    for (const { sprite, look } of this.animated) {
      const tex = look.tex[Math.floor(now / look.ms) % look.tex.length];
      if (sprite.texture !== tex) sprite.texture = tex;
    }
    this.place(now);
    // Attending (game/wanderer/focus.ts): all but what is made out darkens, and lightens again.
    if (this.focus.animate(now)) {
      const tint = this.focus.tint();
      for (const c of [this.ground, this.blends, this.decor, this.snow, this.shadows, this.edges, this.objects, this.canopy, this.aloft, this.marks]) c.tint = tint;
    }
  };

  /** The layers' place for the step being shown, and the wanderer walking (or standing) in it. */
  private place(now: number): void {
    const z = this.zoom, T = TILE_PX;
    let t = 1;
    if (this.slide) {
      t = Math.min(1, (now - this.slide.t0) / STEP_MS);
      if (t >= 1) this.slide = null;
    }
    // Behind by what is left of the step: the map seems to move under the wanderer.
    const left = this.slide ? 1 - t : 0, ox = (this.slide?.dx ?? 0) * left * T, oy = (this.slide?.dy ?? 0) * left * T;
    for (const c of [this.ground, this.blends, this.decor, this.snow, this.shadows, this.birdShadows, this.edges, this.objects, this.canopy, this.aloft, this.marks, this.focus.layer, this.cursor, this.fxLayer]) {
      c.x = (ox - T) * z;
      c.y = (oy - T) * z;
    }
    // The people and the beasts, by what is left of theirs.
    for (const w of this.gliders) {
      const [gx, gy] = this.glides.left(w.who, now), l = gx || gy ? w.walk : w.stand;
      if (l) {
        const tx = l.tex.length > 1 ? l.tex[Math.floor(now / l.ms) % l.tex.length] : l.tex[0];
        if (w.sprite.texture !== tx) w.sprite.texture = tx;
      }
      w.sprite.x = w.x + (l?.dx ?? 0) - gx * T;
      w.sprite.y = w.y + (l?.dy ?? 0) - gy * T;
    }
    const me = this.me, look = this.slide && me.walking ? me.walking : me.standing;
    if (!look) return;
    const tex = look.tex.length > 1 ? look.tex[Math.floor(now / look.ms) % look.tex.length] : look.tex[0];
    if (this.player.texture !== tex) this.player.texture = tex;
    this.player.scale.x = me.flip ? -1 : 1;
    // A lunge at a foe (a blow struck): toward it and back.
    const lunge = this.shown?.fx.find((e) => e.kind === 'lunge');
    const lk = lunge ? Math.min(1, (now - lunge.t0) / FX_MS.lunge) : 1;
    const lx = lunge && lunge.kind === 'lunge' ? Math.sin(Math.PI * lk) * lunge.dx * T * 0.35 : 0, ly = lunge && lunge.kind === 'lunge' ? Math.sin(Math.PI * lk) * lunge.dy * T * 0.35 : 0;
    this.player.x = me.x - ox + look.dx + (me.flip ? tex.frame.width : 0) + lx;
    this.player.y = me.y - oy + look.dy + ly;
    const st = this.steed;
    if (!st) return;
    const { look: l, flip } = this.slide ? st.walk : st.stand, tx = l.tex[l.tex.length > 1 ? Math.floor(now / l.ms) % l.tex.length : 0];
    if (this.saddle.texture !== tx) this.saddle.texture = tx;
    this.saddle.scale.x = flip ? -1 : 1;
    this.saddle.x = st.x - ox + l.dx + (flip ? tx.frame.width : 0) + lx;
    this.saddle.y = st.y - oy + l.dy + ly;
  }

  /**
   * The people about (world/population.ts): those on the floor drawn and in sight, each in front
   * of the row they stand on, lit as their tile; the sleeping lie down.
   */
  private drawPeople(game: Game, light0: Uint32Array, floor: number | null): void {
    let n = 0;
    const now = performance.now();
    if (this.view === 0) {
      for (const p of game.people()) {
        if (p.z !== floor || !game.isVisible(p.x, p.y)) continue;
        const sx = p.x + this.ox, sy = p.y + this.oy;
        if (sx < 0 || sy < 0 || sx >= this.cols || sy >= this.rows) continue;
        let sp = this.folk[n];
        if (!sp) {
          sp = new Sprite();
          this.folk.push(sp);
          this.objects.addChild(sp);
        }
        n++;
        // Walking: the stride's frames, turned over by the ticker.
        const strides = p.where === 'walking' && !p.talking, look = this.figures.look(p.figure, p.facing, strides);
        sp.texture = look.tex[0];
        this.glides.at(p, p.x, p.y, now, this.slide?.t0 ?? null);
        // (Shown on their way from the tile they were on: placed, and their stride turned over, in `place`.)
        if (p.where !== 'asleep') this.gliders.push({ who: p, sprite: sp, x: sx * TILE_PX, y: sy * TILE_PX, stand: look, walk: strides ? look : this.figures.look(p.figure, p.facing, true) });
        else if (look.tex.length > 1) this.animated.push({ sprite: sp, look });
        sp.tint = light0[sy * this.cols + sx] || 0xffffff;
        sp.zIndex = sy * 2 + 1;
        if (p.where === 'asleep') {
          // Lying on the tile, head to the west: the figure turned a quarter about its tile's middle.
          sp.anchor.set(0.5, 0.5);
          sp.rotation = -Math.PI / 2;
          // (The figure's middle lies half a tile below its picture's; turned, half a tile to the east.)
          sp.x = sx * TILE_PX;
          sp.y = sy * TILE_PX + TILE_PX / 2;
        } else {
          sp.anchor.set(0, 0);
          sp.rotation = 0;
          sp.x = sx * TILE_PX + look.dx;
          sp.y = sy * TILE_PX + look.dy;
        }
        sp.visible = true;
        this.pick(sp, 'person', sx, sy);
      }
    }
    // Those not shown now let go of their pictures (which may be destroyed once let go of).
    for (let i = n; i < this.folk.length; i++) {
      this.folk[i].visible = false;
      this.folk[i].texture = Texture.EMPTY;
    }
  }

  /**
   * The animals (world/fauna.ts) of the wanderer's level: those on the ground among the objects, in front
   * of their row; birds flying or perched drawn over the trees, raised by their height, a flying
   * bird's small shadow on the ground below it.
   */
  private drawAnimals(game: Game, light0: Uint32Array): void {
    let n = 0, f = 0;
    this.birdShadows.clear();
    if (this.view === 0) {
      for (const a of game.animals()) {
        if (!game.isVisible(a.x, a.y)) continue;
        const sx = a.x + this.ox, sy = a.y + this.oy;
        if (sx < 0 || sy < 0 || sx >= this.cols || sy >= this.rows) continue;
        const up = a.alt > 0;
        let sp: Sprite;
        if (up) {
          sp = this.flyers[f] ?? (() => {
            const s = new Sprite();
            this.flyers.push(s);
            this.aloft.addChild(s);
            return s;
          })();
          f++;
        } else {
          sp = this.beasts[n] ?? (() => {
            const s = new Sprite();
            this.beasts.push(s);
            this.objects.addChild(s);
            return s;
          })();
          n++;
        }
        const flying = up && !a.perched;
        const { look, flip } = this.tiles.animalLook(a.species, a.facing, a.moving && !a.sleeping, flying);
        sp.texture = look.tex[0];
        if (look.tex.length > 1) this.animated.push({ sprite: sp, look });
        sp.scale.x = flip ? -1 : 1;
        const lift = up ? Math.round(a.alt * TILE_PX * 0.6) : 0;
        sp.x = sx * TILE_PX + look.dx + (flip ? sp.texture.frame.width : 0);
        sp.y = sy * TILE_PX + look.dy - lift + (a.sleeping ? 2 : 0);
        this.glides.at(a, a.x, a.y, performance.now(), this.slide?.t0 ?? null);
        this.gliders.push({ who: a, sprite: sp, x: sp.x, y: sp.y });
        sp.tint = light0[sy * this.cols + sx] || 0xffffff;
        sp.alpha = a.sleeping ? 0.85 : 1;
        if (!up) sp.zIndex = sy * 2 + 1;
        sp.visible = true;
        this.pick(sp, 'beast', sx, sy);
        if (flying) this.birdShadows.ellipse(sx * TILE_PX + TILE_PX / 2, sy * TILE_PX + TILE_PX - 3, 2.5, 1).fill({ color: 0x000000, alpha: 0.25 });
      }
    }
    for (let i = n; i < this.beasts.length; i++) this.beasts[i].visible = false;
    for (let i = f; i < this.flyers.length; i++) this.flyers[i].visible = false;
  }

  /** Gives a sprite a look (or hides it): its picture, its place over its tile, its tint. */
  private show(sp: Sprite, look: Look | null, i: number, tint: number): void {
    if (!look) {
      sp.visible = false;
      return;
    }
    sp.texture = look.tex[look.tex.length > 1 ? Math.floor(performance.now() / look.ms) % look.tex.length : 0];
    sp.x = (i % this.cols) * TILE_PX + look.dx;
    sp.y = Math.floor(i / this.cols) * TILE_PX + look.dy;
    sp.tint = look.tint === 0xffffff ? tint : mul(tint, look.tint);
    sp.visible = true;
    if (look.tex.length > 1) this.animated.push({ sprite: sp, look });
  }

  /**
   * What lies on a tile: the top thing in its own picture, with a mark in the corner where more lies
   * beneath. On open ground it takes the tile's own object sprite; on an object that things lie in plain
   * view on (a doorway, a crop: game/ground.ts, inView) it is drawn over it, and what is put away in
   * furniture is not drawn. Returns whether the object sprite was used.
   */
  private showThing(o: Sprite, game: Game, tx: number, ty: number, z: number | null, i: number, light: number, on = 0): boolean {
    if (on && !inView(OBJECT_TILES[on])) return false;
    const lies = game.ground.topAt(tx, ty, z);
    if (!lies) return false;
    const sp = on ? this.extra(o, i, 0.25) : o;
    this.pick(sp, 'thing', i % this.cols, Math.floor(i / this.cols));
    const name = itemFrames(lies.top).find((n) => this.tiles.drawn.has(n)), tint = itemTint(lies.top);
    this.show(sp, name ? this.tiles.get('item', name, tx, ty) : this.itemLook, i, name && tint !== 0xffffff ? mul(light, tint) : light);
    if (lies.beneath && this.tiles.drawn.has(MORE_FRAME)) {
      const more = this.extra(sp, i, 0.5);
      this.show(more, this.tiles.get('item', MORE_FRAME, tx, ty), i, light);
      this.pick(more, 'plain', i % this.cols, Math.floor(i / this.cols));
    }
    return !on;
  }

  /** Notes something in sight that attending picks out, by the sprite it is drawn with. */
  private pick(sprite: Sprite, kind: Lit['kind'], sx: number, sy: number): void {
    if (this.shown?.focus()) this.lit.push({ sprite, kind, sx, sy });
  }

  /** Focused senses (game/wanderer/focus.ts): what is easily overlooked, things, the living, tracks, sounds and smells. */
  private drawFocus(game: Game, vis: Uint8Array): void {
    const f = this.view === 0 ? game.focus() : null;
    if (f) for (let i = 0; i < vis.length; i++) {
      const sx = i % this.cols, sy = Math.floor(i / this.cols), kind = vis[i] ? f.notable(sx - this.ox, sy - this.oy) : null;
      if (kind) this.pick(this.os[i], kind, sx, sy);
    }
    if (f && this.player.visible) this.pick(this.player, 'plain', game.px + this.ox, game.py + this.oy);
    this.focus.draw(game, this.lit.filter((l) => vis[l.sy * this.cols + l.sx]), vis, { cols: this.cols, ox: this.ox, oy: this.oy, zoom: this.zoom, width: this.app.screen.width, height: this.app.screen.height });
  }

  /** One more sprite on a tile, over another there (`up`: how far before its row's objects, under the figures at 1). */
  private extra(over: Sprite, i: number, up: number): Sprite {
    let e = this.extras[this.extrasUsed];
    if (!e) {
      e = { sprite: new Sprite(), over };
      this.extras.push(e);
      this.objects.addChild(e.sprite);
    }
    this.extrasUsed++;
    e.over = over;
    e.sprite.zIndex = Math.floor(i / this.cols) * 2 + up;
    return e.sprite;
  }
  /** Things on objects, and marks of more beneath: each with the sprite it is over (null: hidden), and how many this drawing uses. */
  private extras: { sprite: Sprite; over: Sprite | null }[] = [];
  private extrasUsed = 0;

  /** A glyph as a texture (a thing on the ground, where the tileset has no picture for it). */
  private glyphTexture(ch: string, colour: string): Texture {
    const c = document.createElement('canvas');
    c.width = c.height = TILE_PX;
    const g = c.getContext('2d')!;
    g.font = `bold ${TILE_PX - 3}px monospace`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = 'rgba(0,0,0,0.7)';
    g.fillText(ch, TILE_PX / 2 + 1, TILE_PX / 2 + 2);
    g.fillStyle = colour;
    g.fillText(ch, TILE_PX / 2, TILE_PX / 2 + 1);
    const t = Texture.from(c);
    t.source.scaleMode = 'nearest';
    return t;
  }

  /** Solid earth or rock (tinted), with a little texture. */
  private solidTexture(): Texture {
    const c = document.createElement('canvas');
    c.width = c.height = TILE_PX;
    const g = c.getContext('2d')!;
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, TILE_PX, TILE_PX);
    g.fillStyle = '#d8d8d8';
    for (let i = 0; i < 9; i++) g.fillRect((i * 7 + 3) % TILE_PX, (i * 11 + 5) % TILE_PX, 2, 1);
    const t = Texture.from(c);
    t.source.scaleMode = 'nearest';
    return t;
  }

  /** The map tile drawn first, a tile above and to the left of the screen's corner, is (-ox, -oy). */
  private ox = 0;
  private oy = 0;

  private layout(): void {
    const s = TILE_PX * this.zoom;
    // A tile more than the screen all round, so that a step's slide shows no edge.
    const cols = Math.ceil(this.app.screen.width / s) + 3, rows = Math.ceil(this.app.screen.height / s) + 3;
    if (cols === this.cols && rows === this.rows) return;
    this.cols = cols;
    this.rows = rows;
    this.ground.removeChildren();
    this.decor.removeChildren();
    this.objects.removeChildren();
    this.snow.removeChildren();
    this.canopy.removeChildren();
    this.cs = [];
    this.rs = [];
    this.objects.addChild(this.saddle, this.player);
    for (const e of this.extras) this.objects.addChild(e.sprite);
    for (const f of this.folk) this.objects.addChild(f);
    for (const b of this.beasts) this.objects.addChild(b);
    this.gs = [];
    this.ds = [];
    this.os = [];
    this.ss = [];
    for (let i = 0; i < cols * rows; i++) {
      const g = new Sprite(), d = new Sprite(), o = new Sprite(), sn = new Sprite(Texture.WHITE);
      sn.x = (i % cols) * TILE_PX;
      sn.y = Math.floor(i / cols) * TILE_PX;
      sn.width = sn.height = TILE_PX;
      sn.visible = false;
      // Each row in front of the one above it; the wanderer goes between (draw()).
      o.zIndex = Math.floor(i / cols) * 2;
      this.gs.push(g);
      this.ds.push(d);
      this.os.push(o);
      this.ss.push(sn);
      this.ground.addChild(g);
      this.decor.addChild(d);
      this.snow.addChild(sn);
      this.objects.addChild(o);
      const r = new Sprite();
      r.visible = false;
      r.zIndex = Math.floor(i / cols) * 2 + 1.5;
      this.rs.push(r);
      this.objects.addChild(r);
      const c = new Sprite();
      c.visible = false;
      this.cs.push(c);
      this.canopy.addChild(c);
    }
  }

  private mask(def: TileDef, x: number, y: number, game: Game, layer: 'ground' | 'object', z: number | null = null): number {
    if (def.join !== 'mask4') return -1;
    const same = (tx: number, ty: number) => {
      if (!game.map.loaded(tx, ty)) return true;
      const d = layer === 'ground' ? GROUND_TILES[game.map.groundAt(tx, ty, z)] : OBJECT_TILES[game.map.objectAt(tx, ty, z)];
      return joinsWith(def, d);
    };
    return (same(x, y - 1) ? N : 0) | (same(x + 1, y) ? E : 0) | (same(x, y + 1) ? S : 0) | (same(x - 1, y) ? W : 0);
  }

  /**
   * A tree's trunk on the ground: the tileset's trunk frame (or a wide trunk's quarter); with
   * none, a tileset's picture of the whole tree as before; with neither, the placeholder trunk.
   */
  private trunkLook(game: Game, tx: number, ty: number, quarter: number, seasons: readonly string[]): { look: Look | null; whole: boolean } {
    const t = treeAt(game.map, tx, ty);
    if (!t) return { look: null, whole: false };
    const k = TREE_KINDS[t.kind];
    if (quarter) return { look: this.tiles.get('tree', `trunk2_${k.name}`, tx, ty, quarter, seasons), whole: false };
    if (!this.tiles.drawn.has(`trunk_${k.name}`) && this.tiles.drawn.has(k.object)) return { look: this.tiles.get('object', k.object, tx, ty, -1, seasons), whole: true };
    return { look: this.tiles.get('tree', `trunk_${k.name}`, tx, ty, -1, seasons), whole: false };
  }

  /** Tree parts on the level of a slice: trunks, branches and leaves, in the tile's own light. */
  private drawCanopy(trees: TreeView, levels: Float64Array, solid: Uint8Array, light0: Uint32Array, treeTint: number, seasons: readonly string[]): void {
    for (let i = 0; i < this.cs.length; i++) {
      const sp = this.cs[i], p = trees.part[i];
      if (!p || solid[i] || Number.isNaN(levels[i])) {
        sp.visible = false;
        continue;
      }
      const k = TREE_KINDS[trees.partKind[i]].name;
      const tx = (i % this.cols) - this.ox, ty = Math.floor(i / this.cols) - this.oy;
      const look = trees.great[i] ? this.tiles.get('object', GREAT_TRUNK, tx, ty, trees.mask(i), seasons) : PART_NAMES[p] === 'trunk'
        ? trees.quarter[i] ? this.tiles.get('tree', `trunk2_${k}`, tx, ty, trees.quarter[i], seasons) : this.tiles.get('tree', `trunk_${k}`, tx, ty, -1, seasons)
        : this.tiles.get('tree', `${PART_NAMES[p]}_${k}`, tx, ty, trees.mask(i), seasons);
      this.show(sp, look, i, PART_NAMES[p] === 'leaves' && SEASON_KINDS.has(k) && treeTint !== 0xffffff && !look?.seasonal ? mul(light0[i], treeTint) : light0[i]);
    }
  }

  /**
   * Soft edges between kinds of ground (game/draw/terrain.ts): on each corner where four drawn tiles of
   * one level meet, the edge of every terrain there above the lowest, tinted as the tile it comes
   * from. A screen tile's map position is its screen position less `(ox, oy)`.
   */
  private drawBlends(terr: Int8Array, gnd: Uint8Array, gTint: Uint32Array, levels: Float64Array, snowy: Uint8Array, ox: number, oy: number, withSnow: readonly string[], inSeason: readonly string[]): void {
    const cols = this.cols, rows = this.rows, T = TILE_PX;
    let used = 0;
    const tt = [0, 0, 0, 0], ll = [0, 0, 0, 0], idx = [0, 0, 0, 0];
    for (let cy = 1; cy < rows; cy++) for (let cx = 1; cx < cols; cx++) {
      idx[0] = (cy - 1) * cols + cx - 1;
      idx[1] = (cy - 1) * cols + cx;
      idx[2] = cy * cols + cx;
      idx[3] = cy * cols + cx - 1;
      let skip = false;
      for (let q = 0; q < 4; q++) {
        tt[q] = terr[idx[q]];
        ll[q] = levels[idx[q]];
        if (tt[q] < -1) skip = true;
      }
      if (skip || (tt[0] === tt[1] && tt[1] === tt[2] && tt[2] === tt[3])) continue;
      for (const b of blendsAt(tt, ll)) {
        const k = idx[b.from];
        const look = this.tiles.edge(b.terrain, b.mask, GROUND_TILES[gnd[k]].name, cx - ox, cy - oy, snowy[k] ? withSnow : inSeason);
        if (!look) continue;
        let sp = this.bs[used];
        if (!sp) {
          sp = this.bs[used] = new Sprite();
          this.blends.addChild(sp);
        }
        used++;
        sp.texture = look.tex[0];
        // The cell is centred on the corner: half a tile up and to the left of the tile below it.
        sp.x = cx * T - T / 2 + look.dx;
        sp.y = cy * T - T / 2 + look.dy;
        sp.tint = gTint[k];
        sp.visible = true;
      }
    }
    for (let k = used; k < this.bs.length; k++) this.bs[k].visible = false;
  }

  /**
   * Roofs over the buildings in view. On the surface, each roof over its building (by the option);
   * in a slice, a roof at its own level (darker the further below), and between a building's
   * ground floor and its roof, the outer walls round a dark inside.
   */
  private drawRoofs(game: Game, levels: Float64Array, solid: Uint8Array, vis: Uint8Array, light0: Uint32Array, me: number, at: number, slice: boolean, seasons: readonly string[]): void {
    for (const r of this.rs) r.visible = false;
    if (this.roofs === 'off') return;
    const cols = this.cols, rows = this.rows, x0 = -this.ox, y0 = -this.oy;
    const inside = (r: Roof) => covers(r, game.px, game.py);
    for (const roof of game.map.roofsIn(x0, y0, x0 + cols - 1, y0 + rows - 1)) {
      const ground = levelOf(roof.floorM), top = levelOf(roof.floorM + roof.heightM);
      const hidden = !slice && this.roofs === 'auto' && inside(roof);
      for (let ty = Math.max(roof.y0, y0); ty < Math.min(roof.y0 + roof.h, y0 + rows); ty++) {
        for (let tx = Math.max(roof.x0, x0); tx < Math.min(roof.x0 + roof.w, x0 + cols); tx++) {
          const i = (ty - y0) * cols + (tx - x0);
          if (!covers(roof, tx, ty) || Number.isNaN(levels[i]) || solid[i]) continue;
          // A floor of the building at the slice's level is drawn as it is (the attic, under the
          // roof's own level, from within the building only).
          if (slice && game.map.hasFloor(tx, ty, at) && (at < top || inside(roof))) continue;
          // Between the ground floor and the roof, in a slice, with no floor known: walls round a dark inside.
          if (slice && at > ground && at < top) {
            const oid = game.map.object(tx, ty), tallHere = oid && standsTall(OBJECT_TILES[oid]);
            const g = this.gs[i];
            g.texture = this.solidTex;
            g.x = (i % cols) * TILE_PX;
            g.y = Math.floor(i / cols) * TILE_PX;
            g.tint = UNEXPLORED;
            this.ds[i].visible = false;
            for (const e of this.extras) if (e.over === this.os[i]) e.over = null;
            if (tallHere) this.os[i].tint = light0[i];
            else this.os[i].visible = false;
            continue;
          }
          if (hidden || (slice && at < top)) continue;
          const plane = roofPlane(roof, tx, ty);
          const m = (covers(roof, tx, ty - 1) ? N : 0) | (covers(roof, tx + 1, ty) ? E : 0) | (covers(roof, tx, ty + 1) ? S : 0) | (covers(roof, tx - 1, ty) ? W : 0);
          const look = this.tiles.get('roof', `roof_${roof.material}_${plane}`, tx, ty, m, seasons);
          // As dark as the ground beneath it is below the wanderer (or the slice).
          const below = !slice ? me - top : at - top;
          const tint = below > 0 ? shade(light0[i], !slice ? Math.max(0.45, 1 - BELOW_SURFACE * below) : Math.max(0.2, BELOW_SLICE ** below)) : light0[i];
          const sp = this.rs[i];
          this.show(sp, look, i, tint);
          // Faded over the inside where it is in sight (through a door or a window).
          sp.alpha = !slice && this.roofs === 'auto' && vis[i] && GROUND_TILES[game.map.ground(tx, ty)].name.startsWith('floor_') ? ROOF_SEEN_THROUGH : 1;
        }
      }
    }
  }

  /**
   * A tile of a floor above or below the ground, at level `z`: as it is where in sight or
   * remembered (lit as the ground is, by day or by a fire), and dark inside its walls where not
   * yet explored.
   */
  private drawFloorTile(game: Game, i: number, tx: number, ty: number, z: number, inSight: boolean, levels: Float64Array, vis: Uint8Array, light0: Uint32Array, tall: Uint8Array, seasons: readonly string[], through?: { seen: boolean; dark: number }): void {
    // Open air (the deep's drops, U11): the floor below drawn through it, darker the further down.
    if (!through && game.map.groundAt(tx, ty, z) === AIR_ID) {
      const seenAir = inSight || game.map.wasSeenAt(tx, ty, z);
      for (let k = 1; k <= AIR_DEPTH; k++) {
        const g0 = game.map.groundAt(tx, ty, z - k);
        if (!g0 || g0 === AIR_ID) continue;
        this.drawFloorTile(game, i, tx, ty, z - k, inSight, levels, vis, light0, tall, seasons, { seen: seenAir, dark: Math.max(0.2, BELOW_SLICE ** k) });
        tall[i] = 0;
        return;
      }
      // Too far down to see the bottom: darkness.
      const g = this.gs[i];
      this.ds[i].visible = this.os[i].visible = this.ss[i].visible = false;
      g.texture = this.solidTex;
      g.x = (i % this.cols) * TILE_PX;
      g.y = Math.floor(i / this.cols) * TILE_PX;
      g.tint = 0x050505;
      g.visible = seenAir;
      levels[i] = z - AIR_DEPTH;
      tall[i] = 0;
      return;
    }
    const g = this.gs[i], d = this.ds[i], o = this.os[i];
    this.ss[i].visible = false;
    d.visible = false;
    levels[i] = z;
    vis[i] = inSight ? 1 : 0;
    const seen = through ? through.seen : inSight || game.map.wasSeenAt(tx, ty, z);
    let light = shade(REMEMBERED, 0.25 + 0.75 * this.look.light);
    if (inSight) {
      const l = game.lightAt(tx, ty);
      light = l.fire ? shade(FIRE, 0.4 + 0.6 * l.level) : shade(this.look.sky, 0.45 + 0.55 * l.level);
    }
    if (through) light = shade(light, through.dark);
    light0[i] = light;
    const oid = game.map.objectAt(tx, ty, z), od = OBJECT_TILES[oid];
    tall[i] = oid && standsTall(od) ? 1 : 2;
    if (!seen) {
      // Not explored: dark inside its outer walls (the walls within are not known).
      g.texture = this.solidTex;
      g.x = (i % this.cols) * TILE_PX;
      g.y = Math.floor(i / this.cols) * TILE_PX;
      g.tint = UNEXPLORED;
      g.visible = true;
      // Below the land, what has not been found is only the earth round it.
      if (z < game.map.level(tx, ty)) {
        g.tint = mul(light, EARTH);
        o.visible = false;
        // Not drawn as a level: no line at its edge, no shadow, to give its shape away.
        levels[i] = NaN;
        tall[i] = 0;
        return;
      }
      const outer = !game.map.hasFloor(tx, ty - 1, z) || !game.map.hasFloor(tx + 1, ty, z) || !game.map.hasFloor(tx, ty + 1, z) || !game.map.hasFloor(tx - 1, ty, z);
      if (oid && standsTall(od) && outer) this.show(o, this.tiles.get('object', od.name, tx, ty, this.mask(od, tx, ty, game, 'object', z), seasons), i, light);
      else o.visible = false;
      return;
    }
    const gd = GROUND_TILES[game.map.groundAt(tx, ty, z)];
    this.show(g, this.tiles.get('ground', gd.name, tx, ty, this.mask(gd, tx, ty, game, 'ground', z), seasons), i, light);
    if (oid) this.show(o, this.tiles.get('object', od.name, tx, ty, this.mask(od, tx, ty, game, 'object', z), seasons), i, light);
    if (!this.showThing(o, game, tx, ty, z, i, light, oid) && !oid) o.visible = false;
  }

  /**
   * Shadows south of what stands tall (walls, hedges, wardrobes): a band across the top of the
   * ground below, darkest at the foot, on the same level only.
   */
  private drawShadows(tall: Uint8Array, levels: Float64Array): void {
    const s = this.shadows, T = TILE_PX, cols = this.cols;
    s.clear();
    const near: [number, number][] = [], far: [number, number][] = [];
    for (let i = 0; i + cols < tall.length; i++) {
      const b = i + cols;
      if (tall[i] !== 1 || tall[b] !== 2 || levels[i] !== levels[b]) continue;
      const x = (b % cols) * T, y = Math.floor(b / cols) * T;
      near.push([x, y]);
      far.push([x, y + 3]);
    }
    if (near.length) {
      for (const [x, y] of near) s.rect(x, y, T, 3);
      s.fill({ color: 0x000000, alpha: 0.3 });
      for (const [x, y] of far) s.rect(x, y, T, 2);
      s.fill({ color: 0x000000, alpha: 0.13 });
    }
  }

  /**
   * Lines where the level changes between neighbouring tiles: a shadow along the lower side and a
   * light rim along the higher, thin for a ramp and heavy for a rock face (dimmer where only
   * remembered).
   */
  private drawEdges(levels: Float64Array, solid: Uint8Array, vis: Uint8Array): void {
    const e = this.edges, T = TILE_PX, cols = this.cols, rows = this.rows;
    e.clear();
    type Rect = [number, number, number, number];
    const shadow: Rect[][] = [[], [], [], []], rim: Rect[][] = [[], [], [], []];
    /** The strip of a tile along its side shared with its neighbour (`a` left of or above `b`). */
    const strip = (k: number, isA: boolean, vertical: boolean, width: number): Rect => {
      const x = (k % cols) * T, y = Math.floor(k / cols) * T;
      if (vertical) return [isA ? x + T - width : x, y, width, T];
      return [x, isA ? y + T - width : y, T, width];
    };
    const edge = (a: number, b: number, vertical: boolean) => {
      const la = levels[a], lb = levels[b];
      if (Number.isNaN(la) || Number.isNaN(lb) || (la === lb && solid[a] === solid[b]) || (solid[a] && solid[b])) return;
      const cliff = solid[a] !== solid[b] || stepBetween(la, lb) === 'cliff';
      const kind = (cliff ? 2 : 0) + (vis[a] && vis[b] ? 0 : 1);
      const aLow = solid[a] !== solid[b] ? !solid[a] : la < lb;
      shadow[kind].push(strip(aLow ? a : b, aLow, vertical, cliff ? 2 : 1));
      rim[kind].push(strip(aLow ? b : a, !aLow, vertical, 1));
    };
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      if (x + 1 < cols) edge(i, i + 1, true);
      if (y + 1 < rows) edge(i, i + cols, false);
    }
    // By kind: a ramp in sight, a ramp remembered, a cliff in sight, a cliff remembered.
    const SH = [0.32, 0.18, 0.62, 0.35], RIM = [0.12, 0.06, 0.3, 0.15];
    for (let k = 0; k < 4; k++) {
      if (shadow[k].length) {
        for (const r of shadow[k]) e.rect(...r);
        e.fill({ color: 0x000000, alpha: SH[k] });
      }
      if (rim[k].length) {
        for (const r of rim[k]) e.rect(...r);
        e.fill({ color: 0xffffff, alpha: RIM[k] });
      }
    }
  }

  /** The post of a homestead (a rag tied to it), and pegs and cord about each building planned there and not yet built, its doorway left open (game/home/homestead.ts). */
  private drawHomeMarks(game: Game): void {
    const m = game.homeMarks(), T = TILE_PX, G = this.marks;
    if (!m) return;
    const at = (x: number, y: number): [number, number] => [(x + this.ox) * T, (y + this.oy) * T];
    const off = (x0: number, y0: number, w: number, h: number): boolean => x0 + w + this.ox < 0 || y0 + h + this.oy < 0 || x0 + this.ox > this.cols || y0 + this.oy > this.rows;
    for (const s of m.sites) {
      if (off(s.x0, s.y0, s.w, s.h)) continue;
      const [x, y] = at(s.x0, s.y0), w = s.w * T, h = s.h * T, [dx, dy] = at(s.door[0], s.door[1]);
      const cord = { color: 0xf0e2b8, width: 1, alpha: 0.9 };
      G.rect(x + 1.5, y + 1.5, w - 3, h - 3).fill({ color: 0xf0e2b8, alpha: 0.1 }).stroke({ color: 0x2a1e12, width: 2, alpha: 0.45 }).rect(x + 1.5, y + 1.5, w - 3, h - 3).stroke(cord);
      G.rect(dx + 2, dy + 2, T - 4, T - 4).fill({ color: 0xc98a3a, alpha: 0.55 }).stroke({ color: 0x3a2408, width: 0.8, alpha: 0.9 });
      for (const [px, py] of [[x + 1.5, y + 1.5], [x + w - 1.5, y + 1.5], [x + 1.5, y + h - 1.5], [x + w - 1.5, y + h - 1.5]]) G.circle(px, py, 2).fill({ color: 0x7a5228 }).stroke({ color: 0x1a1408, width: 0.7 });
    }
    for (const [hx, hy] of m.posts) {
      if (off(hx, hy, 1, 1)) continue;
      const [x, y] = at(hx, hy);
      G.rect(x + 6.6, y - 5, 2.4, 19).fill({ color: 0x7a5228 }).stroke({ color: 0x1a1408, width: 0.7 });
      G.poly([x + 9, y - 4.5, x + 17, y - 2, x + 9, y + 1.5]).fill({ color: 0xb8382a }).stroke({ color: 0x1a1408, width: 0.7 });
    }
  }

  /** Tile to the effects layer's own pixels (the middle of the tile). */
  private fxAt(tx: number, ty: number): [number, number] {
    return [(tx + this.ox) * TILE_PX + TILE_PX / 2, (ty + this.oy) * TILE_PX + TILE_PX / 2];
  }

  private drawFx(now: number): void {
    const g = this.shown;
    const fx = this.fxG;
    fx.clear();
    let n = 0;
    if (!g) return;
    g.fx = g.fx.filter((e) => now - e.t0 < FX_MS[e.kind] + (e.kind === 'shot' || e.kind === 'bubble' ? e.ms : 0));
    this.drawBubbles(g, now);
    for (const e of g.fx) {
      const age = now - e.t0;
      if (e.kind === 'float') {
        const k = age / FX_MS.float;
        const [x, y] = this.fxAt(e.x, e.y);
        let t = this.fxTexts[n];
        if (!t) {
          t = new Text({ text: '', style: { fontFamily: 'Georgia, serif', fontSize: 10, fontWeight: 'bold', fill: 0xffffff, stroke: { color: 0x10100c, width: 3 } }, resolution: 4 });
          t.anchor.set(0.5, 1);
          this.fxTexts.push(t);
          this.fxLayer.addChild(t);
        }
        n++;
        t.visible = true;
        t.text = e.text;
        t.style.fill = e.color;
        t.x = x;
        t.y = y - TILE_PX * 0.55 - k * TILE_PX * 0.9 - (e.row ?? 0) * 10;
        t.alpha = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
      } else if (e.kind === 'shot') {
        // The missile flies from one tile to the other, then is gone.
        const k = Math.min(1, age / e.ms);
        if (k >= 1) continue;
        const [x0, y0] = this.fxAt(e.from[0], e.from[1]), [x1, y1] = this.fxAt(e.to[0], e.to[1]);
        const d = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / d, uy = (y1 - y0) / d;
        const x = x0 + (x1 - x0) * k, y = y0 + (y1 - y0) * k - Math.sin(Math.PI * k) * Math.min(10, d * 0.08);
        fx.moveTo(x - ux * 5, y - uy * 5).lineTo(x + ux * 2, y + uy * 2).stroke({ color: e.color ?? 0x3a2a18, width: 1.3 });
      } else if (e.kind === 'flash') {
        const k = age / FX_MS.flash;
        const [x, y] = this.fxAt(e.x, e.y);
        fx.circle(x, y, TILE_PX * (0.3 + k * 0.5)).stroke({ color: e.color ?? 0xd03020, width: 1.6, alpha: 1 - k });
      }
    }
    for (let i = n; i < this.fxTexts.length; i++) this.fxTexts[i].visible = false;
  }

  /** What people say, in bubbles over their heads (from play, 22 December 2026): following them, set above one another where they would overlap. */
  private drawBubbles(g: Game, now: number): void {
    const G = this.bubbleG;
    G.clear();
    let n = 0;
    const set: { x0: number; y0: number; x1: number; y1: number }[] = [];
    for (const e of g.fx) {
      if (e.kind !== 'bubble' || this.view !== 0 || e.who.z !== g.z || !g.isVisible(e.who.x, e.who.y)) continue;
      let t = this.bubbleTexts[n];
      if (!t) {
        t = new Text({ text: '', style: { fontFamily: 'Georgia, serif', fontSize: 7, lineHeight: 8.5, fill: 0x2b2420, wordWrap: true, wordWrapWidth: 92, align: 'center' }, resolution: 4 });
        t.anchor.set(0.5, 1);
        this.bubbleTexts.push(t);
        this.bubbleLayer.addChild(t);
      }
      n++;
      if (t.text !== e.text) t.text = e.text;
      const left = e.ms - (now - e.t0), alpha = Math.min(1, left / 400);
      const [x, y] = this.fxAt(e.who.x, e.who.y), w = t.width + 8, h = t.height + 5;
      let foot = y - TILE_PX * 1.35;
      for (let k = 0; k < 6; k++) {
        const hit = set.find((b) => x - w / 2 < b.x1 && x + w / 2 > b.x0 && foot - h < b.y1 && foot > b.y0);
        if (!hit) break;
        foot = hit.y0 - 2;
      }
      set.push({ x0: x - w / 2, y0: foot - h, x1: x + w / 2, y1: foot });
      G.roundRect(x - w / 2, foot - h, w, h, 3.5).fill({ color: 0xf6efdc, alpha: 0.94 * alpha }).stroke({ color: 0x3f3126, width: 0.8, alpha });
      G.poly([x - 2.5, foot - 0.4, x + 2.5, foot - 0.4, x, foot + 3.5]).fill({ color: 0xf6efdc, alpha: 0.94 * alpha });
      t.visible = true;
      t.alpha = alpha;
      t.x = x;
      t.y = foot - 2.5;
    }
    for (let i = n; i < this.bubbleTexts.length; i++) this.bubbleTexts[i].visible = false;
  }

  draw(game: Game): void {
    this.shown = game;
    // The map and what lies about are read on the ground here; floors are named where drawn.
    const floor = game.z;
    game.map.floor = null;
    game.ground.floor = null;
    try {
      this.drawAll(game, floor);
    } finally {
      game.map.floor = floor;
      game.ground.floor = floor;
    }
  }

  private drawAll(game: Game, floor: number | null): void {
    // Take up the element's size now (Pixi otherwise catches up a frame later).
    this.app.resize();
    this.layout();
    const z = this.zoom;
    for (const c of [this.ground, this.blends, this.decor, this.snow, this.shadows, this.birdShadows, this.edges, this.objects, this.canopy, this.aloft, this.marks, this.focus.layer, this.cursor, this.fxLayer]) c.scale.set(z);
    /** Each screen tile: 1 if what stands on it casts a shadow, 2 if it is ground that can take one. */
    const tall = new Uint8Array(this.cols * this.rows);
    /** Each screen tile's terrain (-2 where not drawn as ground), ground and tint, for the edges between kinds of ground. */
    const terr = new Int8Array(this.cols * this.rows).fill(-2), gnd = new Uint8Array(this.cols * this.rows), gTint = new Uint32Array(this.cols * this.rows);
    /** The wanderer's level, the level drawn, and whether as a slice (looking up or down, or on a floor). */
    const me = floor ?? game.map.level(game.px, game.py), at = me + this.view, slice = this.view !== 0 || floor !== null;
    /** Each screen tile's level, if drawn (NaN if not), for the lines between levels. */
    const levels = new Float64Array(this.cols * this.rows).fill(NaN);
    const solid = new Uint8Array(this.cols * this.rows);
    const vis = new Uint8Array(this.cols * this.rows);
    this.animated = [];
    this.gliders = [];
    this.extrasUsed = 0;
    this.lit = [];
    this.figures.drawing();
    const look = this.look;
    const snowA = look.snowCm >= 2 ? Math.min(0.8, 0.35 + look.snowCm / 40) : 0;
    /** Seasons whose frames to look for: snow lying (out of doors), then the season. */
    const inSeason = [look.season] as const, withSnow = ['snow', look.season] as const;
    const deep = look.snowCm >= DEEP_SNOW_CM && this.tiles.drawn.has('snow');
    const snowy = new Uint8Array(this.cols * this.rows);
    const treeTint = look.season === 'autumn' ? 0xffa860 : look.season === 'winter' ? 0x9c8c7c : 0xffffff;
    const grassTint = look.season === 'winter' ? 0xc8c0a0 : look.season === 'autumn' ? 0xe8dca8 : 0xffffff;
    // Centre the wanderer.
    this.ox = Math.floor(this.cols / 2) - game.px;
    this.oy = Math.floor(this.rows / 2) - game.py;
    const trees = new TreeView(game.map, -this.ox, -this.oy, this.cols, this.rows, slice ? at : null);
    /** Each tile's light before it is darkened for depth (the light tree parts are drawn in). */
    const light0 = new Uint32Array(this.cols * this.rows);
    for (let i = 0; i < this.cols * this.rows; i++) {
      const tx = (i % this.cols) - this.ox, ty = Math.floor(i / this.cols) - this.oy;
      const g = this.gs[i], d = this.ds[i], o = this.os[i];
      const sn = this.ss[i];
      // A floor of a building at the level drawn.
      if (slice && game.map.hasFloor(tx, ty, at)) {
        this.drawFloorTile(game, i, tx, ty, at, at === floor && game.isVisible(tx, ty), levels, vis, light0, tall, inSeason);
        continue;
      }
      // On a floor, the ground is seen only past the floor's edge.
      const vis0 = game.isVisible(tx, ty) && (floor === null || !game.map.hasFloor(tx, ty, floor)), seen = vis0 || game.map.wasSeenAt(tx, ty, null);
      if (!seen || !game.map.loaded(tx, ty)) {
        g.visible = d.visible = o.visible = sn.visible = false;
        continue;
      }
      const lv = game.map.level(tx, ty);
      levels[i] = lv;
      vis[i] = vis0 ? 1 : 0;
      // The light on it: the sky's (coloured by the hour), or a fire's.
      // Remembered ground dims with the dark, so that what is in sight stands out from it.
      let light = shade(REMEMBERED, 0.25 + 0.75 * look.light);
      if (vis0) {
        const l = game.lightAt(tx, ty);
        light = l.fire ? shade(FIRE, 0.4 + 0.6 * l.level) : shade(look.sky, 0.45 + 0.55 * l.level);
      }
      light0[i] = light;
      // In the shade of leaves above, on the surface.
      if (!slice && trees.shade[i]) light = shade(light, CANOPY_SHADE);
      // Lower ground darker; in a slice, ground above it solid.
      if (!slice ? lv < me : lv < at) light = shade(light, !slice ? Math.max(0.45, 1 - BELOW_SURFACE * (me - lv)) : Math.max(0.2, BELOW_SLICE ** (at - lv)));
      if (slice && lv > at) {
        solid[i] = 1;
        g.texture = this.solidTex;
        g.x = (i % this.cols) * TILE_PX;
        g.y = Math.floor(i / this.cols) * TILE_PX;
        g.tint = mul(light, EARTH);
        g.visible = true;
        d.visible = o.visible = sn.visible = false;
        continue;
      }
      let gid = game.map.ground(tx, ty), gd = GROUND_TILES[gid];
      // The season's frames, and snow's where it lies out of doors (game/draw/tileset-format.ts).
      const open = !gd.water && !gd.name.startsWith('floor_') && gd.pass;
      const seasons = open && snowA > 0 ? withSnow : inSeason;
      snowy[i] = seasons === withSnow ? 1 : 0;
      // Deep snow over ground with no snow of its own drawn: the snow tile itself, when it has art.
      const ownSnow = this.tiles.seasons.has(`${gd.name}@snow`);
      const iced = !!gd.water && look.wet !== undefined && look.wet !== null && game.iced(tx, ty);
      if (open && deep && !ownSnow && TERRAIN_OF[gid] !== SNOW_TERRAIN) {
        gid = SNOW_ID;
        gd = GROUND_TILES[gid];
      }
      const gl = this.tiles.get('ground', gd.name, tx, ty, this.mask(gd, tx, ty, game, 'ground'), seasons);
      this.show(g, gl, i, GRASSY.has(gd.name) && grassTint !== 0xffffff && !gl?.seasonal ? mul(light, grassTint) : light);
      terr[i] = TERRAIN_OF[gid];
      gnd[i] = gid;
      gTint[i] = g.tint;
      const oid = game.map.object(tx, ty);
      // Roots about a tree's foot, else decorations on open ground (none under an object, or where things lie, or under deep snow).
      if (trees.roots[i] && !oid) this.show(d, this.tiles.get('tree', `roots_${TREE_KINDS[trees.rootKind[i]].name}`, tx, ty, rootSide(trees.roots[i]), seasons), i, light);
      else {
        // Puddles, ice and mud the weather has left (game/weather/wet.ts) lie over any decoration.
        const wet = !oid && open && look.wet && gid !== SNOW_ID ? wetAt(gd.name, tx, ty, look.wet) : null;
        // Water frozen over (backlog W3): the ice drawn over it.
        const ice = iced ? (game.iceAt(tx, ty) >= ICE_SAFE ? ICE_DECOR.thick : ICE_DECOR.thin) : null;
        const dec = ice ?? (wet ? WET_DECOR[wet] : null) ?? (!oid && !game.ground.hasAt(tx, ty, null) && gid !== SNOW_ID ? decorAt(gid, tx, ty, look.season) : null);
        this.show(d, dec && this.tiles.get('decor', dec.name, tx, ty, -1, seasons), i, light);
      }
      // Snow lying, drawn over open ground that has no snow of its own to show (and over ice thick enough to bear it).
      sn.visible = snowA > 0 && (open || (iced && game.iceAt(tx, ty) >= ICE_SAFE)) && !ownSnow && gid !== SNOW_ID;
      if (sn.visible) {
        sn.alpha = gd.name === 'road' || gd.name === 'street' ? snowA * 0.5 : snowA;
        sn.tint = mul(light, 0xf2f6ff);
      }
      tall[i] = oid && standsTall(OBJECT_TILES[oid]) ? 1 : 2;
      if (oid && (oid === TRUNK_ID || treeKindOf(oid) >= 0)) {
        // A tree: its trunk (a quarter of it, if wide).
        // (A tileset's picture of the whole tree, standing in for trunk art, turns with the season.)
        const tl = this.trunkLook(game, tx, ty, trees.quarter[i], seasons);
        this.show(o, tl.look, i, tl.whole && !tl.look?.seasonal && SEASON_TREES.has(OBJECT_TILES[oid].name) && treeTint !== 0xffffff ? mul(light, treeTint) : light);
      } else if (oid) {
        const od = OBJECT_TILES[oid];
        const ol = this.tiles.get('object', od.name, tx, ty, this.mask(od, tx, ty, game, 'object'), seasons);
        this.show(o, ol, i, SEASON_TREES.has(od.name) && treeTint !== 0xffffff && !ol?.seasonal ? mul(light, treeTint) : light);
        this.showThing(o, game, tx, ty, null, i, light, oid);
      } else if (!this.showThing(o, game, tx, ty, null, i, light)) o.visible = false;
    }
    this.drawCanopy(trees, levels, solid, light0, treeTint, snowA > 0 ? withSnow : inSeason);
    this.drawBlends(terr, gnd, gTint, levels, snowy, this.ox, this.oy, withSnow, inSeason);
    this.drawRoofs(game, levels, solid, vis, light0, me, at, slice, snowA > 0 ? withSnow : inSeason);
    // (What a roof hides, hides what is over it too: a thing before its mark.)
    this.extras.forEach((e, k) => (e.sprite.visible = k < this.extrasUsed && !!e.over?.visible));
    this.drawShadows(tall, levels);
    this.drawEdges(levels, solid, vis);
    // The wanderer, in front of the row it stands on and behind the rows below; a single step
    // since the last drawing is shown as a walk.
    const last = this.lastStep;
    if (game.steps === last.steps + 1 && chebXY(game.px, game.py, last.x, last.y) === 1) this.slide = { dx: game.px - last.x, dy: game.py - last.y, t0: performance.now() };
    else if (game.steps !== last.steps) this.slide = null;
    this.lastStep = { steps: game.steps, x: game.px, y: game.py };
    this.drawPeople(game, light0, floor);
    this.drawAnimals(game, light0);
    // The wanderer's layered figure (game/draw/figure-art.ts): their looks and what they wear.
    const spec = game.figure();
    const stand = this.figures.look(spec, game.facing, false), walk = this.figures.look(spec, game.facing, true);
    // Up a tree or on a wall (game/field/climbing.ts): drawn raised, over the tree's crown.
    const mount = this.view === 0 && !game.aloft ? game.mounted() : null, lift = game.aloft ? Math.round(TILE_PX * 0.6) : mount ? Math.round(TILE_PX * 0.5) : 0;
    this.me = { x: (game.px + this.ox) * TILE_PX, y: (game.py + this.oy) * TILE_PX - lift, facing: game.facing, flip: false, standing: stand, walking: walk };
    this.player.zIndex = (game.py + this.oy) * 2 + 1 + (game.aloft ? 1000 : 0);
    // In the saddle (game/travel/riding.ts): the mount under them, a little behind in the row.
    this.saddle.visible = !!mount;
    if (mount) {
      this.steed = { stand: this.tiles.animalLook(mount, game.facing, false, false), walk: this.tiles.animalLook(mount, game.facing, true, false), x: this.me.x, y: this.me.y + lift };
      this.saddle.zIndex = this.player.zIndex - 0.5;
    } else this.steed = null;
    // In a beast's form (game/magic/shapes.ts), the wanderer is drawn among the beasts instead.
    this.player.visible = !game.shapeOf();
    this.place(performance.now());
    // Ways in from the land, on the surface: a ring round each that has been seen.
    this.marks.clear();
    if (!slice) {
      for (let i = 0; i < this.cols * this.rows; i++) {
        const tx = (i % this.cols) - this.ox, ty = Math.floor(i / this.cols) - this.oy;
        if (Number.isNaN(levels[i]) || !WAYS_IN.has(game.map.objectName(tx, ty, null))) continue;
        const x = (i % this.cols) * TILE_PX, y = Math.floor(i / this.cols) * TILE_PX;
        this.marks.circle(x + TILE_PX / 2, y + TILE_PX / 2, TILE_PX * 0.8).stroke({ color: 0xffd060, width: 1.5 / z, alpha: vis[i] ? 0.85 : 0.45 });
      }
    }
    // Where people known of live (game/town/whereabouts.ts): a blue ring on the house, or a wide faint
    // ring of doubt round what was only described.
    if (!slice && game.z === null) {
      for (const m of game.knownMarks()) {
        const cx = (m.x + this.ox) * TILE_PX + TILE_PX / 2, cy = (m.y + this.oy) * TILE_PX + TILE_PX / 2;
        const rad = Math.max(0.9, m.r) * TILE_PX;
        if (cx + rad < 0 || cy + rad < 0 || cx - rad > this.cols * TILE_PX || cy - rad > this.rows * TILE_PX) continue;
        this.marks.circle(cx, cy, rad).stroke({ color: 0x5a8ad0, width: (m.r ? 1.2 : 2) / z, alpha: m.r ? 0.5 : 0.9 });
      }
    }
    // Tracks in soft ground, where seen: a few small prints, darker for more walkers.
    for (let i = 0; i < this.cols * this.rows; i++) {
      if (!vis[i]) continue;
      const tx = (i % this.cols) - this.ox, ty = Math.floor(i / this.cols) - this.oy;
      const n = game.tracksOn(tx, ty, floor), blood = game.bloodOn(tx, ty, floor);
      if (!n && !blood) continue;
      const x = (i % this.cols) * TILE_PX, y = Math.floor(i / this.cols) * TILE_PX;
      // Blood (combat.md, stage 2): dark red drops.
      if (blood) {
        this.marks.circle(x + 7, y + 8, 1.4).fill({ color: 0x7a0e0e, alpha: 0.85 });
        this.marks.circle(x + 11, y + 5, 0.9).fill({ color: 0x7a0e0e, alpha: 0.75 });
        this.marks.circle(x + 4, y + 12, 0.8).fill({ color: 0x7a0e0e, alpha: 0.7 });
      }
      if (!n) continue;
      if (n < 0) {
        // Faint signs on firm ground, seen by a tracker: a pale scuff.
        this.marks.ellipse(x + 7, y + 8, 2.2, 1).fill({ color: 0x8a7a50, alpha: 0.45 });
        continue;
      }
      const a = Math.min(0.55, 0.2 + 0.08 * n);
      this.marks.ellipse(x + 5, y + 6, 1.2, 2).fill({ color: 0x2a1e12, alpha: a });
      this.marks.ellipse(x + 10, y + 10, 1.2, 2).fill({ color: 0x2a1e12, alpha: a });
    }
    // Fire and smoke (docs/design/weather-and-world.md, X5b: game/weather/fires.ts): tongues of flame on the
    // tiles alight, grey smoke drifting downwind.
    if (!slice && game.z === null) {
      const fm = game.fireMarks();
      const inView = (tx: number, ty: number) => {
        const cx = tx + this.ox, cy = ty + this.oy;
        return cx >= 0 && cy >= 0 && cx < this.cols && cy < this.rows && !!vis[cy * this.cols + cx];
      };
      for (const [tx, ty, k] of fm.smoke) {
        if (!inView(tx, ty)) continue;
        const x = (tx + this.ox) * TILE_PX, y = (ty + this.oy) * TILE_PX;
        this.marks.circle(x + TILE_PX / 2, y + TILE_PX / 2, TILE_PX * 0.75).fill({ color: 0x6a6662, alpha: 0.18 + 0.32 * k });
      }
      // The flames drawn as magic's flames are (from play, 21 December 2026: one picture for all fire),
      // or, without the tileset, as tongues of colour.
      let nf = 0;
      for (const [tx, ty] of fm.burn) {
        if (!inView(tx, ty)) continue;
        const look = this.tiles.get('object', 'spell_flames', tx, ty);
        if (look) {
          let sp = this.fireSprites[nf];
          if (!sp) {
            sp = this.fireSprites[nf] = new Sprite();
            this.objects.addChild(sp);
          }
          nf++;
          sp.texture = look.tex[0];
          if (look.tex.length > 1) this.animated.push({ sprite: sp, look });
          sp.x = (tx + this.ox) * TILE_PX + look.dx;
          sp.y = (ty + this.oy) * TILE_PX + look.dy;
          sp.zIndex = (ty + this.oy) * 2 + 1;
          sp.visible = true;
          continue;
        }
        const x = (tx + this.ox) * TILE_PX, y = (ty + this.oy) * TILE_PX, h = ((tx * 7 + ty * 13) % 3) - 1;
        this.marks.poly([x + 2, y + 14, x + 5, y + 4 + h, x + 8, y + 14]).fill({ color: 0xe0601a, alpha: 0.9 });
        this.marks.poly([x + 7, y + 14, x + 10, y + 2 - h, x + 13, y + 14]).fill({ color: 0xf08a30, alpha: 0.9 });
        this.marks.poly([x + 5, y + 14, x + 8, y + 7, x + 11, y + 14]).fill({ color: 0xffd060, alpha: 0.95 });
      }
      for (let i = nf; i < this.fireSprites.length; i++) {
        this.fireSprites[i].visible = false;
        this.fireSprites[i].texture = Texture.EMPTY;
      }
    } else for (const sp of this.fireSprites) sp.visible = false;
    // The wanderer's snares (world/hunting.ts): a noose on its peg, seen or remembered; a catch in it
    // shows as a red dot, bait in it as a brown one within the noose.
    if (!slice) for (let i = 0; i < this.cols * this.rows; i++) {
      if (Number.isNaN(levels[i])) continue;
      const tx = (i % this.cols) - this.ox, ty = Math.floor(i / this.cols) - this.oy;
      const sn = game.snareAt(tx, ty);
      if (!sn) continue;
      const x = (i % this.cols) * TILE_PX + TILE_PX / 2, y = Math.floor(i / this.cols) * TILE_PX + TILE_PX / 2;
      const al = vis[i] ? 0.95 : 0.6;
      this.marks.circle(x, y - 1.5, 3.2).stroke({ color: 0x1a1408, width: 2.2, alpha: al * 0.6 }).circle(x, y - 1.5, 3.2).stroke({ color: 0xd8c8a0, width: 1.1, alpha: al });
      this.marks.moveTo(x, y + 1.7).lineTo(x, y + 5.5).stroke({ color: 0x6a4a22, width: 1.6, alpha: al });
      if (sn === 'caught') this.marks.circle(x + 4, y - 4, 1.8).fill({ color: 0xc0281c, alpha: al });
      else if (sn === 'baited') this.marks.circle(x, y - 1.5, 1.3).fill({ color: 0x8a5a2a, alpha: al });
    }
    // The wanderer's lines and nets in the water (world/fishing.ts): a float, or a net's corks; red
    // when something is caught.
    if (!slice) for (let i = 0; i < this.cols * this.rows; i++) {
      if (Number.isNaN(levels[i])) continue;
      const tx = (i % this.cols) - this.ox, ty = Math.floor(i / this.cols) - this.oy;
      const ln = game.lineAt(tx, ty);
      if (!ln) continue;
      const x = (i % this.cols) * TILE_PX + TILE_PX / 2, y = Math.floor(i / this.cols) * TILE_PX + TILE_PX / 2;
      const al = vis[i] ? 0.95 : 0.6, top = ln === 'caught' ? 0xc0281c : 0xf0ece0;
      if (ln === 'net') for (const [dx, dy] of [[-4, -3], [0, -4], [4, -3], [-4, 3], [0, 4], [4, 3]]) this.marks.circle(x + dx, y + dy, 1.1).fill({ color: 0xd8b070, alpha: al });
      else {
        this.marks.circle(x, y, 2.2).fill({ color: top, alpha: al }).stroke({ color: 0x1a1408, width: 0.6, alpha: al });
        this.marks.moveTo(x, y + 2.2).lineTo(x, y + 4).stroke({ color: 0x1a1408, width: 0.8, alpha: al });
      }
      if (ln === 'caught') this.marks.circle(x, y, 1.4).fill({ color: top, alpha: al });
    }
    if (!slice) this.drawHomeMarks(game);
    // The trail read by Tracking (game/field/hunt.ts): small amber marks along it.
    if (!slice) for (let i = 0; i < this.cols * this.rows; i++) {
      if (Number.isNaN(levels[i])) continue;
      const tx = (i % this.cols) - this.ox, ty = Math.floor(i / this.cols) - this.oy;
      if (!game.trailAt(tx, ty)) continue;
      const x = (i % this.cols) * TILE_PX + TILE_PX / 2, y = Math.floor(i / this.cols) * TILE_PX + TILE_PX / 2;
      this.marks.poly([x, y - 3, x + 3, y, x, y + 3, x - 3, y]).fill({ color: 0xffb030, alpha: vis[i] ? 0.85 : 0.5 }).stroke({ color: 0x3a2408, width: 0.6, alpha: 0.7 });
    }
    this.drawFocus(game, vis);
    this.cursor.clear();
    // The others that could be aimed at, numbered (the shoot menu: 1 to 9 choose).
    let nl = 0;
    if (game.aiming) for (const t of game.targets) {
      if (!game.isVisible(t.x, t.y)) continue;
      let tx = this.tgtTexts[nl];
      if (!tx) {
        tx = new Text({ text: '', style: { fontFamily: 'Georgia, serif', fontSize: 8, fontWeight: 'bold', fill: 0xfff0c0, stroke: { color: 0x10100c, width: 2.5 } }, resolution: 4 });
        tx.anchor.set(0.5, 1);
        this.tgtTexts.push(tx);
        this.fxLayer.addChild(tx);
      }
      tx.visible = true;
      tx.text = t.label;
      tx.x = (t.x + this.ox) * TILE_PX + TILE_PX / 2;
      tx.y = (t.y + this.oy) * TILE_PX - 1;
      nl++;
    }
    for (let i = nl; i < this.tgtTexts.length; i++) this.tgtTexts[i].visible = false;
    if (game.cursor && game.aiming) {
      // The target: red brackets at its corners.
      const x = (game.cursor[0] + this.ox) * TILE_PX, y = (game.cursor[1] + this.oy) * TILE_PX, T = TILE_PX, k = 5, w = 1.6;
      for (const [cx, cy, sx, sy] of [[x, y, 1, 1], [x + T, y, -1, 1], [x, y + T, 1, -1], [x + T, y + T, -1, -1]]) {
        this.cursor.moveTo(cx - sx * 2, cy + sy * k).lineTo(cx - sx * 2, cy - sy * 2).lineTo(cx + sx * k, cy - sy * 2).stroke({ color: 0xff3a2a, width: w });
      }
    } else if (game.cursor) {
      this.cursor.rect((game.cursor[0] + this.ox) * TILE_PX, (game.cursor[1] + this.oy) * TILE_PX, TILE_PX, TILE_PX).stroke({ color: 0xffd060, width: 1 / z });
    }
  }
}
