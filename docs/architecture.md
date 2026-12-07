# Architecture

How the code is laid out, which parts may use which, and where new work goes. The design of the
game itself (what it should do and why) is in [design/](design/); this document is about the code
that carries it out. The README describes what each feature does, and [backlog.md](backlog.md)
what is to be built or fixed next.

## The packages

The repository is four npm workspaces.

| Workspace | Path | What it is |
|---|---|---|
| `@worldforge/core` | `packages/core` | The generator: the planet, its climate, peoples, realms, settlements and roads, town plans, the local map's chunks, the people of the plans, lore and names. Runs anywhere (browser, worker, Node) and has no DOM or Node types. Deterministic: the same seed always gives the same world, checked by its fingerprint. |
| `@worldforge/atlas` | `apps/atlas` | The world viewer (MapLibre): the globe, the fantasy map, towns and buildings. |
| `@worldforge/game` | `apps/game` | The game (Vue 3, PixiJS): character creation, the local and travel maps, the wanderer, the people and animals of the bubble. |
| `@worldforge/desktop` | `apps/desktop` | The game in an Electron window, with saves on disk. |

The core never imports from an app. The apps import the core by its package name.

## The game: two threads

- **The worker** (`src/worker/game.worker.ts`) holds the generated world. It makes the local map's
  chunks, routes on the travel map, the residents and robbers of the bubble, the animals, and what
  character creation needs. It is reached only through messages, whose shapes are in
  `src/worker/protocol.ts`, by `src/app/worker-client.ts`.
- **The main thread** runs the screens (Vue), draws the map (PixiJS) and plays the game: the
  session (`src/game/session.ts`) and everything it works with.

The worker returns plain data, and the same request always gives the same answer for the same
world, place and time. What the player changes (things moved, doors opened, the dead) is kept on
the main thread and saved; the world itself is never saved.

## The game's folders and their layers

Each folder may use the folders below it and never those above. `npm run typecheck` enforces this
for value imports (`tools/check-cycles.mjs`, which also forbids import cycles). Type-only imports
are free.

| Layer | Folder | What belongs there | May not import |
|---|---|---|---|
| 1 | `util.ts` | Tiny helpers with no dependencies (`clamp`, `cap`, `cheb`, `pickOf`, compass words). | anything |
| 1 | `engine/` | The screen stack and the message bus. | anything above |
| 2 | `actors/` | Actors and their components: identity, body, skills, traits, needs, health, mood, inventory and items, checks, character creation, the figure an actor is drawn as. | rules, world, worker, game, screens |
| 3 | `rules/` | Pure rules that work on actors and items: a blow (`combat.ts`), a shot (`ranged.ts`), treating wounds, everyday tasks, the bestiary's fighters, where robber bands camp. No state of their own. | world, worker, game, screens |
| 4 | `world/` | The simulated world about the wanderer: the people of the bubble and their days, paths, senses, opinions, talk, fights among people, the law's record, animals, hunting. | game, screens, components, app |
| 4 | `worker/` | The worker thread and what it computes. | world, engine, game, screens |
| 5 | `game/` | The game being played: the session and its parts, the map, travel, camps, weather, saving, drawing. | screens, components |
| 6 | `screens/`, `components/`, `app/` | Screens and their views, the play view, the app's start-up and wiring. | nothing (top) |

When two modules on one layer both need something, it goes into a module of its own, lower down.

## The session

`PlaySession` (`src/game/session.ts`) is a game being played. It owns the game's state: the
wanderer and the cast, the map, the people and animals of the bubble, the fights among people
(`world/strife.ts`), the law's record (`world/law.ts`), the weather, the HUD and the log. It runs
what happens as time passes (`tick`), and it saves.

Its larger concerns are modules of their own that work on its state:

- `game/fights.ts`: the wanderer's blows at beasts and people and those taken from them, yielding,
  and shooting and throwing.
- `game/justice.ts`: people struck, dead and at the wanderer's mercy; crimes, witnesses, the watch,
  arrest and sentence; robbery; ambushes on the road.
- `game/practice.ts`: skills put to use on the map and the road.
- `game/camp.ts` and `game/camping/`: camps and the night.
- `game/body-care.ts` (`session.body`): sleep and rest, drinking and washing, wounds treated and
  remedies taken; and the body giving out: a stumble on the stairs, fainting, collapse, death.
- `game/footing.ts` (`session.footing`): the ground underfoot: snow and mud slowing the way,
  puddles, mud and ice, slipping, thin ice giving way.
- `game/senses.ts` (`session.senses`): noises the wanderer hears of what they cannot see, how the
  animals sense the wanderer, sneaking, and a step taken (a snare's catch, Sneak practised).
- `game/talking.ts` (`session.talking`): a talk begun with the one beside the wanderer (the
  conversation itself is `game/conversation.ts`), the rumours people tell, a person looked over.
- `game/quests.ts` (`session.quests`), with `game/life.ts`, `game/events.ts` and
  `game/whereabouts.ts`: the quests, the obligations of the character's life, the storyteller's
  events, and where people are to be found.
- `game/deep.ts` (`session.deep`) and `game/deep-politics.ts` (`session.politics`): the travel
  map of the deep, its crossings, waypoints and caravans, and the realms of the deep as they meet
  the wanderer ([underworld.md](design/underworld.md)).
- `game/epidemics.ts`, `game/zoonoses.ts` and `game/pests.ts`: outbreaks in the towns, sickness
  from beasts, and vermin ([illness.md](design/illness.md)).
- The economy ([economy.md](design/economy.md)):
  - `game/markets.ts` (`session.markets`): the markets in play over the seed's (`worker/markets.ts`),
    what has moved them, the traders between them, prices elsewhere;
  - `game/realms.ts` (`session.realms`): the realms of the land in play (wars and peace, harvests,
    murrain, the fineness of their coin) over the seed's (`worker/realms.ts`);
  - `game/coinage.ts` (`session.coins`): the coin of the place, what a coin is taken at, money
    changers and barter; it is handed to the inventory as `Inventory.coinage` (below, Known debts);
  - `game/stall-prices.ts`: what a stall asks and gives, apart from the shop's screen so that it
    can be tested;
  - `game/earning.ts` (`session.earning`): wages for a day's work;
  - `game/train.ts` (`session.train`): the pack mule and the handcart.

Screens reach these through the session (`session.fights.attack(...)`,
`session.justice.mercy(...)`, `session.body.sleep(...)`). A new concern of more than a few methods gets a module of its own
in the same way, rather than a new section in `session.ts`.

### The quest engine

`game/quests.ts` is the engine: offers (notice boards, people asked, obligations), making a quest
from its template, taking it up, the parts made as the wanderer reaches them, endings and pay, and
what can be said or handed over for it. Its parts are modules under `game/quests/`, none of which
imports the engine (they are given a `QuestEngine`, a type, in `game/quests/engine.ts`):

| Module | What it holds |
|---|---|
| `quests/model.ts` | The shape of a quest, saved with the game: levels, task types, roles, parts, facts. |
| `quests/templates.ts` | The story templates as typed data, and `checkTemplates`, run by the tests. |
| `quests/escort.ts` | Escort: the person following, waiting, going on alone, robbed, lost or arrived, and what can be asked of them in a talk; registered in `quests/checks.ts`. |
| `quests/checks.ts` | The check of each task type, one entry per type: those run each turn (`TURN_CHECKS`), on a kill (`countKill`), and when a thing is handed over or said (`HANDOVERS`: what it offers, and the doing). A new type is a new entry and its name in `BUILT_TYPES`; `quest-test.ts` holds the two equal. |
| `quests/world.ts` | The world's side: roles reconciled with the world (Reassign, Pivot, Overtaken, Waive) and the templates' clocks. |
| `quests/telling.ts` | The journal's words: the facts told in the first person, what is left to do, the leads. |
| `quests/words.ts`, `quests/geo.ts` | Numbers, money and place names in words; distances and directions. |
| `quests/migrate.ts` | Quests saved before the templates, brought up to date on loading. |

The session has two seams, so that it can run in Node without a browser:

- `SessionWorld`: the worker (chunks, routes, people, animals, names). Tests pass stand-ins.
- `SessionHost`: the screens (opening a city, the title, death, the mercy screen).

`scripts/session-test.ts` and `scripts/justice-test.ts` play sessions this way.

## Time and order

Everything runs in game seconds. After each of the wanderer's actions (and each step of a journey),
`Game` calls `session.tick(t)`, which brings the rest up to that time in a fixed order:

1. the people of the bubble live their day (`world/population.ts`);
2. those in fights act, at most twice per action of the wanderer (`world/strife.ts`);
3. the watch who know a wanted face, any watch sent for, and cutpurses felt (`game/justice.ts`);
4. the quests' roles, clocks and checks (`game/quests.ts`), then the storyteller's events
   (`game/events.ts`);
5. the animals and the snares (`world/fauna.ts`, `world/hunting.ts`), and what the wanderer hears
   (`game/senses.ts`);
6. fires and the camps left standing, the air, the wanderer's needs and body, the weather in the
   log, torches, practice;
7. health: notes, fainting, collapse and death (`game/body-care.ts`).

## Determinism

The same world, place and time always give the same people, animals and robber bands; their random
numbers come from `hashString` of their ids and the time (`mulberry32`). The game's own dice
(`game.dice`) are saved with the game, so a save carried on twice rolls the same.

## Saving

`game/save.ts` writes only what the player has changed or learnt. Its version is `SAVE_VERSION`;
`game/migrate.ts` brings older saves up to date, step by step, and each step has a fixture in
`scripts/fixtures/` that `scripts/save-test.ts` loads. A new field that older saves lack is
optional and given its default when read.

## Tests

Each system has a script in `apps/game/scripts/` (`*-test.ts`), run in order by `npm test`, which
ends with the core's fingerprint. A new system adds its script to the chain in
`apps/game/package.json`. Scripts print one line per check and exit non-zero on a failure.

## Adding a stage or feature

1. Agree the design in `docs/design/` (decisions are marked Decided).
2. Put pure rules in `rules/`, the world's behaviour in `world/`, what the worker computes in
   `worker/` (with its messages in `protocol.ts`), and the wanderer's side in a module of `game/`
   wired into the session.
3. Put a screen in `screens/` with its view in `screens/views/`, and its key in the Keys screen.
4. If the save changes, add a migration step and a fixture.
5. Add a test script, and run `npm run typecheck`, `npx eslint .` and `npm test`.
6. Record what was built, with its decisions and numbers, in the design document, and add it to
   the README.

## Writing

Documents, doc comments and every text the game shows are in formal English and the active voice,
with no em dashes, contractions, slang or emojis. Doc comments say what a thing is and why, with a
reference to the design document it carries out. Numbers still to be tuned in play are marked
"Proposed numbers".

## Known debts

Reviewed on 7 December 2026, after the economy (E1 to E6).

- **The session is the hub of everything.** `game/session.ts` (about 1,600 lines) builds some forty
  parts, and most of them take the whole session and reach through it to each other (the markets
  to the realms, the epidemics and travel; the coin to the markets and the realms). It still holds
  the turn's order (`tick`), the two maps, the sky and light, the towns' places of note, and
  saving. A part should ask for the few things it uses (a narrow interface, as `Coinage` does for
  the inventory), so that it can be built and tested without a session.
- **`Inventory.coinage` is a static.** The coin of the place reaches every inventory through a
  static set by `game/coinage.ts` each turn, so two sessions (as the tests make) share it. It would
  be better passed to the purse's methods, or held by each inventory.
- **The save's `people` section holds every subsystem's state** (some twenty-five: opinions,
  tracks, the law, quests, the deep, epidemics, the markets, the realms, the train...). Its name no
  longer says what it is, and each new part needs a check in `checkSave` (`game/migrate.ts`): the
  economy's three now have one. A `world` section, with a check for each part, would read better.
- **Distances are reckoned in many places.** Some eight modules work out kilometres from longitude
  and latitude in their own way, though the core has `distKm` (`gen/grid.ts`); `game/markets.ts`
  scans every market for the nearest in three places. One helper, and an index of the markets by
  place, would do.
- **The economy's baseline is not under the core's determinism.** The markets and realms as the
  seed makes them are reckoned in the worker with the engine's `Math.pow` and `Math.cos`, and a save
  keeps only what has moved from them. In one engine (the game's Chromium) this is the same every
  time; if the game ever ran its saves across engines, these should move to the core and its
  deterministic maths.
- **Work on the main thread.** A day of the world's markets with some thousands moved takes 50 to
  100 ms, and the realms' harvests are all reckoned at once twice a year (about half a second).
  Both could move to the worker.
- **Large modules.** `game/session.ts` (about 1,600 lines), `game/deep.ts` (1,560),
  `game/quests.ts` (1,050: making a quest could become `quests/making.ts`) and
  `world/population.ts` (1,050: the people's days and the movement fights need). In the core,
  `local/chunk.ts` (2,300) and `towns/manager.ts` (2,000).
- **The tests run one after another** (56 scripts, about fourteen minutes), and two check timings
  (`crowd-test.ts`, `economy-test.ts`) that can fail on a busy machine. They could run in parallel,
  and the timings could be reported rather than checked.
- **Not saved, so reset by a reload:** the day's haggling at each stall, the day's work at each
  place, and the day's barter at a stall.
- The README describes features in long paragraphs; the code's layout is here.
