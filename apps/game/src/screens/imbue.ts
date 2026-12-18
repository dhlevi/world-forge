/**
 * The imbuing window (from the cast window, or an artificer's: docs/design/magic.md, Stage M3;
 * game/magic/imbuing.ts): a spell, the way it is to act, the thing to lay it in and the anchor to hold it
 * (a gemstone, a relic, or a rune cut in the thing), with the complexity against what the anchor
 * holds, the chance of cracking it, the roll, the hours and the cost. At an artificer's, their
 * spells are offered, and the work is theirs, for a fee.
 */
import { reactive } from 'vue';
import { Screen } from '../engine/screens';
import { background } from '../app/errors';
import type { SpellData } from '../actors/components';
import { Inventory } from '../actors/items/inventory';
import { itemName } from '../actors/items/item';
import { anchorOf, anchorWords, MODES, modeWhy, takesRune, type ImbueMode } from '../rules/imbuing';
import type { ImbueOrder, ImbuePlan } from '../game/magic/imbuing';
import type { SitePlace } from '../worker/protocol';
import type { PlayScreen } from './play';
import ImbueView from './views/ImbueView.vue';

export class ImbueScreen extends Screen {
  readonly view = ImbueView;
  popup = true;
  readonly state = reactive({ spell: 0, mode: 'use' as ImbueMode, vessel: '', anchor: '', message: '', version: 0 });

  /** `artificer`: the place whose artificer does the work, to order. */
  constructor(readonly play: PlayScreen, readonly artificer: SitePlace | null = null) {
    super();
    const sp = this.spells()[0];
    if (sp) this.state.mode = MODES.find((m) => !modeWhy(sp, m.id))?.id ?? 'use';
  }

  enter(): void {
    const a = this.play.player;
    if (a) this.whileOpen(a.watch(() => this.state.version++));
  }

  /** The spells to lay: the wanderer's, or the artificer's. */
  spells(): SpellData[] {
    const im = this.play.session.imbuing;
    return this.artificer ? im.orderSpells(this.artificer) : im.spells();
  }

  /** The ways the chosen spell can act, with why not. */
  modes(): { id: ImbueMode; label: string; why: string | null }[] {
    const sp = this.spells()[this.state.spell];
    return MODES.map((m) => ({ id: m.id, label: `${m.name} (${m.about})`, why: sp ? modeWhy(sp, m.id) : 'Choose a spell.' }));
  }

  /** The things that could take the spell in the chosen way. */
  vessels(): { uid: string; label: string }[] {
    void this.state.version;
    return this.play.session.imbuing.vessels(this.state.mode).map((it) => ({ uid: it.uid, label: itemName(it) }));
  }

  /** The anchors to hand, and a rune where the thing is metal. */
  anchors(): { id: string; label: string }[] {
    void this.state.version;
    const im = this.play.session.imbuing, out: { id: string; label: string }[] = [];
    for (const it of im.anchors()) {
      const a = anchorOf(it)!;
      out.push({ id: it.uid, label: `${itemName(it)} (${anchorWords(a.anchor, a.grade)})` });
    }
    const v = this.play.player?.get(Inventory)?.get(this.state.vessel);
    if (v && takesRune(v)) out.push({ id: 'rune', label: `A rune cut in the ${itemName(v)}` });
    return out;
  }

  order(): ImbueOrder | null {
    const sp = this.spells()[this.state.spell];
    return sp ? { spell: sp, mode: this.state.mode, vessel: this.state.vessel, anchor: this.state.anchor } : null;
  }

  plan(): ImbuePlan | null {
    void this.state.version;
    const o = this.order();
    return o ? this.play.session.imbuing.plan(o, !!this.artificer) : null;
  }

  /** Does the work (the wanderer's: the window closes while it is done), or has the artificer do it. */
  imbue(): void {
    const o = this.order(), s = this.play.session;
    if (!o) return;
    if (this.artificer) {
      const text = s.imbuing.order(this.artificer, o, (sec) => this.play.advance(sec));
      if (text) this.play.say(text);
      this.state.message = text;
      this.state.anchor = '';
      this.state.vessel = '';
      this.state.version++;
      return;
    }
    const p = this.plan();
    if (p?.why) {
      this.state.message = p.why;
      return;
    }
    this.close();
    background(s.imbuing.imbue(o).then(() => s.redraw()), 'imbuing');
  }

  key(e: KeyboardEvent): boolean {
    if (e.code !== 'Escape') return false;
    this.close();
    return true;
  }
}
