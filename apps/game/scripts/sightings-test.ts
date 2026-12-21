/**
 * The cursed seen (21 December 2026, after Stage V2): vampires and weres known for what they are only
 * where they were seen (else as good as a disguise); a vampire seen fighting, or named by the wanderer;
 * the watch setting on the outed and the folk running; the wanderer's monstrous face a disguise, known
 * only by one who has met them; seen at the blood; the hunters searching out a town's hidden one; the
 * talk of the town and the towns about; the watch's bounty on the notice board, paid for one destroyed;
 * a were seen changing; the cure letting the tale go; and saving.
 * npx tsx apps/game/scripts/sightings-test.ts (exits non-zero on a failure).
 */
import '../src/actors/cast';
import { hashString } from '@worldforge/core/gen/rng';
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';
import { Magic } from '../src/actors/components';
import { checkTemplates, TEMPLATE_BY_ID } from '../src/game/quests/templates';
import { preyHere } from '../src/game/events/slayers';
import { HIDDEN_ONE } from '../src/rules/vampirism';
import { healthOf } from '../src/world/folk-fight';
import type { Animal } from '../src/world/fauna';
import type { PlaySession } from '../src/game/session';
import type { Resident } from '../src/world/population';
import type { RoleRef } from '../src/game/quests/model';
import { FX, FY, finish, flatSession, ok, person } from './harness';

const [X, Y] = [FX + 20, FY];
let vid = 0;
while (hashString(`vampire|Vlad${vid}`) % HIDDEN_ONE !== 0) vid++;
const V = `Vlad${vid}`;
const byId = (s: PlaySession, id: string) => [...s.people.everyone()].find((r) => r.p.id === id) as Resident;
const dice = (s: PlaySession, v: number) => ((s.game.dice as unknown as { random: () => number }).random = () => v);
const here = (s: PlaySession, id: string, x: number, y: number) => {
  const r = byId(s, id);
  s.people.place(r, { x, y, z: null });
  r.path = null;
  r.plight = undefined;
  r.fight = null;
  r.where = 'work';
};
let town = { id: 'c1', name: 'Onson' };
async function play(): Promise<PlaySession> {
  const s = await flatSession({
    at: [X, Y],
    people: [person(V, 'chandler', [X + 5, Y]), person('Bram', 'farmer', [X + 6, Y + 2]), person('Ida', 'weaver', [X - 6, Y]), person('Rolf', 'town guard', [X + 2, Y + 4]), person('Hob', 'vampire hunter', [X - 3, Y + 3])],
  });
  s.magic.ensure();
  s.game.ambient = { light: 1, range: 30 };
  (s.justice as unknown as { settlement: () => unknown }).settlement = () => town;
  s.game.refresh();
  return s;
}
const turned = (s: PlaySession) => {
  dice(s, 0.01);
  s.magic.vamp.onWounded({ beast: { id: 'k1', s: SPECIES_BY_ID.get('katakan')! } as unknown as Animal }, null);
  s.game.time = s.magic.vamp.me!.holdAt + 1;
  s.magic.vamp.tick(s.game.time);
};
const sg = (s: PlaySession) => s.magic.sightings;

console.log('one of the folk, seen');
{
  const s = await play();
  const v = byId(s, V);
  ok(sg(s).kindOf(v) === 'vampire' && !sg(s).outed(V), 'a hidden vampire is not known for one: as good as a disguise');
  s.magic.tick(s.game.time, 60);
  ok(!sg(s).outed(V), 'going about its day, unseen for what it is');
  // Seen in a fight, baring fangs.
  here(s, V, X + 3, Y);
  here(s, 'Bram', X + 4, Y + 1);
  here(s, 'Rolf', X + 5, Y + 2);
  s.strife.start(v, 'kill', 'Ida', s.game.time);
  s.magic.tick(s.game.time, 60);
  ok(sg(s).outed(V, 'vampire'), 'seen fighting with its fangs: outed');
  ok(byId(s, 'Rolf').fight?.foe === V && byId(s, 'Rolf').fight?.intent === 'kill', 'the watch set on it');
  ok(byId(s, 'Bram').plight === 'fleeing', 'the folk run, crying for the watch');
  // Destroyed: no murder, and the tale ends.
  v.harmedBy = 'player';
  healthOf(v, s.game.time).die('a test');
  s.justice.personDied(v, null);
  ok(sg(s).haunted('vampire').length === 0 && sg(s).rumours().some((x) => /destroyed/.test(x)), 'destroyed: the town says so');
  ok(!s.people.opinions.causes('Rolf', s.game.time).some((c) => /murder/.test(c.why)), 'no murder, to kill one known for a vampire');
}

console.log('named by the wanderer, and the hunters');
{
  const s = await play();
  const v = byId(s, V);
  // Shown by True Seeing: the wanderer may cry it out.
  (s.magic.vamp.folk as unknown as { shown: Set<string> }).shown.add(V);
  ok(s.magic.vamp.folk.known(v), 'True Seeing shows it to the wanderer');
  sg(s).out(v, 'vampire', 'is named by you before all');
  ok(sg(s).outed(V), 'cried out: outed');
  // The hunters search out a hidden one.
  const s2 = await play();
  const v2 = byId(s2, V);
  here(s2, V, X + 4, Y);
  here(s2, 'Hob', X + 2, Y);
  dice(s2, 0.01);
  s2.game.time += 4000;
  sg(s2).hunt('ev1', [byId(s2, 'Hob')], 'vampire');
  s2.game.time += 4000;
  sg(s2).hunt('ev1', [byId(s2, 'Hob')], 'vampire');
  ok(sg(s2).outed(V) && byId(s2, 'Hob').fight?.foe === V, 'the hunters search it out, and set on it');
  void v2;
  ok(preyHere(s2.events, 'town').includes('vampire'), 'a town with a vampire seen draws the Order of the Stake');
}

console.log('the wanderer, seen');
{
  const s = await play();
  turned(s);
  // Monstrous: a stranger sees only a monster.
  const me = s.magic.vamp.me!;
  me.thirst = 6;
  here(s, 'Bram', X + 3, Y);
  s.game.time += 60;
  s.magic.vamp.tick(s.game.time);
  ok(!sg(s).outed('wanderer') && sg(s).haunted('vampire').some((x) => x.who === ''), 'starved, the face a monster\'s: a stranger sees a vampire, not who');
  ok(!!s.outfits.glamour && /vampire of Onson/.test(s.outfits.glamour.name), 'deeds done so are the vampire of the town\'s');
  // One who has met them knows the face.
  s.outfits.glamour = null;
  s.people.opinions.meet('Ida', 'Ida Holt', s.game.time);
  here(s, 'Ida', X + 2, Y);
  me.known = [];
  s.game.time += 60;
  s.magic.vamp.tick(s.game.time);
  ok(sg(s).outed('wanderer', 'vampire'), 'one who has met the wanderer knows the face: outed');
  // Outed, the watch set on them even sated.
  me.thirst = 0;
  here(s, 'Rolf', X + 3, Y + 1);
  s.game.time += 60;
  s.magic.tick(s.game.time, 60);
  ok(byId(s, 'Rolf').fight?.foe === 'player' && byId(s, 'Rolf').fight?.intent === 'kill', 'outed, the watch come to kill on sight, sated or not');
  ok(sg(s).rumours().some((x) => /stranger who came lately/.test(x)), 'the town talks of it');
  // In another town, not known.
  town = { id: 'c2', name: 'Ferby' };
  ok(!sg(s).outed('wanderer') && sg(s).rumours().some((x) => /In Onson, they say/.test(x)), 'in another town: not known, but the tale comes');
  town = { id: 'c1', name: 'Onson' };
  // Saving.
  const saved = s.magic.export();
  sg(s).list = [];
  s.magic.import(saved);
  ok(sg(s).outed('wanderer'), 'saved and loaded');
  // Cured: the tale let go.
  s.magic.vamp.cure('A test');
  ok(!sg(s).outed('wanderer'), 'cured: the towns let the tale go');
  // Seen at the blood, sated: outed.
  const s2 = await play();
  turned(s2);
  const bram = byId(s2, 'Bram');
  here(s2, 'Bram', X + 1, Y);
  here(s2, 'Ida', X + 3, Y);
  bram.plight = 'bound';
  s2.justice.mercy(bram, 'sip');
  ok(sg(s2).outed('wanderer', 'vampire'), 'seen at the blood, sated: outed');
  // Asking the unwilling.
  const s3 = await play();
  turned(s3);
  here(s3, 'Ida', X + 1, Y);
  s3.magic.vamp.ask(byId(s3, 'Ida'));
  ok(sg(s3).outed('wanderer'), 'one refused tells all who will listen');
}

console.log('the watch\'s bounty');
{
  const s = await play();
  const T = TEMPLATE_BY_ID.get('watch_vampire')!;
  ok(checkTemplates().length === 0, `the templates pass their check${checkTemplates().length ? `: ${checkTemplates().join('; ')}` : ''}`);
  const [lon, lat] = s.travel.party();
  const giver: RoleRef = { kind: 'place', id: 'barracks', placeId: 'barracks', name: 'the barracks', siteId: 'c1', siteName: 'Onson', lon, lat };
  ok(!s.quests.make(T, giver, null, 1, { lon, lat }), 'no bounty while no vampire has been seen');
  sg(s).seen('vampire', V, true, byId(s, V).p.name);
  const q = s.quests.make(T, giver, null, 1, { lon, lat });
  ok(!!q && /dead that walk/.test(q.text) && q.text.includes(byId(s, V).p.name), `seen: the watch post a bounty ("${q?.text}")`);
  s.quests.take(q!);
  const v = byId(s, V);
  here(s, V, X + 1, Y);
  v.harmedBy = 'player';
  healthOf(v, s.game.time).die('a test');
  s.justice.personDied(v, null);
  ok(s.quests.current(q!)?.beat === 'claim' || q!.beat === 'claim', 'destroyed: the bounty is earned');
  // The were.
  const W = TEMPLATE_BY_ID.get('watch_were')!;
  sg(s).seen('were', '', false);
  ok(!!s.quests.make(W, giver, null, 2, { lon, lat }), 'a were seen: a bounty on it too');
  ok(preyHere(s.events, 'town').includes('were'), 'and the Silver Hounds come to the town');
}

console.log('a were, seen');
{
  const s = await play();
  const m = s.player!.need(Magic);
  void m;
  const folk = s.magic.lycan.folk as unknown as { bitten: Map<string, string> };
  folk.bitten.set('Bram', 'wolf');
  let t = s.game.time;
  for (let i = 0; i < 24 * 60 && !s.magic.lycan.folk.moonNight(t); i++) t += 1800;
  s.game.time = t;
  here(s, 'Bram', X + 3, Y);
  here(s, 'Ida', X + 4, Y + 1);
  s.magic.lycan.folk.tick(s.game.time);
  ok(sg(s).outed('Bram', 'were'), 'seen changing under the moon: outed for a were');
}
finish('the cursed seen');
