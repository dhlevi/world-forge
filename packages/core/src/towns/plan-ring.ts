/** The corners of a polygon on a plan (none for anything else), in the plan's own metres. */
import type { Pt } from './geom';
import type { LocalFrame, PlanFeature } from './plan';

export const ringOf = (frame: LocalFrame, f: PlanFeature): Pt[] => (f.geometry.type === 'Polygon' ? f.geometry.coordinates[0].slice(0, -1).map((c) => frame.fromLL(c[0], c[1]) as Pt) : []);
