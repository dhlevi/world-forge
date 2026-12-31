/** A town, Onson, some hundred km south of two others, with those in it who may know a thing (for what is to end the world: cataclysm-test.ts, masters-test.ts). */
import type { PlaySession } from '../src/game/session';
import type { MarketNode } from '../src/worker/protocol';
import { flatSession, FX, FY, person, townAt } from './harness';

const NG = 40;
export const coldTown = async (save?: unknown): Promise<PlaySession> => {
  const s = await flatSession({ at: [FX, FY], around: 4, sites: [townAt(FX, FY)], people: [person('Ewan', 'hunter', [FX + 2, FY]), person('Oda', 'priest', [FX - 2, FY]), person('Una', 'blacksmith', [FX, FY + 3]), person('Bel', 'reeve', [FX, FY - 3]), person('Old', 'spinner', [FX + 3, FY + 3], { age: 71 }), person('Dig', 'gravedigger', [FX - 3, FY + 3]), person('Net', 'net-mender', [FX - 3, FY - 3])], ...(save ? { save: save as never, settle: null } : {}), world: {
    game: async () => [{ id: 'wolf', density: 1 }],
    requestArea: async (box: { west: number; east: number; south: number; north: number }) => {
      const lon = (box.west + box.east) / 2, lat = (box.south + box.north) / 2;
      return { roads: [], places: [{ id: 'v1', name: 'Nether Wick', tier: 'village', lon: lon + 0.04, lat }, { id: 'c9', name: 'Ashby', tier: 'town', lon: lon + 0.15, lat, city: true }, { id: 'l1', name: 'the Tower of Sleep', tier: 'lair', kind: 'tower', lon, lat: lat + 0.06 }] };
    },
  } as never });
  const [lon, lat] = s.travel.party(), node = (id: string, name: string, x: number, y: number, nb: number) => ({ id, name, tier: 'town', pop: 8000, lon: x, lat: y, realm: 0, cond: 60, f: new Array(NG).fill(1), food: 1, nb: [[nb, 40, 0, 0]] });
  s.markets.setMarkets([node('c1', 'Onson', lon, lat, 1), node('n1', 'Farhold', lon, lat + 1, 2), node('n2', 'Hithe', lon + 0.4, lat + 1, 1), node('z', 'Southing', lon, lat - 30, 0)] as unknown as MarketNode[]);
  s.events.nextAt = 1e15;
  await s.quests.prepareHere();
  await s.quests.prepare('c1', lon, lat);
  // (Those of the test stay, whoever else goes.)
  const fled = s.cataclysm.fled.bind(s.cataclysm);
  s.cataclysm.fled = (id) => (!['Ewan', 'Oda', 'Una', 'Bel', 'Old', 'Dig', 'Net'].includes(id) || !!s.cataclysm.fallen('c1')) && fled(id);
  return s;
};
