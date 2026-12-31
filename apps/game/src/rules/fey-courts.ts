/** The faeries' hidden villages and their courts' work (docs/design/fey.md, N60b; game/fey/courts.ts). Proposed numbers, to tune in play. */
import type { Court, FeyKind } from './fey';

/** How likely a settlement has a ring near it, and how far out (km). */
export const RING = {
  chance: 0.45, km: [1.5, 4] as [number, number], name: 'a ring of mushrooms',
  seen: 'There is a ring of mushrooms in the grass, quite round. Nothing has grazed inside it. Even the wind seems to go about.',
};
/** So far (tiles) from the middle, one has left. */
export const AWAY = 17;
/** What one of them wants of one's regard, to tell the way; and a lord, to give work, and a gift for nothing. */
export const TOLD_AT = 12, WORK_AT = 0, BOON_AT = 60;
/** The days a meal and a dance take, of a stranger and of a friend; and what the dance is worth. */
export const TABLE = { friend: 0, days: [1, 2] as [number, number] };
export const DANCE = { friend: 1, days: [3, 9] as [number, number], regard: 8 };
/** What work is worth: done; bungled; not done, and lied of; owned to; caught in the lie; given up. And the days till there is more. */
export const WORTH = { done: 14, botched: 3, lied: 6, owned: -4, caught: -20, failed: -12 };
export const REST_D = 1;
export const COURT_WORK: Record<Court, string[]> = { seelie: ['fs_axe', 'fs_bell', 'fs_cup'], unseelie: ['fu_name', 'fu_prank', 'fu_cup'] };

/** The part a village's lord or lady has in it (their `role`). */
export const LORDLY = 'lord of the ring';

type Put = [number, number, string];
const about = (n: number, r: number, name: string, turn = 0): Put[] => Array.from({ length: n }, (_, i) => [Math.round(Math.cos(((i + turn) * 2 * Math.PI) / n) * r), Math.round(Math.sin(((i + turn) * 2 * Math.PI) / n) * r), name]);
const TABLES: Put[] = [-6, -5, -4, 4, 5, 6].flatMap((x): Put[] => [[x, 7, 'table'], [x, 8, 'bench'], [x, 6, 'bench']]);
/** What stands about the ring when one has stepped into it: [dx, dy, object]. */
export const VILLAGE: Record<Court, Put[]> = {
  seelie: [[0, -9, 'throne'], ...about(8, 13, 'mushroom_giant', 0.5), ...about(8, 9, 'candle', 0.5), ...TABLES, ...about(20, 11, 'flowers'), ...about(14, 6, 'flowers', 0.3)],
  unseelie: [[0, -9, 'throne'], ...about(6, 13, 'mushroom_giant', 0.5), ...about(6, 13, 'tree_dead'), ...about(8, 9, 'candle', 0.5), ...TABLES, ...about(20, 11, 'rime'), ...about(14, 6, 'rime', 0.3)],
};
export const HALL = {
  /** Who is there: the lord or lady the first of them. */
  folk: { seelie: ['faerie', 'faerie', 'satyr', 'nymph_wood', 'pixie', 'faerie'], unseelie: ['faerie', 'faerie', 'nixie', 'boggart', 'knocker', 'faerie'] } satisfies Record<Court, FeyKind[]> as Record<Court, FeyKind[]>,
  enter: {
    seelie: 'You step over. There is music, and you think that it had been going on for some time and that you had only not been listening. There are lights, and doors in the mushrooms, and everybody has turned to look at you.',
    unseelie: 'You step over, and it is cold. There are blue lights in the dead trees, and a table laid, and everybody at it has stopped with the cup half way. Then somebody laughs, and they all go on.',
  } as Record<Court, string>,
  leave: { seelie: 'The music stops, or you have stopped hearing it. There is a ring of mushrooms in the grass.', unseelie: 'The lights go out, one after another, politely. There is a ring of mushrooms in the grass.' } as Record<Court, string>,
  lord: {
    seelie: { is: 'I sit here, and the summer goes round me. There is generally somebody who does. Just now it is I.', greets: ['Sit by me. No, here. They will all be so annoyed.', 'A guest! And on two feet, and in such boots. You may come up. You may even stay, but I should ask how long first.'] },
    unseelie: { is: 'I had a name once, and lent it to a winter. It never came back; but the winter does.', greets: ['There you are. I had them keep you a place out of the draught.', 'Somebody has let the warm in. Come here, and let us see whose fault you are.'] },
  } as Record<Court, { is: string; greets: [string, string] }>,
  same: 'The moon has hardly moved.',
  gone: 'There is dust on your boots, and somebody\'s spider has been busy between them. It has been {days}.',
  barred: 'You step over, and somebody turns you round by the shoulders, and round, and round. When you can stand, it is this time tomorrow, and you are outside the ring.',
  eaten: 'Eat, eat! It is all quite real. It was, at any rate, when we took it.',
  danced: 'You dance well, for somebody with only the two feet. Again! No? You have been saying "one more" for some time, you know.',
};
