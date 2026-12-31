/**
 * What events leave behind them (docs/design/quests.md, What is left; backlog N62; game/events/traces.ts): what stands there, how long, and what
 * is said of it as it ages. Proposed numbers, to tune in play.
 */
export type TraceKind = 'cart' | 'burnt' | 'grave' | 'fold' | 'camp';
/** How the travel map draws them (components/WorldView.vue): these, and the villages burnt or fallen. */
export type TraceIcon = TraceKind | 'village';

export interface TraceDef {
  name: string;
  /** What stands there: [dx, dy, object]. */
  set: [number, number, string][];
  /** How long it is there (days). */
  days: number;
  /** What is said of it, from so many days old. */
  ages: [number, string][];
  /** On coming upon it. */
  seen: string;
}
export const TRACES: Record<TraceKind, TraceDef> = {
  cart: {
    name: 'a cart by the way', days: 45, set: [[0, 0, 'cart'], [1, 1, 'crate'], [-1, 1, 'sack']],
    ages: [[0, 'left where its wheel came off'], [4, 'picked over by whoever came by'], [20, 'down to its boards, with grass through them']],
    seen: 'There is the cart, down on one corner in the grass, and nobody with it.',
  },
  burnt: {
    name: 'a burnt-out house', days: 300, set: [[-2, -2, 'ruin_wall'], [-1, -2, 'ruin_wall'], [1, -2, 'ruin_wall'], [2, -2, 'ruin_wall'], [-2, -1, 'ruin_wall'], [2, 0, 'ruin_wall'], [-2, 1, 'ruin_wall'], [2, 1, 'ruin_wall'], [1, 2, 'ruin_wall'], [-1, 0, 'rubble'], [1, 0, 'rubble'], [0, -1, 'rubble'], [-1, 1, 'rubble']],
    ages: [[0, 'still warm underfoot'], [5, 'black, and wet, and stinking of it'], [60, 'with nettles coming up in the kitchen']],
    seen: 'That was a house. The walls stand about as high as your waist, and the hearth is the only thing in it that has not changed.',
  },
  grave: {
    name: 'a grave by the way', days: 3650, set: [[0, 0, 'grave']],
    ages: [[0, 'newly dug'], [30, 'settling, with a stone at its head'], [200, 'grown over']],
    seen: 'There is a new grave at the side of the way. Somebody has set a stone on it, and somebody else has scratched a name.',
  },
  fold: {
    name: 'an empty fold', days: 60, set: [[-2, -2, 'fence'], [-1, -2, 'fence'], [1, -2, 'fence'], [2, -2, 'fence'], [-2, 0, 'fence'], [2, -1, 'fence'], [2, 1, 'fence'], [0, 0, 'bones'], [-1, 1, 'bones'], [1, 0, 'bones']],
    ages: [[0, 'with what is left of the flock in it'], [8, 'with bones in it'], [30, 'falling in']],
    seen: 'The hurdles are down on one side. There is wool on them, and what is inside is for the crows.',
  },
  camp: {
    name: 'an army\'s old camp', days: 30, set: [[0, 0, 'fire_out'], [4, 2, 'fire_out'], [-4, 1, 'fire_out'], [2, -3, 'stake_fence'], [3, -3, 'stake_fence'], [-3, -3, 'stake_fence'], [-2, 3, 'bones'], [5, -1, 'crate'], [-5, -1, 'barrel']],
    ages: [[0, 'left this week'], [7, 'left some time since'], [20, 'nearly grass again']],
    seen: 'An army has slept here, and gone. The ground is trodden to mud between the dead fires, and nobody has taken down the stakes.',
  },
};
/** Seen from so far (km) on the travel map; laid on the ground from so near (tiles); done with from so near. */
export const PASSED_KM = 0.6, LAID = 60, AT = 3;
/** How likely one left lying by the road dies of it; and how many days a cart, or a camp, has anything left in it. */
export const DIES = 0.55, PICKED_D = 4;
/** What may be found there: [item, chance, up to how many]. */
export const FINDS: Record<'cart' | 'burnt' | 'camp', [string, number, number][]> = {
  cart: [['rope', 0.5, 1], ['cloth', 0.4, 2], ['flour', 0.5, 2], ['salt', 0.35, 1], ['ale', 0.35, 1], ['nails', 0.3, 1], ['candle', 0.4, 3]],
  burnt: [['nails', 0.8, 2], ['trinket', 0.25, 1], ['knife', 0.25, 1], ['coin_silver', 0.2, 3]],
  camp: [['supplies', 0.4, 1], ['firewood', 0.7, 2], ['bandages', 0.35, 1], ['ale', 0.3, 1], ['rope', 0.3, 1], ['arrows', 0.3, 8]],
};
