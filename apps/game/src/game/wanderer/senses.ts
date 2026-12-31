/**
 * The wanderer's senses and how they are sensed (docs/design/npcs.md, Senses, noise and tracks;
 * fieldcraft.md): the noises heard of the people and beasts out of sight (world/senses.ts), the
 * wanderer as the animals sense them (sneaking, the light, the wind), and a step taken (a snare's
 * catch underfoot, Sneak practised near unwary beasts). Reached through the session
 * (`session.senses`).
 */
import { GROUND_TILES } from '@worldforge/core/local/tiles';
import { Skills, Traits } from '../../actors/components';
import { Inventory } from '../../actors/items/inventory';
import type { Presence } from '../../world/fauna';
import { carcassOf } from '../../world/hunting';
import { baitWords, robbedWords } from '../../world/traps';
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';
import { directionWords, heardLevel, hearingThreshold, type Noise } from '../../world/senses';
import type { PlaySession } from '../session';
import { chebXY } from '../../util';

export class Senses {
  constructor(private readonly s: PlaySession) {}

  private toldNoise = new Map<string, number>();

  /** When the wanderer last practised Sneak near animals (game seconds). */
  private sneakAt = -1;

  /**
   * What the wanderer hears of the people about that they cannot see (world/senses.ts): the noise
   * of work, doors, voices, footsteps close by in the quiet; each kind told of once in a while.
   */
  listen(): void {
    const g = this.s.game, noises = [...this.s.people.noises.splice(0), ...this.s.fauna.noises.splice(0)];
    const hearing = (this.s.player?.get(Traits)?.get('hearing') ?? 10) * (this.s.health()?.capacities().hearing ?? 1);
    if (hearing <= 0.5) return;
    // (Attending, fainter sounds are caught: game/wanderer/focus.ts.)
    const thr = hearingThreshold(hearing) - this.s.focus.attending();
    let best: { n: Noise; level: number } | null = null;
    // A bonded beast's ears too (docs/design/magic.md, Stage M17: A Beast's Eyes).
    const bond = this.s.servants.bondEyes();
    let through = false;
    for (const n of noises) {
      if (n.by === 'player') continue;
      const mine = heardLevel(g.map, n, { x: g.px, y: g.py, z: g.z });
      if (mine >= thr) this.s.focus.heard(n, mine - thr);
      if (n.z === g.z && g.isVisible(n.x, n.y)) continue;
      const its = bond ? heardLevel(g.map, n, { x: bond[0], y: bond[1], z: g.z }) : -Infinity;
      const level = Math.max(mine, its);
      // Footsteps only close by; the rest as far as they carry.
      if (level < thr || (n.kind === 'step' && chebXY(n.x, n.y, g.px, g.py) > 8)) continue;
      if (!best || level - thr > best.level - thr) {
        best = { n, level };
        through = its > mine;
      }
    }
    if (!best) return;
    const n = best.n, key = `${n.kind}:${n.what}`;
    const last = this.toldNoise.get(key);
    if (last !== undefined && g.time - last < (n.kind === 'work' ? 300 : 120)) return;
    this.toldNoise.set(key, g.time);
    const where = directionWords({ x: g.px, y: g.py }, n), far = chebXY(n.x, n.y, g.px, g.py) > 25 ? ' in the distance' : '';
    g.say(`${through ? 'Through your bonded beast\'s ears, you hear' : 'You hear'} ${n.what}${far} ${where}.`);
  }

  /** The wanderer as the animals sense them: sneaking and how well, the light, the wind, the season, the day's light. */
  presence(): Presence {
    const sky = this.s.skyNow, w = sky.w, toward = (((w.windFrom + 180) % 360) * Math.PI) / 180;
    const h = this.s.health(), g = this.s.game;
    const caps = h?.capacities();
    const wet = (x: number, y: number) => !!GROUND_TILES[g.map.ground(x, y)]?.water;
    return {
      weak: !!h && ((caps?.moving ?? 1) < 0.8 || h.bleeding() > 100 || h.bloodShare() < 0.85),
      helpless: g.activity === 'sleep' || (!!h && h.senseless()),
      water: g.z === null && (wet(g.px, g.py) || !!g.nearby(1, (x, y) => (wet(x, y) ? 'w' : null))),
      scent: this.s.needs() ? 1 - this.s.needs()!.bars().clean : 0.5,
      ...this.hidden(), light: sky.light, veil: this.s.magic.veil() * this.s.cataclysm.master.veil() * this.s.fey.veil(),
      wind: { x: Math.sin(toward), y: -Math.cos(toward), strength: w.windMs }, winter: sky.season === 'winter', rise: this.s.people.sun.rise, set: this.s.people.sun.set,
      kin: this.s.shapes.form()?.species,
    };
  }

  /** Whether the wanderer goes hidden, and how well: held back by the company about them (game/party/party-keep.ts). */
  private hidden(): { sneaking: boolean; sneak: number } {
    const own = this.s.player?.get(Skills)?.effective('sneak') ?? 0, k = this.s.game.sneaking ? this.s.company.keep.sneak(own) : own;
    return { sneaking: this.s.game.sneaking && k !== null, sneak: k ?? 0 };
  }

  /** Sneaking, or not (Shift+S). */
  toggleSneak(): void {
    const g = this.s.game;
    g.sneaking = !g.sneaking;
    g.say(g.sneaking ? 'You move quietly, keeping low.' : 'You stop sneaking.');
    this.s.company.fight.sneaking(g.sneaking);
  }

  /**
   * A step taken: a snare's catch taken from under foot; sneaking unnoticed near an animal practises
   * Sneak (once a minute at most).
   */
  stepped(x: number, y: number, z: number | null): void {
    const g = this.s.game, inv = this.s.player?.get(Inventory);
    const sn = z === null ? this.s.snares.at(x, y) : undefined;
    if (sn?.caught && inv) {
      const s = SPECIES_BY_ID.get(sn.caught);
      if (s) {
        const it = this.s.zoonoses.markCarcass(carcassOf(s), s, `snare:${sn.x},${sn.y}:${Math.floor(g.time / 86400)}`);
        const left = !!inv.stow(it);
        if (left) g.ground.put(x, y, [it]);
        g.say(`You take a dead ${s.name} from your snare${left ? ', and lay it down: you have no room for it' : ''}.`);
      }
      sn.caught = undefined;
      sn.tried = g.time;
    }
    if (sn?.robbed) {
      g.say(robbedWords(sn.robbed.by, 'catch from your snare'));
      sn.robbed = undefined;
    }
    if (sn?.baitTaken) {
      g.say(baitWords(sn.baitTaken.by, 'snare'));
      sn.baitTaken = undefined;
    }
    if (g.sneaking && g.time - this.sneakAt > 60) {
      for (const a of this.s.fauna.all()) {
        if (chebXY(a.x, a.y, x, y) > 12 || g.time - a.noticed < 120 || a.state === 'sleep') continue;
        this.sneakAt = g.time;
        this.s.player?.get(Skills)?.practise('sneak', 0.15, g.time);
        break;
      }
    }
  }
}
