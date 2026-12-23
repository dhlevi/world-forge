/**
 * The crafting window (Shift+M; docs/design/crafting.md; game/crafting.ts): every recipe the wanderer knows,
 * by craft, with what each needs, what is missing, the chance and the time; made once or a number of
 * times. The work is done on the map with the clock running (the window closes for it, and opens
 * again when it is done).
 */
import type { Pictured } from './item-icons';
import { reactive } from 'vue';
import { Screen } from '../engine/screens';
import { background } from '../app/errors';
import type { Actor } from '../actors/actor';
import { itemName } from '../actors/items/item';
import { ITEM } from '../actors/items/defs';
import { CRAFT_NAMES, inputWords, outputWords, skillName, BENCHES, OWN_ONLY } from '../rules/crafting';
import type { CraftOption } from '../game/crafting';
import type { PlayScreen } from './play';
import CraftingView from './views/CraftingView.vue';

/** A recipe as a row of the window. */
export interface CraftRow {
  key: string;
  name: string;
  craft: string;
  uses: string;
  gives: string;
  /** What it makes (or works on), to be pictured. */
  icon: Pictured | null;
  tools: string;
  skill: string;
  chance: number;
  minutes: number;
  why: string | null;
  about?: string;
  /** A taught recipe not yet learnt (docs/design/crafting.md, Learning). */
  unlearnt?: 'workout' | 'teach';
}


export class CraftingScreen extends Screen {
  readonly view = CraftingView;
  popup = true;
  /** The tab last looked at (the skill), kept while the game runs. */
  private static lastTab = '';
  readonly state = reactive({ message: '', version: 0, times: {} as Record<string, number>, ready: false, tab: CraftingScreen.lastTab });

  /** Shows the recipes of a skill. */
  setTab(skill: string): void {
    this.state.tab = skill;
    CraftingScreen.lastTab = skill;
  }

  constructor(readonly play: PlayScreen, readonly actor: Actor) {
    super();
  }

  enter(): void {
    this.whileOpen(this.actor.watch(() => this.state.version++));
  }

  /** The rows, the ones that can be made first within each craft. */
  rows(): CraftRow[] {
    void this.state.version;
    const opts: CraftOption[] = this.play.session.crafting.options();
    const rows = opts.map(({ key, plan: p, unlearnt }) => {
      const r = p.r;
      const tools = (r.tools ?? []).map((t, i) => {
        const got = p.tools[i];
        if (got) return `${got.item ? itemName(got.item) : `the bench's ${ITEM.get(got.id)?.name ?? got.id}`}${got.makeshift ? ' (makeshift)' : ''}`;
        return t.any.map((id) => ITEM.get(id)?.name ?? id).join(' or ');
      }).join(', ');
      return {
        key,
        name: p.target ? `${r.name}: ${itemName(p.target)}` : r.name,
        craft: r.craft,
        uses: r.setting ? `${inputWords(r)}${p.target ? `, and the ${itemName(p.target)}` : ''}` : p.target ? itemName(p.target) : inputWords(r) || 'nothing',
        gives: r.setting ? (p.target ? `the ${itemName(p.target)}, set with the stone` : 'a piece set with the stone') : outputWords(r),
        icon: p.target ?? (r.outputs?.length ? { def: r.outputs[0].item, qty: r.outputs[0].qty ?? 1 } : null),
        tools: tools || 'none',
        skill: skillName(r.skill),
        chance: p.chance,
        minutes: Math.round(p.seconds / 60),
        why: p.why,
        ...(r.about ? { about: r.about } : {}),
        ...(unlearnt ? { unlearnt } : {}),
      };
    });
    const order = Object.keys(CRAFT_NAMES);
    return rows.sort((a, b) => (order.indexOf(a.craft) - order.indexOf(b.craft)) || (a.why ? 1 : 0) - (b.why ? 1 : 0));
  }

  /** The bench hired here, said. */
  bench(): string | null {
    void this.state.version;
    return this.play.session.crafting.benchWords();
  }

  /** The benches there are, for the help line. */
  benchNames(): string {
    // (An oven or a kiln is no craftsman's to hire: those are built at a homestead.)
    return Object.entries(BENCHES).filter(([id]) => !OWN_ONLY.has(id)).map(([, b]) => b.name).join(' and ');
  }

  /** Makes a thing so many times: the window closes while the work goes on, and opens again after. */
  make(key: string): void {
    const times = Math.max(1, Math.min(20, Math.round(this.state.times[key] ?? 1)));
    const s = this.play.session;
    this.close();
    background(s.crafting.make(key, times).then((n) => {
      s.redraw();
      if (n === times && !s.state.dead) this.play.showCrafting();
    }), 'crafting');
  }

  /** Works out a taught recipe alone (the window closes while it is done). */
  workOut(key: string): void {
    const s = this.play.session;
    this.close();
    background(s.crafting.workOut(key).then(() => s.redraw()), 'working out');
  }

  key(e: KeyboardEvent): boolean {
    if (e.code === 'Escape' || (e.code === 'KeyM' && e.shiftKey)) {
      this.close();
      return true;
    }
    return false;
  }
}
