<script setup lang="ts">
/**
 * The inventory (docs/design/reputation.md, R3): tabs for what is on the wanderer (a body diagram
 * with what is worn on each part, layer by layer, the hands, the back and the belt), their bags,
 * what lies nearby, and their outfits; beside them always the chosen thing, with its figures, how
 * it compares with what it would replace, and what can be done with it. Lists can be narrowed by
 * kind and sorted; Ctrl or Shift and a click chooses many things at once; a right-click opens a
 * menu of what can be done. Things are dragged between places too.
 */
import { soilWords } from '../../actors/items/soil';
import { fitWords } from '../../actors/items/fit';
import { computed } from 'vue';
import type { InventoryScreen, Ref, Target, Spot } from '../inventory';
import { FILTERS, SORTS, TABS } from '../inventory-lists';
import { REGION_NAMES, JEWEL_SLOTS, JEWEL_NAMES, LAYERS, type JewelSlot, type Region } from '../../actors/items/defs';
import { defOf, itemName, conditionWord, itemValue, QUALITY_WORD, ownWeight, type Item } from '../../actors/items/item';
import { SIZE_WORD } from '../../actors/items/inventory';
import { coinWeight, isCoin } from '../../actors/items/coin';
import { moneyText } from '../../actors/components';
import ItemIcon from '../../components/ItemIcon.vue';

const props = defineProps<{ screen: InventoryScreen }>();
const screen = props.screen;
const ui = screen.state;

const v = <T,>(f: () => T) => computed(() => {
  void ui.version;
  void ui.filter;
  void ui.sort;
  return f();
});
const inv = computed(() => {
  void ui.version;
  return screen.inv;
});
const load = v(() => screen.inv.loadInfo());
const hands = v(() => screen.inv.hands());
const backs = v(() => screen.inv.backItems());
const belt = v(() => screen.inv.belt());
const beltItems = v(() => screen.inv.onBelt());
const worn = v(() => screen.inv.worn());
const wornAt = (r: Region) => worn.value.filter((i) => defOf(i).wear?.regions?.includes(r)).sort((a, b) => LAYERS.indexOf(defOf(b).wear!.layer!) - LAYERS.indexOf(defOf(a).wear!.layer!));
const jewels = (j: JewelSlot) => worn.value.filter((i) => defOf(i).wear?.jewel === j);
const containers = v(() => screen.inv.containers());
const about = v(() => screen.inv.about());
const spots = v(() => screen.spots());
const chosen = v(() => screen.item(ui.selected));
const actions = v(() => screen.actions());
const many = v(() => screen.manyActions());
const outfits = v(() => screen.outfits());
const disguise = v(() => screen.disguiseWords());
const disguiseMods = v(() => screen.disguiseMods());

/** The body diagram: the parts down the middle, the arms and hands on one side, the back and belt on the other. */
const MIDDLE: Region[] = ['head', 'face', 'torso', 'waist', 'legs', 'feet'];
const SIDE: Region[] = ['arms', 'hands'];

const refInv = (i: Item): Ref => ({ from: 'inv', uid: i.uid });
const refGround = (s: Spot, i: Item): Ref => ({ from: 'ground', x: s.x, y: s.y, uid: i.uid });
/** What every item shown carries: dragging, choosing (with Ctrl or Shift, many), and its menu. */
const on = (r: Ref) => ({
  dragstart: (e: DragEvent) => dragStart(e, r),
  click: (e: MouseEvent) => screen.click(r, e.ctrlKey || e.shiftKey || e.metaKey),
  contextmenu: (e: MouseEvent) => {
    e.preventDefault();
    screen.openMenu(r, e.clientX, e.clientY);
  },
});
const cls = (r: Ref) => ({ on: ui.selected?.uid === r.uid, picked: screen.isPicked(r) });

function info(i: Item): string {
  const d = defOf(i);
  const bits: string[] = [];
  if (d.uses && i.uses !== undefined) bits.push(`${i.uses}/${d.uses} ${d.useWord ?? 'uses'}`);
  if (d.durable !== false && i.condition < 95) bits.push(conditionWord(i.condition));
  const soil = soilWords(i);
  if (soil) bits.push(soil);
  const fit = fitWords(i, screen.actor);
  if (fit) bits.push(fit);
  if (i.quality !== 'common') bits.push(QUALITY_WORD[i.quality]);
  if (isCoin(i)) bits.push(`${screen.play.session.coins.struck(i.mint ?? '?')}, ${coinWeight(ownWeight(i))}`);
  return bits.join(', ');
}

// ---- Dragging ------------------------------------------------------------------------------------
let dragging: Ref | null = null;
function dragStart(e: DragEvent, r: Ref): void {
  dragging = r;
  e.dataTransfer?.setData('text/plain', r.uid);
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
}
function drop(e: DragEvent, t: Target): void {
  e.preventDefault();
  if (dragging) screen.move(dragging, t);
  dragging = null;
}
const pct = (a: number, b: number) => `${Math.min(100, Math.round((a / Math.max(0.01, b)) * 100))}%`;
function doAct(i: number): void {
  const a = actions.value[i];
  ui.menu = null;
  if (a && !a.why) screen.act(a);
}
</script>

<template>
  <div class="inv card" @dragend="dragging = null" @click.self="ui.menu = null">
    <header class="row inv-head">
      <h2>Belongings</h2>
      <div class="inv-load" :class="load.load">
        <div class="bar"><div :style="{ width: pct(load.kg, load.max) }" /></div>
        <span>{{ load.kg.toFixed(1) }} kg of {{ load.comfortable.toFixed(0) }} kg comfortable ({{ load.max.toFixed(0) }} kg at most): <b>{{ load.load }}</b></span>
      </div>
      <span class="dim" :title="screen.purseLines().join('; ')">{{ moneyText(inv.money()) }}<template v-if="screen.purseLines().length > 1"> ({{ screen.purseLines().length }} coinages)</template></span>
      <span v-if="disguise" class="disg">{{ disguise }}</span>
      <span class="grow" />
      <button title="What can be made from what is at hand (Shift+M on the map)" @click="screen.crafting()">Crafting</button>
      <button @click="screen.close()">Close (Esc)</button>
    </header>

    <nav class="tabs">
      <button v-for="t in TABS" :key="t.id" :class="{ on: ui.tab === t.id }" @click="ui.tab = t.id"><kbd>{{ t.key }}</kbd> {{ t.label }}</button>
      <span class="grow" />
      <template v-if="ui.tab === 'bags' || ui.tab === 'nearby'">
        <select v-model="ui.filter" aria-label="Show">
          <option v-for="f in FILTERS" :key="f.id" :value="f.id">{{ f.label }}</option>
        </select>
        <select v-model="ui.sort" aria-label="Sort by">
          <option v-for="s in SORTS" :key="s.id" :value="s.id">{{ s.label }}</option>
        </select>
      </template>
    </nav>

    <div class="inv-main">
      <section class="pane">
        <!-- On you: the body diagram -->
        <div v-if="ui.tab === 'body'" class="body">
          <div class="doll">
            <svg class="figure" viewBox="0 0 100 220" aria-hidden="true">
              <circle cx="50" cy="22" r="14" />
              <rect x="34" y="40" width="32" height="62" rx="8" />
              <rect x="17" y="44" width="13" height="58" rx="6" />
              <rect x="70" y="44" width="13" height="58" rx="6" />
              <rect x="36" y="104" width="12" height="96" rx="6" />
              <rect x="52" y="104" width="12" height="96" rx="6" />
            </svg>
            <div class="col side">
              <template v-if="hands.both">
                <div class="slot" @dragover.prevent @drop="drop($event, { at: 'hand', hand: 'both' })">
                  <span class="sl">Both hands</span>
                  <div class="it" draggable="true" :class="cls(refInv(hands.both))" v-on="on(refInv(hands.both))"><ItemIcon :item="hands.both" />{{ itemName(hands.both) }}</div>
                </div>
              </template>
              <div v-else class="slot" @dragover.prevent @drop="drop($event, { at: 'hand', hand: 'right' })">
                <span class="sl">Right hand</span>
                <div v-if="hands.right" class="it" draggable="true" :class="cls(refInv(hands.right))" v-on="on(refInv(hands.right))"><ItemIcon :item="hands.right" />{{ itemName(hands.right) }}</div>
                <span v-else class="empty">empty</span>
              </div>
              <div v-for="r in SIDE" :key="r" class="slot" @dragover.prevent @drop="drop($event, { at: 'worn' })">
                <span class="sl">{{ REGION_NAMES[r] }}</span>
                <div v-for="i in wornAt(r)" :key="i.uid" class="it" draggable="true" :class="cls(refInv(i))" :title="defOf(i).wear?.layer" v-on="on(refInv(i))"><ItemIcon :item="i" />{{ itemName(i) }}</div>
                <span v-if="!wornAt(r).length" class="empty">bare</span>
              </div>
            </div>
            <div class="col middle">
              <div v-for="r in MIDDLE" :key="r" class="slot" @dragover.prevent @drop="drop($event, { at: 'worn' })">
                <span class="sl">{{ REGION_NAMES[r] }}</span>
                <div v-for="i in wornAt(r)" :key="i.uid" class="it" draggable="true" :class="cls(refInv(i))" :title="defOf(i).wear?.layer" v-on="on(refInv(i))"><ItemIcon :item="i" />{{ itemName(i) }}</div>
                <span v-if="!wornAt(r).length" class="empty">bare</span>
              </div>
            </div>
            <div class="col side">
              <div v-if="!hands.both" class="slot" @dragover.prevent @drop="drop($event, { at: 'hand', hand: 'left' })">
                <span class="sl">Left hand</span>
                <div v-if="hands.left" class="it" draggable="true" :class="cls(refInv(hands.left))" v-on="on(refInv(hands.left))"><ItemIcon :item="hands.left" />{{ itemName(hands.left) }}</div>
                <span v-else class="empty">empty</span>
              </div>
              <div class="slot" @dragover.prevent @drop="drop($event, { at: 'back' })">
                <span class="sl">Back</span>
                <div v-for="b in backs" :key="b.uid" class="it" draggable="true" :class="cls(refInv(b))" v-on="on(refInv(b))"><ItemIcon :item="b" />{{ itemName(b) }}</div>
                <span v-if="!backs.length" class="empty">nothing</span>
              </div>
              <div class="slot" @dragover.prevent @drop="drop($event, { at: 'belt' })">
                <span class="sl">Belt <span v-if="belt" class="dim">({{ beltItems.length }}/{{ defOf(belt).loops }})</span></span>
                <div v-for="i in beltItems" :key="i.uid" class="it" draggable="true" :class="cls(refInv(i))" v-on="on(refInv(i))"><ItemIcon :item="i" />{{ itemName(i) }}</div>
                <span v-if="!belt" class="empty">no belt worn</span>
                <span v-else-if="!beltItems.length" class="empty">nothing</span>
              </div>
            </div>
          </div>
          <div class="jewels" @dragover.prevent @drop="drop($event, { at: 'worn' })">
            <span class="sl">Jewellery</span>
            <template v-for="(n, j) in JEWEL_SLOTS" :key="j">
              <div v-for="i in jewels(j)" :key="i.uid" class="it" draggable="true" :class="cls(refInv(i))" :title="`${JEWEL_NAMES[j]} (${jewels(j).length}/${n})`" v-on="on(refInv(i))"><ItemIcon :item="i" />{{ itemName(i) }}</div>
            </template>
            <span v-if="!worn.some((i) => defOf(i).wear?.jewel)" class="empty">none</span>
          </div>
          <p class="dim hint">Drop on a part to wear, on a hand to hold. Outermost layer first.</p>
        </div>

        <!-- Bags and packs -->
        <div v-else-if="ui.tab === 'bags'" class="list">
          <div v-for="c in containers" :key="c.uid" class="box" @dragover.prevent @drop.stop="drop($event, { at: 'in', parent: c.uid })">
            <div class="box-head" :class="cls(refInv(c))" @click="screen.click(refInv(c), $event.ctrlKey || $event.shiftKey)" @contextmenu.prevent="screen.openMenu(refInv(c), $event.clientX, $event.clientY)">
              <ItemIcon :item="c" /><b>{{ itemName(c) }}</b> <span class="dim">{{ inv.where(c.loc) }}</span>
              <span class="grow" />
              <button class="mini" :disabled="!inv.children(c.uid).length" @click.stop="screen.emptyOut(c.uid)">Empty it out</button>
            </div>
            <div class="box-meter">
              <span>{{ inv.contentsBulk(c.uid).toFixed(1) }} / {{ defOf(c).container!.litres }} L</span>
              <span>{{ inv.contentsWeight(c.uid).toFixed(1) }} / {{ defOf(c).container!.maxKg }} kg</span>
              <span class="dim">up to {{ SIZE_WORD(defOf(c).container!.maxSize) }}</span>
            </div>
            <div v-if="defOf(c).container!.straps" class="straps" @dragover.prevent @drop.stop="drop($event, { at: 'strap', parent: c.uid })">
              <span class="sl">Strapped outside ({{ inv.strapped(c.uid).length }}/{{ defOf(c).container!.straps }})</span>
              <div class="its">
                <div v-for="i in inv.strapped(c.uid)" :key="i.uid" class="it" draggable="true" :class="cls(refInv(i))" v-on="on(refInv(i))"><ItemIcon :item="i" />{{ itemName(i) }}</div>
                <span v-if="!inv.strapped(c.uid).length" class="empty">drop here to strap on</span>
              </div>
            </div>
            <div v-for="i in screen.shown(inv.children(c.uid))" :key="i.uid" class="it row-it" draggable="true" :class="cls(refInv(i))" v-on="on(refInv(i))">
              <span><ItemIcon :item="i" />{{ itemName(i) }}</span><span class="dim">{{ info(i) }}</span>
            </div>
            <div v-if="!screen.shown(inv.children(c.uid)).length" class="empty">{{ inv.children(c.uid).length ? 'nothing of that kind' : 'empty' }}</div>
          </div>
          <div v-if="about.length" class="box" @dragover.prevent @drop.stop="drop($event, { at: 'about' })">
            <div class="box-head"><b>Tucked in your clothes</b> <span class="dim">coin and keys with no pouch to go in</span></div>
            <div v-for="i in about" :key="i.uid" class="it row-it" draggable="true" :class="cls(refInv(i))" v-on="on(refInv(i))">
              <span><ItemIcon :item="i" />{{ itemName(i) }}</span><span class="dim">{{ info(i) }}</span>
            </div>
          </div>
          <p v-if="!containers.length" class="dim">You carry no bag or pack: only what your hands and belt can hold.</p>
        </div>

        <!-- Nearby -->
        <div v-else-if="ui.tab === 'nearby'" class="list">
          <div v-for="s in spots" :key="`${s.x},${s.y}`" class="box" @dragover.prevent @drop="drop($event, { at: 'ground', x: s.x, y: s.y })">
            <div class="box-head">
              <b>{{ s.label }}</b>
              <span class="grow" />
              <button v-if="s.beast" class="mini" @click="screen.toggleLead(s)">{{ screen.beastOf(s)?.tied ? 'Lead it on' : 'Leave it tied here' }}</button>
              <button class="mini" :disabled="!screen.groundAt(s).length" :class="{ warn: screen.groundAt(s).some((i) => i.owner) }" :title="screen.groundAt(s).some((i) => i.owner) ? 'Some of it is the household\'s: taking it is theft.' : ''" @click="screen.takeAll(s)">Take all</button>
            </div>
            <template v-for="i in screen.shown(screen.groundAt(s))" :key="i.uid">
              <div class="it row-it" draggable="true" :class="cls(refGround(s, i))" v-on="on(refGround(s, i))">
                <span><ItemIcon :item="i" />{{ itemName(i) }}<span v-if="i.owner" class="theirs" title="Kept here by the household: taking it is theft."> (theirs)</span></span><span class="dim">{{ info(i) }}</span>
              </div>
              <!-- What is in it (a body's gear, a chest's things): each may be chosen and taken on its own. -->
              <div v-for="j in screen.groundInside(s, i.uid)" :key="j.uid" class="it row-it inner" draggable="true" :class="cls(refGround(s, j))" v-on="on(refGround(s, j))">
                <span><ItemIcon :item="j" />{{ itemName(j) }}</span><span class="dim">{{ info(j) }}</span>
              </div>
            </template>
            <div v-if="!screen.shown(screen.groundAt(s)).length" class="empty">{{ screen.groundAt(s).length ? 'nothing of that kind' : 'nothing' }}</div>
          </div>
        </div>

        <!-- Outfits and disguises -->
        <div v-else class="outfits">
          <p class="dim">What you wear, kept by name. A disguise makes you out to be someone else: deeds done in it are its own, until someone sees through it.</p>
          <p v-if="disguise" class="disg">{{ disguise }}.</p>
          <div v-for="f in outfits" :key="f.o.id" class="outfit" :class="{ on: f.worn }">
            <span class="oname">{{ f.o.name }}<span v-if="f.o.disguise" class="dim"> (disguise: {{ f.o.disguise.persona }}<template v-if="f.o.disguise.claims">, {{ f.o.disguise.claims }}</template>)</span></span>
            <span class="dim">{{ f.missing ? `${f.missing} missing` : f.off ? `${f.off} to put on` : 'worn' }}</span>
            <button :disabled="!f.off && !f.missing && (!f.o.disguise || f.worn)" @click="screen.wearOutfit(f.o.id)">{{ f.o.disguise ? 'Put on the disguise' : 'Change into it' }}</button>
            <button @click="screen.forgetOutfit(f.o.id)">Forget</button>
          </div>
          <p v-if="!outfits.length" class="empty">No outfits kept yet.</p>
          <div class="newfit">
            <div class="cc-label">Keep what you wear now</div>
            <input v-model="ui.outfit.name" placeholder="A name for it" maxlength="40" />
            <label><input v-model="ui.outfit.disguise" type="checkbox" /> as a disguise</label>
            <template v-if="ui.outfit.disguise">
              <input v-model="ui.outfit.persona" placeholder="Who you will seem to be (the grey friar)" maxlength="40" />
              <input v-model="ui.outfit.claims" placeholder="The trade you claim (if any)" maxlength="30" />
              <span class="dim">For and against it here: {{ disguiseMods || 'nothing either way' }}.</span>
            </template>
            <button @click="screen.saveOutfit()">Keep it{{ ui.outfit.disguise ? ' as a disguise' : '' }}</button>
          </div>
        </div>
      </section>

      <!-- The chosen thing -->
      <aside class="pane chosen">
        <template v-if="many.length">
          <div class="cc-label">{{ ui.picked.length }} things chosen</div>
          <div class="acts">
            <button v-for="(m, k) in many" :key="k" @click="m.run()">{{ m.label }}</button>
            <button @click="ui.picked = []">Choose none</button>
          </div>
        </template>
        <template v-if="chosen">
          <div class="cc-label">Chosen</div>
          <p><ItemIcon :item="chosen" :size="48" /><b>{{ itemName(chosen) }}</b><span class="dim"> ({{ ui.selected?.from === 'ground' ? 'nearby' : inv.where(chosen.loc) }})</span></p>
          <p v-if="chosen.owner" class="theirs">It is not yours: the household keeps it here, and taking it is theft.</p>
          <p v-else-if="chosen.stolen" class="dim">Stolen from {{ chosen.stolen }}.</p>
          <p class="dim">
            {{ QUALITY_WORD[chosen.quality] }} {{ defOf(chosen).kind }}<span v-if="chosen.make">, {{ chosen.make }} make</span><span v-if="isCoin(chosen)">, {{ screen.play.session.coins.struck(chosen.mint ?? '?') }}</span>;
            {{ ownWeight(chosen).toFixed(2) }} kg, {{ (defOf(chosen).bulk * chosen.qty).toFixed(1) }} L, {{ SIZE_WORD(defOf(chosen).size) }}<span v-if="defOf(chosen).durable !== false">; {{ conditionWord(chosen.condition) }}</span><span v-if="soilWords(chosen)">; {{ soilWords(chosen) }}</span><span v-if="fitWords(chosen, screen.actor)">; {{ fitWords(chosen, screen.actor) }}</span><span v-if="defOf(chosen).uses">; {{ chosen.uses }} of {{ defOf(chosen).uses }} {{ defOf(chosen).useWord }} left</span>; worth about {{ moneyText(itemValue(chosen)) }}.
          </p>
          <p v-for="(l, k) in screen.stats(chosen)" :key="'s' + k" class="stat">{{ l }}</p>
          <p v-for="(l, k) in screen.compare(chosen)" :key="'c' + k" class="cmp">{{ l }}</p>
          <p v-if="defOf(chosen).about" class="dim">{{ defOf(chosen).about }}</p>
          <p v-if="chosen.imbued" class="magic">{{ screen.play.session.imbuing.words(chosen) }}</p>
          <p v-if="defOf(chosen).container" class="dim">Holds {{ defOf(chosen).container!.litres }} L and {{ defOf(chosen).container!.maxKg }} kg, things up to {{ SIZE_WORD(defOf(chosen).container!.maxSize) }}.</p>
          <div class="acts">
            <button v-for="(a, k) in actions" :key="k" :disabled="!!a.why" :title="a.why ?? ''" @click="screen.act(a)">{{ a.label }}</button>
          </div>
          <div v-if="chosen.qty > 1 && ui.selected?.from === 'inv'" class="split">
            <span class="dim">Some of them:</span>
            <input v-model.number="ui.splitN" type="number" min="1" :max="chosen.qty - 1" />
            <span class="dim">of {{ chosen.qty }}</span>
            <button v-if="!isCoin(chosen)" class="mini" @click="screen.splitSome(ui.selected!, ui.splitN)">Take them out</button>
            <button class="mini" @click="screen.dropSome(ui.selected!, ui.splitN)">Put them down</button>
          </div>
        </template>
        <p v-else-if="!many.length" class="dim">Choose a thing to see it here. Ctrl or Shift and a click chooses many; a right-click shows what can be done.</p>
      </aside>
    </div>

    <!-- The menu on a right-click -->
    <div v-if="ui.menu && chosen" class="menu-veil" @click="ui.menu = null" @contextmenu.prevent="ui.menu = null">
      <div class="menu" :style="{ left: `${ui.menu.x}px`, top: `${ui.menu.y}px` }" @click.stop>
        <div class="menu-head">{{ itemName(chosen) }}</div>
        <button v-for="(a, k) in actions" :key="k" :disabled="!!a.why" :title="a.why ?? ''" @click="doAct(k)">{{ a.label }}</button>
        <button v-for="(m, k) in many" :key="'m' + k" @click="ui.menu = null; m.run()">{{ m.label }}</button>
      </div>
    </div>

    <footer class="inv-foot">
      <span class="msg">{{ ui.message }}</span>
      <span class="dim">1 to 4 the tabs; up and down to choose; W wear or take off, H hold, B back, S strap to a pack, L belt, P put in a bag, E eat or drink, C cook and eat (at a fire), M mend, A wash clothes (at water), R read, D drop, T take.</span>
    </footer>
  </div>
</template>

<style scoped>
.inv { width: min(1200px, 96vw); height: min(820px, 92vh); display: flex; flex-direction: column; gap: 8px; position: relative; }
.inv-head { flex-wrap: nowrap; gap: 12px; }
.inv-head h2 { margin: 0; font-weight: 500; color: var(--accent); }
.inv-load { display: flex; flex-direction: column; gap: 3px; min-width: 260px; font-size: 0.88em; }
.inv-load .bar { height: 6px; }
.inv-load.burdened .bar div { background: #d9a441; }
.inv-load.heavy .bar div { background: #d9783e; }
.inv-load.overloaded .bar div { background: #c84a3a; }
.tabs { display: flex; gap: 6px; align-items: center; border-bottom: 1px solid var(--line); padding-bottom: 6px; }
.tabs button { padding: 3px 10px; }
.tabs button.on { border-color: var(--accent); color: var(--accent); }
.tabs select { background: var(--bg); color: var(--text); border: 1px solid var(--line); padding: 2px 6px; }
.grow { flex: 1; }
.inv-main { flex: 1; min-height: 0; display: grid; grid-template-columns: 1.6fr 1fr; gap: 12px; }
.pane { overflow: auto; padding-right: 4px; }
.cc-label { color: var(--dim); font-size: 0.8em; text-transform: uppercase; letter-spacing: 0.05em; margin-top: 6px; }
.doll { position: relative; display: grid; grid-template-columns: 1fr 1.2fr 1fr; gap: 8px; min-height: 430px; }
.figure { position: absolute; left: 50%; top: 10px; transform: translateX(-50%); height: 420px; fill: #2a3142; opacity: 0.45; pointer-events: none; }
.col { display: flex; flex-direction: column; gap: 6px; position: relative; }
.col.side { justify-content: space-around; }
.slot { display: flex; flex-direction: column; gap: 3px; align-items: flex-start; padding: 4px 6px; border: 1px dashed var(--line); border-radius: 6px; background: rgba(13, 15, 20, 0.6); }
.slot:hover, .box:hover { border-color: var(--dim); }
.sl { color: var(--dim); font-size: 0.82em; }
.its { display: flex; flex-wrap: wrap; gap: 4px; }
.jewels { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; border: 1px dashed var(--line); border-radius: 6px; padding: 4px 6px; margin-top: 8px; }
.hint { font-size: 0.85em; margin: 4px 0; }
.it { background: #232a3a; border: 1px solid var(--line); border-radius: 5px; padding: 2px 7px; cursor: grab; font-size: 0.92em; user-select: none; }
.it.on, .box-head.on { border-color: var(--accent); color: var(--accent); }
.it.picked { background: #3a3220; border-color: #c9a24a; }
.row-it { display: flex; justify-content: space-between; gap: 8px; margin: 2px 0; }
.row-it.inner { margin-left: 16px; opacity: 0.85; }
.empty { color: var(--dim); font-size: 0.88em; font-style: italic; }
.theirs { color: #d98a6a; font-size: 0.9em; }
.list { display: flex; flex-direction: column; gap: 6px; }
.box { border: 1px solid var(--line); border-radius: 8px; padding: 6px 8px; }
.box-head { display: flex; align-items: center; gap: 6px; cursor: pointer; }
.mini { padding: 1px 6px; font-size: 0.85em; }
.mini.warn { border-color: #d98a6a; color: #d98a6a; }
.straps { display: grid; grid-template-columns: 11em 1fr; gap: 6px; padding: 3px 0 5px; border-bottom: 1px dashed var(--line); margin-bottom: 4px; }
.box-meter { display: flex; gap: 10px; font-size: 0.82em; color: var(--dim); margin: 2px 0 4px; }
.outfits { display: flex; flex-direction: column; gap: 6px; }
.outfit { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; border: 1px solid var(--line); border-radius: 4px; padding: 3px 6px; }
.outfit.on { border-color: var(--accent); }
.outfit .oname { flex: 1; }
.outfit button, .newfit button { padding: 1px 6px; font-size: 0.85em; }
.newfit { display: flex; flex-direction: column; gap: 4px; max-width: 420px; }
.newfit input:not([type]), .split input { background: var(--bg); color: var(--text); border: 1px solid var(--line); padding: 3px 6px; }
.newfit label { display: flex; flex-direction: row; gap: 6px; align-items: center; }
.newfit label input { width: auto; margin: 0; }
.split { display: flex; gap: 6px; align-items: center; margin-top: 6px; }
.split input { width: 4.5em; }
.disg { color: var(--accent); margin: 0; font-size: 0.9em; }
.chosen { border-left: 1px solid var(--line); padding-left: 10px; }
.chosen p { margin: 3px 0; }
.stat { font-size: 0.9em; }
.cmp { font-size: 0.9em; color: #9fc3a8; }
.acts { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 6px; }
.acts button { padding: 3px 9px; font-size: 0.9em; }
.menu-veil { position: fixed; inset: 0; z-index: 20; }
.menu { position: fixed; display: flex; flex-direction: column; min-width: 200px; background: var(--panel); border: 1px solid var(--accent); border-radius: 6px; padding: 4px; box-shadow: 0 6px 20px rgba(0, 0, 0, 0.5); }
.menu-head { color: var(--accent); font-size: 0.88em; padding: 2px 6px 4px; border-bottom: 1px solid var(--line); margin-bottom: 3px; }
.menu button { text-align: left; border: none; background: none; padding: 4px 8px; }
.menu button:hover:not(:disabled) { background: #232a3a; }
.inv-foot { display: flex; justify-content: space-between; gap: 12px; border-top: 1px solid var(--line); padding-top: 6px; font-size: 0.88em; }
.inv-foot .msg { color: var(--accent); }
@media (max-width: 900px) {
  .inv-main { grid-template-columns: 1fr; overflow: auto; }
  .chosen { border-left: none; padding-left: 0; border-top: 1px solid var(--line); }
}
.magic { color: #b8a8ff; }
</style>
