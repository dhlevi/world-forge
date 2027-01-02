# Architecture

How the code is laid out, which parts may use which, and where new work goes. The design of the
game itself (what it should do and why) is in [design/](design/); this document is about the code
that carries it out. [guide.md](guide.md) describes what each feature does, and [backlog.md](backlog.md)
what is to be built or fixed next.

## The packages

The repository is four npm workspaces.

| Workspace | Path | What it is |
|---|---|---|
| `@worldforge/core` | `packages/core` | The generator: the planet, its climate, peoples, realms, settlements and roads, town plans, the local map's chunks, the people of the plans, lore and names. Runs anywhere (browser, worker, Node) and has no DOM or Node types. Deterministic: the same seed always gives the same world, checked by its fingerprint. |
| `@worldforge/atlas` | `apps/atlas` | The world viewer (MapLibre): the globe, the fantasy map, towns and buildings. |
| `@worldforge/game` | `apps/game` | The game (Vue 3, PixiJS): character creation, the local and travel maps, the wanderer, the people and animals of the bubble. |
| `@worldforge/desktop` | `apps/desktop` | The atlas and the game in one Electron window, with a front page to choose between them and saves on disk. What it shows is the site that `tools/build-site.mjs` builds, which itch.io is given too. |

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
| 5 | `game/` | The game being played: the session and its parts, the map, travel, camps, saving, the turn; by subject in its folders (`home/`, `party/`, `combat/`, `travel/`, `story/`, `wanderer/`, `magic/`, `faith/`, `weather/`, `economy/`, `alchemy/`, `law/`, `field/`, `water/`, `deep/`, `below/`, `draw/`, `town/`, `sickness/`, `quests/`, `events/`, `camping/`). | screens, components |
| 6 | `screens/`, `components/`, `app/` | Screens and their views, the play view, the app's start-up and wiring. | nothing (top) |

When two modules on one layer both need something, it goes into a module of its own, lower down.

**One copy of a thing.** `npm run typecheck` also fails on a function written in two places
(`tools/check-copies.mjs`, over the core, the game and the atlas): it compares what functions do, whatever
their variables are called, and passes over the very short. Before writing a helper, look here:

| For | Where |
|---|---|
| One of a list, or by weights | `pick`, `weighted` (core `gen/rng.ts`); `pickOf` in the game |
| A capital, a list in words, an article, 1st and 2nd, a realm in a sentence | `cap`, `listAnd`, `an`, `ordinalEnd`, `spoken` (core `lang/text.ts`; the game takes them from `util.ts`) |
| A day, an hour, a number in words, a clock's time | `DAY`, `HOUR`, `numWord`, `hhmm` (`util.ts`) |
| Distances | `distKm` (the globe) and `flatKm` (near) in core `gen/grid.ts`; `kmBetween` in the game; tiles, `chebXY` |
| The cell a place is in, and cells joined in pieces | `cellAt`, `components` (core `gen/grid.ts`) |
| Shapes on a plan | core `towns/geom.ts`, `towns/plan-ring.ts` |
| A floor to plan in rooms | core `local/floor-plan.ts` |
| Smooth chance over the tiles | core `local/noise.ts` |
| What stands on a tile, and its ground, by name | `map.objectName`, `map.groundName` (`game/map.ts`) |
| Using up one of a stack | `inventory.takeOne` |
| Why a work cannot be done here | `refused` (`game/field/fieldwork.ts`) |
| A creature a spell or an oil reaches | `game/combat/struck.ts` |
| Fires, by what each will do | `rules/fires.ts` |
| What events do alike; what quests' templates share | `game/events/shared.ts`; `game/quests/template-types.ts` |
| A screen that follows the wanderer | `FollowingScreen` (`screens/following.ts`) |

## The session

`PlaySession` (`src/game/session.ts`) is a game being played. It owns the game's state: the
wanderer and the cast, the map, the people and animals of the bubble, the fights among people
(`world/strife.ts`), the law's record (`world/law.ts`), the weather, the HUD and the log. It runs
what happens as time passes (`tick`), and it saves.

Its larger concerns are modules of their own that work on its state:

- `game/combat/fights.ts`: the wanderer's blows at beasts and people and those taken from them, yielding,
  and shooting and throwing.
- `game/law/justice.ts`: people struck, dead and at the wanderer's mercy; crimes, witnesses, the watch,
  arrest and sentence; robbery; ambushes on the road.
- `game/wanderer/practice.ts`: skills put to use on the map and the road.
- `game/camping/camp.ts` and `game/camping/`: camps and the night.
- `game/wanderer/body-care.ts` (`session.body`): sleep and rest, drinking and washing, wounds treated and
  remedies taken; and the body giving out: a stumble on the stairs, fainting, collapse, death.
- `game/wanderer/footing.ts` (`session.footing`): the ground underfoot: snow and mud slowing the way,
  puddles, mud and ice, slipping, thin ice giving way.
- `game/wanderer/senses.ts` (`session.senses`): noises the wanderer hears of what they cannot see, how the
  animals sense the wanderer, sneaking, and a step taken (a snare's catch, Sneak practised).
- `game/town/talking.ts` (`session.talking`): a talk begun with the one beside the wanderer (the
  conversation itself is `game/town/conversation.ts`), the rumours people tell, a person looked over.
- `game/quests.ts` (`session.quests`), with `game/story/life.ts`, `game/events.ts` and
  `game/town/whereabouts.ts`: the quests, the obligations of the character's life, the storyteller's
  events, and where people are to be found. Each kind of event is an entry of its own
  (`game/events/kind.ts`, `EventKindDef`: how it begins, goes on, and what can be said and done in
  it), by where it happens: `events/road.ts`, `events/town.ts`, `events/ties.ts` (the life's) and
  `events/army.ts` (patrols and camps); `events.ts` is the storyteller and the registry.
- `game/deep/deep.ts` (`session.deep`) and `game/deep/deep-politics.ts` (`session.politics`): the travel
  map of the deep, its crossings, waypoints and caravans, and the realms of the deep as they meet
  the wanderer ([underworld.md](design/underworld.md)). Its crossings, caravans and journeys
  planned are `game/deep/deep-way.ts`, and the gates and bands met on the way `game/deep/deep-meet.ts`.
- `world/population.ts` (`session.people`): the people of the bubble and their days; those moved
  out of their day (summoned, brought, chasing, released, killed: `world/people-moves.ts`) and what
  they make heard (`world/people-voices.ts`) are modules of their own.
- `game/sickness/epidemics.ts`, `game/sickness/zoonoses.ts` and `game/sickness/pests.ts`: outbreaks in the towns, sickness
  from beasts, and vermin ([illness.md](design/illness.md)).
- The economy ([economy.md](design/economy.md)):
  - `game/economy/markets.ts` (`session.markets`): the markets in play over the seed's (`worker/markets.ts`),
    what has moved them, the traders between them, prices elsewhere;
  - `game/economy/realms.ts` (`session.realms`): the realms of the land in play (wars and peace, harvests,
    murrain, the fineness of their coin) over the seed's (`worker/realms.ts`);
  - `game/economy/coinage.ts` (`session.coins`): the coin of the place, what a coin is taken at, money
    changers and barter; the wanderer's inventory reckons its purse by it (`Inventory.coinage`, set
    for the wanderer's own; every other inventory takes coin at its face);
  - `game/economy/stall-prices.ts`: what a stall asks and gives, apart from the shop's screen so that it
    can be tested;
  - `game/economy/earning.ts` (`session.earning`): wages for a day's work;
  - `game/economy/train.ts` (`session.train`): the pack mule and the handcart.
  - `game/economy/dealings.ts` (`session.dealings`): the day's checks at each place (the haggling at a
    stall, persuasion at an inn), once a day and saved.
- The places of challenge (docs/design/dungeons.md, D3 to D5), each a part with its own save
  section:
  - `game/below/labyrinth.ts` (`session.labyrinths`; the maze in core `dungeons/labyrinth.ts`): the
    keepers' watches, the fee, the run and the book (`places.labyrinths`);
  - `game/below/arena.ts` (`session.arenas`; screens/arena.ts): the gladiators, the fight days, bets and
    the wanderer's bouts (`arena`);
  - `game/below/endless.ts` (`session.endless`; core `dungeons/kinds.ts`, `endlessLevels`, and
    `local/chunk.ts`, `setEndless`): the visits, the levels laid about the wanderer, the deepest
    reached (`endless`).
- `game/law/rescue.ts` (`session.rescue`): the people about coming to the aid of a wanderer set on
  unprovoked (fights whose foe is a beast are worked out here: world/strife.ts, `onBeast`).
- `game/town/households.ts` (`session.households`): other people's houses: whose house a tile is in
  (the roof's building id against the residents' `homeId`), leave to be there, barred outer doors
  and knocking, the household's answer to an intruder, the furniture stocked by their means and
  taking it as theft (`places.households`).
- `game/law/reputation.ts` (`session.reputation`; the store in `world/reputation.ts`): where a deed is
  done (city, region, kingdom: `LocalSite.region`, `.realm`), who saw it, and what a reputation
  does (strangers' regard, the watch, prices, the work asked, knocking) (`reputation`).
- `game/law/outfits.ts` (`session.outfits`): outfits kept with the belongings (`InventoryData.outfits`),
  the disguise worn and its quality, the persona the wanderer is taken for (the law keeps a
  persona's record apart: world/law.ts, `who`), and its exposure (`reputation.disguise`).
- `game/law/factions.ts` (`session.factions`; the book in `world/factions.ts`): who belongs to what (from
  a resident's means, trade, town, faith, order and notes), rivalries and wars, a person's view of
  the wanderer by their factions, deeds for and against them, joining, secret signs and hostility
  (`factions`).
- `game/law/desertion.ts` (`session.desertion`): a deserter's flight from the army of the realm they
  served: the charge posted in its towns, the army's patrols and camps taking them, and the name
  cleared (`desertion`).
- `game/town/hospitality.ts`: what inns and taverns give and charge, apart from the place's scene.
- Content options (`game/content.ts`, `session.state.content`), chosen with a new world, saved and
  changeable in play:
  - `game/town/attraction.ts` (`session.attraction`; rules in `rules/attraction.ts`): who is drawn to
    whom, in first impressions and talk (C6, C7);
  - `game/town/vice.ts` (`session.vice`; houses placed by `worker/vice.ts`, the dice in
    `rules/dice.ts` and `game/town/dice-table.ts`): the seedier side (N5), its places added to a town's
    only while the game includes it (`vice.places`, `vice.view`).

**What a part asks of the session.** A part takes the session, but declares the few things it uses
as an interface of its own, which the session meets: `MarketsCtx`, `RealmsCtx`, `CoinsCtx`,
`EarningCtx`, `TrainCtx`, `EpidemicsCtx` and `DesertionCtx`. The three largest parts name the
session's members they reach instead (`DeepCtx`, `JusticeCtx`, and `QuestsCtx` for the quest engine
and its modules: a `Pick` of the session), so what each depends on is plain at its head. So a part
can be built in a test from stubs. New parts follow the same pattern; older ones take it as they are
worked on.

**The session's own wiring** is kept out of `session.ts` where it is one concern: each part's
section of a save, gathered and given back (`game/session-parts.ts`, `exportParts` and
`importParts`), and the road as the session plays it (`game/session-travel.ts`, `wireTravel`: the
steps, sight, river crossings and arrivals). The bubble's and the body's part of a turn are
`game/session-turn.ts` (the order is `game/turn.ts`), and work in the field where the wanderer
stands (brush cut, a snare set) `game/session-field.ts`.

**Held.** While the wanderer is held (the cells, the stockade, a term in the ranks:
`justice.jail`), the turn runs the world and the body but not the bubble about them (its people,
events, fights and quests), so nothing happens to one who is not there to meet it.

Screens reach these through the session (`session.fights.attack(...)`,
`session.justice.mercy(...)`, `session.body.sleep(...)`). A new concern of more than a few methods gets a module of its own
in the same way, rather than a new section in `session.ts`.

### The quest engine

`game/quests.ts` is the engine: offers (notice boards, people asked, obligations), taking a quest
up, the parts made as the wanderer reaches them (with the hidden turns that grow it a level, what
is found or learnt as a beat begins, and roles bound later in a town), endings and pay, and what
can be said or handed over for it. `Quests.resolve` settles a part from outside the engine (the
deserter's name cleared). Its parts are modules under `game/quests/`, none of which imports the
engine (they are given a `QuestEngine`, a type, in `game/quests/engine.ts`, or the session):

| Module | What it holds |
|---|---|
| `quests/model.ts` | The shape of a quest, saved with the game: levels, task types, roles, parts, facts. |
| `quests/making.ts` | Making a quest from its template: the country about a place (`Country`), the preconditions, the roles bound from the world, the hidden turn rolled, the words filled. |
| `quests/template-types.ts` | The shape of a template: the fixed lists of names, the types of a role, task, beat and template, and the shapes most share (`GIVER`, `KIN`, `LATER`, `PAID`). |
| `quests/tpl-jobs.ts`, `tpl-life.ts`, `tpl-places.ts`, `tpl-deep.ts`, `tpl-guilds.ts` | The story templates as typed data, by kind: the towns' jobs, the quests of a life, the places and the plague, the deep, the guilds and the army. |
| `quests/templates.ts` | The templates gathered (`TEMPLATES`), and `checkTemplates`, run by the tests (a place worked in must be a place on the map). |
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
`Game` calls `session.tick(t)`, which brings the rest up to that time in four phases
(`game/turn.ts`):

1. **The world** (`WORLD_ORDER`), whether or not the wanderer is near: curses, epidemics, the
   realms, the markets, the coin, the train, vermin and sickness from beasts, in that order (the
   realms and the epidemics move prices; the coin is reckoned from the market about and its
   realm). Then the deep's wardens, the talk of ways down, and food ageing.
2. **The bubble** (`PlaySession.bubbleTurn`), on the local map only:
   1. the people of the bubble live their day (`world/population.ts`);
   2. those in fights act, at most twice per action of the wanderer (`world/strife.ts`);
   3. the watch who know a wanted face, any watch sent for, and cutpurses felt (`game/law/justice.ts`);
   4. the quests' roles, clocks and checks (`game/quests.ts`), then the storyteller's events
      (`game/events.ts`);
   5. the places below, the animals and the snares (`world/fauna.ts`, `world/hunting.ts`), and
      what the wanderer hears (`game/wanderer/senses.ts`).
3. **The body** (`PlaySession.bodyTurn`): fires and the camps left standing, the air, the
   wanderer's needs and body, the weather in the log, torches, practice; then health: notes,
   fainting, collapse and death (`game/wanderer/body-care.ts`).
4. **After the body** (`TIMED_ORDER`, run by a `Timetable`): the spells and workings at work, the
   faith's hour, sparks, floods and fires afar, a dam breaking, the fires burning, a fire-pot, a
   curse laid. Each says there whether it runs after every action or once an hour; a new part is
   added to the table and named in the session's `timed`.

**Off the main thread.** The days of trade between the markets and the realms' harvests are
reckoned in the worker (`worker/trade.ts`): the markets send a snapshot of what has moved
(`Markets.tradeSnapshot`) and add the moves when they come back; the realms ask for every harvest
at once when one comes in, the last known holding meanwhile. Where there is no worker (the tests),
the same functions run on the game's own thread, so the two give the same answers
(`economy-test.ts` checks it).

## Determinism

The same world, place and time always give the same people, animals and robber bands; their random
numbers come from `hashString` of their ids and the time (`mulberry32`). The game's own dice
(`game.dice`) are saved with the game, so a save carried on twice rolls the same.

The economy as the seed makes it (the markets' prices and plenty, the trade between them, the
realms' harvests: `worker/markets.ts`, `trade.ts`, `realms.ts`, with `actors/data/goods.ts`) is
reckoned with the core's deterministic maths (`DMath`), and the game's typecheck holds those files to
the core's determinism check (`check-determinism.mjs`, given the files), so a save, which keeps only
what has moved from that baseline, gives the same economy on any engine. Distances by longitude and
latitude go by one local projection (`kmPerDeg` in `util.ts`, deterministic): `kmBetween`, and the
deep's travel map (from 11 December 2026).

**The core's local map** is made by `local/chunk.ts` (`LocalWorld`), with what its modules share
(the scale, a plan in local metres, a building on the tile grid: `local/chunk-shared.ts`), a
building laid on the grid (`local/chunk-raster.ts`) and the places below the land and the deep
(`local/chunk-under.ts`, `UnderWorld`, which the local world owns). The town manager
(`towns/manager.ts`) has the plans' extra entries (a hold's halls, the ways underground, notice
boards: `towns/plan-entries.ts`) and its reading of the country (passes, the fronts' camps, shore,
slope, high ground: `towns/country.ts`) apart. Each split was a pure move, checked by the world's
fingerprint and the local map's hash.

## Saving

`game/save.ts` writes only what the player has changed or learnt. Its version is `SAVE_VERSION`;
`game/migrate.ts` brings older saves up to date, step by step, and each step has a fixture in
`scripts/fixtures/` that `scripts/save-test.ts` loads. A new field that older saves lack is
optional and given its default when read.

The game's parts are each saved in a section of their own (`SaveParts`, since save version 7):
`people`, `wild`, `law`, `story`, `places` (with the labyrinths' book and keepers), `deep`,
`sickness`, `economy` (the markets, the realms, the train, and the day's dealings, work and
barter), `vice` (debts to the houses), `arena`, `endless`, `reputation`, `factions` and
`desertion`; the content options are `content`. Each part's module writes and reads its own state
(`export`/`import`), `game/session-parts.ts` gathers them for the session (`snapshot`) and gives
them back, and `checkSave` checks each section's shape, so a damaged one is refused with a plain message rather
than failing in the game. A new part adds a section, its check and, if older saves held it
elsewhere, a migration step.

**The scene** (`game/scene.ts`, from play, 23 December 2026): a game saved in the middle of a fight is taken up in the middle of it. The people
fighting, beaten, bound or hurt, all aboard a ship's deck or a caravan attacked, the company's places, and herds with a beast fighting or hurt are kept as they stand
(place, wounds, belongings, whom they are at), as is an arena bout; everyone else is placed by their day, as before. The game is saved as a fight begins, every fifteen seconds
while it lasts, as it ends, and when the window is closed; the desktop app waits for files being written before it quits.

## Tests

Each system has a script in `apps/game/scripts/` (`*-test.ts`), named in `test:serial` of
`apps/game/package.json`. `npm test` runs them side by side (`scripts/run-all.mjs`: as many at once
as the machine has cores, at most six, or `TEST_JOBS`; the slowest first, by their last times),
shows the whole output of any that fails, and ends with the core's fingerprint. `npm run test:serial
-w @worldforge/game` runs them one after another, and `node apps/game/scripts/run-all.mjs economy
save` only those named. Scripts print one line per check and exit non-zero on a failure.

Checks of how long something takes are reported, not failed (`scripts/timing.ts`): a time over its
budget prints `SLOW`, and the runner counts them. `STRICT_TIMING=1` makes them fail again.

A part that asks only for what it uses (below, The session) can be built in a test from a few
stubs, without a session (`economy-test.ts`, the markets).

What the scripts share is in `scripts/harness.ts`: `ok`, `failures` and `finish`, the camps
fixture (`CAMPS`, `campsSave`, `FX`, `FY`), a stub world and host, and `flatSession`, a session on a
flat map of chosen ground, objects and heights with the wanderer placed. A new test starts from it.

## Adding a stage or feature

1. Agree the design in `docs/design/` (decisions are marked Decided).
2. Put pure rules in `rules/`, the world's behaviour in `world/`, what the worker computes in
   `worker/` (a plain request as a row of `requests.ts` and its handler; only what carries state or
   images in `protocol.ts`), and the wanderer's side in a module of `game/`, in its subject's
   folder, wired into the session (its hooks in `session-wiring.ts`, its time in `turn.ts`).
3. Put a screen in `screens/` with its view in `screens/views/`, and its key in the Keys screen.
4. If the save changes, add a migration step and a fixture.
5. Add a test script, and run `npm run typecheck`, `npx eslint .` and `npm test`.
6. Record what was built, with its decisions and numbers, in the design document, and add it to
   the guide (guide.md).

## Writing

Documents, doc comments and every text the game shows are in formal English and the active voice,
with no em dashes, contractions, slang or emojis. Doc comments say what a thing is and why, with a
reference to the design document it carries out. Numbers still to be tuned in play are marked
"Proposed numbers".

## Known debts

### Review of 24 December 2026

After the party, the homestead, the ships and the rivals, contracts and warlord (backlog N51).

**What holds.** No import cycles; the layers hold. Long copied blocks were 0.3 in 100 of the sources' lines. Two
seeds' worlds, markets, towns, interiors and local maps are the same before and after this review's changes.

**Done:**

1. **Small helpers written again**, which a search for copied lines does not find: 73 functions written in two to
   some twenty places, now one each (above, One copy of a thing), and `tools/check-copies.mjs` to keep it so. The
   day's length was declared in 36 files, and what stands on a tile was looked up by hand in some 75 places.
2. **`game/` by subject again.** It had grown from 34 modules at its top to 66; 48 have moved to `home/`, `party/`,
   `combat/`, `travel/`, `story/` (the life, rivals, contracts, the great foes), `wanderer/` (the body, senses and
   practice), `camping/` and `draw/`. The session, the map, the save, the turn, the events and the quest engine stay.
   A new part goes into a folder, not beside them.
3. **Unused code**: some 25 functions and constants removed.

**Debts found, in the order to pay them:**

1. **A working of magic that nothing asked about** (backlog N52): the ward on the mind. **Done** (24 December 2026).
2. **`PlaySession`** is 1,665 lines and builds some 114 parts. Its parts could be built and given their hooks a
   subject at a time (the home's, the ship's, the company's), as the wiring already is. (M; when next worked on.)
3. **Long functions**: `buildCity` in the core's `towns/city.ts` (some 1,550 lines in one pass) and `makeChunk`
   (850). Safe to split, as the world's fingerprint and the local map's hash check the result; worth it only when
   either is next worked on. (L.)
4. **Large modules**: `game/magic/magic.ts` (1,290), `game/magic/spell-effects.ts` (1,250). (M, as they come.)

### Review of 18 December 2026

After religion (R1 to R5), the weather and the world (X5a to X5d) and the fixes from play.

**What holds.** No import cycles in the core, the game or the atlas. The layers held but for one
break, mended in this review: `actors/components/devotion.ts` used `rules/devotion.ts` (the boon and
neglect now live in the component, and the rules re-export them). Two new worker modules
(`worker/hazards.ts`, `worker/faith-view.ts`) were not under the determinism check: they are now, and
the one engine-dependent line (a `Math.cos` and `**` in `faithOfLand`) uses `DMath`. Copied code in
the sources is low: about 570 lines in 73 small clones out of some 146,000 (mostly the core's house
layouts and the deep's tunnels). Exports used nowhere: nine (`airTemp`, `byGrade`, `GEAR_QTY`,
`STANDING_ORDER`, `SeasonKey`, `HEATED`, `COAT_STACK`, `KIND_WORDS`, `baneOf`).

**What has grown.** `game/` is one flat folder of 134 modules (beside `quests/`, `events/` and
`camping/`). `PlaySession` holds 91 parts; its constructor is 325 lines of wiring, and the file 1,617
lines. `Game` takes 46 hooks set by the session. Over 1,000 lines: `game/magic/magic.ts` (1,512),
`world/fauna.ts` (1,260), `actors/health.ts` (1,111), `game/game.ts`, `game/draw/renderer.ts`,
`game/magic/spell-effects.ts`; in the core, `local/chunk.ts` (1,709; `makeChunk` still one pass).

**Debts found, in the order to pay them:**

1. **The test scripts copy their set-up.** 62 scripts load the camps fixture and build a session on
   a flat map by hand, and 95 define their own `ok`; about 3,000 of the 3,650 copied lines found are
   in the tests. A shared `scripts/harness.ts` (`ok`, the fixture, a stub world, a session on given
   ground and objects, the wanderer moved clear of the camp) would let a new test start in a few lines. (S to M; no risk to the game.)
   **Done** (18 December 2026): `scripts/harness.ts`; every script but two takes `ok` and the
   count from it, the 62 that read the fixture take it from there, and the newer session tests
   build their map with `flatSession`. Older tests keep their own set-up until next touched.
2. **Time's hooks are spread.** The world's order is a table (`game/turn.ts`), but the tail of
   `session.tick` has grown a list of parts ticked by hand, and the hourly ones run off the magic's
   last time (`Math.floor(t / 3600) !== Math.floor(this.magicAt / 3600)`); storms, zoonoses and
   curses keep hour counters of their own. Parts should say what they run on (each action, each
   minute, each hour), registered once, with the order kept in `turn.ts`. (M.) **Done** (18
   December 2026): `TIMED_ORDER` and `Timetable` in `game/turn.ts`, the fourth phase of a turn;
   the session only names each part's tick. (The hour counters of storms, zoonoses and curses are
   their own state, saved, and stay.)
3. **A worker message is written four times** (`protocol.ts`, `game.worker.ts`,
   `app/worker-client.ts`, the `SessionWorld` field). One typed table of requests and their answers
   would make it two: the table and the handler. (M.) **Done** (18 December 2026):
   `worker/requests.ts` (`Requests`), answered by `ANSWERS` in `game.worker.ts` and asked by
   `WorkerClient.request` (`SessionWorld.request` in the session); the eighteen plain requests moved
   onto it. Those that carry state, transfer images or answer chunks stay in `protocol.ts`.
4. **`game/` by subject.** Folders for what already belongs together: faith (`devotion`, `teaching`
   and its shrines), magic (`magic`, `spell-effects`, `imbuing`, `placed`, `servants`, `body-magic`,
   `sigils`, `shapes`, `cursing`, `curses`), weather and fire (`weather`, `storms`, `fires`,
   `hazards`, `rain`, `wet`), the economy (`markets`, `realms`, `coinage`, `dealings`, `earning`,
   `cargo`, `stall-prices`, `alchemy-trade`, `hall-trade`), the law (`justice`, `reputation`,
   `factions`, `desertion`, `rescue`), the field (`fieldcraft`, `fieldwork`, `hunt`, `trapping`,
   `fishing`, `woodcraft`, `mining`, `herbs`, `digging`, `diving`), the water (`boats`, `ferries`,
   `voyages`), the deep (`deep*`). Moved by a script with the imports and the doc comments' paths. (M,
   mechanical; best done between stages.) **Done** (18 December 2026): 102 modules into `magic/`,
   `faith/`, `weather/`, `economy/`, `alchemy/`, `law/`, `field/`, `water/`, `deep/`, `below/`
   (the places below, the labyrinths, the arenas, cursed lands), `draw/`, `town/` (talk, houses,
   inns, vice) and `sickness/`; the session, the map, the save, the turn, travel and the fights stay
   at the top. `game/` has 34 modules of its own now.
5. **The session's wiring.** The constructor's hooks for the bubble, the map and the fights become
   `wire…` functions beside the parts they join (as `session-turn.ts` did for the turn), so the
   session reads as a list of parts. (M.) **Done** (18 December 2026): `game/session-wiring.ts`
   (`wireGame`, the map's hooks; `wireBubble`, the people, fights, law and beasts); the session is
   1,368 lines.
6. **Small helpers written again.** `cap` 17 times (one in `util.ts`, one in the core's
   `lang/text.ts`), the Chebyshev distance 5 times besides `util.ts` and some 97 times inline,
   `clamp` 4 times. (S.) **Done** (18 December 2026): `cap` from `util.ts` in the game and
   `lang/text.ts` in the core; `chebXY` beside `cheb` in `util.ts`, for the five copies and 91 of
   the inline ones; the game's `clamp` from `util.ts` (the core's two stay, having no shared helper).
7. **Large modules,** when next worked on: `game/magic/magic.ts` (the spells known and cast apart from the
   pools and the book), `world/fauna.ts` (senses and fear apart from movement and herds),
   `local/chunk.ts` (`makeChunk`'s phases as steps, checked by the local hash). (L, as they come.)
   **Done in part** (18 December 2026): each effect's own work in `game/magic/spell-works.ts`
   (`magic.ts` 1,034 lines); beasts' fighting in `world/beast-fights.ts` (`fauna.ts` 1,037); the
   floors above and below in `local/chunk-floors.ts`, the local hash unchanged (`3efa4c0b` at
   Onson, r 3). `makeChunk`'s other phases share many of its locals; they stay until worked on.
8. The nine unused exports removed. (S.) **Done** (18 December 2026), with the calendar's unused
   air temperature.

### Review of 1 January 2027

After settlements, marriage, heirs and kingdoms (N67 to N71). Everything was read for layers, cycles,
copies and dead code, and then, for the first time, played: the built atlas and game were driven in a
browser (every screen opened, every trial of F8 run, over a thousand random keys and clicks), which
found what the tests had not.

**Sound:** no layer broken, no import cycle, no function written twice, no `any`, one suppressed lint rule
(HTML that the game makes itself). No page error in all that play; the atlas's memory stays level.

**Put right:**

1. **A way over the water was looked for once for every cell about the far side** (`travel.ts`,
   `routeToward`), each time over all the country: from a town by a strait the world answered nothing
   else for minutes, and the travel map stayed empty. One search now, which settles for as near as the
   land goes (`route`, `near`). Held by `route-test.ts`.
2. **The line of where one is** told the way *to* the nearest town as the way one is *from* it.
3. **The atlas's link from the game** had two question marks, so the atlas made another world.
4. **Articles** (`an`): written out by hand in thirty places, and a plain "a" before a name in sixty more
   ("a iron hold"). All by `an` now, which knows "a unicorn" and "an heir". A realm in a sentence is
   `spoken`, in the core, for the atlas's texts too.
5. Names offered twice at a character's making; a governor told of in the town its ruler sits in; snow
   on the ground below it; the boxes to tick standing over their words.
6. Dead code and styles removed; the packages with known faults brought up to date (Vite, Electron).

**Worth doing next, when worked on:**

- **`game/session.ts` is growing again** (1,800 lines; 1,440 in December). What is next to move out is
  the sky and the light as they are shown (`applySky` and what it sets), and the start of a new game
  (the knowledge applied, the scenario).
- **The world's worker does one thing at a time,** in the order asked, so that anything slow holds up
  the map. Tiles could go first, or to a worker of their own, as the atlas has.
- The longest functions are still `buildCity` (1,550 lines) and `makeChunk` (860).
- The game is one script of 4.7 MB. It loads quickly from a disk; on the web, the screens seldom
  opened could be fetched when they are.

### Earlier reviews

Reviewed on 7 December 2026, after the economy (E1 to E6), and again on 10 and 11 December 2026;
the first round of refactoring done on the 7th (the coin per inventory, one distance helper and an index of the markets, the save's
sections, the economy's parts asking for what they use, the turn's order, the trade and the
harvests in the worker, the tests side by side).

- **The session is still the hub, less so.** `game/session.ts` (about 1,440 lines) builds some
  forty-five parts. Ten now declare what they use (the economy's five, the epidemics, the deserter,
  and the deep, the justice and the quests by a `Pick` of the session); its save sections, the road,
  the turn's bubble and body, and the field work are modules of their own. The constructor's wiring
  of the bubble (the people, senses, fights and animals) is still in it: it builds the session's own
  readonly parts, so it would need them made first. (Reviewed 11 December 2026.)
- **Large modules.** The local map's `makeChunk` (`local/chunk.ts`, about 1,480 lines) is one
  800-line pass over the chunk; its phases (terrain, roads, plans, buildings, relief, plants, the
  curse, the floors) could become steps over a shared chunk state, checked by the local hash.
  `towns/manager.ts` (1,410: `generateBlock` the largest). Elsewhere in the core, long tables of
  content rather than code (`lang/script.ts`, `lore/faiths.ts`, `lore/myths.ts`, `dungeons/kinds.ts`,
  `keys/flavour.ts`). In the game, `game/session.ts` (1,440), `game/deep/deep.ts` (960),
  `world/population.ts` (870) and `game/quests.ts` (860). (Counted 11 December 2026.)
- **Done 11 December 2026:** the economy's baseline under the determinism check; the deep's map on
  the one projection; the events as entries by kind; the deep, the people and the session split;
  the core's local map and town manager split.
- The guide (guide.md) describes features in long paragraphs; the code's layout is here.

## Memory (24 December 2026; backlog N50)

What is made from the world and can be made again is kept only up to a limit, the longest unused let go first:

| Kept | Where | Limit |
|---|---|---|
| Laid-out plans of settlements | `core/local/chunk.ts`, `worker/sites.ts` | 45,000 pieces each |
| Drawings of settlements | `app/worker-client.ts` | 16 million pixels |
| The world map's tiles | `components/WorldView.vue` | 300 |
| Chunks of the local map | `game/map.ts`, `trim` | back to 180 past 260, never those near |

Changes to the ground are the session's, not the chunk's, so nothing is lost with a chunk. The world's roads are held in packed arrays. Never let go of a cache whose making
adds to something else (the blocks of the local map add to `exits`).
