/**
 * Places that are what they say (backlog N46; core keys/hazards.ts, local/grove-stream.ts; game/below/ground-hazards.ts,
 * game/below/hidden.ts): each hazard a key tells of laid on the ground and doing what it says; what is hidden left untold till it is
 * found; and a grove's stream that rises somewhere and goes somewhere.
 * npx tsx apps/game/scripts/underfoot-test.ts (exits non-zero on a failure).
 */
import { HAZARDS, hazardOf } from '@worldforge/core/keys/hazards';
import { CREATURES, TRAPS } from '@worldforge/core/keys/flavour';
import { G, O, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { streamBeyond, STREAM_REACH } from '@worldforge/core/local/grove-stream';
import { placeHazards, type UnderLand, type UnderPlan } from '@worldforge/core/local/under';
import { folkOf } from '../src/game/below/dwellers';
import { creatureOf } from '../src/worker/denizens';
import { Health } from '../src/actors/health';
import { Magic } from '../src/actors/components/magic';
import { Traits } from '../src/actors/components/traits';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { exportParts } from '../src/game/session-parts';
import { finish, flatSession, FX, FY, logText, ok } from './harness';

const X = FX + 40, Y = FY;

{
  const texts = Object.values(TRAPS).flat();
  ok(HAZARDS.every((h) => texts.some((t) => hazardOf(t) === h)), 'every hazard that can be laid is told of by some key');
  // Told of as lying in the open, yet nothing to lay for it.
  ok(['cave', 'grove', 'deep', 'pass'].every((k) => TRAPS[k as 'cave'].some((t) => hazardOf(t)) && TRAPS[k as 'cave'].some((t) => !hazardOf(t))), 'caves, groves, the deep and the passes have both what is seen and what is hidden');
}

{
  const none = Object.values(CREATURES).flat().filter((t) => !creatureOf(t) && !folkOf(t));
  ok(!none.length, `every creature or person a key tells of is one the game puts there${none.length ? `: not "${none[0]}"` : ''}`);
}

/** A plan of one room, twelve tiles square, with one note. */
const plan = (text: string, w = 12): UnderPlan => ({ id: 'p', kind: 'cave', surface: [], roof: null, levels: [{ z: -2, x0: 0, y0: 0, w, h: w, ground: new Uint8Array(w * w).fill(G('cave_floor')), object: new Uint8Array(w * w), area: new Int16Array(w * w), areas: ['p'], rooms: [{ n: 1, x: 1, y: 1, w: w - 2, h: w - 2, name: 'Cave', notes: [{ label: 'Hazard', text }] }] }] });
{
  const texts = Object.values(TRAPS).flat().filter((t) => hazardOf(t));
  const bad = texts.filter((t) => {
    const p = plan(t);
    placeHazards(p);
    const h = hazardOf(t)!, n = [...p.levels[0].object].filter((o) => o === O(h.object)).length;
    return n !== h.n || p.levels[0].rooms![0].notes[0].text !== t;
  });
  ok(!bad.length, `each hazard told of is laid in its room (${texts.length} texts)${bad.length ? `: ${bad[0]}` : ''}`);
  const a = plan(texts[0]), b = plan(texts[0]);
  placeHazards(a);
  placeHazards(b);
  ok(a.levels[0].object.join() === b.levels[0].object.join(), 'and the same each time');
  const full = plan(texts[0]);
  full.levels[0].object.fill(O('rock_wall'));
  placeHazards(full);
  ok(full.levels[0].rooms![0].notes[0].text === '', 'where there is no room for one, it is not told of');
}

{
  const pts = [[0, 0], [10, 0], [20, 0]], inside = (x: number, y: number) => x >= 0 && x <= 20 && y >= -10 && y <= 10;
  const slope = (river?: number): UnderLand => ({ lowest: () => 0, heightAt: (x) => 100 - x * 0.2, toRiver: (x, _y, max) => (river !== undefined && river - x <= max ? Math.max(0, river - x) : null) });
  const joined = (es: { x: number; y: number }[]) => {
    const set = new Set(es.map((e) => `${e.x},${e.y}`)), left = new Set(set);
    let bodies = 0;
    while (left.size) {
      bodies++;
      const st = [[...left][0]];
      left.delete(st[0]);
      while (st.length) {
        const [x, y] = st.pop()!.split(',').map(Number);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (left.delete(`${x + dx},${y + dy}`)) st.push(`${x + dx},${y + dy}`);
      }
    }
    return bodies;
  };
  const ways = new Set<string>();
  let whole = true, near = true, high = true;
  for (let i = 0; i < 40; i++) {
    const es = streamBeyond(`g${i}`, pts, 1, inside, slope());
    const wet = es.filter((e) => e.ground === G('water_shallow') || e.ground === G('water_deep'));
    if (joined(wet) > 2) whole = false;
    if (es.some((e) => Math.abs(e.x) > STREAM_REACH + 40)) near = false;
    if (!es.some((e) => e.area === 'a spring' && e.x < 0)) high = false;
    ways.add(es.some((e) => e.area === 'a pond') ? 'pond' : es.some((e) => e.area?.startsWith('a cleft')) ? 'cleft' : 'none');
  }
  ok(whole, 'the stream runs unbroken from each side of the grove');
  ok(high, 'it rises at a spring up the land');
  ok(near, 'and does not run further than chunks look for it');
  ok(ways.has('pond') && ways.has('cleft') && !ways.has('none'), 'with no river near, it ends in a pond, or goes under the ground');
  const es = streamBeyond('g1', pts, 1, inside, slope(80));
  ok(!es.some((e) => e.area === 'a pond' || e.area?.startsWith('a cleft')) && es.some((e) => e.x >= 78 && e.ground === G('water_shallow')), 'with a river near, it runs into it');
}

const at = async (obj: string, extra: [number, number, string][] = []) => {
  const s = await flatSession({ at: [X, Y], ground: () => 'grass', objects: [[X + 1, Y, obj], ...extra] });
  return s;
};
const set = (s: Awaited<ReturnType<typeof at>>, trait: string, v: number) => ((s.player!.get(Traits)!.d.traits as Record<string, number>)[trait] = v);
const under = (s: Awaited<ReturnType<typeof at>>) => OBJECT_TILES[s.game.map.objectAt(X + 1, Y, s.game.z)]?.name ?? 'none';

{
  const s = await at('numb_brambles');
  set(s, 'constitution', 1);
  ok(!s.game.move(1, 0) && s.game.px === X && /Thorn-brambles/.test(logText(s)), 'the first step at brambles says what they are, and stops');
  ok(!s.game.move(1, 0, true) || s.game.px === X, 'a run stops short of them');
  let numbed = false;
  for (let i = 0; i < 40 && !numbed; i++) {
    const t = s.game.time;
    s.footholds.stepped(X + 1, Y, null);
    numbed = /cannot move/.test(logText(s)) && s.game.time - t > 60;
  }
  ok(numbed, 'their sap numbs the limbs, for a minute or more');
  ok(!s.footholds.numb(), 'and with nobody near who means harm, it is waited out');
  ok(s.player!.get(Health)!.d.wounds.some((w) => w.kind === 'cut'), 'the thorns scratch');
}
{
  const s = await at('web');
  s.game.move(1, 0);
  s.game.move(1, 0);
  ok(s.game.px === X + 1, 'a second step goes in');
  s.footholds.held = { by: 'web', until: 0, tries: 0 };
  const save = exportParts(s);
  ok(save.places?.held?.by === 'web', 'being held is kept in the save');
  let n = 0;
  const x0 = s.game.px;
  while (s.footholds.holding() && n++ < 40) s.game.move(1, 0);
  ok(n > 0 && n < 40 && s.game.px === x0 && under(s) === 'none', `webs hold, and are torn free of in the end (${n} tries)`);
  ok(s.game.move(1, 0) && s.game.px === x0 + 1, 'and then the way is clear');
}
{
  const s = await at('snare_vines');
  s.player!.get(Inventory)!.d.items.push(makeItem('dagger'));
  const act = s.footholds.actions(X + 1, Y)[0];
  ok(act?.id === 'cut_hazard' && !act.why, 'vines beside can be cut with a blade');
  await s.footholds.act('cut_hazard', X + 1, Y);
  ok(under(s) === 'none', 'and are gone');
}
{
  const s = await at('sleep_blossoms');
  set(s, 'constitution', 1);
  const t = s.game.time;
  let slept = 0;
  for (let i = 0; i < 5 && !slept; i++) {
    s.footholds.stepped(X + 1, Y, null);
    slept = s.game.time - t;
  }
  ok(slept >= 600 && /You wake/.test(logText(s)), `the pollen puts one to sleep (${Math.round(slept / 60)} min)`);
}
{
  const s = await at('blind_fungus');
  s.game.map.setObjectAt(X + 1, Y, null, O('blind_fungus'));
  let blind = false;
  for (let i = 0; i < 20 && !blind; i++) {
    s.game.map.setObjectAt(X + 1, Y, null, O('blind_fungus'));
    s.footholds.stepped(X + 1, Y, null);
    blind = !!s.player!.get(Magic)?.has('blinded', s.game.time);
  }
  ok(blind && under(s) === 'none', 'a puffball bursts and blinds, and is spent');
}
{
  const s = await at('ward_stone');
  s.player!.get(Inventory)!.d.items.push(makeItem('sword'));
  const t = s.game.time;
  s.footholds.stepped(X, Y, null);
  ok(s.game.time > t && /iron drags/.test(logText(s)), 'iron weighs heavy near a ward stone');
}
{
  const s = await at('still_pool');
  const t = s.game.time;
  s.body.drinkHere();
  ok(s.game.time - t >= 600 && /come to yourself/.test(logText(s)), `whoever drinks of the still pool loses the hours (${Math.round((s.game.time - t) / 3600)})`);
}
{
  const s = await at('dancing_ring');
  set(s, 'willpower', 1);
  let danced = 0;
  for (let i = 0; i < 5 && danced < 600; i++) {
    const t = s.game.time;
    s.footholds.stepped(X + 1, Y, null);
    danced = s.game.time - t;
  }
  ok(danced >= 600 && danced <= 86400, `the ring has one dance (${Math.round(danced / 60)} min)`);
}
for (const o of ['russet_mold', 'dream_spores', 'quagmire', 'loose_scree', 'slick_stones', 'sleep_vent', 'sharp_crystals', 'stale_air', 'hot_stone', 'humming_stone']) {
  const s = await at(o);
  const said = logText(s).length;
  s.footholds.stepped(o === 'humming_stone' ? X : X + 1, Y, null);
  ok(logText(s).length > said && !s.state.dead, `${o.replace('_', ' ')} does something, and is said`);
}
finish('underfoot');
