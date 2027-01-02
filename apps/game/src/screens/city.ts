/**
 * The city view (docs/design/navigation.md, Cities and towns): a town or city seen as its
 * illustrated plan with its places of note, listed beside it. The party goes from place to place
 * (time passes by the distance walked, the marker walking there as the clock runs); arriving, the
 * place's scene opens over the plan (screens/scene.ts, screens/place-scene.ts), and closing it
 * goes back to the plan. From a scene the party can walk in on the local map, or leave by a gate.
 *
 * Keys (from play, 29 November 2026): the arrows choose a place in the list (letters find one by
 * name), Enter goes there or, at it, opens its scene again; Space stops a walk or hurries it on;
 * Shift+Q the journal.
 */
import { background } from '../app/errors';
import { reactive, shallowRef } from 'vue';
import { Screen } from '../engine/screens';
import { LocalFrame } from '@worldforge/core/towns/plan';
import type { PlanImage, SiteInfo, SitePlace } from '../worker/protocol';
import type { PlayScreen } from './play';
import CityView from './views/CityView.vue';
import { perSecond, Stroll, type LonLat, type PaceId } from './stroll';
import { lengthOf, WalkGrid, type WalkField } from '../game/travel/streets';
import { PlaceScene, type SceneHost } from './place-scene';
import { SceneScreen } from './scene';
import { JournalScreen } from './journal';
import { villageImage } from '../game/draw/village-plan';

/** Walking pace in a town (m/s), and how much longer the streets make a straight line. */
const PACE = 1.25, WINDING = 1.3;

/** The walking pace last chosen (kept from one town to the next). */
let lastPace: PaceId = 'steady';

export class CityScreen extends Screen {
  readonly view = CityView;
  readonly image = shallowRef<PlanImage | null>(null);
  readonly state = reactive({
    /** Where the party is now (a place id). */
    at: '',
    /** The place chosen on the map or in the list. */
    selected: '',
    /** Letters typed to find a place in the list (cleared after a pause). */
    find: '',
    loading: true,
    /** The account of the town on arriving, until put aside (docs/backlog.md, I2). */
    arrival: [] as string[],
    /** Where the party's marker is while walking (else at its place). */
    pos: null as LonLat | null,
    /** The place being walked to, if walking. */
    walking: '',
    /** How fast the clock runs while walking. */
    pace: lastPace as PaceId,
    /** Raised when what is known of where people live changes (the plan and the list redrawn). */
    known: 0,
  });
  private frame: LocalFrame;
  private stroll: Stroll | null = null;
  /** Seconds walked and not yet put on the clock. */
  private owed = 0;

  constructor(readonly play: PlayScreen, readonly site: SiteInfo, at: { lon: number; lat: number }, arrived = false) {
    super();
    this.frame = new LocalFrame(site.lon, site.lat);
    // The places of the town, for telling where people live (game/town/whereabouts.ts).
    play.session.rememberSite(site);
    this.origin = { lon: at.lon, lat: at.lat };
    this.state.at = this.nearest(at.lon, at.lat)?.id ?? '';
    this.state.selected = this.state.at;
    if (arrived) this.state.arrival = this.account();
  }

  /** Where the party stood when the view opened (kept until it walks to a place): left from there, it is not moved to a gate. */
  private origin: { lon: number; lat: number };
  private moved = false;

  /** Where the party is now: where it stood, or the place it last walked to. */
  private standing(): { lon: number; lat: number } {
    const p = this.moved ? this.place(this.state.at) : undefined;
    return p ? { lon: p.lon, lat: p.lat } : this.origin;
  }

  /** Puts the view aside and goes on foot from where the party stands (from play, 15 December 2026). */
  onFoot(): void {
    setTimeout(() => {
      if (this.state.walking) this.stop();
      const at = this.standing(), p = this.moved ? this.place(this.state.at) : undefined;
      this.play.toLocalAt(at.lon, at.lat, p?.z);
      this.close();
    }, 0);
  }

  /** Puts the view aside for the travel map, from where the party stands. */
  toTravelMap(): void {
    setTimeout(() => {
      if (this.state.walking) this.stop();
      // (Below the land there is no travel map: on foot instead.)
      if (this.site.id.startsWith('deeptown') || this.site.id.endsWith('~halls')) return this.onFoot();
      const at = this.standing();
      this.play.toTravelAt(at.lon, at.lat);
      this.close();
    }, 0);
  }

  /** The account of the town: the worker's, and how the wanderer stands there. */
  account(): string[] {
    const s = this.site;
    const lines = s.account?.length ? [...s.account] : [`${s.name}, a ${s.tier} of ${s.population.toLocaleString()}.`];
    // The wars of the land (game/war/campaigns.ts).
    lines.push(...this.play.session.campaigns.account(s.id));
    // Who holds it, for whom, and the laws that are out of the way (game/war/rule.ts).
    lines.push(...this.play.session.rule.account(s.id));
    // In a city of the deep: its war news (U6).
    lines.push(...this.play.session.politics.news(s.id.replace(/~halls$/, '')));
    const rec = this.play.session.law.places(this.play.now()).find((p) => p.id === s.id);
    if (rec?.wanted) lines.push(`You are wanted here for ${rec.wanted}. The watch may know your face.`);
    else if (rec) lines.push(`Here you are ${rec.words}.`);
    // What the wanderer is known for here (game/law/reputation.ts).
    const rep = this.play.session.reputation, known = rep.knownWords(rep.scopeOf(s.id.replace(/~halls$/, '')));
    if (known) lines.push(known);
    return lines;
  }

  /** The places in the order the list shows them (by kind, then name), for the keys. */
  listed: () => SitePlace[] = () => this.allPlaces();
  private findAt = 0;

  /** Keys: the list (arrows, letters to find), Enter, Space, the journal (Shift+Q). */
  key(e: KeyboardEvent): boolean {
    if (e.code === 'KeyQ' && e.shiftKey && !e.ctrlKey && !e.metaKey) {
      this.manager?.push(new JournalScreen(this.play));
      return true;
    }
    if (this.state.arrival.length) {
      if (e.code === 'Enter' || e.code === 'Escape' || e.code === 'Space') this.dismiss();
      return true;
    }
    const list = this.listed(), i = list.findIndex((p) => p.id === this.state.selected);
    if (e.code === 'ArrowDown' || e.code === 'ArrowUp') {
      const n = list[Math.max(0, Math.min(list.length - 1, i + (e.code === 'ArrowDown' ? 1 : -1)))];
      if (n) this.state.selected = n.id;
      return true;
    }
    if (e.code === 'Enter') {
      if (this.state.selected === this.state.at && !this.state.walking) this.openScene();
      else this.go(this.state.selected);
      return true;
    }
    if (e.code === 'Space') {
      if (this.state.walking) this.hurry();
      return true;
    }
    if (e.code === 'Escape' && this.state.walking) {
      this.stop();
      return true;
    }
    // Escape, standing: on foot from here (the view put aside).
    if (e.code === 'Escape') {
      this.onFoot();
      return true;
    }
    // Letters find a place by name (typed quickly, they run on: "gold" for the Golden Goose).
    if (e.key.length === 1 && /\p{L}/u.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const now = performance.now();
      this.state.find = (now - this.findAt < 900 ? this.state.find : '') + e.key.toLowerCase();
      this.findAt = now;
      const hit = list.find((p) => p.name.toLowerCase().replace(/^the /, '').startsWith(this.state.find)) ?? list.find((p) => p.name.toLowerCase().includes(this.state.find));
      if (hit) this.state.selected = hit.id;
      return true;
    }
    return false;
  }

  /** Puts the account aside. */
  dismiss(): void {
    this.state.arrival = [];
  }

  /** Each frame while on top: the walk moves on (it waits while a shop or lesson is open). */
  update(dt: number): void {
    if (this.stroll) this.tick(Math.min(dt, 0.25));
  }

  enter(): void {
    const s = this.site;
    // The country about the town, for its notice board (game/quests.ts).
    background(this.play.session.quests.prepare(s.id, s.lon, s.lat), 'the city view');
    // Enough to take in every place of note, and the walls with some country about them.
    const far = Math.max(0, ...s.places.map((p) => this.metres(s.lon, s.lat, p.lon, p.lat)));
    const radius = Math.min(s.radiusM * 1.02, Math.max(300, s.coreM * 1.5 + 250, far + 300));
    const mpp = Math.max(0.8, Math.min(2.5, (radius * 2) / 2600));
    const own = this.play.session.village.plans.plan(s.id);
    background(
      (own ? Promise.resolve().then(() => villageImage(s.id, own, s.lon, s.lat)) : this.play.app.worker.plan(s.id, { mpp, radius, illustrated: true, lon: s.lon, lat: s.lat }))
        .then((img) => {
          this.image.value = img;
        })
        // Whatever happens, stop waiting: the places can be used without the picture.
        .finally(() => {
          this.state.loading = false;
        }),
      'the city view',
    );
  }

  /** What a scene here may do beyond its place's own deeds: walk in, leave by a gate, open screens. */
  private host(): SceneHost {
    return {
      play: this.play, site: this.site, push: (s) => this.manager?.push(s),
      walkIn: (p) => setTimeout(() => {
        this.play.toLocalAt(p.lon, p.lat, p.z);
        this.close();
      }, 0),
      leave: () => this.leaveTown(),
      onKnown: () => this.state.known++,
    };
  }

  /** Opens the scene of the place the party is at, over the plan (closing it goes back to the plan). */
  openScene(): void {
    const p = this.place(this.state.at);
    if (!p || this.state.walking || this.state.arrival.length) return;
    this.manager?.push(new SceneScreen(new PlaceScene(this.host(), p)));
  }

  place(id: string): SitePlace | undefined {
    return this.allPlaces().find((p) => p.id === id);
  }

  /** What is known of where people live here (game/town/whereabouts.ts). */
  known() {
    void this.state.known;
    return this.play.session.whereabouts.inSite(this.site.id);
  }

  /** The places of note, and the homes of people known of, as places to go to. */
  allPlaces(): SitePlace[] {
    void this.state.known;
    return [...this.play.session.whereabouts.places(this.site.id), ...this.site.places];
  }

  nearest(lon: number, lat: number): SitePlace | undefined {
    let best: SitePlace | undefined, bd = Infinity;
    for (const p of this.site.places) {
      const d = this.metres(p.lon, p.lat, lon, lat);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    return best;
  }

  metres(alon: number, alat: number, blon: number, blat: number): number {
    const a = this.frame.fromLL(alon, alat), b = this.frame.fromLL(blon, blat);
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
  }

  /** Where the party is: on the way, or at its place. */
  where(): LonLat | undefined {
    return this.state.pos ?? this.place(this.state.at);
  }

  /** Where one can walk in the town (the worker's grid over its plan), made when first asked for. */
  private grid: WalkGrid | null | undefined;
  /** The ways from where the party stands to everywhere (worked out again when it moves). */
  private field: WalkField | null = null;
  private fieldFrom = '';
  private ways = new Map<string, number>();

  /**
   * How far a place is from where the party is: by the streets (from play, 29 November 2026;
   * game/travel/streets.ts), or, where the plan gives no grid or no way, straight with the usual allowance
   * for winding.
   */
  metresTo(p: SitePlace): number | null {
    const here = this.where();
    if (!here) return null;
    // On the way, the list is told by the straight way (the ways are worked out where the party stops).
    if (this.state.pos) return this.metres(here.lon, here.lat, p.lon, p.lat) * WINDING;
    this.fieldHere(here);
    let m = this.ways.get(p.id);
    if (m === undefined) {
      m = this.field?.metresTo([p.lon, p.lat]) ?? this.metres(here.lon, here.lat, p.lon, p.lat) * WINDING;
      this.ways.set(p.id, m);
    }
    return m;
  }

  /** The way to walk to a place (by the streets, straightened), or none to go straight. */
  pathTo(p: SitePlace): LonLat[] {
    const here = this.where();
    if (!here) return [];
    this.fieldHere(here);
    return (this.field?.pathTo([p.lon, p.lat]) ?? []).map(([lon, lat]) => ({ lon, lat }));
  }

  /** The ways from where the party stands, worked out again when it has moved. */
  private fieldHere(here: LonLat): void {
    if (this.grid === undefined) this.grid = this.site.walk ? new WalkGrid(this.site.walk, this.site) : null;
    const key = `${here.lon.toFixed(6)},${here.lat.toFixed(6)}`;
    if (key !== this.fieldFrom) {
      this.fieldFrom = key;
      this.ways.clear();
      this.field = this.grid?.from([here.lon, here.lat]) ?? null;
    }
  }

  /** Minutes on foot from where the party is to a place (exact, and rounded). */
  minutesExact(p: SitePlace): number {
    // The place walked to: what is left of the walk.
    if (this.stroll && p.id === this.state.walking) return Math.max(0, this.stroll.minutes - this.stroll.done);
    const m = this.metresTo(p);
    return m !== null ? m / PACE / 60 : 0;
  }

  /** The way still to walk, while walking (the plan draws it). */
  wayAhead(): LonLat[] {
    return this.stroll?.ahead() ?? [];
  }

  minutesTo(p: SitePlace): number {
    return Math.round(this.minutesExact(p));
  }

  select(id: string): void {
    this.state.selected = id;
  }

  /**
   * Sets out for a place (docs/backlog.md, I4): the marker walks there while the clock runs, at the
   * chosen pace, and the place's scene opens on arriving. Choosing another place on the way turns
   * aside for it from where the party is.
   */
  go(id: string): void {
    const p = this.place(id);
    const from = this.where();
    if (!p || !from || (id === this.state.at && !this.state.pos) || id === this.state.walking) return;
    if (this.stroll) this.clock(0, true);
    // By the streets where the plan allows (the minutes by the way's length), else straight.
    const path = this.pathTo(p);
    const min = path.length > 1 ? lengthOf(path.map((q) => [q.lon, q.lat] as [number, number])) / PACE / 60 : this.minutesExact(p);
    this.state.selected = id;
    this.stroll = new Stroll({ lon: from.lon, lat: from.lat }, { lon: p.lon, lat: p.lat }, min, path);
    this.state.walking = id;
    this.state.pos = { lon: from.lon, lat: from.lat };
    if (Math.round(min) >= 1) this.play.say(`You set out for ${p.name} (about ${Math.round(min)} min).`);
  }

  /** Moves the walk on by `dt` seconds of play. */
  tick(dt: number): void {
    const st = this.stroll;
    if (!st) return;
    this.clock(st.step(dt * perSecond(this.state.pace)));
    this.state.pos = st.at;
    if (st.finished) this.arrive();
  }

  /** Finishes the walk at once. */
  hurry(): void {
    if (!this.stroll) return;
    this.clock(this.stroll.finish());
    this.arrive();
  }

  /** Stops on the way: the party stands at the place nearest where it stopped. */
  stop(): void {
    const st = this.stroll;
    if (!st) return;
    this.stroll = null;
    this.clock(0, true);
    const near = this.nearest(st.at.lon, st.at.lat);
    this.state.pos = null;
    this.state.walking = '';
    if (!near) return;
    this.state.at = near.id;
    this.state.selected = near.id;
    this.play.say(`You stop by ${near.name}.`);
  }

  setPace(pace: PaceId): void {
    this.state.pace = pace;
    lastPace = pace;
  }

  /** Puts walked minutes on the game clock in whole seconds (all that is owed, if `all`). */
  private clock(min: number, all = false): void {
    this.owed += min * 60;
    const s = all ? Math.round(this.owed) : Math.floor(this.owed);
    if (s > 0) {
      this.play.advance(s);
      this.owed -= s;
    }
    if (all) this.owed = 0;
  }

  private arrive(): void {
    const st = this.stroll, p = this.place(this.state.walking);
    this.clock(0, true);
    this.stroll = null;
    this.state.pos = null;
    this.state.walking = '';
    if (!p || !st) return;
    this.state.at = p.id;
    this.state.selected = p.id;
    this.moved = true;
    this.play.say(`You reach ${p.name}.`);
    this.openScene();
  }

  /** Leaves the town by the way in nearest the party, onto the travel map. */
  leaveTown(): void {
    // After the click that asked for it (the map underneath takes over the screen).
    setTimeout(() => this.doLeave(), 0);
  }

  private doLeave(): void {
    if (this.state.walking) this.stop();
    const here = this.place(this.state.at);
    const gates = this.site.places.filter((q) => q.kind === 'gate');
    let g = here?.kind === 'gate' ? here : undefined;
    if (!g && here) {
      let bd = Infinity;
      for (const q of gates) {
        const d = this.metres(here.lon, here.lat, q.lon, q.lat);
        if (d < bd) {
          bd = d;
          g = q;
        }
      }
      if (g) this.play.advance(this.minutesTo(g) * 60);
    }
    const at = g ?? { lon: this.site.lon, lat: this.site.lat };
    // Below the land (a city of the deep, or the halls of a delve or hold: U3, U4), its gate is on the
    // local map: there is no travel map down there to leave onto.
    if (this.site.id.startsWith('deeptown') || this.site.id.endsWith('~halls')) {
      this.play.say(`You make your way to ${g ? g.name.replace(/^The /, 'the ') : 'the way out'}.`);
      this.play.toLocalAt(at.lon, at.lat, g?.z);
      this.close();
      return;
    }
    this.play.say(`You leave ${this.site.name}.`);
    this.play.toTravelAt(at.lon, at.lat);
    this.close();
  }
}
