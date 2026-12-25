/**
 * Conditions on ordinary spells, at play (docs/design/magic.md, Stage M10; rules/conditions.ts):
 *
 * - **Held ready (a contingency):** a spell with a trigger, cast and paid for, waits on the caster
 *   (a day at most, two at once) until the wanderer is wounded, a foe comes near, or dusk or dawn
 *   comes; it then goes off at the power it was cast with, on the caster (a spell on oneself or an
 *   aura) or on the nearest foe in reach.
 * - **Endings:** the work a spell with an ending lays (the states on the wanderer, the spells on
 *   beasts and people) ends when its ending comes: the bearer hurt, dawn, dusk, or the wanderer
 *   leaving the local map.
 */
import { Magic, type SpellData, type SpellState } from '../../actors/components/index';
import { emit as emitDef } from '../../rules/magic';
import { FOE_NEAR, HELD_READY_MAX, HELD_READY_S, TRIGGER_WORDS } from '../../rules/conditions';
import { healthOf } from '../../world/folk-fight';
import { cap, chebXY } from '../../util';
import type { Spellcasting, SpellTarget } from './magic';
import { foeXY, type Foe } from '../combat/foes';
import type { PlaySession } from '../session';
import type { Struck } from '../combat/struck';

/** A spell held ready: the spell, the power it was cast with, and until when it waits. */
export interface HeldReady {
  sp: SpellData;
  power: number;
  until: number;
}

export class SpellConditions {
  held: HeldReady[] = [];
  private phase = '';
  /** The newest wound on the wanderer seen (game seconds), for "when you are wounded". */
  private woundAt = -1;
  private wasLocal = true;

  constructor(private readonly s: PlaySession, private readonly mc: Spellcasting) {}

  private get g() {
    return this.s.game;
  }

  /** Holds a spell ready on its trigger. Returns the telling. */
  hold(sp: SpellData, power: number): string {
    if (!sp.trigger) return `You cast ${sp.name}.`;
    this.held = this.held.filter((h) => h.until > this.g.time);
    let dropped = '';
    if (this.held.length >= HELD_READY_MAX) {
      const old = this.held.shift()!;
      dropped = ` ${old.sp.name}, held ready before it, comes apart to make room.`;
    }
    this.held.push({ sp, power, until: this.g.time + HELD_READY_S });
    this.woundAt = this.newestWound();
    return `You cast ${sp.name}, and hold it ready: it will go off ${TRIGGER_WORDS[sp.trigger]} (for a day at most).${dropped}`;
  }

  /** Marks the work a spell with an ending has just laid, so that the ending can find it. */
  mark(sp: SpellData, struck: Struck[]): void {
    const ends = sp.ends;
    if (!ends) return;
    const now = this.g.time;
    const states = (m: Magic | undefined) => {
      for (const st of m?.d.states ?? []) if (st.spell === sp.name && st.ends === undefined && (st.until < 0 || st.until > now)) {
        st.ends = ends;
        st.since = now;
      }
    };
    states(this.s.player?.get(Magic));
    for (const s of struck) {
      if (s.kind === 'beast' && s.a.spell && s.a.spell.until > now) Object.assign(s.a.spell, { ends, since: now });
      else if (s.kind === 'person') {
        if (s.r.spellbound && s.r.spellbound.until > now) Object.assign(s.r.spellbound, { ends, since: now });
        states(s.r.actor.get(Magic));
      }
    }
  }

  /** The newest wound on the wanderer (game seconds), or -1. */
  private newestWound(): number {
    return (this.s.health()?.d.wounds ?? []).reduce((m, w) => Math.max(m, w.at), -1);
  }

  /** As time passes: endings come, and spells held ready go off. */
  tick(now: number): void {
    const g = this.g;
    const phase = this.s.weather.sky(now).sun.phase;
    const turned = this.phase !== '' && phase !== this.phase && (phase === 'dusk' || phase === 'dawn') ? phase : null;
    this.phase = phase;
    const local = this.s.state.mode === 'local';
    const left = this.wasLocal && !local;
    this.wasLocal = local;
    const newest = this.newestWound();
    const hurt = newest > this.woundAt;
    this.woundAt = newest;
    this.endings(now, turned, left);
    // Spells held ready.
    this.held = this.held.filter((h) => h.until > now);
    if (!local) return;
    for (const h of [...this.held]) {
      const t = h.sp.trigger;
      const foe = this.nearestFoe(t === 'foe' ? FOE_NEAR : 12);
      const fire = (t === 'hurt' && hurt) || (t === 'foe' && !!foe && chebXY(foe.x, foe.y, g.px, g.py) <= FOE_NEAR) || ((t === 'dusk' || t === 'dawn') && turned === t);
      if (!fire) continue;
      this.held = this.held.filter((x) => x !== h);
      this.s.say(this.fire(h, foe));
    }
  }

  /**
   * The wanderer's blow or shot has landed on a foe (game/combat/fights.ts; Stage M12): the spells held ready
   * "when you strike" go off on them. Returns the telling, if any did.
   */
  onStrike(f: Foe): string | null {
    const now = this.g.time;
    const ready = this.held.filter((h) => h.sp.trigger === 'strike' && h.until > now);
    if (!ready.length) return null;
    this.held = this.held.filter((h) => !ready.includes(h));
    const at = foeXY(f);
    return ready.map((h) => this.fire(h, { x: at.x, y: at.y, t: { kind: 'foe', f } })).join(' ');
  }

  /** A spell held ready goes off. Returns the telling. */
  private fire(h: HeldReady, foe: { x: number; y: number; t: SpellTarget } | null): string {
    const g = this.g, kind = emitDef(h.sp.emit)?.kind ?? 'self';
    const onSelf = kind === 'self' || kind === 'aura';
    if (!onSelf && !foe) return `${cap(h.sp.name)}, held ready, goes off at nothing, and is spent.`;
    const t: SpellTarget = onSelf ? { kind: 'self' } : foe!.t;
    const r = this.mc.reach(h.sp, t);
    if (r.why) return `${cap(h.sp.name)}, held ready, goes off, but ${r.why.charAt(0).toLowerCase()}${r.why.slice(1).replace(/\.$/, '')}; it is spent.`;
    const at: [number, number] = onSelf ? [g.px, g.py] : [foe!.x, foe!.y];
    const text = this.mc.apply(h.sp, h.power, r.struck, r.tiles, at, 'success');
    g.refresh();
    return `${cap(h.sp.name)}, held ready, goes off! ${text.replace(/^You cast [^:;,]+[:;,] ?/, '').replace(/^./, (c) => c.toUpperCase())}`;
  }

  /** The nearest one fighting the wanderer within some paces, in sight. */
  private nearestFoe(r: number): { x: number; y: number; t: SpellTarget } | null {
    const g = this.g;
    let best: { x: number; y: number; t: SpellTarget } | null = null, bd = r + 1;
    for (const p of this.s.people.all()) {
      if (p.fight?.foe !== 'player' || p.plight || p.z !== g.z || !g.isVisible(p.x, p.y)) continue;
      const d = chebXY(p.x, p.y, g.px, g.py);
      if (d < bd) [best, bd] = [{ x: p.x, y: p.y, t: { kind: 'foe', f: { kind: 'person', r: p } } }, d];
    }
    if (g.z === this.s.fauna.lv) for (const a of this.s.fauna.all()) {
      if (!a.fight || a.servant || a.health?.dead || !g.isVisible(a.x, a.y)) continue;
      const d = chebXY(a.x, a.y, g.px, g.py);
      if (d < bd) [best, bd] = [{ x: a.x, y: a.y, t: { kind: 'foe', f: { kind: 'beast', a } } }, d];
    }
    return best;
  }

  /** Endings come: dawn or dusk, the bearer hurt, the wanderer gone from the local map. */
  private endings(now: number, turned: 'dawn' | 'dusk' | null, left: boolean): void {
    const ended = (e: string | undefined, since: number | undefined, wounds: { at: number }[]) =>
      (!!turned && e === turned) || (left && e === 'leave') || (e === 'struck' && wounds.some((w) => w.at > (since ?? now)));
    const m = this.s.player?.get(Magic);
    if (m) {
      const mine = this.s.health()?.d.wounds ?? [];
      const gone = m.d.states.filter((st: SpellState) => st.ends && ended(st.ends, st.since, mine));
      if (gone.length) {
        m.d.states = m.d.states.filter((st) => !gone.includes(st));
        this.s.player?.changed();
        this.s.say(`${[...new Set(gone.map((x) => x.spell))].join(', ')} ${gone.length > 1 ? 'end' : 'ends'}, as ${gone.length > 1 ? 'they were' : 'it was'} bound to.`);
      }
    }
    if (left) return;
    for (const a of this.s.fauna.all()) if (a.spell?.ends && ended(a.spell.ends, a.spell.since, a.health?.d.wounds ?? [])) a.spell = undefined;
    for (const r of this.s.people.all()) {
      if (r.spellbound?.ends && ended(r.spellbound.ends, r.spellbound.since, healthOf(r, now).d.wounds)) r.spellbound = undefined;
      const rm = r.actor.get(Magic);
      if (rm?.d.states.some((st) => st.ends)) rm.d.states = rm.d.states.filter((st) => !(st.ends && ended(st.ends, st.since, healthOf(r, now).d.wounds)));
    }
  }

  // ---- Saving ------------------------------------------------------------------------------------

  export(): HeldReady[] {
    return this.held.map((h) => ({ ...h, sp: { ...h.sp } }));
  }

  import(d: HeldReady[] | undefined): void {
    this.held = (d ?? []).map((h) => ({ ...h }));
  }
}
