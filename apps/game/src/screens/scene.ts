/**
 * A place's scene in the middle of the screen (backlog I5 and I8, as Darklands shows its places):
 * a picture of the kind of place above its description and what can be done there, each with a
 * key. It opens over the city view's plan on arriving at a place, and on foot in the place itself
 * (Enter or Shift+V); closing it (Esc) goes back to the plan or the map. Screens it opens (a shop,
 * lessons, the notice board) open over it and come back to it.
 */
import { reactive } from 'vue';
import { Screen } from '../engine/screens';
import { TALK_KEYS } from '../game/town/conversation';
import type { PlaceScene, SceneAction } from './place-scene';
import SceneView from './views/SceneView.vue';
import { scrollKeys, scroller } from './scroll-keys';

export class SceneScreen extends Screen {
  readonly view = SceneView;
  popup = true;
  readonly state = reactive({ version: 0 });

  constructor(readonly scene: PlaceScene, private readonly onClose: () => void = () => {}) {
    super();
  }

  /** The deeds on offer now, each with its key (1 to 9, 0, then letters). */
  get shown(): (SceneAction & { key: string })[] {
    void this.state.version;
    return this.scene.actions().map((a, i) => ({ ...a, key: TALK_KEYS[i] ?? '' }));
  }

  get lines(): string[] {
    void this.state.version;
    return this.scene.lines;
  }

  /** Does a deed; the scene stays open to show what came of it (unless the deed left the place). */
  act(id: string): void {
    const a = this.scene.actions().find((x) => x.id === id);
    if (!a || a.disabled) return;
    this.scene.act(id);
    this.state.version++;
    // Walking in or leaving takes the party elsewhere: the scene has nothing more to show.
    if (id === 'walk' || id === 'leave' || id === 'call') this.close();
  }

  /** Shown again (a shop or lessons closed over it): what it offers may have changed. */
  resume(): void {
    this.state.version++;
  }

  close(): void {
    super.close();
    this.onClose();
  }

  key(e: KeyboardEvent): boolean {
    // The list of deeds scrolls by the arrows and the page keys when it is longer than the popup.
    if (scrollKeys(e, scroller('.scene .acts'))) return true;
    if (e.code === 'Escape') {
      this.close();
      return true;
    }
    const k = /^Digit([0-9])$/.exec(e.code)?.[1] ?? /^Key([A-Z])$/.exec(e.code)?.[1]?.toLowerCase();
    if (k && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
      const a = this.shown.find((x) => x.key === k);
      if (a && !a.disabled) this.act(a.id);
    }
    return true;
  }
}
