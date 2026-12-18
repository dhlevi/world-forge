/**
 * Hospitals (backlog W12): a city's hospital, a large town's infirmary, or a temple's house of
 * healing (core towns/naming.ts), kept by physicians, a surgeon and nurses, or by the brothers or
 * sisters of the faith, with the sick in its wards (core people/residents.ts). In the in-town view
 * (screens/place-scene.ts) the wanderer may:
 *
 * - **be looked over:** an illness named, and the house's care for five days (immunity the faster);
 * - **have their wounds dressed:** every wound cleaned, stitched, splinted, bandaged and poulticed
 *   as it needs, well (rules/treatment.ts, careFor), at the surgeon's price for each;
 * - **take a bed in the ward** for the night: a bed, and a draught in the night for the sick.
 *
 * A house of healing kept by the faith asks nothing, and takes alms. On foot, the hospital's
 * people look the wanderer over and dress wounds in talk, as other healers do (game/town/conversation.ts).
 */
import { Illness } from '../../actors/illness';
import { Inventory } from '../../actors/items/inventory';
import { moneyText } from '../../actors/components/index';
import { careFor } from '../../rules/treatment';
import type { PlaySession } from '../session';

/** What it asks to look the sick over, and for a bed for the night (copper); alms given. */
export const HOSP_LOOK = 10, HOSP_BED = 4, ALMS = 5;
/** A house kept by the faith, by its name. */
export const KEPT_BY_FAITH = /House of Healing|Hospice|Almonry|Sisters/;
/** How well its people dress wounds (0 to 1). */
const CARE = 0.9;

export interface HospitalAction {
  id: 'h-look' | 'h-wounds' | 'h-bed' | 'h-alms';
  label: string;
  disabled?: string;
}

export class Hospital {
  constructor(private readonly s: PlaySession, readonly name: string) {}

  get faith(): boolean {
    return KEPT_BY_FAITH.test(this.name);
  }

  private copper(): number {
    return this.s.player?.get(Inventory)?.money() ?? 0;
  }

  private pay(c: number): boolean {
    return c <= 0 || (this.s.player?.get(Inventory)?.pay(c) ?? false);
  }

  actions(): HospitalAction[] {
    const a = this.s.player, broke = (c: number) => (this.copper() < c ? `You have ${moneyText(this.copper())}.` : undefined);
    const look = this.faith ? 0 : HOSP_LOOK, bed = this.faith ? 0 : HOSP_BED;
    // The brothers and sisters of a faith that fears magic will not tend a known mage (docs/design/religion.md, R3).
    const refuse = this.faith ? this.s.devotion.clergyRefuse() ?? undefined : undefined;
    if (refuse) return [{ id: 'h-look', label: 'Ask to be looked over', disabled: refuse }];
    const out: HospitalAction[] = [{ id: 'h-look', label: `Ask to be looked over${look ? ` (${moneyText(look)})` : ''}`, disabled: broke(look) }];
    const care = a ? careFor(a, this.s.game.time, CARE, true) : { done: [], fee: 0 };
    const fee = this.faith ? 0 : care.fee;
    if (care.done.length) out.push({ id: 'h-wounds', label: `Have your wounds dressed${fee ? ` (${moneyText(fee)})` : ''}`, disabled: broke(fee) });
    out.push({ id: 'h-bed', label: `Take a bed in the ward for the night${bed ? ` (${moneyText(bed)})` : ''}`, disabled: broke(bed) });
    if (this.faith) out.push({ id: 'h-alms', label: `Give alms for the sick (${moneyText(ALMS)})`, disabled: broke(ALMS) });
    return out;
  }

  /** Does it; what is told (null: could not). */
  act(id: HospitalAction['id']): string | null {
    const s = this.s, a = s.player, ill = a?.get(Illness), now = s.game.time;
    if (!a) return null;
    switch (id) {
      case 'h-look': {
        if (!this.pay(this.faith ? 0 : HOSP_LOOK)) return null;
        s.advance(30 * 60);
        const who = this.faith ? 'A sister of the house' : 'A physician';
        const said = ill ? ill.assess(who) : `${who} finds nothing wrong with you.`;
        if (ill?.cases.length) ill.treat(now + 5 * 86400);
        const wounds = careFor(a, now, CARE, true).done.length > 0;
        a.changed();
        return `${said}${ill?.cases.length ? ' You are given a draught to take morning and night, and told to rest.' : ''}${wounds ? ' Your wounds want dressing, too.' : ''}`;
      }
      case 'h-wounds': {
        if (!this.pay(this.faith ? 0 : careFor(a, now, CARE, true).fee)) return null;
        const done = careFor(a, now, CARE).done;
        if (!done.length) return 'There is nothing to dress.';
        s.advance(Math.max(15, done.length * 15) * 60);
        return `${this.faith ? 'A sister' : 'The surgeon'} sees to you: ${done.join('; ')}.`;
      }
      case 'h-bed': {
        // A night in the ward: sleep in a bed until seven, the sick cared for.
        if (!this.pay(this.faith ? 0 : HOSP_BED)) return null;
        const day = 86400, seven = 7 * 3600;
        let wake = Math.floor(now / day) * day + seven;
        while (wake < now + 6 * 3600) wake += day;
        if (ill?.cases.length) ill.treat(wake + day);
        s.body.sleep(Math.round((wake - now) / 3600), 1);
        return `You sleep in a narrow bed in the long ward, among the coughs and murmurs of the sick${ill?.cases.length ? '; the nurses bring you a draught in the night' : ''}.`;
      }
      case 'h-alms':
        if (!this.pay(ALMS)) return null;
        return 'You drop the coins in the box by the door. A sister thanks you and blesses you.';
    }
  }
}
