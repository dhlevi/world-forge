/**
 * A labyrinth's keepers (from play, 9 December 2026; docs/design/dungeons.md, D3; worker/people.ts,
 * core people/residents.ts and people/routine.ts), on the default world: the three townsfolk of its
 * gatehouse, a watch each, so that one is at the keeper's hall below by day, by evening and by night;
 * and a townsman the game has made keeper (in the place of one dead) placed at the hall for his watch.
 * npx tsx apps/game/scripts/labyrinth-test.ts (exits non-zero on a failure).
 */
import { CHUNK, LocalWorld } from '@worldforge/core/local/chunk';
import { generateWorld } from '@worldforge/core/gen/world';
import { peopleIn } from '../src/worker/people';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

const w = generateWorld({ seed: 'forge', landFraction: 0.3, plates: 14, erosion: 0.5, settled: 0.6, drift: 0.3, races: true, resolution: 512 } as never, () => {});
// The labyrinth's keepers (from play, 9 December 2026): three townsfolk of its gatehouse, a watch each,
// at the keeper's hall below; and one made keeper by the game, placed so.
{
  const s = w.settlements.filter((x) => x.labyrinth).sort((a, b) => a.population - b.population)[0];
  const lastLW = s ? new LocalWorld(w, s) : null;
  if (s && lastLW) {
    const [tx, ty] = lastLW.tileAt(s.lon, s.lat);
    let hall: { x: number; y: number; z: number } | null = null;
    for (let dy = -6; dy <= 6 && !hall; dy++) for (let dx = -6; dx <= 6 && !hall; dx++) for (const p of lastLW.placesBelow(tx + dx * CHUNK, ty + dy * CHUNK)) {
      const L = p.id.endsWith('/labyrinth') ? p.levels[0] : undefined, r = L?.rooms?.find((q) => q.name === "The keeper's hall");
      if (L && r) hall = { x: r.x + 3, y: r.y + 2, z: L.z };
    }
    const watchAt = (hour: number, appointed?: Record<string, { site: string; slot: number }>) => peopleIn(w, lastLW!, hall!.x, hall!.y, 96, 5 * 86400 + hour * 3600, 6, 18, null, appointed);
    const keepers = hall ? watchAt(10).filter((p) => p.keeperOf) : [];
    ok(keepers.length === 3 && new Set(keepers.map((p) => p.keeperOf!.slot)).size === 3, `three keepers of the gate, a watch each (${keepers.map((p) => `${p.name}, ${p.template}`).join('; ')})`);
    const onWatch = (hour: number, ap?: Record<string, { site: string; slot: number }>) => watchAt(hour, ap).filter((p) => p.keeperOf && p.at && p.at.z === hall!.z && Math.abs(p.at.x - hall!.x) < 8 && Math.abs(p.at.y - hall!.y) < 6);
    const hours = [3, 10, 18];
    ok(hall !== null && hours.every((h) => onWatch(h).length >= 1), `one of them at the keeper's hall by day, by evening and by night (${hours.map((h) => onWatch(h).map((p) => p.given).join('+')).join(', ')})`);
    const other = watchAt(10).find((p) => !p.keeperOf && p.homeId.startsWith(`${s.id}/`) && p.age >= 18 && p.template === 'craft');
    if (other) {
      const ap = { [other.id]: { site: s.id, slot: 0 } };
      const made = watchAt(10, ap).find((p) => p.id === other.id);
      ok(!!made?.keeperOf && made.trade === 'keeper of the labyrinth' && made.plan.some((st) => st.place === 'work' && st.at?.z === hall!.z), `a townsman made keeper keeps the watch at the hall (${made?.name})`);
    }
  }
}

console.log(failures ? `\n${failures} failed` : '\nall labyrinth tests passed');
process.exit(failures ? 1 : 0);
