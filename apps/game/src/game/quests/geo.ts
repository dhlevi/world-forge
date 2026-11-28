/**
 * Distances and directions between points given in longitude and latitude, for the quests
 * (docs/design/quests.md): leads, places to reach, and the words for where they lie.
 */
import { bearing, compassWord } from '../../util';

/** Metres between two points (lon/lat). */
export function metres(a: { lon: number; lat: number }, b: { lon: number; lat: number }): number {
  const cos = Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
  return Math.hypot((a.lon - b.lon) * 111320 * cos, (a.lat - b.lat) * 110540);
}
/** A point so many metres off from another, on a bearing (degrees from north). */
export function offset(p: { lon: number; lat: number }, deg: number, m: number): { lon: number; lat: number } {
  const r = (deg * Math.PI) / 180, cos = Math.cos((p.lat * Math.PI) / 180);
  return { lon: p.lon + (Math.sin(r) * m) / (111320 * cos), lat: p.lat + (Math.cos(r) * m) / 110540 };
}
/** The direction from one point to another, in words. */
export function dirTo(a: { lon: number; lat: number }, b: { lon: number; lat: number }): string {
  const cos = Math.cos((a.lat * Math.PI) / 180);
  return compassWord(bearing((b.lon - a.lon) * 111320 * cos, (b.lat - a.lat) * 110540));
}

/** The bearing from one point to another (degrees from north). */
export function bearingOf(a: { lon: number; lat: number }, b: { lon: number; lat: number }): number {
  const cos = Math.cos((a.lat * Math.PI) / 180);
  return bearing((b.lon - a.lon) * 111320 * cos, (b.lat - a.lat) * 110540);
}
