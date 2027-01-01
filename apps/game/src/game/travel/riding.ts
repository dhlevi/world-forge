/**
 * Riding (docs/design/armies.md, stage A3; the numbers: rules/mounts.ts). A mount is a beast of the wanderer's train (game/economy/train.ts), that
 * can also be got upon: it follows on a lead, is tied, carries its bags and may be stolen like the pack mule, which can be ridden too.
 *
 * - **In the saddle** the mount's pace is the wanderer's, on foot and on the road: at a trot, or at a gallop while its wind lasts. It goes
 *   into no house, up no stair or cliff, and into no deep water: at a door, its rider gets down and leaves it there.
 * - **Kept** by grass where there is grass, or by what it is given; its coat and feet want seeing to on a long journey. Hungry, blown or ill
 *   kept it slows, and may go lame. Starved, or hurt enough, it dies.
 * - **In a fight** its rider strikes down, and is the harder to reach; comes at a gallop, and the blow is a charge; shoots the worse for the
 *   saddle under them; and, struck, may be thrown.
 * - **The stables** of a town sell, hire, keep, tend and buy them.
 */
import { GROUND_TILES, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { hashString } from '@worldforge/core/gen/rng';
import { BIOME_NAMES } from '@worldforge/core/gen/biomes';
import { check, type Mod } from '../../actors/checks';
import { Health } from '../../actors/health';
import { Skills } from '../../actors/components';
import { Inventory } from '../../actors/items/inventory';
import { itemDef } from '../../actors/items/defs';
import { cap, chebXY, DAY } from '../../util';
import * as M from '../../rules/mounts';
import { feedOf } from '../../rules/husbandry';
import type { SitePlace } from '../../worker/protocol';
import { BEASTS, type Beast } from '../economy/train';
import { stepBetween } from '../draw/levels';
import { moneyWords } from '../quests/words';
import type { PlaySession } from '../session';

const NAMES = ['Barley', 'Cob', 'Dapple', 'Bramble', 'Thistle', 'Old Nan', 'Burr', 'Sorrel', 'Pepper', 'Duke', 'Hob', 'Madam', 'Wick', 'Tansy', 'Clover', 'Bishop', 'Rook', 'Nettle', 'Button', 'Crumb'];
const RIDER_KG = 72;
type Opt = { id: string; label: string; why?: string };
type Ctx = Pick<PlaySession, 'company' | 'deck' | 'field' | 'game' | 'health' | 'markets' | 'o' | 'player' | 'practice' | 'skyNow' | 'state' | 'stock' | 'homesteads' | 'train' | 'weather' | 'homeWorks'>;

export class Riding {
  static readonly IDS = new Set(['ride:up', 'ride:down', 'ride:gallop', 'ride:trot', 'ride:tie', 'ride:lead', 'ride:feed', 'ride:groom', 'ride:look', 'ride:out', 'ride:saddle']);
  galloping = false;
  /** Paces gone at a gallop one way, for a charge. */
  private dash = { n: 0, dx: 0, dy: 0 };
  private hour = -1;
  private told = new Map<string, number>();

  constructor(private readonly s: Ctx) {}

  private get g() {
    return this.s.game;
  }
  private get skill(): number {
    return this.s.player?.get(Skills)?.effective('riding') ?? 0;
  }
  /** The mount under the wanderer, if any. */
  get on(): Beast | null {
    const t = this.s.train;
    return t.ridden ? t.beasts.find((b) => b.id === t.ridden) ?? null : null;
  }
  /** How a mount is (made on the first asking: a pack mule from before there was riding has none). */
  state(b: Beast): M.MountState {
    return (b.m ??= M.fresh(NAMES[hashString(`${this.s.o.settings.seed}#mount#${b.id}#${Math.floor(b.since)}`) % NAMES.length]));
  }
  mounts(): Beast[] {
    return this.s.train.beasts.filter((b) => M.isMount(b.kind));
  }
  private kind(b: Beast): M.MountKind {
    return b.kind as M.MountKind;
  }
  /** "Barley, your horse"; and "the horse". */
  private full(b: Beast): string {
    return `${this.state(b).name}, your ${BEASTS[b.kind].name}`;
  }
  private lame(b: Beast): boolean {
    return (this.state(b).lame ?? 0) > this.g.time;
  }
  private sayOnce(k: string, text: string, hours = 6): void {
    if ((this.told.get(k) ?? -1e12) > this.g.time - hours * 3600) return;
    this.told.set(k, this.g.time);
    this.g.say(text);
  }

  // ---- Up and down --------------------------------------------------------------------------------------------

  /** Why one cannot be got upon, or null. */
  whyNot(b: Beast): string | null {
    const h = this.s.health(), g = this.g;
    if (this.on) return 'You are in the saddle already.';
    if (this.s.state.mode === 'local' && (b.z !== g.z || chebXY(b.x, b.y, g.px, g.py) > 1)) return 'Go up to it first.';
    if (this.state(b).stall) return 'It is at the stables.';
    if (this.lame(b)) return 'It is lame, and must be led.';
    if (this.state(b).hurt > 70) return 'It is too badly hurt to carry anybody.';
    if (h?.crawling()) return 'You cannot get up there as you are.';
    return null;
  }
  up(b: Beast): boolean {
    const why = this.whyNot(b), g = this.g;
    if (why) return (g.say(why), false);
    b.tied = false;
    this.s.train.ridden = b.id;
    this.galloping = false;
    this.dash.n = 0;
    g.sneaking = false;
    g.time += 6;
    if (this.s.state.mode === 'local') [b.x, b.y, b.z] = [g.px, g.py, g.z];
    g.say(`You get up on ${this.state(b).name}.`);
    g.refresh();
    return true;
  }
  /** Down from the saddle: the mount stands where it is, on its lead (or `at` a place it is left). */
  down(o: { at?: { x: number; y: number }; tie?: string; quiet?: boolean } = {}): void {
    const b = this.on, g = this.g;
    if (!b) return;
    this.s.train.ridden = null;
    this.galloping = false;
    if (o.at) Object.assign(b, o.at);
    else if (this.s.state.mode === 'local') this.s.train.beside1(b);
    if (o.tie !== undefined) this.s.train.tie(b, o.tie);
    else if (!o.quiet) g.say(`You get down from ${this.state(b).name}.`);
    g.time += 3;
    g.refresh();
  }
  /** Shift+T: up on the nearest, or down. */
  toggle(): void {
    if (this.on) return this.down();
    const near = this.mounts().filter((b) => b.z === this.g.z && chebXY(b.x, b.y, this.g.px, this.g.py) <= 1), b = near.find((x) => !this.whyNot(x)) ?? near[0];
    if (b) this.up(b);
    else this.g.say(this.mounts().length ? 'There is nothing beside you to ride.' : 'You have nothing to ride. (Horses, and what else the country breeds, are sold and hired at a town\'s stables.)');
  }
  /** Shift+S in the saddle: a gallop, or back to a trot. */
  gallop(): void {
    const b = this.on;
    if (!b) return;
    if (!this.galloping && this.state(b).wind < M.POOR.wind) return this.g.say(`${this.state(b).name} is blown, and will not be pushed.`);
    this.galloping = !this.galloping;
    this.dash.n = 0;
    this.g.say(this.galloping ? `You put your heels to ${this.state(b).name}.` : `You bring ${this.state(b).name} back to a trot.`);
  }

  // ---- Going ------------------------------------------------------------------------------------------------------

  /** What it bears: its rider, what they carry, and its bags (kg). */
  private bears(b: Beast): number {
    return RIDER_KG + (this.s.player?.get(Inventory)?.loadInfo().kg ?? 0) + this.s.train.load(b).kg;
  }
  /** The time a pace (or, with a step of a journey, the road) takes, against a walk; null on foot. */
  pace(st?: { way: string; biome: number }): number | null {
    const b = this.on;
    if (!b) return null;
    const k = this.kind(b), d = M.MOUNTS[k], m = this.state(b), g = this.g, ail = M.ailSlow(k, m, this.bears(b), this.skill), snow = this.s.skyNow.snowCm >= 8 ? d.snow : 1;
    if (this.s.state.mode !== 'local') {
      const road = !st || /road|track|street|trail/.test(st.way), land = st ? (BIOME_NAMES as Record<number, string>)[st.biome] ?? '' : '';
      // (With friends on foot, and no beasts for them, no faster than they walk.)
      const own = (road ? d.road : d.rough * (/desert|dune/i.test(land) ? d.sand : 1)) * snow * ail;
      return this.walkers() ? Math.max(1, own) : own;
    }
    const sand = g.z === null && /^(sand|dune)/.test(g.map.groundName(g.px, g.py, null)) ? d.sand : 1;
    return (this.galloping ? d.gallop : d.trot) * sand * snow * ail;
  }
  /** Friends with nothing to ride. */
  private walkers(): boolean {
    const spare = this.mounts().filter((b) => b !== this.on && !b.tied && !this.lame(b) && !this.state(b).stall).length;
    return this.s.company.following().length > spare;
  }

  /**
   * A pace about to be taken in the saddle: null, and it may be; else it is not, and why ('' when that is told). A door is where one gets
   * down; a fence or a hedge is jumped, or refused.
   */
  balks(nx: number, ny: number, quiet: boolean): string | null {
    const b = this.on, g = this.g;
    if (!b || this.s.state.mode !== 'local') return null;
    const m = this.state(b), o = OBJECT_TILES[g.map.object(nx, ny)], under = GROUND_TILES[g.map.ground(nx, ny)];
    if (!o || !under) return null;
    if (/^(door|stairs|ladder|cave_mouth)/.test(o.name) || o.name.endsWith('entrance') || (under.name.startsWith('floor_') && !/^gate/.test(o.name))) {
      if (quiet) return '';
      this.down({ at: { x: g.px, y: g.py }, tie: `You get down, and leave ${m.name} standing outside.` });
      return null;
    }
    if (under.water === 'deep' && !g.iced(nx, ny)) return quiet ? '' : `${m.name} will not go into deep water. (Get down, Shift+T, and it waits for you.)`;
    if (g.z === null && stepBetween(g.map.level(g.px, g.py), g.map.level(nx, ny)) === 'cliff') return quiet ? '' : `${m.name} stops at the edge of it, and that is that.`;
    if (!o.pass && /^(fence|hedge|stake_fence|brush_fence)$/.test(o.name)) return quiet ? '' : this.leap(b, nx, ny);
    return null;
  }
  private leap(b: Beast, nx: number, ny: number): string {
    const g = this.g, a = this.s.player, m = this.state(b), tx = 2 * nx - g.px, ty = 2 * ny - g.py;
    if (!a || !g.map.passable(tx, ty) || g.personAt(tx, ty, g.z) || GROUND_TILES[g.map.ground(tx, ty)].water || GROUND_TILES[g.map.ground(tx, ty)].name.startsWith('floor_')) return 'There is nowhere to come down on the other side.';
    const r = check(a, 'riding', { difficulty: M.LEAP_DC + (m.wind < 40 ? 10 : 0), mods: this.galloping ? [{ why: 'coming at it fast', value: 10 }] : [], now: g.time });
    g.time += 2;
    m.wind = Math.max(0, m.wind - 2);
    if (r.ok) {
      [g.px, g.py] = [tx, ty];
      g.steps++;
      this.stepped(tx, ty);
      g.say(r.grade === 'fine' ? 'Over, with a foot to spare.' : 'Over, and down, and on.');
      g.refresh();
    } else if (r.grade === 'fumble') this.thrown(`${m.name} stops. You do not.`, 1.3);
    else g.say(`${m.name} comes up to it, thinks again, and swings away.`);
    return '';
  }

  /** A pace taken on the local map. */
  stepped(x: number, y: number): void {
    const b = this.on, g = this.g;
    if (!b) return;
    if (g.z !== b.z) return this.down({ at: { x: b.x, y: b.y }, tie: `${this.state(b).name} waits where you left it.` });
    const m = this.state(b), dx = Math.sign(x - b.x), dy = Math.sign(y - b.y);
    [b.x, b.y, b.facing] = [x, y, g.facing];
    this.s.player?.get(Skills)?.practise('riding', this.galloping ? 0.004 : 0.0015, g.time);
    if (!this.galloping) return;
    this.dash = dx === this.dash.dx && dy === this.dash.dy ? { n: this.dash.n + 1, dx, dy } : { n: 1, dx, dy };
    m.wind = Math.max(0, m.wind - M.WIND.gallop);
    if (m.wind <= 0) {
      this.galloping = false;
      g.say(`${m.name} drops to a walk, blowing hard, and cannot be got out of it.`);
    }
  }
  /** A step of a journey: what it takes out of the mount. Seconds more that it took. */
  travelStep(st: { min: number; way: string; biome: number }): number {
    const b = this.on, g = this.g;
    if (!b) return 0;
    const m = this.state(b), h = (st.min / 60) * (this.pace(st) ?? 1), rough = !/road|track|street|trail/.test(st.way);
    m.fed = Math.max(0, m.fed - (M.FED.ridden * h) / M.MOUNTS[this.kind(b)].hardy);
    m.coat = Math.max(0, m.coat - M.COAT.ridden * h);
    m.wind = Math.max(0, m.wind - M.WIND.road * h * (rough ? 1.5 : 1));
    this.s.player?.get(Skills)?.practise('riding', 0.12 * h, g.time);
    if (m.fed < M.POOR.fed) this.sayOnce(`fed:${b.id}`, `${m.name} keeps putting its head down for what there is at the side of the road. It wants feeding.`);
    else if (m.coat < M.POOR.coat) this.sayOnce(`coat:${b.id}`, `There is mud caked under ${m.name}'s girth, and a stone in one foot. It wants grooming.`);
    else if (m.wind < M.POOR.wind) this.sayOnce(`wind:${b.id}`, `${m.name} is tired out, and stumbles. It wants a rest.`);
    if (g.dice.random() < 1 - Math.pow(1 - M.lameChance(m, rough), h)) this.goesLame(b);
    return 0;
  }
  private goesLame(b: Beast): void {
    const m = this.state(b), [lo, hi] = M.LAME.days;
    if (this.lame(b)) return;
    m.lame = this.g.time + (lo + this.g.dice.random() * (hi - lo)) * DAY;
    if (this.on === b) this.down({ quiet: true });
    this.g.say(`${m.name} is going short on one foot. You get down and feel the leg, and it is hot. There will be no riding it for some days. (A town's stables can see to it.)`);
  }

  // ---- As time passes ------------------------------------------------------------------------------------------------

  /** Each turn: down from the saddle where there can be none; and by the hour, every mount fed or hungry, rested or not. */
  turn(): void {
    const b = this.on, g = this.g;
    if (b && (g.aloft || g.activity === 'sleep' || this.s.deck.on || (this.s.state.mode === 'local' && g.z !== b.z))) this.down({ at: { x: b.x, y: b.y }, tie: `${this.state(b).name} is left standing.` });
    this.claim();
    const h = Math.floor(g.time / 3600);
    if (this.hour < 0 || h < this.hour) this.hour = h;
    for (const k of this.mounts()) if (h > this.hour) this.hours(k, Math.min(24 * 60, h - this.hour));
    this.hour = h;
  }
  /** The horse or mule of the life led before (actors/creation: a knight's, a drover's), which had only been a word on a list: it stands beside. */
  private claim(): void {
    const own = this.s.player?.get(Inventory)?.d.animals;
    if (!own?.length || this.s.state.mode !== 'local' || this.g.z !== null) return;
    for (const a of ['horse', 'mule']) {
      const i = own.indexOf(a);
      if (i < 0) continue;
      own.splice(i, 1);
      const k: M.MountKind = a === 'mule' ? 'mule' : this.bredHere('horse') ? 'horse' : 'reindeer', b = this.s.train.add(k);
      this.g.say(`${cap(this.full(b))}, waits beside you with its saddle on. (Shift+T to ride.)`);
    }
  }
  /** How good the grazing is where a mount stands, from 0 to 1. */
  grazing(b: Beast): number {
    const g = this.g, d = M.MOUNTS[this.kind(b)], snow = this.s.skyNow.snowCm >= 8;
    if (b.z !== null) return 0;
    // (One left out of sight of the wanderer has what there was when it was left.)
    if (this.s.state.mode !== 'local' || !g.map.loaded(b.x, b.y)) return b.grass ?? (b.town ? 0 : 0.6);
    let n = 0, sand = 0;
    for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) {
      const name = g.map.loaded(b.x + x, b.y + y) ? g.map.groundName(b.x + x, b.y + y, null) : '';
      if (/grass|meadow|pasture|moss|tundra|forest_floor|needle_floor/.test(name)) n++;
      else if (/^(sand|dune|dry_earth|gravel)/.test(name)) sand++;
    }
    const green = Math.min(1, n / 16);
    b.grass = snow ? Math.max(green * d.tundra, 0) : Math.max(green, sand > 16 ? d.desert : 0);
    return b.grass;
  }
  private hours(b: Beast, n: number): void {
    const m = this.state(b), d = M.MOUNTS[this.kind(b)], g = this.g, ridden = this.on === b && this.s.state.mode !== 'local';
    if (m.stall) return void Object.assign(m, { fed: 100, wind: 100, coat: 100, hurt: Math.max(0, m.hurt - M.MENDS * 1.5 * n) });
    const graze = ridden ? 0 : this.grazing(b) * M.FED.grazes;
    m.fed = Math.max(0, Math.min(100, m.fed + (graze - M.FED.stands / d.hardy) * n));
    if (!ridden && !this.galloping) m.wind = Math.min(100, m.wind + M.WIND.rests * n * (m.fed < M.POOR.fed ? 0.5 : 1));
    if (m.fed <= 0) {
      m.hurt += (M.STARVES / d.hardy) * n;
      if (this.s.state.mode === 'local' && chebXY(b.x, b.y, g.px, g.py) < 12) this.sayOnce(`starve:${b.id}`, `You can count ${m.name}'s ribs from here. It has had nothing to eat.`, 12);
    } else if (m.fed > M.POOR.fed) m.hurt = Math.max(0, m.hurt - M.MENDS * n);
    if (m.hurt >= 100) this.dies(b, m.fed <= 0 ? 'has starved' : 'has died of its hurts');
  }
  private dies(b: Beast, how: string): void {
    const t = this.s.train, g = this.g, m = this.state(b), near = this.s.state.mode !== 'local' ? !b.tied : b.z === g.z && chebXY(b.x, b.y, g.px, g.py) < 30;
    if (t.ridden === b.id) t.ridden = null;
    this.galloping = false;
    const load = b.store.all(0, 0);
    t.beasts.splice(t.beasts.indexOf(b), 1);
    if (this.s.state.mode === 'local' && load.length) g.ground.put(b.x, b.y, load);
    if (near) g.say(`${m.name} ${how}.${load.length && this.s.state.mode === 'local' ? ' What it carried lies about it.' : load.length ? ' What it carried is left by the road.' : ''}${m.hire ? ` The stables at ${m.hire.town} will keep what you left with them.` : ''}`, undefined, 'hurt');
    else t.lost.push({ name: BEASTS[b.kind].name, x: b.x, y: b.y, z: b.z });
  }

  // ---- In a fight ------------------------------------------------------------------------------------------------------

  /** What the saddle does to a blow struck, or turned. */
  mods(as: 'strike' | 'defend'): Mod[] {
    if (!this.on) return [];
    const out: Mod[] = [{ why: 'from the saddle', value: M.SADDLE[as] }], seat = M.seat(this.skill);
    if (seat) out.push({ why: 'an unsteady seat', value: seat });
    return out;
  }
  shotMods(): Mod[] {
    return this.on ? [{ why: this.galloping ? 'from a galloping beast' : 'from the saddle', value: M.shotFrom(this.skill, this.galloping) }] : [];
  }
  /** Whether a blow at a foe there is a charge. */
  charging(x: number, y: number): boolean {
    const g = this.g;
    return !!this.on && this.galloping && this.dash.n >= M.CHARGE.paces && Math.sign(x - g.px) === this.dash.dx && Math.sign(y - g.py) === this.dash.dy;
  }
  /** The charge spent: how much heavier its blow was. */
  charge(x: number, y: number, skill: string): number {
    if (!this.charging(x, y)) return 1;
    const b = this.on!;
    this.dash.n = 0;
    this.state(b).wind = Math.max(0, this.state(b).wind - 3);
    this.s.player?.get(Skills)?.practise('riding', 0.3, this.g.time);
    return skill === 'polearms' ? M.CHARGE.spear : M.CHARGE.heavy;
  }
  /** The wanderer struck in the saddle: the mount may have some of it, and its rider may come off. */
  struck(sev: number): void {
    const b = this.on, a = this.s.player, g = this.g;
    if (!b || !a || sev <= 0) return;
    const m = this.state(b);
    if (g.dice.random() < M.MOUNT_STRUCK) {
      m.hurt += sev * M.MOUNT_HURT;
      if (m.hurt >= 100) {
        const name = m.name;
        this.s.train.ridden = null;
        this.hurtFall(1.4, `${name} goes down under you.`);
        return this.dies(b, 'is dead');
      }
      g.say(`${m.name} is hit too, and screams.`, undefined, 'hurt');
    }
    const r = check(a, 'riding', { difficulty: M.keepSeat(sev) + (this.galloping ? 10 : 0), now: g.time });
    if (!r.ok && r.grade !== 'near') this.thrown('You are knocked out of the saddle.', this.galloping ? 1.8 : 1.2);
  }
  private hurtFall(m: number, said: string): void {
    this.g.say(said, undefined, 'hurt');
    this.s.player?.get(Health)?.fall(m, 'a fall from the saddle', this.g.time);
    this.g.time += 3;
  }
  /** Thrown: a fall, and the mount off some way without its rider. */
  private thrown(said: string, m: number): void {
    const b = this.on, g = this.g;
    if (!b) return;
    this.s.train.ridden = null;
    this.galloping = false;
    this.hurtFall(m, said);
    let at = { x: b.x, y: b.y };
    for (let n = 4 + Math.floor(g.dice.random() * 6), a = g.dice.random() * Math.PI * 2, k = 1; k <= n; k++) {
      const x = b.x + Math.round(Math.cos(a) * k), y = b.y + Math.round(Math.sin(a) * k);
      if (!this.s.train.canStand(x, y, b.z)) break;
      at = { x, y };
    }
    if (at.x === g.px && at.y === g.py) this.s.train.beside1(b);
    else Object.assign(b, at);
    this.s.train.tie(b, `${this.state(b).name} runs off a little way, and stands there with the reins down.`);
    g.refresh();
  }

  // ---- Seeing to one ---------------------------------------------------------------------------------------------------

  private at(x: number, y: number): Beast | undefined {
    const g = this.g, here = x === g.px && y === g.py;
    return this.s.state.mode !== 'local' ? undefined : here && this.on ? this.on : this.mounts().find((b) => b.x === x && b.y === y && b.z === g.z && b !== this.on && !this.state(b).stall);
  }
  /** What the wanderer carries that one will eat. */
  private feed(): { uid: string; def: string; worth: number }[] {
    return (this.s.player?.get(Inventory)?.d.items ?? []).filter((i) => /^(hay|grain_|apple|carrot|turnip|beet|cabbage|bread)/.test(i.def) && feedOf(i.def)).map((i) => ({ uid: i.uid, def: i.def, worth: feedOf(i.def)! * (/^(grain_|hay)/.test(i.def) ? 22 : 8) }));
  }
  actions(x: number, y: number): { id: string; label: string; why: string | null }[] {
    const b = this.at(x, y), out: { id: string; label: string; why: string | null }[] = [], g = this.g;
    const add = (id: string, label: string, why: string | null = null) => void out.push({ id: `ride:${id}`, label, why });
    // A grown horse of the homestead's, broken to the saddle.
    const own = this.s.stock.at(x, y);
    if (own?.kind === 'horse') add('saddle', 'Saddle it, for riding', this.s.stock.grown(own) ? null : 'It is too young to carry anybody.');
    if (!b) return out;
    const m = this.state(b), near = chebXY(b.x, b.y, g.px, g.py) <= 1 ? null : 'Go up to it first.';
    if (this.on === b) {
      add('down', `Get down from ${m.name} (Shift+T)`);
      add(this.galloping ? 'trot' : 'gallop', this.galloping ? 'Back to a trot (Shift+S)' : 'Gallop (Shift+S)');
    } else {
      add('up', `Get up on ${m.name} (Shift+T)`, this.whyNot(b));
      add(b.tied ? 'lead' : 'tie', b.tied ? `Take ${m.name}'s lead` : `Tie ${m.name} here`, near);
    }
    const food = this.feed();
    add('feed', food[0] ? `Feed ${m.name} (${itemDef(food[0].def).name})` : `Feed ${m.name}`, near ?? (m.fed > 92 ? 'It has had all it wants.' : food[0] ? null : 'You have no hay, grain or roots with you. (It will graze, where there is grass.)'));
    add('groom', `Rub ${m.name} down, and see to its feet (${M.COAT.groom} minutes)`, near ?? (this.on === b ? 'Get down first.' : m.coat > 92 ? 'There is nothing on it to brush off.' : null));
    add('look', `Look ${m.name} over`, near);
    if (b.kind === 'horse' && this.on !== b && !m.hire && this.s.homesteads.at(x, y)) add('out', `Turn ${m.name} out on your land, with your beasts`, b.store.all(0, 0).length ? 'Take what it carries off it first.' : near);
    return out;
  }
  async act(id: string, x: number, y: number): Promise<void> {
    const a = this.actions(x, y).find((o) => o.id === id), b = this.at(x, y), g = this.g;
    if (!a) return;
    if (a.why) return g.say(a.why);
    if (id === 'ride:saddle') {
      const own = this.s.stock.at(x, y)!;
      this.s.stock.remove(own);
      const n = this.s.train.add('horse');
      Object.assign(n, { x, y, z: null });
      this.state(n).hurt = Math.max(0, Math.round((0.8 - own.cond) * 40));
      return g.say(`You put a saddle on it, and it lets you. ${this.state(n).name} will do for a name.`);
    }
    if (!b) return;
    const m = this.state(b);
    switch (id) {
      case 'ride:up': return void this.up(b);
      case 'ride:down': return this.down();
      case 'ride:gallop': case 'ride:trot': return this.gallop();
      case 'ride:tie': return this.s.train.tie(b);
      case 'ride:lead': return this.s.train.lead(b);
      case 'ride:look': return g.say(this.words(b).join(' '));
      case 'ride:feed': {
        const inv = this.s.player!.need(Inventory);
        let n = 0;
        for (let f = this.feed()[0]; f && m.fed < 92 && n < 12; f = this.feed()[0], n++) {
          const one = inv.get(f.uid)!;
          if (one.qty > 1) one.qty--;
          else inv.drop(one.uid);
          m.fed = Math.min(100, m.fed + f.worth);
        }
        g.time += 300;
        this.s.player!.changed();
        return g.say(`${m.name} eats, and blows down its nose at you for more.${m.fed < 60 ? ' It could do with more.' : ''}`);
      }
      case 'ride:groom': {
        if (!(await this.s.field.work(M.COAT.groom * 60, `Rubbing ${m.name} down`, { key: `groom:${b.id}` })).done) return;
        m.coat = Math.min(100, m.coat + M.COAT.by);
        this.s.player?.get(Skills)?.practise('animals', 0.15, g.time);
        return g.say(`You brush ${m.name} down and pick out its feet. It leans on you, which it seems to think is helping.`);
      }
      case 'ride:out': {
        const h = this.s.homesteads.at(x, y)!;
        this.s.train.beasts.splice(this.s.train.beasts.indexOf(b), 1);
        const n = this.s.stock.add('horse', hashString(b.id) % 2 === 0, { x, y, cond: Math.max(0.3, 0.9 - m.hurt / 120) });
        this.s.stock.loose(n, h);
        return g.say(`You take the saddle off ${m.name}, and it goes to see what the others have found.`);
      }
    }
  }
  /** How one is, in words. */
  words(b: Beast): string[] {
    const m = this.state(b), l = this.s.train.load(b), out = [`${cap(this.full(b))}${m.hire ? `, hired at ${m.hire.town}` : ''}.`];
    const how = [
      m.fed > 75 ? 'well fed' : m.fed > 45 ? 'could eat' : m.fed > M.POOR.fed ? 'hungry' : m.fed > 0 ? 'very hungry' : 'starving',
      m.wind > 70 ? 'fresh' : m.wind > 35 ? 'a little tired' : m.wind > M.POOR.wind ? 'tired' : 'worn out',
      m.coat > 70 ? 'clean and sound of foot' : m.coat > M.POOR.coat ? 'muddy' : 'galled by the girth, and wants grooming',
    ];
    out.push(`${cap(how.join(', '))}.`);
    if (this.lame(b)) out.push(`Lame, for some ${Math.max(1, Math.ceil((m.lame! - this.g.time) / DAY))} days yet.`);
    if (m.hurt > 8) out.push(m.hurt > 60 ? 'Badly hurt.' : m.hurt > 30 ? 'Hurt.' : 'A little hurt.');
    if (l.kg) out.push(`It carries ${Math.round(l.kg)} of ${BEASTS[b.kind].kg} kg in its bags.`);
    return out;
  }

  // ---- The stables ----------------------------------------------------------------------------------------------------------

  /** Whether a kind is bred in the country about. */
  bredHere(k: M.MountKind): boolean {
    const c = this.s.weather.climate;
    return !c || M.bredHere(k, { warm: c.warm, cold: c.cold, rain: c.precipSummer + c.precipWinter });
  }
  private price(k: M.MountKind): number {
    const d = itemDef(BEASTS[k].item), m = this.s.markets.here();
    return Math.round(d.value * (m ? this.s.markets.itemFactor(d, m).factor : 1));
  }
  /** What one would fetch. */
  private worth(b: Beast): number {
    const m = this.state(b);
    return Math.max(5, Math.round(this.price(this.kind(b)) * M.STABLES.sells * (1 - Math.min(0.8, m.hurt / 110)) * (this.lame(b) ? 0.5 : 1)));
  }
  /** Those with the wanderer that can be handed over at the stables. */
  private here(): Beast[] {
    const t = this.s.train;
    return this.mounts().filter((b) => !this.state(b).stall && (!b.tied || t.near(12).includes(b)));
  }
  optionsAt(p: SitePlace, site: { id: string; name: string }): Opt[] {
    if (p.role !== 'stables') return [];
    const out: Opt[] = [], money = this.s.player?.get(Inventory)?.money() ?? 0, day = Math.floor(this.g.time / DAY);
    const need = (n: number): { why?: string } => (money < n ? { why: 'You have not the coin.' } : {});
    for (const b of this.mounts()) {
      const m = this.state(b);
      if (m.stall?.site !== site.id) continue;
      const owed = Math.max(1, day - m.stall.day) * M.STABLES.night;
      out.push({ id: `stables:out:${b.id}`, label: `Fetch ${m.name} out (${moneyWords(owed)} for its keep)`, ...need(owed) });
    }
    for (const b of this.here()) {
      const m = this.state(b), n = m.name;
      if (m.hire) {
        const back = this.refund(b, day);
        out.push({ id: `stables:back:${b.id}`, label: `Give ${n} back, and have ${moneyWords(back)} of what you left with them${m.hire.site === site.id ? '' : ` (they will see it home to ${m.hire.town})`}` });
      }
      out.push({ id: `stables:in:${b.id}`, label: `Leave ${n} here, fed and under a roof (${moneyWords(M.STABLES.night)} a night, when you fetch it)` });
      if (m.fed < 95 || m.wind < 95 || m.coat < 95) out.push({ id: `stables:tend:${b.id}`, label: `Have ${n} fed and rubbed down (two hours, ${moneyWords(M.STABLES.tend)})`, ...need(M.STABLES.tend) });
      if (this.lame(b) || m.hurt > 8) out.push({ id: `stables:leech:${b.id}`, label: `Have the horse-leech see to ${n} (${moneyWords(M.STABLES.lame)})`, ...need(M.STABLES.lame) });
      if (!m.hire) out.push({ id: `stables:sell:${b.id}`, label: `Sell ${n} (${moneyWords(this.worth(b))})`, ...(b.store.all(0, 0).length ? { why: 'Take what it carries off it first.' } : {}) });
    }
    if (!this.here().some((b) => this.state(b).hire)) for (const k of Object.keys(M.MOUNTS) as M.MountKind[]) {
      if (!this.bredHere(k)) continue;
      const left = Math.round(this.price(k) * M.STABLES.deposit);
      out.push({ id: `stables:hire:${k}`, label: `Hire a ${k} (${moneyWords(M.MOUNTS[k].hire)} a day, out of ${moneyWords(left)} left with them; given back at any stables)`, ...need(left) });
    }
    return out;
  }
  /** What is given back of a hire's pledge: less its days, and less what has become of the beast. */
  private refund(b: Beast, day: number): number {
    const m = this.state(b), h = m.hire!;
    return Math.max(0, Math.round((h.deposit - Math.max(1, day - h.day) * M.MOUNTS[this.kind(b)].hire) * (this.lame(b) || m.hurt > 40 ? 0.5 : 1)));
  }
  actAt(id: string, site: { id: string; name: string }): string {
    const [, what, of] = id.split(':'), inv = this.s.player?.get(Inventory), g = this.g, day = Math.floor(g.time / DAY), t = this.s.train;
    if (!inv) return '';
    if (what === 'hire') {
      const k = of as M.MountKind, left = Math.round(this.price(k) * M.STABLES.deposit);
      if (!inv.pay(left)) return 'You have not the coin.';
      const b = t.add(k), m = this.state(b);
      m.hire = { site: site.id, town: site.name, deposit: left, day };
      this.s.player!.changed();
      return `You leave ${moneyWords(left)} with the ostler, who counts it, and then leads out a ${k}. "${m.name}. Bites, but only people."`;
    }
    const b = this.mounts().find((x) => x.id === of);
    if (!b) return '';
    const m = this.state(b);
    if (t.ridden === b.id) this.down({ quiet: true });
    switch (what) {
      case 'in':
        m.stall = { site: site.id, day };
        b.tied = true;
        return `${m.name} is led in, and does not look round.`;
      case 'out': {
        if (!inv.pay(Math.max(1, day - m.stall!.day) * M.STABLES.night)) return 'You have not the coin.';
        delete m.stall;
        Object.assign(m, { fed: 100, wind: 100, coat: 100 });
        b.tied = false;
        t.beside1(b);
        this.s.player!.changed();
        return `${m.name} is brought out to you, a good deal cleaner than it went in.`;
      }
      case 'back': {
        const back = this.refund(b, day), load = b.store.all(0, 0);
        if (load.length) return 'Take what it carries off it first.';
        t.beasts.splice(t.beasts.indexOf(b), 1);
        inv.earn(back);
        this.s.player!.changed();
        return `The ostler runs a hand down each of ${m.name}'s legs, and gives you ${back ? moneyWords(back) : 'nothing back: it is all spent in hire'}.`;
      }
      case 'tend':
        if (!inv.pay(M.STABLES.tend)) return 'You have not the coin.';
        g.time += 2 * 3600;
        Object.assign(m, { fed: 100, wind: Math.max(m.wind, 90), coat: 100 });
        this.s.player!.changed();
        return `${m.name} has a full manger and a boy with a wisp of straw, and looks as if it had expected nothing less.`;
      case 'leech':
        if (!inv.pay(M.STABLES.lame)) return 'You have not the coin.';
        g.time += 3600;
        if (m.lame) m.lame = g.time + Math.max(0, m.lame - g.time) * 0.3;
        m.hurt = Math.max(0, m.hurt - 35);
        this.s.player!.changed();
        return `The horse-leech draws a nail, puts on something that smells of tar, and tells you what you did wrong. ${this.lame(b) ? `${m.name} will be sound in ${Math.max(1, Math.ceil((m.lame! - g.time) / DAY))} days.` : `${m.name} will do.`}`;
      case 'sell': {
        const sum = this.worth(b);
        t.beasts.splice(t.beasts.indexOf(b), 1);
        inv.earn(sum);
        this.s.player!.changed();
        return `You have ${moneyWords(sum)} for ${m.name}, and do not go back to say goodbye.`;
      }
      default: return '';
    }
  }
}
