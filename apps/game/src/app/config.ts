/** Settings of the game as a program: where things it links to live. */

/** Whether the atlas is beside the game (tools/build-site.mjs: the desktop app, itch.io), and opens in its place. */
export const ATLAS_HERE = !!import.meta.env.VITE_ATLAS_URL;

/** The atlas, to open the same world in for a closer look: the one beside the game, or the published one. */
export const ATLAS_URL: string = import.meta.env.VITE_ATLAS_URL || 'https://dhlevi.github.io/world-forge/';
