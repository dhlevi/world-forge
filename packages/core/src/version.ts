/**
 * The generator's version: raised whenever a change makes a seed come out differently, so world
 * files, exports and saves can tell whether the world they name is the one this code makes.
 *
 *   1  the original generator (engine maths: the same seed differed slightly between engines)
 *   2  deterministic maths (dmath.ts), shuffles and keyed sorts (gen/rng.ts): the same world in
 *      every engine
 *   3  notice boards on the plans of villages, towns and cities (beside their wells and fountains)
 *   4  each cursed land's curse chosen with it (and its story told from it); cursed deserts
 *   5  a hospital, an infirmary or a house of healing in each city and large town
 *   6  the Underworld's great shafts to every part of the lower deep, who holds the fallen cities,
 *      the boats and ferries of the sunless seas, the tunnels' waypoints; oases in the deserts
 *   7  the cities of the deep name their inns, guilds and squares as their peoples do; boats at the
 *      landings of the sunless seas, and the altars of the fallen cities, on the local map
 *   8  a denser deep (more caverns, closer, shorter tunnels; fewer sinkholes to a cavern); a great
 *      shaft's stair is never long, falling from a chasm of its own far from the upper deep; every
 *      cavern is reached from the land, by a way in or the tunnels; the keepers of the ways in (a
 *      watch, a trade post or a war camp of the realm below, laid as villages about their holes)
 *   9  warrens under half of a city's deeper sewers: two levels of natural caverns below the
 *      cisterns, where kobolds and goblins live
 *  10  a citadel's curtain and its inner ward each have a gate (on the side nearest a street, and
 *      facing the bailey); inns and taverns in the larger buildings, taking in the house beside
 *      where that gives them room (and a village's inn the largest house near its middle); the
 *      houses of the rich quarter too small for a mansion are town houses
 *  11  great caves and great ruins (D2): one large cave in five goes down five to ten levels, with
 *      rivers, chasms, crystal and glowing fungus, and most of them on to the Underworld; some large
 *      ruins have two levels of cellars over four to six of caves, ending at a way into the deep
 *  12  labyrinths (D3): a few great cities keep one, its gatehouse in a walled green of its own on
 *      the city's plan, over three or four rings of maze
 *  13  arenas (D4): most great cities, and warlike peoples' lesser ones, keep an arena on their
 *      plan, its sand within a ring of stands, and the gladiators' school beside it
 *  14  endless dungeons (D5): one or two in a world, a few kilometres out from a city, their levels
 *      laid as deep as the wanderer goes and made anew for each visit
 *  15  the deeper sewers (D1, built after 10 and released without a version of its own until now):
 *      a cult's temple off some cities' cisterns, camps in the warrens, and the deeps under some
 *      great cities' warrens down to a way into the Underworld
 *  16  a jeweller's shop in each city (one to each fifteen thousand or so, in the rich quarter or by
 *      the plaza) and in a large town
 *  17  river crossings (docs/design/water.md, W3): a town a river runs through has a street over a
 *      bridge to every part of it beyond the water; footbridges, timber bridges and ferries over the
 *      rivers within a walk of a settlement where no road crosses, and now and then a fallen tree over
 *      a small river in the remote wild (local/crossings.ts); streets and roads over a river on a bridge
 *      (never running along in it: a street is dear by how much of it is over the river)
 *  18  nomads (docs/design/weather-and-world.md, The peoples of the land): fewer peoples of the
 *      steppe, and Slavic ones where they were; the steppe's peoples, and some of the woodlands', the
 *      orcs' and the desert's, live in camps, with few towns, most of them taken from others.
 *      (And the `density` setting, which any version heeds.)
 *  19  places worth finding (lairs/wonders.ts): druids', dryads' and witches' groves, great oases,
 *      stepped pools, basins of geysers and lakes of many colours; nothing made before them moves.
 */
export const GENERATOR_VERSION = 19;
/**
 * The oldest generator this code can still make worlds with (WorldSettings.gen): from 17 on, what a
 * version changes is done only for worlds of that version and later, so that games begun go on.
 */
export const OLDEST_GEN = 17;
