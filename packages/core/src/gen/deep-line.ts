/** Along the deep's tunnels (gen/underworld.ts): the stops they are cut into, and the points of their lines. */
import { DMath } from '../dmath';
import type { DeepTunnel } from './underworld';

/** Kilometres between a tunnel's stopping places (about). */
export const STOP_KM = 8;

/** How many stretches a tunnel is cut into by its stopping places (its stops are 1 to n - 1). */
export function tunnelParts(t: DeepTunnel): number {
  return Math.max(1, Math.round(t.km / STOP_KM));
}

/** The point a share `f` of the way along a tunnel (from `a`), and its heading there (east and north, a unit). */
export function alongTunnel(t: DeepTunnel, f: number): { lon: number; lat: number; dir: [number, number] } {
  const pts = t.pts, k = Math.max(0.1, DMath.cos((pts[0][1] * Math.PI) / 180));
  const seg: number[] = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = DMath.hypot2((pts[i][0] - pts[i - 1][0]) * k, pts[i][1] - pts[i - 1][1]);
    seg.push(d);
    total += d;
  }
  let want = Math.max(0, Math.min(1, f)) * total;
  for (let i = 1; i < pts.length; i++) {
    const d = seg[i - 1];
    if (want <= d || i === pts.length - 1) {
      const q = d > 0 ? Math.min(1, want / d) : 0;
      const ex = (pts[i][0] - pts[i - 1][0]) * k, ny = pts[i][1] - pts[i - 1][1], n = DMath.hypot2(ex, ny) || 1;
      return { lon: pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * q, lat: pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * q, dir: [ex / n, ny / n] };
    }
    want -= d;
  }
  return { lon: pts[0][0], lat: pts[0][1], dir: [1, 0] };
}
