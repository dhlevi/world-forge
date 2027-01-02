<script setup lang="ts">
/**
 * The game screen: draws the game (game/session.ts): the local map (game/draw/renderer.ts) with rain
 * and snow falling over it, or the travel map, with the log over its corner, a note of what is
 * under the pointer, and the side panel; and maps keys to what the wanderer does. Everything that
 * is the game itself is the session's.
 */
import { background } from '../app/errors';
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { Inventory } from '../actors/items/inventory';
import { carriesWater, journeyWords } from '../game/travel/travel-ui';
import { Renderer } from '../game/draw/renderer';
import { Tileset } from '../game/draw/tileset';
import { RainLayer } from '../game/draw/rain';
import TravelView from './TravelView.vue';
import DeepView from './DeepView.vue';
import SkyDial from './SkyDial.vue';
import Portrait from './Portrait.vue';
import MessageLog from './MessageLog.vue';
import { ROOF_MODES, ROOF_WORDS } from '../game/draw/roofs-mode';
import type { PlayScreen } from '../screens/play';
import { TALK_KEYS } from '../game/town/conversation';
import type { TileAction } from '../game/field/fieldcraft';
import { pickUpHere } from '../game/field/pickup';

const props = defineProps<{ screen: PlayScreen }>();
const screen = props.screen;
const app = screen.app;
const session = screen.session;
const game = session.game;
const hud = session.hud;
const st = session.state;

const el = ref<HTMLDivElement>();
const travelRef = ref<InstanceType<typeof TravelView> | null>(null);
const deepRef = ref<InstanceType<typeof DeepView> | null>(null);
/** Bumped when the journey changes (a route set or cleared), so the side panel's account of it follows. */
const journeyTick = ref(0);
/** The log folded to its newest line (components/MessageLog.vue), remembered in this browser. */
const logFolded = ref((() => {
  try {
    return localStorage.getItem('wanderer.logFolded') === '1';
  } catch {
    return false;
  }
})());
function foldLog(): void {
  logFolded.value = !logFolded.value;
  try {
    localStorage.setItem('wanderer.logFolded', logFolded.value ? '1' : '0');
  } catch {
    // Storage may be unavailable (a private window); the choice then lasts the session.
  }
}
/**
 * The journey in the side panel, on the travel map (from play, 28 November 2026): where to, how far
 * and how long, when, and what to know; or, with none, the ground the party stands on.
 */
const journey = computed(() => {
  void journeyTick.value;
  void hud.clock;
  const t = session.travel;
  if (st.mode !== 'travel') return null;
  const o = t.dest ? t.outlook() : null;
  const w = o ? journeyWords(o, game.time, carriesWater(session.player?.get(Inventory)?.d.items ?? [])) : null;
  return { dest: t.dest ? t.destName || 'A place chosen on the map' : '', running: t.running, w, here: t.here() };
});
/** Where the party stands in the deep, on its travel map. */
const deepHere = computed(() => {
  void hud.clock;
  const h = st.mode === 'deep' ? session.deep.here() : '';
  return h ? h.charAt(0).toUpperCase() + h.slice(1) : '';
});
/** That the wanderer is attending (game/wanderer/focus.ts), and how to go on or stop. */
const focusLine = computed(() => {
  return st.mode === 'local' && st.focused ? 'Senses gathered (. to go on listening; X to look; Z or a step to stop)' : '';
});
const tilesetNote = ref('');

const tiles = new Tileset();
const renderer = new Renderer(tiles);
const rain = new RainLayer();
let frame = 0;
let gone = false;
/** Whether the renderer is set up (a redraw asked for sooner waits for the first one). */
let ready = false;

/** The pointer over the local map (CSS pixels from its corner), while it is there. */
let pointer: [number, number] | null = null;
/** The note of what is under the pointer (or the look cursor): where it hangs, and to which side. */
const tip = reactive({ show: false, x: 0, y: 0, left: false, up: false });
/** The skill menu (right-click on the local map; game/field/fieldcraft.ts): what can be done at a tile. */
const menu = reactive({ show: false, x: 0, y: 0, tx: 0, ty: 0, left: false, up: false, pick: 0, all: false, items: [] as TileAction[] });
/**
 * The skill menu's choices: those that can be done, each with a key (1 to 9, 0, then the letters),
 * and, folded away unless asked for (Tab), those that cannot be done now, with why, keyless.
 */
const menuCan = computed(() => menu.items.filter((a) => !a.why).map((a, i) => ({ ...a, key: TALK_KEYS[i] ?? '' })));
const menuCannot = computed(() => menu.items.filter((a) => !!a.why));

function onContext(e: MouseEvent): void {
  e.preventDefault();
  menu.show = false;
  if (hud.mode !== 'play' || st.mode !== 'local' || !screen.active) return;
  const r = el.value!.getBoundingClientRect();
  const px = e.clientX - r.left, py = e.clientY - r.top;
  const [tx, ty] = renderer.tileAt(px, py);
  const items = session.field.actions(tx, ty);
  if (!items.length) return;
  Object.assign(menu, { show: true, x: px, y: py, tx, ty, items, pick: -1, all: false, left: px > r.width - 340, up: py > r.height - 40 - items.filter((a) => !a.why).length * 34 - 40 });
}

/**
 * The skill menu from the keyboard (; then a direction, or . for here; or ; while looking, at the
 * cursor): opened beside the tile, its first choice marked for Enter.
 */
function openMenuAt(tx: number, ty: number): void {
  if (!el.value) return;
  // In a beast's form (game/magic/shapes.ts): no hands for the skill menu's work.
  const no = session.shapes.handsWhy();
  if (no) {
    game.say(no);
    return;
  }
  const items = session.field.actions(tx, ty);
  if (!items.length) {
    game.say('There is nothing to be done there.');
    return;
  }
  const r = el.value.getBoundingClientRect(), p = renderer.screenOf(tx, ty);
  const px = p.x + p.size, py = p.y;
  Object.assign(menu, { show: true, x: px, y: py, tx, ty, items, pick: 0, all: false, left: px > r.width - 340, up: py > r.height - 40 - items.filter((a) => !a.why).length * 34 - 40 });
}

/** A key while the skill menu is open: a choice's key picks it, the arrows move, Enter picks, Tab shows what cannot be done, Esc closes. Returns whether it was taken. */
function menuKey(e: KeyboardEvent): boolean {
  if (e.code === 'Escape') {
    menu.show = false;
    return true;
  }
  if (e.code === 'Tab') {
    menu.all = !menu.all;
    return true;
  }
  const can = menuCan.value;
  const keyed = !e.ctrlKey && !e.metaKey && !e.altKey ? can.find((a) => a.key && a.key === e.key.toLowerCase()) : undefined;
  if (keyed) {
    pickAction(keyed);
    return true;
  }
  if ((e.code === 'ArrowDown' || e.code === 'ArrowUp') && can.length) {
    const down = e.code === 'ArrowDown', len = can.length;
    menu.pick = ((menu.pick < 0 ? (down ? -1 : 0) : menu.pick) + (down ? 1 : -1) + len) % len;
    return true;
  }
  if ((e.code === 'Enter' || e.code === 'NumpadEnter') && can[menu.pick]) {
    pickAction(can[menu.pick]);
    return true;
  }
  // Any other key closes it, and does its own work.
  menu.show = false;
  return false;
}

function pickAction(a: TileAction): void {
  menu.show = false;
  if (a.why) {
    session.say(a.why);
    redraw();
    return;
  }
  background(session.field.act(a.id, menu.tx, menu.ty).then(() => redraw()), 'the skill menu');
}

function closeMenu(e?: PointerEvent): void {
  // A window that takes a click on the map as its choice (the cast window's place: screens/cast.ts).
  if (e && e.button === 0 && screen.mapPick && st.mode === 'local') {
    const r = el.value!.getBoundingClientRect();
    const [tx, ty] = renderer.tileAt(e.clientX - r.left, e.clientY - r.top);
    if (screen.mapPick(tx, ty)) {
      redraw();
      return;
    }
  }
  menu.show = false;
  // A click stops a walk under way.
  session.field.cancelWalk();
}

/** Hangs the note by the look cursor's tile, else by the pointer, turned inward near the map's edges. */
function placeTip(): void {
  if (st.mode !== 'local') pointer = null;
  const box = el.value, cursor = hud.mode === 'look' ? game.cursor : null;
  if (!box || (!cursor && !pointer)) {
    tip.show = false;
    return;
  }
  // What the note keeps clear of: the cursor's tile, or the pointer's arrow.
  let x0: number, y0: number, x1: number, y1: number;
  if (cursor) {
    const p = renderer.screenOf(cursor[0], cursor[1]);
    [x0, y0, x1, y1] = [p.x - 4, p.y - 4, p.x + p.size + 4, p.y + p.size + 4];
  } else {
    const [x, y] = pointer!;
    hud.look = game.describe(...renderer.tileAt(x, y));
    [x0, y0, x1, y1] = [x - 8, y - 8, x + 14, y + 18];
  }
  tip.left = x1 > box.clientWidth - 300;
  tip.up = y1 > box.clientHeight - 200;
  tip.x = tip.left ? x0 : x1;
  tip.y = tip.up ? y0 : y1;
  tip.show = true;
}

function onPointer(e: PointerEvent): void {
  const r = el.value!.getBoundingClientRect();
  pointer = [e.clientX - r.left, e.clientY - r.top];
  placeTip();
}

function onPointerOut(): void {
  pointer = null;
  placeTip();
}

/** Draws the local map at the next frame (once, however often asked). */
const redraw = () => {
  if (frame || gone || !ready) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    renderer.zoom = st.zoom;
    renderer.view = st.view;
    renderer.roofs = st.roofs;
    renderer.look = session.look;
    rain.set(session.falling);
    renderer.draw(game);
    // The map may have moved under the pointer.
    placeTip();
  });
};
session.onRedraw = redraw;

// A click on a person looks them over; on the stairs or ladder the wanderer stands on, goes up them (or down, if they lead only down).
renderer.onClick = (tx, ty) => {
  if ((hud.mode !== 'play' && hud.mode !== 'look') || st.mode !== 'local') return;
  if ((tx !== game.px || ty !== game.py) && screen.inspect([tx, ty])) return;
  if (hud.mode !== 'play' || tx !== game.px || ty !== game.py) return;
  const up = !!game.stairsHere(true);
  if (!up && !game.stairsHere(false)) return;
  st.view = 0;
  if (game.climbStairs(up)) game.refresh();
  else game.updateHud();
  redraw();
};

/** Key to direction: arrows, the number pad (with or without Num Lock) and vi keys. */
const DIR: Record<string, [number, number]> = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
  Numpad8: [0, -1], Numpad2: [0, 1], Numpad4: [-1, 0], Numpad6: [1, 0],
  Numpad7: [-1, -1], Numpad9: [1, -1], Numpad1: [-1, 1], Numpad3: [1, 1],
  Home: [-1, -1], PageUp: [1, -1], End: [-1, 1], PageDown: [1, 1],
  KeyK: [0, -1], KeyJ: [0, 1], KeyH: [-1, 0], KeyL: [1, 0], KeyY: [-1, -1], KeyU: [1, -1], KeyB: [-1, 1], KeyN: [1, 1],
};

/** Real time between drags forward when crawling (ms), and the last. */
const CRAWL_MS = 450;
let lastCrawl = 0;

function onKey(e: KeyboardEvent): void {
  // Any key stops a walk under way (the skill menu's), and does nothing else.
  if (session.field.busy) {
    session.field.cancelWalk();
    e.preventDefault();
    return;
  }
  if (menu.show && menuKey(e)) {
    e.preventDefault();
    redraw();
    return;
  }
  // The travel map's list of places takes every key while it is open (typing filters it).
  if (st.mode === 'travel' && travelRef.value?.capturing()) {
    travelRef.value.key(e);
    return;
  }
  // The travel map of the deep's list of places takes every key while it is open.
  if (st.mode === 'deep' && deepRef.value?.capturing()) {
    deepRef.value.key(e);
    return;
  }
  if (e.code === 'KeyT' && !e.ctrlKey && !e.metaKey && hud.mode === 'play') {
    if (st.mode === 'local') session.toTravel();
    else if (st.mode === 'deep') session.deep.setDown();
    else session.toLocal();
    e.preventDefault();
    return;
  }
  // The travel map of the deep has keys of its own.
  if (st.mode === 'deep') {
    if (e.code === 'KeyS' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      background(session.save(), 'the game');
    } else deepRef.value?.key(e);
    return;
  }
  // The travel map has keys of its own.
  if (st.mode === 'travel') {
    if (e.code === 'KeyS' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      background(session.save(), 'the game');
    } else travelRef.value?.key(e);
    return;
  }
  const dir = DIR[e.code];
  // Sneaking (Shift+S), and setting or lifting a snare (P).
  if (hud.mode === 'play' && ((e.shiftKey && e.code === 'KeyS') || (!e.shiftKey && e.code === 'KeyP')) && !e.ctrlKey && !e.metaKey) {
    if (e.code === 'KeyS') session.senses.toggleSneak();
    else session.snareHere();
    e.preventDefault();
    redraw();
    return;
  }
  // Roofs: shown unless inside, always, or never (Shift+R, in turn).
  if (hud.mode === 'play' && e.code === 'KeyR' && e.shiftKey) {
    st.roofs = ROOF_MODES[(ROOF_MODES.indexOf(st.roofs) + 1) % ROOF_MODES.length];
    game.say(ROOF_WORDS[st.roofs]);
    e.preventDefault();
    redraw();
    return;
  }
  // On stairs or a ladder, < and > go up and down them (when not already looking up or down).
  if (hud.mode === 'play' && !st.view && (e.key === '<' || e.key === '>') && game.stairsHere(e.key === '<')) {
    if (game.climbStairs(e.key === '<')) game.refresh();
    else game.updateHud();
    e.preventDefault();
    redraw();
    return;
  }
  // Looking up and down the levels (a slice of the map); moving, or Esc, comes back.
  if (hud.mode === 'play' && (e.key === '<' || e.key === '>')) {
    st.view = Math.max(-4, Math.min(game.lookUpMost(), st.view + (e.key === '<' ? 1 : -1)));
    e.preventDefault();
    redraw();
    return;
  }
  if (st.view && hud.mode === 'play' && (dir || e.code === 'Escape')) {
    st.view = 0;
    if (!dir) {
      e.preventDefault();
      redraw();
      return;
    }
  }
  // Focused senses (Z; game/wanderer/focus.ts): hold still and attend, or stop; Esc stops too.
  if (hud.mode === 'play' && !e.shiftKey && !e.ctrlKey && !e.metaKey && (e.code === 'KeyZ' || (e.code === 'Escape' && session.focus.on))) {
    st.view = 0;
    session.focus.toggle();
    e.preventDefault();
    redraw();
    return;
  }
  if (hud.mode === 'look' && e.code === 'Semicolon' && game.cursor) {
    const [cx, cy] = game.cursor;
    hud.mode = 'play';
    game.cursor = null;
    openMenuAt(cx, cy);
    e.preventDefault();
    redraw();
    return;
  }
  if (hud.mode === 'menu') {
    hud.mode = 'play';
    if (dir) openMenuAt(game.px + dir[0], game.py + dir[1]);
    else if (e.code === 'Period' || e.code === 'Numpad5' || e.code === 'Clear' || e.code === 'Semicolon') openMenuAt(game.px, game.py);
    else game.say('Never mind.');
    e.preventDefault();
    redraw();
    return;
  }
  if (hud.mode === 'look') {
    if (dir && game.cursor) {
      game.cursor = [game.cursor[0] + dir[0] * (e.shiftKey ? 5 : 1), game.cursor[1] + dir[1] * (e.shiftKey ? 5 : 1)];
      hud.look = game.describe(game.cursor[0], game.cursor[1]);
    } else if (e.code === 'Enter' && game.cursor && screen.inspect(game.cursor)) {
      // Enter on a person looks them over (and the looking goes on).
    } else if (e.code === 'Escape' || e.code === 'KeyX' || e.code === 'Enter') {
      hud.mode = 'play';
      game.cursor = null;
    } else return;
    e.preventDefault();
    redraw();
    return;
  }
  if (hud.mode === 'talk') {
    if (dir) session.talking.to(dir[0], dir[1]);
    else game.say('You say nothing.');
    hud.mode = 'play';
    e.preventDefault();
    redraw();
    return;
  }
  if (hud.mode === 'cut') {
    if (dir) session.cutBrush(dir[0], dir[1]);
    else game.say('You put your blade away.');
    hud.mode = 'play';
    e.preventDefault();
    redraw();
    return;
  }
  if (hud.mode === 'open' || hud.mode === 'close') {
    if (dir) {
      game.toggle(game.px + dir[0], game.py + dir[1], hud.mode === 'open');
      game.refresh();
    }
    hud.mode = 'play';
    e.preventDefault();
    return;
  }
  if (dir) {
    // Crawling (no use of the legs left: actors/health.ts): no running, and each drag forward takes a moment.
    const crawl = game.crawling();
    if (crawl && performance.now() - lastCrawl < CRAWL_MS) {
      e.preventDefault();
      return;
    }
    if (crawl) lastCrawl = performance.now();
    if (e.shiftKey && crawl) game.say('You cannot run: you can only crawl.');
    else if (e.shiftKey) background(session.field.run(dir[0], dir[1]), 'running');
    else if (game.move(dir[0], dir[1])) game.refresh();
    else game.updateHud();
  } else if (e.code === 'Period' || e.code === 'Numpad5' || e.code === 'Clear') {
    game.wait();
    game.refresh();
  } else if (e.code === 'Comma' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
    // Taking up the top thing underfoot (game/field/pickup.ts).
    pickUpHere(session);
  } else if (e.code === 'KeyA' && !e.shiftKey) {
    session.startCut();
  } else if (e.code === 'Semicolon' && !e.ctrlKey && !e.metaKey) {
    // The skill menu (as a right-click), for a tile beside or underfoot.
    hud.mode = 'menu';
    game.say('Do what, and where? (a direction, or ; or . for here)');
  } else if (e.code === 'KeyS' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
    // Searching about for traps, hidden doors and caches (game/below/hidden.ts), as the skill menu's.
    background(session.field.act('search', game.px, game.py).then(() => redraw()), 'searching');
  } else if (e.code === 'KeyE' && e.shiftKey && !e.ctrlKey && !e.metaKey) {
    // Eating something carried, the next ready to eat (game/wanderer/body-care.ts).
    session.body.eatSomething();
    session.redraw();
  } else if (e.code === 'KeyE' && !e.ctrlKey && !e.metaKey) {
    session.talking.start();
  } else if (e.code === 'KeyO') {
    hud.mode = 'open';
    game.say('Open in which direction?');
  } else if (e.code === 'KeyC') {
    hud.mode = 'close';
    game.say('Close in which direction?');
  } else if (e.code === 'KeyQ') {
    session.body.drinkHere();
  } else if (e.code === 'KeyW' && !e.ctrlKey && !e.metaKey) {
    session.body.washHere();
  } else if ((e.code === 'KeyV' && e.shiftKey) || e.code === 'Enter' || e.code === 'NumpadEnter') {
    // The place the wanderer stands in: its scene, here on foot (a village's too).
    if (!screen.openPlaceScene() && e.code !== 'Enter' && e.code !== 'NumpadEnter') game.say('There is nothing here to be had: stand in an inn, a tavern, a shop, a market or a temple.');
  } else if (e.code === 'KeyV' && hud.halls) {
    // Below the land in a delve or a grey dwarf hold: its hall view (U4).
    background(screen.openCity(`${hud.halls.id}~halls`), 'the game');
  } else if (e.code === 'KeyV' && hud.town) {
    background(screen.openCity(hud.town.id), 'the game');
  } else if (e.code === 'KeyX') {
    hud.mode = 'look';
    game.cursor = [game.px, game.py];
    hud.look = game.describe(game.px, game.py);
  } else if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') {
    st.zoom = Math.min(4, st.zoom + 1);
  } else if (e.key === '-' || e.code === 'NumpadSubtract') {
    st.zoom = Math.max(1, st.zoom - 1);
  } else if (e.code === 'KeyS' && (e.ctrlKey || e.metaKey)) {
    background(session.save(), 'the game');
  } else return;
  e.preventDefault();
  redraw();
}

const ro = new ResizeObserver(() => redraw());

onMounted(async () => {
  await renderer.init(el.value!);
  rain.mount(el.value!);
  const n = await tiles.load(import.meta.env.BASE_URL);
  // (A note for whoever is drawing the tiles: not for players.)
  if (import.meta.env.DEV) tilesetNote.value = n
    ? `Tileset: ${tiles.drawn.size} drawn${tiles.standIns.size ? `, ${tiles.standIns.size} stood in for` : ''}, the rest placeholders.`
    : 'Placeholder tiles (no tileset in public/tileset).';
  screen.onKey = (e) => {
    onKey(e);
    return false;
  };
  screen.captures = () => (st.mode === 'travel' && !!travelRef.value?.capturing()) || (st.mode === 'deep' && !!deepRef.value?.capturing());
  ro.observe(el.value!);
  ready = true;
  game.refresh();
  redraw();
  if (import.meta.env.DEV) Object.assign(window, { __renderer: renderer });
});

onBeforeUnmount(() => {
  gone = true;
  if (frame) cancelAnimationFrame(frame);
  session.onRedraw = () => {};
  screen.onKey = () => false;
  screen.captures = () => false;
  ro.disconnect();
  renderer.app.destroy(true);
  rain.destroy();
});
</script>

<template>
  <div class="play">
    <div v-show="st.mode === 'local'" ref="el" class="map" @pointermove="onPointer" @pointerleave="onPointerOut" @contextmenu="onContext" @pointerdown="closeMenu($event)" />
    <!-- A spell of work under way (game/field/fieldcraft.ts, work): what, and a way to stop it. -->
    <div v-if="hud.task && st.mode === 'local'" class="task-banner">
      <span>{{ hud.task }}...</span>
      <button @click="session.field.cancelWalk()">Stop (any key)</button>
    </div>
    <div
      v-if="menu.show && st.mode === 'local' && screen.active"
      class="skill-menu"
      :style="{ left: `${menu.x}px`, top: `${menu.y}px`, transform: `translate(${menu.left ? '-100%' : '0'}, ${menu.up ? '-100%' : '0'})` }"
      @contextmenu.prevent
    >
      <button v-for="(a, i) in menuCan" :key="a.id" :class="{ cur: i === menu.pick }" @click="pickAction(a)">
        <kbd v-if="a.key">{{ a.key }}</kbd> {{ a.label }}
      </button>
      <template v-if="menuCannot.length">
        <button class="more" @click="menu.all = !menu.all">{{ menu.all ? 'Hide' : 'Show' }} what cannot be done now ({{ menuCannot.length }}) <kbd>Tab</kbd></button>
        <template v-if="menu.all">
          <button v-for="a in menuCannot" :key="a.id" class="off" :title="a.why ?? ''" @click="pickAction(a)">
            {{ a.label }}<span class="why">{{ a.why }}</span>
          </button>
        </template>
      </template>
    </div>
    <TravelView
      v-if="st.mode === 'travel'"
      class="map"
      ref="travelRef"
      :travel="session.travel"
      :starts="app.state.starts"
      :request-tile="app.worker.requestTile"
      :request-area="app.worker.requestArea"
      :survey="session.survey"
      :request-plan="app.worker.plan"
      :player="session.player"
      :hunt="session.hunt"
      :herbs="session.herbs"
      :wayfaring="session.wayfaring"
      :camps="session.campsAway"
      :destinations="() => [...session.quests.destinations(), ...session.rivals.destinations(), ...session.menaces.destinations(), ...session.village.destinations(), ...session.campaigns.destinations(), ...session.warband.destinations(), ...session.cataclysm.destinations(), ...session.fey.courts.destinations()]"
      :magic-marks="() => session.magic.looseEnds.marks()"
      :left-marks="() => session.traces.marks()"
      :fire-marks="() => session.fires.travelMarks()"
      :known-way="(id: string) => session.deep.mouthKnown(id)"
      :at-sea="() => session.voyages.active"
      :by-land="() => session.voyages.v?.kind === 'caravan'"
      :hazards="() => session.hazards.marks()"
      @zoom-in="session.toLocal()"
      @camp="screen.showCamp()"
      @change="journeyTick++"
      @fold-log="foldLog"
      :dark="st.darkness"
      :region="hud.region"
    >
      <MessageLog :log="hud.log" :folded="logFolded" @fold="foldLog" />
    </TravelView>
    <DeepView v-else-if="st.mode === 'deep'" ref="deepRef" class="map" :deep="session.deep" @set-down="session.deep.setDown()" @fold-log="foldLog">
      <MessageLog :log="hud.log" :folded="logFolded" @fold="foldLog" />
    </DeepView>
    <MessageLog v-else :log="hud.log" :folded="logFolded" @fold="foldLog" />
    <div
      v-if="tip.show && !menu.show && st.mode === 'local' && screen.active"
      class="tile-tip"
      :style="{ left: `${tip.x}px`, top: `${tip.y}px`, transform: `translate(${tip.left ? '-100%' : '0'}, ${tip.up ? '-100%' : '0'})` }"
    >
      <div v-if="hud.mode === 'look'" class="head">Looking (Esc to stop)</div>
      <div v-for="(l, i) in hud.look" :key="i">{{ l }}</div>
    </div>
    <aside class="panel">
      <div v-if="st.name" class="who">
        <Portrait v-if="st.portrait" :spec="st.portrait" title="Your character (@)" @click="screen.showSheet()" />
        <div>
          <a href="#" @click.prevent="screen.showSheet()">{{ st.name }}</a>
          <span class="dim">{{ st.line }}</span>
        </div>
      </div>
      <SkyDial v-if="st.sky" :sky="st.sky" :clock="hud.clock" :words="st.weather" />
      <div v-else class="clock">{{ hud.clock }}</div>
      <div v-if="st.needs.length" class="needs">
        <div v-for="n in st.needs" :key="n.id" class="need" :class="{ bad: n.bar < 0.35, warn: n.bar < 0.6, link: n.id === 'health' }" :title="n.id === 'health' ? 'Your wounds and first aid (D)' : ''" @click="n.id === 'health' && !st.dead && screen.showHealth()">
          <span class="nl">{{ n.label }}</span>
          <span class="nb"><span :style="{ width: `${Math.round(n.bar * 100)}%` }" /></span>
          <span class="nw">{{ n.word }}</span>
        </div>
      </div>
      <div v-if="st.party.length" class="needs">
        <div v-for="c in st.party" :key="c.id" class="need link" :class="{ bad: c.bar < 0.35, warn: c.bar < 0.6 }" :title="`${c.name}: ${c.word}${c.waits ? ', waiting' : ''} (Shift+O)`" @click="screen.showParty()">
          <span class="nl">{{ c.name }}</span>
          <span class="nb"><span :style="{ width: `${Math.round(c.bar * 100)}%` }" /></span>
          <span class="nw">{{ c.waits ? 'waiting' : c.doing || c.word }}</span>
        </div>
      </div>
      <div class="place">{{ hud.place }}</div>
      <div v-if="st.mode === 'deep'" class="where">{{ deepHere }}</div>
      <div v-else-if="!journey" class="where">{{ hud.where }}</div>
      <div v-else class="journey">
        <div v-if="journey.here" class="where">{{ journey.here.charAt(0).toUpperCase() + journey.here.slice(1) }}</div>
        <template v-if="journey.dest">
          <div><span class="dim">{{ journey.running ? 'Travelling to' : 'Bound for' }}</span> {{ journey.dest }}</div>
          <div v-if="journey.w" class="dim">{{ journey.w.far }}; {{ journey.w.when }}</div>
          <div v-for="(n, i) in journey.w?.notes ?? []" :key="i" class="note">{{ n.charAt(0).toUpperCase() + n.slice(1) }}.</div>
        </template>
        <div v-else class="dim">No journey planned: G for a list of places, X to point on the map.</div>
      </div>
      <div v-if="st.view" class="clock">Looking {{ Math.abs(st.view) === 1 ? 'a level' : `${Math.abs(st.view)} levels` }} {{ st.view > 0 ? 'up' : 'down' }} (&lt; and &gt;; Esc to come back)</div>
      <div v-if="focusLine" class="clock">{{ focusLine }}</div>
      <div v-if="hud.loading" class="clock">Making {{ hud.loading }} chunk{{ hud.loading === 1 ? '' : 's' }} of the map</div>
      <div v-if="st.dead" class="actions">
        <div class="dead">{{ st.dead.name }} is dead, of {{ st.dead.cause }}.</div>
        <button class="primary" @click="screen.app.toTitle()">Return to the title</button>
      </div>
      <div v-else class="actions">
        <button v-if="st.mode === 'local'" @click="session.toTravel()">{{ session.deep.inDeep() ? 'The deep' : 'Travel map' }} <kbd>T</kbd></button>
        <button v-else-if="st.mode === 'deep'" @click="session.deep.setDown()">Set down here <kbd>T</kbd></button>
        <button v-else @click="session.toLocal()">Back on foot <kbd>T</kbd></button>
        <button v-if="screen.player" @click="screen.showInventory()">Inventory <kbd>I</kbd></button>
        <button v-if="screen.player" @click="screen.showHealth()">Health <kbd>D</kbd></button>
        <button v-if="screen.player && st.mode === 'local'" @click="screen.showCamp()">Camp <kbd>Shift+C</kbd></button>
        <button v-if="st.mode === 'local' && hud.here" @click="screen.openPlaceScene()">{{ hud.here.name }} <kbd>Enter</kbd></button>
        <button v-if="st.mode === 'local' && hud.halls" @click="screen.openCity(`${hud.halls.id}~halls`)">View the halls of {{ hud.halls.name }} <kbd>V</kbd></button>
        <button v-else-if="st.mode === 'local' && hud.town" @click="screen.openCity(hud.town.id)">View {{ hud.town.name }} <kbd>V</kbd></button>
        <button v-if="(session.warband.b || session.reign.d.offer || session.crown.d) && (st.mode === 'local' || st.mode === 'travel')" @click="session.host.warband?.()">Your company <kbd>Shift+J</kbd></button>
        <button @click="screen.showKeys()">Keys <kbd>?</kbd></button>
      </div>
      <div class="foot">
        <span>{{ tilesetNote }}</span>
        <span class="btns">
          <button :disabled="st.saving || !!st.dead" @click="session.save()">Save</button>
          <button @click="session.exportNow()">Export</button>
          <button title="Save, and go back to the title" @click="session.leave()">Exit</button>
        </span>
      </div>
    </aside>
  </div>
</template>
