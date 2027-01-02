![World Forge: from the whole world to one fireside](docs/images/banner.png)

# World Forge

**Forge a world. Then walk it.**

World Forge makes whole fantasy worlds from a word or two: plates that drift and collide, rivers that carve their own valleys, peoples who spread and settle and fall out with their neighbours, and a name in somebody's language for every hill. There are two ways in. **The atlas** is for looking: one map you can follow from the globe down to the houses on a street. **Wanderer** is for living there: a roguelike about one person, on foot, in the very same world.

Nothing is fetched from a server and nothing is drawn in advance. The same seed always gives the same world, in both.

[**Open the atlas in your browser**](https://dhlevi.github.io/world-forge/) · [Guide](docs/guide.md) · [Design documents](docs/design/) · [Architecture](docs/architecture.md)

---

## The atlas

![The globe, drawn as a fantasy map](docs/images/atlas-globe.png)

Pick a seed, move a few sliders, press **Generate**. What comes out is a planet with a climate that follows from its winds and mountains, and a history that explains its borders.

- **Zoom without a seam**, from the globe through realms and roads to town plans with every building on them, and down into caves, castles and dungeons, floor by floor.
- **Realms with reasons.** Empires, khanates, leagues and free cities, each with its arms, its rulers and their claims, its allies, its old wars and what it sells.
- **Languages that work.** Each people has its own sounds, grammar, dictionary and script. Place names mean something in them, and there is a translator to play with.
- **Faiths, orders and peoples** to read about and map, and an Underworld with cities of its own below the land.
- **Yours to take away.** Save a world as a small file, or export its data, grids and town plans for a game or a campaign.

| | |
|---|---|
| ![A political map, with the arms of each realm](docs/images/atlas-realms.png) | ![A city on a river, drawn as an old bird's-eye map](docs/images/atlas-city.png) |
| *Realms, with their borders and arms* | *A river city and its fields* |
| ![A people's writing: its letters and numerals](docs/images/atlas-writing.png) | ![The plan of a labyrinth under a city](docs/images/atlas-labyrinth.png) |
| *How one people writes* | *A labyrinth, kept by its city as a challenge* |
| ![Streets, a river gate and a green, close to](docs/images/atlas-streets.png) | ![The caverns and tunnels of the Underworld](docs/images/atlas-underworld.png) |
| *Down to the streets* | *The Underworld beneath the same land* |

## Wanderer

![The torchlit great hall of a dwarven hold](docs/images/game-hold.png)

You are nobody in particular. You were born somewhere, to somebody, you have a trade and perhaps a debt, and the world was getting on well enough without you. What you make of it is up to you, and you only get to do it once.

- **Every town is a real place.** The houses have people in them, who have names, work, families, opinions, and a bed to go home to. If you walk into their kitchen they will ask what you are doing there.
- **No hit points.** A body has parts. They get cut, broken, infected, treated, and sometimes lost.
- **A trade for anyone.** Hunt, farm, smith, brew, steal, preach, sail, tell stories for your supper, work out your own spells, or take a soldier's coin.
- **A world with its own affairs.** Realms go to war, harvests fail, prices move, sickness travels the roads, and something very old may be waking up.
- **Put down roots.** Build a house and watch a village grow round it. Marry, bring up children, take a crown if you can hold it, and go on as your heir when you are gone.
- **Death is the end of it**, for that one.

| | |
|---|---|
| ![A town seen from above, with its places listed](docs/images/game-town.png) | ![A character: their life so far and the people in it](docs/images/game-character.png) |
| *Arriving in town* | *A life so far, before the first step* |
| ![Talking with one of the fair folk](docs/images/game-talk.png) | ![A court of the fair folk in a meadow](docs/images/game-fey.png) |
| *Mind what you agree to* | *The Seelie court, at home to visitors* |
| ![A camp fire on a beach at night, with figures coming out of the dark](docs/images/game-camp.png) | ![The world map, with the towns where a life can begin](docs/images/game-begin.png) |
| *A fire can be seen from a long way off* | *Choosing where to be born* |

**Wanderer is still being made.** It is playable from birth to burial, and it changes often. Saves are carried forward from version to version.

## Playing it

- **In a browser:** the atlas is at [dhlevi.github.io/world-forge](https://dhlevi.github.io/world-forge/). To run either one from here, see below.
- **On the desktop:** one app for macOS, Windows and Linux holds both, with a front page to choose between them. The **Go** menu changes over, and **Walk this world** in the atlas starts a game where you were looking.

Press **?** in the game for its keys. [The guide](docs/guide.md) has the rest.

## Building it

You need Node.js 22 or later.

```sh
npm install
npm run dev           # the atlas, http://localhost:5173
npm run dev:game      # the game, http://localhost:5180
npm run dev:desktop   # both, in the desktop window

npm run build:itch    # the atlas and the game with their front page: release/site, and release/world-forge-web.zip for itch.io
npm run dist:desktop  # the desktop app for this computer, in apps/desktop/release/ (pack:desktop: unpacked, to try)
```

Before a commit:

```sh
npm run typecheck     # types, determinism, import layers, and no function written twice
npm run lint
npm test              # every game test script, then the core's world against its recorded fingerprint
```

<details>
<summary>Other tools</summary>

```sh
npm run build              # the atlas alone, for GitHub Pages, in apps/atlas/dist/
npm run test:core -- --seed=forge --res=512     # a whole world made in Node, with its fingerprint (--check compares; --record writes)
npm run test:local -- --seed=forge --town=<name> --r=2 --png=out/local.png   # the game's ground in Node: timings, hash, picture
npm run preview -- --seed=forge --layers=fantasy,terrain --at=-57,-33,7      # map pictures in out/
npm run tileset:doc        # rewrite apps/game/TILESET.md from the tile registry
npm run tileset:template   # every tile, drawn or placeholder, as a template to draw over
npm run earth:eval         # score the climate against the real Earth's
```

</details>

## How it is made

TypeScript, Vue 3, Vite, MapLibre GL JS and PixiJS, in four packages: the generator, which runs anywhere and depends on no browser (`packages/core`), the atlas (`apps/atlas`), the game (`apps/game`) and the desktop app (`apps/desktop`). [The architecture](docs/architecture.md) says which may use which and where new work goes; [the backlog](docs/backlog.md) says what is next.

Inspired by the town plans of [watabou](https://watabou.github.io).
