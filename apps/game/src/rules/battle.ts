/**
 * Battles and sieges as one of those in them (docs/design/armies.md, stage A5; game/war/battles.ts, game/war/sieges.ts): the moments of a
 * battle and what may be done in each, what one man can add to the whole, the fight on the ground, and a day's work in a siege.
 * Proposed numbers, to tune in play.
 */
import type { Grade } from '../actors/checks';

/** In the open; at a town's wall, going up it; and on it, keeping them off. */
export type Side = 'field' | 'storm' | 'wall';

export interface Way {
  sides: Side[];
  /** What a soldier is told; and what one with a say in it chooses. */
  told: string;
  label: string;
  /** A skill, or 'arms' (the best one has), 'bow', 'spell'. */
  skill: string;
  dc: number;
  merit: number;
  /** How much it counts for, against the other moments. */
  weight: number;
  /** How badly it may go for the one who does it. */
  risk: number;
  needs?: 'bow' | 'mount' | 'spell' | 'leads' | 'legend';
  good: string;
  ill: string;
}
const ANY: Side[] = ['field', 'storm', 'wall'];
export const WAYS: Record<string, Way> = {
  hold: { sides: ['field', 'wall'], told: 'Stand here. Shields up. Nobody goes forward, and nobody goes anywhere else.', label: 'Hold the line where it is thinnest', skill: 'arms', dc: 29, merit: 4, weight: 1, risk: 8, good: 'They come on, and stop, and lean. You lean back. After a while there is less of them to lean against.', ill: 'They come through beside you, and then they are behind you, and for a time nobody is facing the right way.' },
  banner: { sides: ['field'], told: 'You see that flag? I am tired of it. Go and get it.', label: 'Go for their banner', skill: 'arms', dc: 47, merit: 9, weight: 1.6, risk: 14, good: 'The man holding it will not let go, so you bring them both. All down the line you can hear them seeing it.', ill: 'You get near enough to see that it has been mended by somebody who could not sew. Then you are on your back.' },
  pull: { sides: ANY, told: '{friend} is down out there, and making a noise. Fetch him in.', label: 'Fetch in {friend}, who is down', skill: 'athletics', dc: 31, merit: 5, weight: 0.6, risk: 8, good: '{friend} is heavier than he looks, and talks the whole way.', ill: 'You get him as far as the ditch. He thanks you. He goes on thanking you for some time.' },
  shoot: { sides: ANY, told: 'You have a bow. I do not want to see you holding anything else.', label: 'Shoot where they are thickest', skill: 'bow', dc: 31, merit: 4, weight: 1, risk: 3, needs: 'bow', good: 'You stop looking at where they land. You can tell by the noise.', ill: 'The wind has changed, and nobody has told your arrows.' },
  carry: { sides: ['field', 'storm'], told: 'Run to the left and tell them to close up. If there is no left, come back and say so.', label: 'Carry word to the left, which has not seen it', skill: 'athletics', dc: 27, merit: 4, weight: 0.8, risk: 6, good: 'There is a left. You tell it. It closes up.', ill: 'You run to where the left was, and then to where it might be. By then it does not matter.' },
  rally: { sides: ANY, told: 'They are going. You have a loud voice. Use it.', label: 'Turn round those who are running', skill: 'leadership', dc: 35, merit: 7, weight: 1.3, risk: 6, needs: 'leads', good: 'You do not remember what you said. They tell you afterwards that it was mostly names.', ill: 'They look at you as they go by. One of them says sorry.' },
  ride: { sides: ['field'], told: 'You are mounted. Go round, and come at them from where they are not looking.', label: 'Ride round and come in on their flank', skill: 'riding', dc: 35, merit: 7, weight: 1.4, risk: 10, needs: 'mount', good: 'They are not looking. Then all of them are, which is what was wanted.', ill: 'There is a ditch. There is always a ditch. They had been looking, too.' },
  wounded: { sides: ANY, told: 'You know something about wounds? Then get back there. He has run out of hands.', label: 'See to the hurt, behind the line', skill: 'medicine', dc: 29, merit: 4, weight: 0.5, risk: 0, good: 'You tie what can be tied. Nine of them go back in, and most of them thank you first.', ill: 'There is too much of it. You tie what you can find the ends of.' },
  spell: { sides: ANY, told: 'You are the one who does things. Do one. Over there, please, not here.', label: 'Lay a working on them', skill: 'spell', dc: 33, merit: 8, weight: 2.4, risk: 5, needs: 'spell', good: 'There is a space in the middle of them that was not there before, and nobody wants to stand in it.', ill: 'It goes where you were looking and not where you meant. Some of your own have to put each other out.' },
  alone: { sides: ANY, told: '', label: 'Go in alone, ahead of everyone', skill: 'arms', dc: 64, merit: 14, weight: 4, risk: 18, needs: 'legend', good: 'They know who it is. You see them know. The ones in front would like to be the ones behind, and there is nowhere to put them.', ill: 'There are more of them than there are of you. It was always going to come down to that.' },
  ladder: { sides: ['storm'], told: 'Up. When you get to the top, stay there.', label: 'Be first up the ladder', skill: 'climbing', dc: 41, merit: 9, weight: 1.6, risk: 14, good: 'There is a face at the top, and it is more surprised than yours. You are on the wall. Somebody has to be.', ill: 'The ladder goes back from the wall, quite slowly, with all of you on it.' },
  ram: { sides: ['storm'], told: 'Get a hand on that beam and do not look up.', label: 'Put your shoulder to the ram', skill: 'athletics', dc: 31, merit: 5, weight: 1.1, risk: 8, good: 'On the thirtieth swing it sounds different. Everybody hears it, on both sides of the door.', ill: 'Something is poured. It was not water, and it was not cold.' },
  cover: { sides: ['storm'], told: 'Hold this over him while he works. If it is heavy, that is because it is working.', label: 'Hold a shield over those who dig', skill: 'shield', dc: 29, merit: 4, weight: 0.8, risk: 6, good: 'It fills up with arrows, and is hard to lift, and nobody under it is hit.', ill: 'You had it over the wrong one.' },
  poles: { sides: ['wall'], told: 'When one leans on the wall, push it off. Wait until it is full.', label: 'Push off the ladders', skill: 'athletics', dc: 29, merit: 5, weight: 1.2, risk: 8, good: 'You get the pole against the top rung, and two others get behind you, and there is a moment when it is standing straight up with everyone on it.', ill: 'They have put a hook on this one.' },
  stones: { sides: ['wall'], told: 'There is the heap. There they are. Start with the big ones.', label: 'Drop stones on those at the gate', skill: 'throwing', dc: 27, merit: 4, weight: 1, risk: 4, good: 'The ram stops. It starts again with different people. You have plenty of stones.', ill: 'You lean out to see where it went. So does somebody with a bow.' },
  shore: { sides: ['wall'], told: 'It is going. Put everything you can carry against it, and then yourself.', label: 'Shore up the gate', skill: 'carpentry', dc: 29, merit: 5, weight: 1.2, risk: 5, good: 'A cart, two doors, somebody\'s bed. It moves a finger\'s width each time, and then it does not.', ill: 'The bar breaks in the one place you had not looked at.' },
};
export const MOMENTS = 4, FIGHT_AT = 2;
/** From this rank (rules/soldiering.ts) one is asked and not told; and told, one may hang back instead: what it costs to be seen doing it. */
export const ASKED_RANK = 2, HANG = { dc: 31, regard: -6 } as const;

/** What a moment is worth by how it went, and what of its deeds is earned. */
export const WENT: Record<Grade, number> = { fine: 1, success: 0.6, near: 0.15, fail: -0.4, fumble: -0.8 };
export const EARNED: Record<Grade, number> = { fine: 1.5, success: 1, near: 0.5, fail: 0.2, fumble: 0 };
/** The wound, as a share of its risk. */
export const HURT: Record<Grade, number> = { fine: 0, success: 0.15, near: 0.45, fail: 0.8, fumble: 1 };
/** The fight on the ground: won, left unsettled, lost, run from. */
export const FRAY = { won: 1, even: 0.1, lost: -0.6, ran: -0.8, weight: 1.8, merit: 8, ranRegard: -8 } as const;
/** Each side in it; how far off is out of it (tiles); how long it lasts at most, and the breath after (s); the few left standing of a side that is broken; and the most of them upon the wanderer at once (on a legend, more). */
export const BAND = { mates: 9, foes: 12, away: 45, most: 600, after: 20, broken: 3, upon: 2, uponLegend: 5 };

/**
 * What one person can add to or take from a whole side (a share of what it is worth): next to nothing, for most. One whose name is enough
 * (by skill at arms, past 75), or a great mage, can do a good deal more.
 */
export function reach(arms: number, spell: number): number {
  const a = 0.01 + Math.min(75, arms) * 0.0003 + Math.max(0, arms - 75) * 0.006, m = spell < 50 ? spell * 0.0005 : 0.06 + (spell - 50) * 0.0044;
  return Math.min(0.3, Math.max(a, m));
}
export const LEGEND = 85;

/** How much better (or worse) those against one are, in skill, by how the two sides stand in number: they come on, and have the choosing of where. */
export const edge = (mine: number, theirs: number): number => Math.round(7 + Math.max(-7, Math.min(7, 4 * Math.log2(Math.max(1, theirs) / Math.max(1, mine)))));

/** A prisoner: the ransom by rank (copper), or the days till they are exchanged. */
export const ransom = (rank: number): number => 40 + 45 * rank;
export const HELD_D = 20;
/** One in a town as it falls: hidden, away, or known for somebody it is better to leave. */
export const FALLEN: { id: string; label: string; skill: string; dc: number; good: string }[] = [
  { id: 'hide', label: 'Get under a floor, and stay there', skill: 'sneak', dc: 31, good: 'They walk about over your head for three days. Somebody up there is eating apples.' },
  { id: 'run', label: 'Run for the gate, while it is open', skill: 'athletics', dc: 35, good: 'They are all coming in, and none of them is looking at anybody going out.' },
  { id: 'door', label: 'Stand in a doorway, with your sword out', skill: 'intimidation', dc: 41, good: 'They look at the door, and at you, and at the next door, which has nobody in it.' },
];

// ---- A day's work in a siege -----------------------------------------------------------------------------------

export interface Task {
  /** With those outside, or those within. */
  in: boolean;
  label: string;
  skill: string;
  dc: number;
  hours: number;
  merit: number;
  risk: number;
  /** Only in the dark; only with a bow. */
  night?: boolean;
  bow?: boolean;
  good: string;
  ill: string;
}
export const TASKS: Record<string, Task> = {
  dig: { in: false, label: 'Dig in the lines', skill: 'athletics', dc: 23, hours: 6, merit: 2, risk: 3, good: 'It is a good ditch. Nothing will go in or out across it that you have not seen.', ill: 'It fills up with water, and is called after you.' },
  sap: { in: false, label: 'Go down the mine, under the wall', skill: 'mining', dc: 35, hours: 8, merit: 5, risk: 12, good: 'You can hear them walking about up there. You go a little further, and put in another prop, and go a little further.', ill: 'The roof comes in. It is the small stones first, and then there is a word for the rest.' },
  snipe: { in: false, label: 'Shoot at whoever shows himself on the wall', skill: 'bow', dc: 31, hours: 5, merit: 3, risk: 3, bow: true, good: 'After the second they hang a blanket out on a pole, to see if you are still there. You are.', ill: 'They have somebody better than you, and he has been watching where you stand.' },
  postern: { in: false, label: 'Go over by night, and open the postern', skill: 'sneak', dc: 55, hours: 5, merit: 20, risk: 14, night: true, good: 'It is a small door, and nobody has oiled it. You are a long time about it. Then you hold it open, and count them in.', ill: 'Somebody says "Who is that?" in the voice of a man who already knows.' },
  watch: { in: true, label: 'Stand a watch on the wall', skill: 'arms', dc: 21, hours: 6, merit: 2, risk: 3, good: 'They try the corner by the mill, about midnight. You are at the corner by the mill.', ill: 'You were looking at the fires. That is what they are for.' },
  mend: { in: true, label: 'Mend the wall where it is going', skill: 'masonry', dc: 29, hours: 7, merit: 3, risk: 2, good: 'It is somebody\'s chimney and half a shrine, and it will stand longer than what was there.', ill: 'It looks very well until somebody leans on it.' },
  listen: { in: true, label: 'Dig down to meet their mine', skill: 'mining', dc: 35, hours: 8, merit: 5, risk: 12, good: 'There is a bowl of water on the floor, and it has rings in it. You dig where the rings are. It is over quickly, and it is dark.', ill: 'They were listening too.' },
  sortie: { in: true, label: 'Go out with the sortie, and burn what they eat', skill: 'arms', dc: 41, hours: 4, merit: 9, risk: 12, night: true, good: 'It is flour, and it goes up like a word nobody should say. You can read by it all the way home.', ill: 'They were awake. All of them, and dressed.' },
  give: { in: true, label: 'Give what food you have to the common store', skill: '', dc: 0, hours: 1, merit: 4, risk: 0, good: 'It is weighed, and written down, and your name beside it. Somebody cuts it very thin.', ill: '' },
};
/** What they do, done well: to the days of food within, the men on the wall (a share), the wall itself (added to the chance of a storming), and the food and spirit of those outside. */
export const DOES: Record<string, { stores?: number; garrison?: number; breach?: number; food?: number; spirit?: number }> = {
  dig: { stores: -1, spirit: 1 }, sap: { breach: 0.03 }, snipe: { garrison: -0.01 }, postern: { breach: 0.3 },
  watch: { spirit: -1 }, mend: { breach: -0.03, garrison: 0.005 }, listen: { breach: -0.05 }, sortie: { food: -4, spirit: -4 }, give: { stores: 0.5 },
};
export const BREACH_MOST = 0.25;
/** What a town pays for a deed on its wall, when the siege is lifted (copper). */
export const THANKS = 6;
/** The lines about a town besieged (km from its middle): nobody passes them by the road. */
export const linesKm = (pop: number): number => 0.35 + Math.sqrt(pop) * 0.0047;
/** Crossing them on foot: how hard to do it unseen, by day, and how much easier in the dark; what the pickets take (copper, and portions of food), if it is there to take. */
export const PICKET = { dc: 52, dark: 18, coin: 15, food: 3 };
