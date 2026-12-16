import { Simplex3 } from './noise';
import { hashString, mulberry32 } from './rng';
import { EARTH_RADIUS_KM, smoothstep } from './grid';
import { RENDER as RC } from './config';
import type { RasterWorld } from './world';
import { type RiverIndex, carveRiver } from './river-index';
import { DMath } from '../dmath';

const DEG = Math.PI / 180;
/** Farthest a river valley reaches from its bank (valleyM of the widest rivers). */
export const RIVER_REACH_M = 1400;

function catmullRom(t: number, out: Float64Array): void {
  const t2 = t * t, t3 = t2 * t;
  out[0] = (-t3 + 2 * t2 - t) / 2;
  out[1] = (3 * t3 - 5 * t2 + 2) / 2;
  out[2] = (-3 * t3 + 4 * t2 + t) / 2;
  out[3] = (t3 - t2) / 2;
}

export type DetailWorld = Pick<RasterWorld, 'seed' | 'W' | 'H' | 'height' | 'lakeDepth' | 'waterLevel'>;

/**
 * Point sampler for the tile renderer's sub-grid terrain (same noise, same maths as
 * TileRenderer pass 1), so things placed with it agree with the drawn coastline.
 */
export class DetailSampler {
  private noise: Simplex3;
  private lambda0Km: number;
  private cw = new Float64Array(4);
  private rw = new Float64Array(4);
  /** Per octave (worked out once, the same values as computing them each time): wavelength, frequency and both amplitudes. */
  private oct: { lam: number; f: number; amp: number; coastAmp: number }[] = [];

  /** With `rivers`, heights include the carved river valleys drawn by the tile renderer. */
  constructor(private world: DetailWorld, readonly rivers: RiverIndex | null = null) {
    this.noise = new Simplex3(mulberry32(hashString(world.seed + '#detail')));
    this.lambda0Km = (2 * (2 * Math.PI * EARTH_RADIUS_KM)) / world.W;
    for (let k = 0; k < RC.maxOctaves; k++) {
      const lam = this.lambda0Km / DMath.pow(2, k);
      this.oct.push({ lam, f: EARTH_RADIUS_KM / lam, amp: RC.detailAmpM * DMath.pow(lam / this.lambda0Km, RC.detailHurst), coastAmp: RC.coastAmpM * DMath.pow(lam / this.lambda0Km, RC.coastHurst) });
    }
  }

  /** Elevation (m) including detail octaves down to a pixel size of `pxKm` (default: all). */
  height(lon: number, lat: number, pxKm = 1e-3, carve = true): number {
    const { W, H, height } = this.world;
    const fx = ((lon + 180) / 360) * W - 0.5;
    const fy = ((90 - lat) / 180) * H - 0.5;
    const i0 = Math.floor(fx), j0 = Math.floor(fy);
    const { cw, rw } = this;
    catmullRom(fx - i0, cw);
    catmullRom(fy - j0, rw);
    let base = 0;
    for (let kr = 0; kr < 4; kr++) {
      const ro = Math.min(H - 1, Math.max(0, j0 - 1 + kr)) * W;
      for (let kc = 0; kc < 4; kc++) base += rw[kr] * cw[kc] * height[ro + ((((i0 - 1 + kc) % W) + W) % W)];
    }
    const a = ((i0 % W) + W) % W, b = (a + 1) % W;
    const o0 = Math.min(H - 1, Math.max(0, j0)) * W, o1 = Math.min(H - 1, Math.max(0, j0 + 1)) * W;
    const h00 = height[o0 + a], h10 = height[o0 + b], h01 = height[o1 + a], h11 = height[o1 + b];
    base = Math.min(Math.max(h00, h10, h01, h11), Math.max(Math.min(h00, h10, h01, h11), base));

    const octF = Math.min(RC.maxOctaves, Math.max(0, DMath.log2(this.lambda0Km / (2 * pxKm)) + 1));
    const nOct = Math.ceil(octF);
    if (nOct === 0) return base;
    const cosLat = DMath.cos(lat * DEG), sinLat = DMath.sin(lat * DEG);
    const x = cosLat * DMath.cos(lon * DEG), y = cosLat * DMath.sin(lon * DEG);
    const rough = base > 0 ? Math.min(RC.maxRough, RC.baseRough + (RC.mountainRoughPerKm * base) / 1000) : RC.oceanRough;
    const coast = DMath.exp(-(DMath.pow(base / RC.coastWidthM, 2)));
    const ridge = smoothstep(RC.ridgeStartM, RC.ridgeFullM, base);
    let sum = 0;
    for (let k = 0; k < nOct; k++) {
      const { f, amp, coastAmp } = this.oct[k];
      let v = this.noise.noise(x * f + k * 31.7, y * f, sinLat * f);
      if (ridge > 0) v += (0.6 - 1.6 * Math.abs(v) - v) * ridge;
      sum += Math.min(1, octF - k) * v * (rough * amp + coast * coastAmp);
    }
    const hh = base + sum;
    if (!carve || !this.rivers || hh <= 0) return hh;
    return carveRiver(hh, base, sum, this.rivers.nearest(lon, lat, RIVER_REACH_M));
  }

  /** Nearest river bank (signed metres, negative in the channel), or null beyond `maxM`. */
  riverBank(lon: number, lat: number, maxM: number) {
    return this.rivers?.nearest(lon, lat, maxM) ?? null;
  }

  /** The river whose middle line runs nearest a point, within maxM of it (gen/river-index.ts). */
  riverLine(lon: number, lat: number, maxM: number) {
    return this.rivers?.nearest(lon, lat, maxM, true) ?? null;
  }

  /**
   * A lake (fresh water) rather than the sea at a point: the world's lakes, by their depth and
   * level, whatever the height of their bed (a lake's bed can lie below the sea's level).
   */
  isLake(lon: number, lat: number, hh: number): boolean {
    const { W, H, lakeDepth, waterLevel } = this.world;
    if (!lakeDepth || !waterLevel) return false;
    const fx = ((lon + 180) / 360) * W - 0.5;
    const fy = ((90 - lat) / 180) * H - 0.5;
    const i0 = Math.floor(fx), j0 = Math.floor(fy);
    const tx = fx - i0, ty = Math.min(1, Math.max(0, fy - j0));
    const a = ((i0 % W) + W) % W, b = (a + 1) % W;
    const o0 = Math.min(H - 1, Math.max(0, j0)) * W, o1 = Math.min(H - 1, Math.max(0, j0 + 1)) * W;
    const bl = (f: Float32Array) =>
      (f[o0 + a] * (1 - tx) + f[o0 + b] * tx) * (1 - ty) + (f[o1 + a] * (1 - tx) + f[o1 + b] * tx) * ty;
    return bl(lakeDepth) > 1 && hh < bl(waterLevel);
  }

  /** Sea or lake at full detail, matching the drawn shoreline; pass the height if already known. */
  isWater(lon: number, lat: number, hh = this.height(lon, lat)): boolean {
    if (hh <= 0) return true;
    const { W, H, lakeDepth, waterLevel } = this.world;
    const fx = ((lon + 180) / 360) * W - 0.5;
    const fy = ((90 - lat) / 180) * H - 0.5;
    const i0 = Math.floor(fx), j0 = Math.floor(fy);
    const tx = fx - i0, ty = Math.min(1, Math.max(0, fy - j0));
    const a = ((i0 % W) + W) % W, b = (a + 1) % W;
    const o0 = Math.min(H - 1, Math.max(0, j0)) * W, o1 = Math.min(H - 1, Math.max(0, j0 + 1)) * W;
    const bl = (f: Float32Array) =>
      (f[o0 + a] * (1 - tx) + f[o0 + b] * tx) * (1 - ty) + (f[o1 + a] * (1 - tx) + f[o1 + b] * tx) * ty;
    return bl(lakeDepth) > 1 && hh < bl(waterLevel);
  }
}
