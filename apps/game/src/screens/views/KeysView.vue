<script setup lang="ts">
/** The keys, over the map. */
import type { KeysScreen } from '../play';

const props = defineProps<{ screen: KeysScreen }>();
/** What the game includes (game/content.ts), changed here in play. */
const content = props.screen.content;

const GROUPS: { name: string; keys: [string, string][] }[] = [
  {
    name: 'Getting about',
    keys: [
      ['Move', 'arrows, number pad, or h j k l y u b n'],
      ['Run', 'Shift + direction: a step at a time, faster for the nimble; stops when something new comes into sight, and any key stops it'],
      ['Wait', '. or 5'],
      ['Doors', 'walk into one to open it; o / c then a direction'],
      ['Stairs', '< and > on stairs or a ladder go up and down (and down a cave mouth, a dungeon\'s steps, a grate, or a well beside you)'],
      ['Climb', 'walk into a rock face twice to climb it, or right-click it to work your way up slowly and surely; walk into a fence or a hedge twice to go over it; right-click a tree or a wall to climb it (then step off to climb down), a house\'s wall below a window to climb in, or a window on an upper floor to climb out'],
      ['Travel map', 'T (and T or Z to come back)'],
    ],
  },
  {
    name: 'Looking',
    keys: [
      ['Look', 'x, then move the cursor; or point at a tile'],
      ['Look someone over', 'Shift+I: the nearest person in sight (or, while looking, the one under the cursor; Enter does the same); or click on them. Their portrait, and what you know of them'],
      ['Levels', '< and > elsewhere look up and down, a level (3 m) at a time: up to the tops of the trees about'],
      ['Zoom', '+ and -'],
      ['Roofs', 'Shift+R: shown unless you are inside, always, or never'],
      ['Town view', 'V, in a town or city; Shift+V uses the place you stand in (a tavern, an inn, a market, a shop, a temple) as from the town view'],
    ],
  },
  {
    name: 'Doing',
    keys: [
      ['Skill menu', 'right-click a tile, or ; then a direction (; or . for your own tile; ; while looking, at the cursor): what can be done there, walking beside it first. The key beside a choice (1 to 9, 0, then the letters), or the arrows and Enter, picks it; Tab shows what cannot be done now, and why; Esc closes. On a person: talk, look them over, pick their pocket (Sleight of hand), strike them, or deal with one at your mercy; on a beast, fight it; elsewhere fire, roasting, gathering, tracks, snares, fishing, felling, climbing and looking out, locks, traps, the rites for the dead'],
      ['Locks', 'walk into a locked door (its key, if you carry it, opens it); right-click a locked door or chest to pick the lock (lockpicks), force it (a crowbar helps) or unlock it'],
      ['Search', 'S: ten minutes looking about for traps, hidden doors and caches (Trapping); right-click a trap found to disarm it, or set it off from a step away with a pole or a stick'],
      ['A ship\'s deck', 'G in the voyage\'s window: up on deck, to walk about, talk and sleep while she sails; T goes back to the window'],
      ['Soldiers of your own', 'Shift+J: your company, its pay and food and who holds what; soldiers to be had, in a town; and, for a marshal, the army.'],
      ['A ship of your own', 'Shift+B: where your ships lie; and, by the shore, back aboard one at anchor. Bought from the shipwright at a port\'s docks. Aboard, the voyage\'s window plots her course: to a port, or to any place you click on the travel map; Enter weighs anchor; C is her crew and stores: who holds which post, their pay and humour, hands for hire at a port, and food for the days at sea. Sails met on the way can be hailed, run from or chased; a ship taken lies alongside, to be walked over, till you have done with her'],
      ['Your company', 'Shift+O: those who travel with you, how they are, their terms and what they are owed; tell them to wait or come, keep them on, pay them or part. Hire at an adventurers\' or warriors\' hall, an inn or a market (a healer, a scout or a hedge mage, some weeks; healers at temples too); ask friends and kin in talk (E), or one who owes you, or whose quest you have in hand. If you die with any of them by, they may carry you to a temple. Set on, those by you come to your aid. Orders, from the same window: F follow, H hold, A attack, D defend, B fall back, Q quiet, S stand down, to all or (1 to 8 first) to one; or right-click on a foe to set them on it. There too: how each feels and why, whether they share your food, and what you lend them'],
      ['Focus your senses', 'Z: hold still a moment and attend. The map darkens, and what you make out stands out: things on the ground, the living, tracks and blood (Tracking), sounds (Hearing) and smells on the wind (Smell). What you cannot see is somewhere in its faint circle; . goes on listening, X looks, a step, a blow or Z ends it. It does not find what is hidden: search for that (S)'],
      ['Talk', 'E: to the one beside you (then a direction, if there are more). In a talk, the key beside an option picks it; Tab shows the other ways (Persuasion, Intimidation, Deception, coin, and speaking in another tongue); Esc leaves'],
      ['Shoot or throw', 'R: loose an arrow, a bolt or a sling stone, or throw anything you carry, at a beast in sight (Tab: the next; Left and Right: what; Up and Down: the aim). Unaware game is far easier to hit'],
      ['Gather', 'M: stones on stony ground or in a stream bed, sticks under trees (Survival)'],
      ['Fight', 'Shift+F: strike a beast or person within reach (Y in it: yield to robbers or the watch), choosing the aim, the blow and the stance (with the chance of each); walking into a beast or person that is fighting you strikes with your standing choices, and walking into one who has yielded, fallen or been bound gives the choices of mercy (let go, rob, bind, tend, kill, hand to the watch). Your weapon is drawn first if none is in hand'],
      ['Draw or sheathe', 'Shift+D: draw your best weapon, or put away what is drawn. Set upon, you draw at once. In a town, a blade carried bare is a threat: folk think the worse of you, and the watch will tell you to put it away'],
      ['Ride', 'Shift+T: up on the mount beside you, or down from it; Shift+S in the saddle: a gallop, or back to a trot. Right-click it to feed it, rub it down, tie it or look it over. Ridden at a fence, it may jump it; ridden at a foe at a gallop, the blow is a charge. Horses, and what else the country breeds, are sold, hired, kept and seen to at a town\'s stables'],
      ['Sneak', 'Shift+S: move quietly and slowly (Sneak); animals see and hear you less'],
      ['Snare', 'P: set a snare wire here for small game, or lift one; walk onto it to take a catch'],
      ['Cut brush', 'A, then a direction: clear a bush or scrub with a machete, axe, hatchet, sword or knife (Survival)'],
      ['Light', 'F: light a lantern, torch or candle from your pack, or put it out'],
      ['Drink', 'Q at water or a well (fills waterskins too); elsewhere, from a carried waterskin'],
      ['Eat', 'Shift+E: the next carried food ready to eat (not raw, not rotten)'],
      ['Wash', 'W in or beside water, at a well or fountain, or in a bathtub: off with the dirt and the blood (cleaner with soap)'],
      ['Groom', 'Shift+G: cut or dress your hair, shave or trim your beard (a knife; soap and water for a shave)'],
      ['Sleep or rest', 'Shift+Z'],
      ['Camp', 'Shift+C: choose a site, fire, shelter, food, the night'],
      ['Magic', 'Shift+A: cast a spell you know or carry in a spell book, at yourself, one in sight or a place (click it on the map, or P and the arrows; C in the fight menu too); Spellcraft there to work out a new spell from the parts you know. In a beast\'s form, Shift+A changes back (no hands, speech or spells till then)'],
      ['Prayer', 'Shift+P: pray to keep your piety (more at a temple of your faith, more again at its holy places), choose a patron among its gods and saints, and call on them for help by what they answer: healing, courage, fair winds, a safe road and the like, each with its chance and cost in piety'],
      ['Try things out', 'F8, for testing: a warlord or the end of the world brought on at once, going to where it is, days passed. It changes the game it is used in for good'],
      ['Crafting', 'Shift+M: what can be made from what you carry and what lies beside you (a log where it fell, your cart), at a bench hired from a craftsman; right-click a log to work it, a sheep to shear it, open ground to cut nettles'],
      ['Read the sky', 'Shift+W: what weather is coming (Survival)'],
      ['Read', 'Shift+X: what is written near: a notice board within a few paces, a signpost\'s arms, or the sign over the nearest door (in the land\'s script, as well as you read it)'],
    ],
  },
  {
    name: 'Yourself and the game',
    keys: [
      ['Character', '@'],
      ['Journal', 'Shift+Q: the work you have taken up, and what is left to do'],
      ['Health', 'D: your wounds, blood and pain, and first aid (bandage, clean, stitch, splint, poultice)'],
      ['Pick up', ', (comma): the top thing on the ground under you, at once'],
      ['Inventory', 'I (G to pick up; eat and drink from it)'],
      ['Save', 'Ctrl+S (also saved every few minutes and on leaving)'],
      ['These keys', '?'],
    ],
  },
  {
    name: 'On the travel map',
    keys: [
      ['Travel or stop', 'Space or Enter (Esc stops)'],
      ['Survey as you go', 'Y, with a mapmaker\'s case: slower, and maps can be drawn from it after (choose the case in the inventory)'],
      ['Go to...', 'G: a list of places (your work, camps, traps, signs of game, settlements); type to filter, arrows and Enter to go'],
      ['Follow the road', 'W: along the road or track the party is on, to the next fork, settlement or end; there it asks which way (arrows and Enter, or a number)'],
      ['Point on the map', 'X, or an arrow: a cursor (Shift moves it farther) that names what is under it; Enter goes there, Esc puts it away'],
      ['A sign chosen', 'Enter does what its panel offers first (take up the trail, go to the camp); Esc closes it'],
      ['Find the party', 'F'],
      ['Scale', '1, 2, 3 (Country, Realm, World), or + and -'],
      ['How the map is drawn', 'M: Map, Terrain, Biomes in turn'],
      ['Pace, route', '[ and ]: slower or faster; R: fastest, direct, keep to roads in turn'],
      ['Stop at dusk, avoid rivers', 'N, A'],
      ['Clear the route', 'C'],
      ['Hunt for an hour', 'H'],
      ['Search for herbs for an hour', 'B'],
      ['Fold the log', 'L: down to its newest line, and back (the button at its corner does the same anywhere)'],
      ['Camp', 'Shift+C'],
      ['Back on foot', 'T (or Z): to the local map where the party stands'],
    ],
  },
];
</script>

<template>
  <div class="help card">
    <header class="row">
      <h2>Keys</h2>
      <span class="grow" />
      <button @click="screen.close()">Close (Esc)</button>
    </header>
    <div class="groups">
      <section v-for="g in GROUPS" :key="g.name">
        <h3>{{ g.name }}</h3>
        <dl>
          <template v-for="[name, how] in g.keys" :key="name">
            <dt>{{ name }}</dt>
            <dd>{{ how }}</dd>
          </template>
        </dl>
      </section>
      <section v-if="content">
        <h3>This game includes</h3>
        <label class="check"><input v-model="content.attraction" type="checkbox" /> Attraction effects</label>
        <label class="check"><input v-model="content.seedy" type="checkbox" /> Mature Content</label>
        <label class="check"><input v-model="content.children" type="checkbox" /> Harm can come to children</label>
        <label class="check"><input v-model.number="content.companions" type="number" min="0" max="8" style="width: 3.5em" /> companions at most (how many you can lead goes by Leadership)</label>
      </section>
    </div>
  </div>
</template>

<style scoped>
.help { width: min(880px, 94vw); max-height: 88vh; overflow: auto; }
.help h2 { margin: 0; font-weight: 500; color: var(--accent); }
.groups { columns: 2 340px; column-gap: 28px; }
section { break-inside: avoid; margin-bottom: 12px; }
h3 { margin: 0 0 4px; color: var(--dim); font-size: 0.8em; font-weight: 500; text-transform: uppercase; letter-spacing: 0.05em; }
dl { margin: 0; display: grid; grid-template-columns: 7.5em 1fr; gap: 3px 10px; font-size: 0.94em; }
dt { color: var(--accent); }
dd { margin: 0; }
.check { display: flex; margin: 2px 0; }
</style>
