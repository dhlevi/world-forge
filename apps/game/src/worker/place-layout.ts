/**
 * A grove's or a mountain pass's layout for the travel map (core lairs/lair.ts and lairs/pass.ts):
 * its open ground (a grove's clearings, a pass's shelf), paths (the pass's trail), water, huts,
 * shrines, stones, cairns and great tree, as metres from its middle (x east, y north), for the
 * travel map to draw over the land when close in (components/WorldView.vue).
 */
import { lairMap } from '@worldforge/core/lairs/lair';
import type { LairSite } from '@worldforge/core/lairs/base';
import { wonderOf, WONDERS } from '@worldforge/core/lairs/wonders';
import type { PlaceLayout } from './protocol';

/** Every so many points of an outline kept (the travel map is drawn small). */
const EVERY = 3;

/** What a grove is, for the travel map: one of the places worth finding (core lairs/wonders.ts), or any grove. */
export function groveWord(site: LairSite): string {
  const w = wonderOf(site.tags);
  return w ? WONDERS[w].word : 'grove';
}

export function placeLayout(site: LairSite): PlaceLayout {
  const m = lairMap(site);
  const at = (p: readonly number[]): [number, number] => [Math.round((p[0] - m.W / 2) * 10) / 10, Math.round(-(p[1] - m.H / 2) * 10) / 10];
  const thin = (l: readonly (readonly number[])[]) => l.filter((_, i) => i % EVERY === 0 || i === l.length - 1).map(at);
  return {
    clearings: m.outlines.map(thin),
    paths: [...m.paths.map(thin), ...(m.trail ? [thin(m.trail)] : [])],
    water: [...m.water.map(thin), ...(m.stream ? [thin(m.stream.pts)] : [])],
    ...(m.pools ? { pools: m.pools.map((p) => ({ colour: p.colour, loops: p.loops.map(thin) })) } : {}),
    things: [
      ...m.things.filter((t) => t.kind !== 'boat').map((t) => ({ kind: t.kind as Exclude<typeof t.kind, 'boat'>, at: at(t.p), w: t.w, h: t.h })),
      ...m.stones.map((s) => ({ kind: 'stone' as const, at: at(s.p), w: s.w, h: s.h })),
      ...(m.bigTree ? [{ kind: 'tree' as const, at: at(m.bigTree.p), w: m.bigTree.r * 2, h: m.bigTree.r * 2 }] : []),
      ...(m.camp ? [{ kind: 'camp' as const, at: at(m.camp.fire), w: 2, h: 2 }] : []),
      ...(m.cairns ?? []).map((c) => ({ kind: 'stone' as const, at: at(c), w: 1.6, h: 1.6 })),
      ...(m.bridges ?? []).map((b) => ({ kind: 'bridge' as const, at: at([(b.a[0] + b.b[0]) / 2, (b.a[1] + b.b[1]) / 2]), w: Math.hypot(b.b[0] - b.a[0], b.b[1] - b.a[1]), h: 1.2 })),
    ],
    pass: m.site.kind === 'pass',
    w: m.W,
    h: m.H,
  };
}
