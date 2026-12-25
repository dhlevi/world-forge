/**
 * Following a road on the travel map (W; from play, 23 December 2026; docs/design/navigation.md, Following a road): the party is
 * asked only which way, and goes on by itself, past the tracks that leave a road (each told of as it is passed), until the road
 * forks, comes to a settlement or ends; there it is asked again. Anything met with on the way stops it as on any journey, and
 * Space goes on.
 */
import { background } from '../../app/errors';
import { kmWords, windOf, type Arm, type WaysHere } from '@worldforge/core/local/way-net';
import type { FollowedWay } from '../../worker/requests';
import type { PlaySession } from '../session';

/** One thing to choose: which way, what is along it, and whether it is the way the party came. */
export interface WayChoice {
  label: string;
  note: string;
  back?: boolean;
  arm?: Arm;
  /** Into the settlement one stands by. */
  into?: { id: string; name: string; tier: string; lon: number; lat: number };
}

const CLS: Record<string, string> = { major: 'the high road', minor: 'the road', track: 'the track' };

export class Wayfaring {
  /** The choice before the party, while it is open. */
  choices: WayChoice[] | null = null;
  title = '';
  /** The arm last set out along, to tell the way back from the ways on. */
  private came: { way: string; dir: 1 | -1 } | null = null;
  private busy = false;

  constructor(private readonly s: PlaySession) {}

  close(): void {
    this.choices = null;
    this.s.travel.onChange();
  }

  /** What ways there are from here: the choice opened, or a word that there are none. */
  async open(o: { came?: boolean } = {}): Promise<void> {
    if (this.busy) return;
    const { travel, game } = this.s, held = travel.heldBy();
    if (held) return void game.say(held);
    if (travel.sails()) return;
    travel.stop();
    if (!o.came) this.came = null;
    this.busy = true;
    try {
      const [lon, lat] = travel.party(), h = (await this.s.world.request?.('ways', { lon, lat })) ?? null;
      if (this.s.state.mode !== 'travel') return;
      if (!h || !h.arms.length) {
        game.say('There is no road or track here to follow.');
        this.choices = null;
        return;
      }
      this.offer(h);
    } finally {
      this.busy = false;
      travel.onChange();
    }
  }

  private offer(h: WaysHere): void {
    const back = (a: Arm) => !!this.came && a.way === this.came.way && a.dir !== this.came.dir;
    const out: WayChoice[] = h.arms.map((a) => ({
      label: `${windOf(a.ex, a.ny).replace(/^./, (c) => c.toUpperCase())}, by ${CLS[a.cls] ?? 'the road'}`,
      note: `${a.places.map((p) => `${p.name} ${kmWords(p.km)}`).join(', ') || 'nowhere that anyone speaks of'}${back(a) ? ' (the way you came)' : ''}`,
      arm: a, ...(back(a) ? { back: true } : {}),
    }));
    out.sort((a, b) => Number(!!a.back) - Number(!!b.back));
    if (h.site) out.unshift({ label: `Into ${h.site.name}`, note: h.site.tier, into: { ...h.site, lon: h.lon, lat: h.lat } });
    this.title = h.at === 'fork' ? 'The way forks here' : h.site ? `The ways about ${h.site.name}` : 'Follow the way';
    this.choices = out;
  }

  /** Sets out along a choice. */
  async choose(i: number): Promise<void> {
    const c = this.choices?.[i], { travel, game } = this.s;
    if (!c || this.busy) return;
    this.choices = null;
    if (c.into) {
      await travel.setDest([c.into.lon, c.into.lat], c.into.name, c.into);
      travel.start();
      return;
    }
    const a = c.arm!, from: [number, number] = [Math.floor(game.px / 64), Math.floor(game.py / 64)];
    this.busy = true;
    let f: FollowedWay | null;
    try {
      f = (await this.s.world.request?.('followWay', { cell: from, way: a.way, dir: a.dir, from: a.from })) ?? null;
    } finally {
      this.busy = false;
    }
    if (this.s.state.mode !== 'travel') return;
    if (!f) {
      game.say('You can find no way on along it.');
      return this.close();
    }
    this.came = f.last;
    // (A stretch shorter than a step.)
    if (!f.steps.length) {
      travel.placeAt(f.at[0], f.at[1]);
      return this.arrived(f);
    }
    const name = f.end.site ? f.end.site.name : f.end.kind === 'fork' ? 'the next fork' : 'the end of it', wind = windOf(a.ex, a.ny);
    game.say(`You follow ${CLS[a.cls] ?? 'the road'} ${wind}.`);
    travel.follow(f.steps, f.at, `${wind} along ${CLS[a.cls] ?? 'the road'}, to ${name}`, () => this.arrived(f!));
  }

  private arrived(f: FollowedWay): void {
    this.s.game.say(f.end.site ? `The road comes to ${f.end.site.name}.` : f.end.kind === 'fork' ? 'The way forks.' : 'The way ends here.');
    background(this.open({ came: true }), 'the travel map');
  }
}
