/**
 * Gossip and nonsense on the notice boards (from play, 30 November 2026; backlog B4): besides the
 * work posted, the town's own notes pinned up, in its language, read as the work is (game/town/writing.ts;
 * screens/notices.ts). Two to four a week on each board, the same through the week:
 *
 * - **The town's own:** banns of marriage, a pet lost, things for sale, a debt called out in
 *   public, a warning about a dog, lessons offered, a complaint about the washing; with the names
 *   of the people about (their given names), or none.
 * - **Word of the places about** (game/town/talking.ts, `placeNews`): who has moved into a ruin, that
 *   one was cleared out, that a curse is lifted.
 * - **The watch:** where the wanderer is wanted, a notice of it (not by name: by the crime, and
 *   "a stranger").
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { cityRecord } from '../below/endless';
import { seaNews } from '../water/sea-news';
import { moneyWords } from '../quests/words';
import { LAB_FEE, LAB_PURSE } from '../below/labyrinth';
import { CRIME_WORDS } from '../../world/law';
import type { SiteInfo } from '../../worker/protocol';
import type { PlaySession } from '../session';
import { an, pickOf, ordinalEnd } from '../../util';

/** A note pinned up: its title and its words, and who put it up. */
export interface Gossip {
  id: string;
  title: string;
  text: string;
  by: string;
  /** The people named in it, written as names and not translated (game/town/writing.ts). */
  names: string[];
}

export const ANIMALS: string[] = [
  'grey cat',
  'black dog with a white ear',
  'speckled hen',
  'nanny goat',
  'ginger tom',
  'tame jackdaw',
  'three-legged hound',
  'piebald mule',
  'bald rooster',
  'ferret with a crooked tail',
  'spotted piglet',
  'one-eyed gander',
  'calico mouser',
  'bad-tempered donkey',
  'crow with a clipped wing',
  'white rabbit',
];

export const PETS: string[] = [
  'Smudge',
  'Pepper',
  'Old Meg',
  'Bramble',
  'Sooty',
  'Duchess',
  'Turnip',
  'Cinder',
  'Barnaby',
  'Thistle',
  'Griselda',
  'Pip',
  'Marmalade',
  'Scraps',
  'Bishop',
  'Nettle',
];

export const TRAITS: string[] = [
  'who bites',
  'who will come for a whistle',
  'who is very fat',
  'who answers to nothing at all',
  'with a bell on its collar',
  'who steals lard from the larder',
  'who limps on the left side',
  'who growls at priests',
  'who sleeps on the warm oven',
  'who follows anyone carrying sausages',
  'with a notch in its ear',
  'who stares at blank walls',
];

export const FOR_SALE: string[] = [
  'a cart, one wheel short of a pair',
  'a goat of good temper',
  'a feather bed, hardly slept in',
  'a fine sword, only a little rusted',
  'a fiddle with three strings',
  'a cradle, never used',
  'six barrels of salt herring, a bit strong',
  'a brass kettle with a patch of lead',
  'a set of tallow molds, mostly clean',
  'a winter cloak, moth-holed at the hem',
  'forty bundles of dry willow kindling',
  'a stout oak chest, lock missing',
  'two sacks of turnips, slightly frost-bitten',
  'a hunting horn that blows flat',
  'a wagon-load of river gravel, delivered',
  'a silver spoon, bent by a child',
];

export const NONSENSE: ((a: string, b: string) => [string, string])[] = [
  (a, b) => ['To whoever took my washing', `Whoever took the washing from my line: I know it was you, ${b}. Bring it back and no more will be said. ${a}.`],
  (a) => ['Beware of the dog', `The dog at ${a}'s gate bites, and is not sorry. You have been warned.`],
  (a, b) => ['A debt', `${b} owes ${a} two silver coins since the last spring. Let everyone know it.`],
  () => ['Letters taught', 'Letters taught, and sums, at the temple after the dawn prayers. Cheap.'],
  (a) => ['Prayers for the sick', `Prayers for ${a}'s mother, who is fairing poorly. The priest asks it of all good folk.`],
  () => ['The well', 'The well by the square is not to be used for washing feet.'],
  (a, b) => ['A wager', `${a} wagers ${b} cannot carry a barrel round the square. Come and see on the next market day.`],
  () => ['Lost', 'Lost: one good shoe, the left. No questions asked.'],
  (a, b) => ['The fence by the orchard', `${b}'s pigs have once again rooted up the fence by the orchard. Next time they go into the stewpot. - ${a}`],
  (a) => ['Strange lights by the marsh', `Four nights running there have been pale lights bobbing over the reeds past the mill. ${a} says it is only marsh-gas; ${a}'s wife has not slept since Tuesday.`],
  (a, b) => ['Who spread the story', `Word going round the alehouse that ${a} ran from a badger is a lie invented by ${b}, who has never struck a blow in anger.`],
  () => ['Night soil', 'Dump no night soil above the tanner\'s ditch. Those who do will be named from the pulpit on Sunday.'],
  (a, b) => ['Borrowed shears', `${b} took my sheep-shears before the fair and has not been seen since. If anyone sees ${b} shearing someone else's wool, shout thief. - ${a}`],
  (a) => ['The baker\'s boy', `The baker's boy is no longer apprenticed to ${a}. Do not give him bread on credit in ${a}'s name.`],
  (a, b) => ['A quiet warning', `${b} has been asking questions about the road through the old timber-cut. ${a} advises minding your own business unless you want company from the watch.`],
  () => ['Found', 'Found near the smithy: a heavy iron key on a leather thong. Claim it with a true description of the tooth.'],
  (a, b) => ['On the marriage bed', `Those who heard shouting from ${a}'s house last night should know ${b} started it over a pot of cold porridge.`],
  (a) => ['The old well at dusk', `Keep the children away from the dry well behind ${a}'s yard. Something has been knocking from below since the rain.`],
  (a, b) => ['A matter of honor', `${a} calls ${b} a short-measure cheat in front of the market cross. ${b} can answer with witnesses or stay out of the square.`],
  () => ['Curfew notice', 'No loitering near the north gate after the bell. The bailiff\'s men have orders to take names first and ask questions in the morning.'],
  (a, b) => ['The missing silver', `A silver thimble went missing the day ${b} came to mend the thatch. ${a} asks nothing more than its return under the door.`],
  (a) => ['Rumor of the road', `Travellers coming in from the pass say a tax collector was robbed of his horse and boots, and walked all the way in his hose. ${a} swears it's true.`],
  (a, b) => ['Do not buy from him', `${b} is selling "cured" ham that was never salted properly. ${a} buried two joints behind the shed and lost a good hound.`],
  () => ['Market weights', 'The reeve checked three stalls on Saturday and found two using lead-weighted stones. Watch the scales.'],
  (a, b) => ['Concerning the hedge-witch', `${a} denies paying ${b} for a love-charm, and any coin found in ${b}'s purse was surely earned by honest spinning.`],
  (a) => ['The bell-ringer', `Whoever has been ringing the chapel bell at two in the morning for a lark: the sexton has a heavy ash stick and a sore knee. ${a}.`],
  (a, b) => ['A friendly word', `${b} has had too much to drink at the Three Crowns again and owes ${a} four copper bits from last week's dice.`],
  () => ['Stray livestock', 'A grey sheep with a red mark on its flank has been grazing the churchyard grass. Owner may claim before Friday.'],
  (a, b) => ['The miller\'s flour', `${a} says the flour from the upper mill tastes of tallow; ${b} says ${a} is blind and cannot tell wheat from chaff.`],
  (a) => ['Warning to carters', `The bridge over the black brook has a rotten stringer on the east side. ${a} nearly lost a mare there at dawn.`],
  (a, b) => ['A public apology', `${a} wishes it known that calling ${b}'s wife a witch was spoken in haste after too much cider. Peace between our houses.`],
  () => ['Wanted', 'Wanted: someone who can read plain script without moving their lips, to copy three pages of a ledger. Two coppers.'],
  (a, b) => ['The watchman\'s sleep', `If the night watch was snoring behind the wool-shed while ${b}'s cellar was emptied, ${a} thinks the town is paying for nothing.`],
  (a) => ['Strange tracks', `Large, cloven tracks-too wide for any stag-were found in the mud by ${a}'s cistern this morning. Nobody went down to look.`],
  (a, b) => ['Keep your distance', `${b} has taken a fever of the lungs and refuses to stay indoors. ${a} warns the neighbors to keep their gates latched.`],
  () => ['Notice on the wall', 'Whosoever nailed a dead rat to the guildhall door last night will scrub the steps clean before noon or answer to the sergeant.'],
  (a, b) => ['The lost ring', `${a} lost a brass signet near the horse-trough. If ${b} found it and is waiting for a reward, there is a pint of small beer in it.`],
  (a) => ['On the stranger at the inn', `The pale man in the grey coat who arrived on Tuesday has paid in foreign coin and never sleeps when the moon is up. ${a} watched him from the loft.`],
  (a, b) => ['A small matter', `${b} promised to mend ${a}'s saddle by Michaelmas. It is now past Michaelmas and the leather is still in pieces.`],
  () => ['Public nuisance', 'Pig-keeping inside the inner wall is forbidden after the first of the month. The alderman means it this time.'],
  (a, b) => ['Who was seen', `${a} saw ${b} slipping out of the woods at first light with a sack that squirmed. Best not ask what was inside.`],
  (a) => ['The well-bucket', `Someone cut the rope on the common well again. ${a} has tied a short hempen cord to the beam. Bring your own pail if you want water.`],
  (a, b) => ['A word of thanks', `${a} thanks ${b} for pulling the cart out of the mire by the ford, even if ${b} did curse like a sailor the whole time.`],
  () => ['For rent', 'One small room above the cooper\'s shop, dry roof, smoky chimney. Suit a single man who keeps quiet hours.'],
];

/** The notes pinned up on a town's boards this week. */
export function gossipFor(s: PlaySession, site: SiteInfo): Gossip[] {
  const g = s.game, week = Math.floor(g.time / (7 * 86400));
  const rnd = mulberry32(hashString(`${s.o.settings.seed}#gossip#${site.id}#${week}`));
  const folk = [...s.people.all()].filter((r) => r.p.template !== 'bandit' && r.p.age >= 16).map((r) => r.p.given);
  const names = folk.length >= 2 ? folk : ['Ada', 'Tam', 'Wyn', 'Garth'];
  const two = () => {
    const a = pickOf(rnd, names);
    let b = pickOf(rnd, names);
    for (let i = 0; i < 4 && b === a; i++) b = pickOf(rnd, names);
    return [a, b];
  };
  const out: Gossip[] = [];
  const add = (title: string, text: string, by: string) => out.push({ id: `gossip:${site.id}:${week}:${out.length}`, title, text, by, names: names.filter((x) => text.includes(x) || title.includes(x)) });
  const n = 2 + Math.floor(rnd() * 3);
  for (let i = 0; i < n; i++) {
    const [a, b] = two();
    switch (Math.floor(rnd() * 4)) {
      case 0:
        add('Banns', `${a} and ${b} are to be wed at the temple, three days hence. Let any who know cause why they should not be bound, speak now.`, 'the temple');
        break;
      case 1:
        add('Lost', `Lost: ${an(pickOf(rnd, ANIMALS))} called ${pickOf(rnd, PETS)}, ${pickOf(rnd, TRAITS)}. A reward to whoever brings it home to ${a}.`, a);
        break;
      case 2:
        add('For sale', `For sale: ${pickOf(rnd, FOR_SALE)}. Ask for ${a}.`, a);
        break;
      default: {
        const [title, text] = pickOf(rnd, NONSENSE)(a, b);
        add(title, text, a);
      }
    }
  }
  // Word of the places about, as a warning or good news.
  for (const t of s.talking.placeNews().slice(0, 1)) {
    const said = t.replace(/^They say /, '').replace(/, they say\./, '.').replace(/ I would not go near it\.| Somebody saw to it\.| It will not stay empty long, mark me\.| The birds have come back, folk say\./, '');
    add(/moved into/.test(t) ? 'Beware' : 'Good news', `${said.charAt(0).toUpperCase()}${said.slice(1)}`, 'a well-wisher');
  }
  // A great foe at work about, or master here (game/story/menaces.ts).
  for (const [title, text, by] of [...s.cataclysm.board(site), ...s.menaces.board(site)]) add(title, text, by);
  // Word of the wars about, and what they have done here (game/war/campaigns.ts).
  for (const line of s.campaigns.account(site.id).slice(0, 1)) add('To the people of this town', line, 'the council');
  for (const line of s.campaigns.news(site.lon, site.lat).slice(0, 1)) add('Word of the war', line, 'the crier');
  // One gone after the board's own work, and not come back (game/story/rivals.ts).
  for (const line of s.rivals.news(site.lon, site.lat).filter((t) => /should have been back/.test(t)).slice(0, 1)) add('Not come back', line, 'a friend');
  // Word from the ships, in a port (game/water/sea-news.ts; water.md, W5).
  for (const line of seaNews(s, site.id).slice(0, 2)) add('Word from the ships', line, 'the harbour master');
  // The pirates of these waters (game/water/rovers.ts).
  for (const line of s.rovers.news(site.id).slice(0, 1)) add('Take warning', line, 'the harbour master');
  // Word of the deep, near a way down (game/deep/deep-ties.ts).
  for (const [title, text, by] of s.ties.gossip(site.lon, site.lat, site.id).slice(0, 2)) add(title, text, by);
  // The plague (game/sickness/epidemics.ts): the dead, and those who would profit by it.
  const ti = s.epidemics.townIndex(site.id, site.lon, site.lat);
  if (s.epidemics.plagueIn(ti)) {
    add('The dead', 'The dead are to be brought out to the street at dusk, wrapped, for the carts. They will be buried outside the walls, in lime. Do not keep them in the house.', 'the council');
    add('A sure remedy', `Against the plague: a posy of rue and wormwood worn at the throat, and a draught of vinegar and treacle each morning. To be had of ${names[0] ?? 'the apothecary'} at a fair price.`, names[0] ?? 'the apothecary');
  }
  // A quarantine (game/sickness/epidemics.ts): the town's order, posted.
  if (s.epidemics.isShut(site.id)) add('By order of the council', `While the sickness lasts the gates are shut, and no one is to come in or go out by them. Keep to your houses. Mark a red cross on the door of any house where the sick lie, and send word to the watch of the dead.`, 'the council');
  // The realm's own notices (E4, H1: game/economy/realms.ts): a call to arms in a war, a murrain's order, a famine's price of bread.
  const r = s.markets.at(site.id)?.realm ?? -1, realm = r >= 0 ? s.realms.realm(r) : undefined;
  if (realm) {
    if (s.realms.atWar(r)) {
      const foe = s.realms.realm(s.realms.enemies(r)[0] ?? -1);
      add('A call to arms', `By order of ${realm.name}: we are at war${foe ? ` with ${foe.name}` : ''}. Able men are to present themselves at the keep. Deserters will be hanged.`, 'the council');
    }
    if (s.realms.murrainIn(r)) add('The murrain', 'No beasts are to be brought into the town from the country while the murrain lasts. Beasts that die are to be burned, not eaten.', 'the council');
    if (s.realms.harvest(r) < 0.65) add('The price of bread', 'The council has fixed the price of the loaf while the dearth lasts. Bakers who sell over it, or short-weight, will be fined.', 'the council');
  }
  // The labyrinth (D3: game/below/labyrinth.ts): the keeper's notice, most weeks.
  if (site.labyrinth && rnd() < 0.7) add(`${site.labyrinth.charAt(0).toUpperCase()}${site.labyrinth.slice(1)}`, `Any who would try ${site.labyrinth} may go in by the gatehouse for a fee of ${moneyWords(LAB_FEE)}. Whoever comes out again from its heart shall have the city's purse of ${moneyWords(LAB_PURSE)}, and their name in the keeper's book. The city answers for no one who goes in.`, 'the keeper of the labyrinth');
  // The arena (D4: game/below/arena.ts): the games to come, cried in the week before.
  if (site.arena) {
    const n = s.arenas.daysToGames(site.id);
    if (n <= 3) add(`The games at ${site.arena.name}`, `${n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `In ${n} days`}, from one o'clock: bouts of the gladiators at ${site.arena.name}${s.arenas.gamesOn(site.id, Math.floor(g.time / 86400) + n).grand ? ', the grand games, with a beast fight and a bout to the death' : ''}. Any who would fight may ask at the school.`, 'the master of the games');
  }
  // An endless dungeon near (D5: game/below/endless.ts): what the city tells of it, and the deepest the wanderer has gone.
  if (site.endless && rnd() < 0.5) {
    const mine = Math.max(0, ...s.endless.sites.filter((e) => e.name === site.endless).map((e) => s.endless.record(e.id).deepest));
    const best = Math.max(cityRecord(site.endless), mine);
    add(`${site.endless.charAt(0).toUpperCase()}${site.endless.slice(1)}`, `Of all who have gone down ${site.endless}, none has come back from deeper than the ${best}${ordinalEnd(best)} level${mine >= best && mine > cityRecord(site.endless) ? ', and that was the stranger now in the town' : ''}. It is never the same twice. The city answers for no one who goes down.`, 'a well-wisher');
  }
  // The dead of a great sickness past (H1): hands wanted.
  if (s.epidemics.lossIn(site.id) > 0.01) add('Hands wanted', `Hands wanted, at good wages, in the yards, the fields and the shops: so many were taken by the sickness. Ask for ${names[1] ?? names[0] ?? 'the master'}.`, names[1] ?? 'a master');
  // War news in a city of the deep (U6): whom its realm fights, raids or keeps friends with.
  for (const line of s.politics.news(site.id).slice(0, 2)) add(/war with/.test(line) ? 'The war' : /Raiders/.test(line) ? 'The raids' : /feud/.test(line) ? 'The feud' : 'Our friends', line, 'the wardens');
  // The watch's notice, where the wanderer is wanted.
  const town = s.justice.settlement();
  if (town && town.id === site.id && s.law.wanted(site.id)) {
    const crimes = [...new Set(s.law.unserved(site.id).map((c) => CRIME_WORDS[c.kind]))];
    add('Wanted', `Wanted for ${crimes.join(' and ')}: a stranger, lately seen about the town. A reward from the watch to any who bring word.`, 'the watch');
  }
  return out;
}

