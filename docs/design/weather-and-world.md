# Weather and the world: storms, floods, fire, and changing the land

Harder weather (storms, blizzards, hail, fog), and the land changed by it and by the wanderer:
floods in the lowlands, forest fires that leave ash behind, a dropped torch that sets the grass
alight, mines and tunnels dug, water dammed and drained. Read it with [survival.md](survival.md)
(the weather as built), [fieldcraft.md](fieldcraft.md) (fire, felling, digging pits),
[navigation.md](navigation.md) (the travel map) and [underworld.md](underworld.md) (what lies below).

**Status: vision (11 December 2026), from the player's notes.** A step of its own, after religion
(the order decided 11 December 2026: crafting, magic, alchemy, religion, then weather and the
world). Numbers below are proposed.

## What exists

- **Weather systems** born from the seed, moving with the prevailing winds, bringing cloud, rain or
  snow, wind (gales from the strongest), a change of temperature, and thunder from strong systems
  in warm weather; fog on still, damp mornings (`packages/core/src/weather/weather.ts`).
- **The ground** worked out from the last fortnight's weather, not stored: snow lying and melting,
  mud, puddles and their ice, and ice on still water (`game/weather.ts`, `game/wet.ts`).
- **Fire:** a fire lit anywhere is a small camp, burning its fuel; heavy rain puts out an open fire.
- **Changing the land a little:** felling trees and cutting brush, digging pitfalls, setting stakes
  and fences (`game/woodcraft.ts`, `game/trapping.ts`).
- **Mines and caves** below the land, with their own places, and the deep beneath.

## The vision (from the player, 11 December 2026)

### Weather

- **More kinds of weather:** wind storms and lightning storms (lightning that strikes the tallest
  thing about, a lone tree or a tower, and may start a fire), blizzards (snow driven by a gale, seeing
  little, losing the way), fog (thicker and longer, over marsh and water), and hail (harming those
  out in it without a helm or shelter, and the crops).
- **Flooding** in swampland and the lowlands where rain is heavy: rivers rising over their banks,
  low ground under water for days, fords impassable, roads cut, and the flood telling in the towns.
- **Forest fires** in heavily forested regions in dry, hot, windy weather: spreading with the wind,
  told in rumours, seen on the travel map (smoke by day, a glow by night), leaving a **temporary
  ashland** of burned trees and ash that greens again over the seasons.

### The world changed by the wanderer

- **Fire spreading:** a torch dropped, or a fire lit, in dry grass or brush may spread into a
  brushfire by the dryness of the ground, the wind and what grows there. Smoke drifts with the wind
  and hides what is behind it; it chokes those in it; a fire harms those it reaches, and drives
  beasts before it.
- **Digging:** mining (ore, salt and stone from seams, with a pick: Mining), tunnelling through
  earth and rock (slow, and needing props in loose ground lest it fall in), and pits and ditches.
- **Water:** damming a stream (stones, logs, earth) so the water rises behind it, and draining a
  pool or a marsh by a ditch.

## Proposed for the design stage

- **The weather stays a function of place and time** (deterministic from the seed, worked out on
  demand). New kinds are read from what it already gives: a blizzard is snow with a gale; hail
  comes from the strongest warm-season systems; lightning from thunder, striking by chance near
  the wanderer, more on high ground and the tallest things.
- **Floods and forest fires far away** are also worked out from the seed and the weather: a fire
  starts where a region is forested, the last weeks dry and hot, and lightning or people about;
  it burns for days along the wind; the ash it leaves fades over two to five years. A flood
  follows the rain of the last days over a river's catchment and the lowness of the land. Because
  both are worked out, they cost nothing far from the wanderer and are the same each time.
- **Changes near the wanderer are stored:** the small store of changed ground per chunk proposed in
  the backlog (W1): tiles burnt, trees burnt to stumps, ash, tiles dug out, water dammed or
  drained. It is saved, and changes fade by rules (ash greens, a dam left untended breaks in a
  flood, a tunnel unpropped may fall in).
- **Fire on the local map** spreads tile by tile by fuel (grass, brush, trees, a house's thatch),
  dryness (from the weather's last days) and the wind, each tile burning a while and then out;
  smoke is carried downwind, thinning. Rain, water carried and a cleared break stop it. A fire in
  a town is a disaster the town fights (and the watch wants whoever set it).
- **The travel map** shows fires (smoke, glow) and floods (water over the low land), and ash after
  fire; journeys go round them or are stopped by them. Rumours and the boards tell of them, with
  work (clearing, rebuilding, carrying help).
- **Digging** goes through the crafting and fieldcraft menus: so many hours a tile, by the ground
  (earth, clay, stone), the tool (spade, pick) and Mining. Seams of ore and salt lie in the rock
  of the places below, by the country's geology.

## Open questions

- Whether a wanderer can dig all the way from the land into the caves and the deep below, or only
  within a place below and on the land's surface.
- How far a fire may spread before it becomes a forest fire on the travel map, and how that is
  joined to the worked-out fires.
- Whether floods and fires change the economy of the towns about (harvests lost, prices).
- How much stored change the save can bear, and how long changes are kept far from the wanderer.
