/**
 * Fingerposts (from play, 23 December 2026; docs/design/navigation.md, Following a road): at every fork of the ways, and by each
 * way where it leaves a settlement, a post whose arms name what lies along each and how far (core local/way-net.ts). Told in the
 * log as the wanderer comes by one, and read again by Shift+X or by looking at it. The names are in the land's tongue and script,
 * made out as well as the wanderer reads it (game/town/writing.ts).
 */
import { kmWords, windOf, type SignPost } from '@worldforge/core/local/way-net';
import { Skills } from '../../actors/components/index';
import { cheb } from '../../util';
import type { PlaySession } from '../session';
import { readIn, written } from '../town/writing';

/** This near (tiles) a post is read in passing; and this near, by looking at it. */
const PASSING = 3, LOOKING = 8;

export class Fingerposts {
  /** The post last told of: not told again until another has been, or one has gone well away from it. */
  private last: { x: number; y: number } | null = null;

  constructor(private readonly s: PlaySession) {}

  private about(x: number, y: number): SignPost[] {
    return this.s.map.cellOf(x, y)?.[0].posts ?? [];
  }

  /** The post on a tile of the land. */
  at(x: number, y: number): SignPost | null {
    return this.about(x, y).find((p) => p.x === x && p.y === y) ?? null;
  }

  /** What its arms say, and whether any name on it could be read. */
  private arms(p: SignPost): { text: string; read: boolean } {
    // In a land that will not keep its roads (nature/curses.ts), nor will its signs.
    const curse = this.s.map.cellOf(p.x, p.y)?.[0].curse;
    if (curse?.type === 'wandering-roads') return { text: 'every way at once: you read it twice, and it does not say the same thing twice', read: false };
    const sk = this.s.player?.get(Skills), culture = this.s.townCulture();
    let read = false;
    const text = p.arms.filter((a) => a.places.length).map((a) => {
      const names = a.places.map((q) => {
        const w = written(q.name, culture, sk), plain = !w.tongue || w.reading === 'all' || w.reading === 'some';
        read ||= plain;
        return `${plain ? q.name : w.reading === 'letters' ? `"${w.said}"` : 'a name you cannot read'} ${kmWords(q.km)}`;
      });
      return `${windOf(a.ex, a.ny)} to ${names.join(' and ')}`;
    }).join('; ');
    return { text, read };
  }

  /** Reads a post: its arms in the log, a little of the tongue learnt, and the country known by any name on it. */
  read(p: SignPost): void {
    const g = this.s.game, a = this.arms(p);
    readIn(this.s.player?.get(Skills), this.s.townCulture());
    if (a.read) {
      this.s.regions.learn();
      g.updateHud();
    }
    this.last = { x: p.x, y: p.y };
    g.say(`A signpost. Its arms point ${a.text}.`);
  }

  /** The post in words, looked at from near enough to read (game/game.ts, `describe`). */
  words(x: number, y: number): string | null {
    const g = this.s.game, p = cheb({ x, y }, g.px, g.py) <= LOOKING ? this.at(x, y) : null;
    return p ? `a signpost, its arms pointing ${this.arms(p).text}` : null;
  }

  /** A step on the land: a post come by is read. */
  stepped(x: number, y: number): void {
    const g = this.s.game;
    if (this.last && cheb(this.last, x, y) > 40) this.last = null;
    for (const [dx, dy] of [[0, 0], [PASSING, 0], [-PASSING, 0], [0, PASSING], [0, -PASSING]]) for (const p of this.about(x + dx, y + dy)) {
      if (cheb(p, x, y) > PASSING || (this.last && this.last.x === p.x && this.last.y === p.y) || !g.isVisible(p.x, p.y)) continue;
      return this.read(p);
    }
  }
}
