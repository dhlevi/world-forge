/** The life before play: its story, the fate cards, ranks reached, and the people in it. */
import { Component } from '../actor';
import type { BodyType } from './body';
import type { StartHook } from '../creation/hooks';

// ---- History -------------------------------------------------------------------------------------

/** What is known of a person in the character's life (characters.md, People in your life): enough for a portrait and a few lines. */
export interface TieWho {
  female: boolean;
  /** Their age when the game began. */
  age: number;
  trade?: string;
  /** Their kind of people (core local/figures.ts), looks (colours as "#rrggbb"), and the colour of their clothes. */
  kind?: string;
  skin: string;
  hair: string;
  hairStyle: string;
  beard: string;
  type: BodyType;
  cloth: string;
  /** Where they were last known to live, and that settlement's id (for finding them in the world). */
  home?: string;
  site?: string;
}

export interface Tie {
  kind: 'parent' | 'sibling' | 'contact' | 'rival' | 'debt' | 'feud' | 'friend' | 'master';
  name?: string;
  text: string;
  /** Still living (people). */
  alive?: boolean;
  /** The person, if the tie is to one (characters made before people were kept have none). */
  who?: TieWho;
}

export interface HistoryData {
  /** The life before play, a line per event, oldest first. */
  lines: { age: number; text: string }[];
  /** The fate spread drawn at creation, kept for the storyteller. */
  spread: { position: string; card: string; reversed: boolean }[];
  /** Highest rank reached in each occupation track. */
  ranks: Record<string, number>;
  ties: Tie[];
  omen?: string;
  /** How the life began in play (actors/creation/hooks.ts): the start chosen at creation. */
  start?: StartHook;
  /** How the game began (a starting scenario id: actors/creation/scenarios.ts). */
  scenario?: string;
  /** The season the game began in (game/weather/calendar.ts `StartSeason`; spring if none). */
  season?: 'spring' | 'summer' | 'autumn' | 'winter';
  /** The conscience they set out with (rules/values.ts); as most people's if none. */
  conscience?: 'tender' | 'usual' | 'hard' | 'none';
  /** Foes defeated in play, by kind (a beast's name, robbers, the watch...), for the character sheet (game/combat/fights.ts, `defeated`). */
  kills?: Record<string, number>;
}

export class History extends Component {
  static readonly key = 'history';
  constructor(public d: HistoryData) {
    super();
  }
  toJSON(): HistoryData {
    return JSON.parse(JSON.stringify(this.d));
  }
  static fromJSON(d: HistoryData): History {
    return new History(d);
  }
}
