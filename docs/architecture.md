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
    changers and barter; the wanderer's inventory reckons its purse by it (`Inventory.coinage`, set
    for the wanderer's own; every other inventory takes coin at its face);
  - `game/stall-prices.ts`: what a stall asks and gives, apart from the shop's screen so that it
    can be tested;
  - `game/earning.ts` (`session.earning`): wages for a day's work;
  - `game/train.ts` (`session.train`): the pack mule and the handcart.
  - `game/dealings.ts` (`session.dealings`): the day's checks at each place (the haggling at a
    stall, persuasion at an inn), once a day and saved.
- The places of challenge (docs/design/dungeons.md, D3 to D5), each a part with its own save
  section:
  - `game/labyrinth.ts` (`session.labyrinths`; the maze in core `dungeons/labyrinth.ts`): the
    keepers' watches, the fee, the run and the book (`places.labyrinths`);
  - `game/arena.ts` (`session.arenas`; screens/arena.ts): the gladiators, the fight days, bets and
    the wanderer's bouts (`arena`);
  - `game/endless.ts` (`session.endless`; core `dungeons/kinds.ts`, `endlessLevels`, and
    `local/chunk.ts`, `setEndless`): the visits, the levels laid about the wanderer, the deepest
    reached (`endless`).
- `game/rescue.ts` (`session.rescue`): the people about coming to the aid of a wanderer set on
  unprovoked (fights whose foe is a beast are worked out here: world/strife.ts, `onBeast`).
- `game/households.ts` (`session.households`): other people's houses: whose house a tile is in
  (the roof's building id against the residents' `homeId`), leave to be there, barred outer doors
  and knocking, the household's answer to an intruder, the furniture stocked by their means and
  taking it as theft (`places.households`).
- `game/reputation.ts` (`session.reputation`; the store in `world/reputation.ts`): where a deed is
  done (city, region, kingdom: `LocalSite.region`, `.realm`), who saw it, and what a reputation
  does (strangers' regard, the watch, prices, the work asked, knocking) (`reputation`).
- `game/outfits.ts` (`session.outfits`): outfits kept with the belongings (`InventoryData.outfits`),
  the disguise worn and its quality, the persona the wanderer is taken for (the law keeps a
  persona's record apart: world/law.ts, `who`), and its exposure (`reputation.disguise`).
- `game/factions.ts` (`session.factions`; the book in `world/factions.ts`): who belongs to what (from
  a resident's means, trade, town, faith, order and notes), rivalries and wars, a person's view of
  the wanderer by their factions, deeds for and against them, joining, secret signs and hostility
  (`factions`).
- `game/desertion.ts` (`session.desertion`): a deserter's flight from the army of the realm they
  served: the charge posted in its towns, the army's patrols and camps taking them, and the name
  cleared (`desertion`).
- `game/hospitality.ts`: what inns and taverns give and charge, apart from the place's scene.
- Content options (`game/content.ts`, `session.state.content`), chosen with a new world, saved and
  changeable in play:
  - `game/attraction.ts` (`session.attraction`; rules in `rules/attraction.ts`): who is drawn to
    whom, in first impressions and talk (C6, C7);
  - `game/vice.ts` (`session.vice`; houses placed by `worker/vice.ts`, the dice in
    `rules/dice.ts` and `game/dice-table.ts`): the seedier side (N5), its places added to a town's
    only while the game includes it (`vice.places`, `vice.view`).

**What a part asks of the session.** A part takes the session, but declares the few things it uses
as an interface of its own, which the session meets: `MarketsCtx`, `RealmsCtx`, `CoinsCtx`,
`EarningCtx`, `TrainCtx`, `EpidemicsCtx` and `DesertionCtx`. So a part can be built in a test from
stubs, and what it depends on is plain at its head. New parts follow the same pattern; older ones
take it as they are worked on.

**The session's own wiring** is kept out of `session.ts` where it is one concern: each part's
section of a save, gathered and given back (`game/session-parts.ts`, `exportParts` and
`importParts`), and the road as the session plays it (`game/session-travel.ts`, `wireTravel`: the
steps, sight, river crossings and arrivals).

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
`Game` calls `session.tick(t)`, which brings the rest up to that time in three phases
(`game/turn.ts`):

1. **The world** (`WORLD_ORDER`), whether or not the wanderer is near: curses, epidemics, the
   realms, the markets, the coin, the train, vermin and sickness from beasts, in that order (the
   realms and the epidemics move prices; the coin is reckoned from the market about and its
   realm). Then the deep's wardens, the talk of ways down, and food ageing.
2. **The bubble** (`PlaySession.bubbleTurn`), on the local map only:
   1. the people of the bubble live their day (`world/population.ts`);
   2. those in fights act, at most twice per action of the wanderer (`world/strife.ts`);
   3. the watch who know a wanted face, any watch sent for, and cutpurses felt (`game/justice.ts`);
   4. the quests' roles, clocks and checks (`game/quests.ts`), then the storyteller's events
      (`game/events.ts`);
   5. the places below, the animals and the snares (`world/fauna.ts`, `world/hunting.ts`), and
      what the wanderer hears (`game/senses.ts`).
3. **The body** (`PlaySession.bodyTurn`): fires and the camps left standing, the air, the
   wanderer's needs and body, the weather in the log, torches, practice; then health: notes,
   fainting, collapse and death (`game/body-care.ts`).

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

Reviewed on 7 December 2026, after the economy (E1 to E6); the first round of refactoring done the
same day (the coin per inventory, one distance helper and an index of the markets, the save's
sections, the economy's parts asking for what they use, the turn's order, the trade and the
harvests in the worker, the tests side by side).

- **The session is still the hub.** `game/session.ts` (about 1,680 lines) builds some forty-five parts.
  Seven now declare what they use (the economy's five, the epidemics and the deserter: above, The
  session), and its save sections and the road's wiring are modules of their own; the rest still
  take the whole session and reach through it. The others should follow as they are worked on (the
  deep, the quests, the justice). (Reviewed 10 December 2026.)
- **The economy's baseline is not under the core's determinism.** The markets and realms as the
  seed makes them are reckoned in the worker with the engine's `Math.pow` and `Math.cos`, and a save
  keeps only what has moved from them. In one engine (the game's Chromium) this is the same every
  time; if the game ever ran its saves across engines, these should move to the core and its
  deterministic maths.
- **Large modules.** `game/session.ts` (about 1,680 lines), `game/deep.ts` (1,570) and
  `world/population.ts` (1,080: the people's days and the movement fights need); `game/events.ts`
  (1,000: each kind of event could be an entry of its own, as the task types are). The quest engine
  is split (making in `quests/making.ts`, the templates by kind: `game/quests.ts` is now 860 lines).
  In the core, `local/chunk.ts` (2,430) and `towns/manager.ts` (2,060). (Counted 10 December 2026.)
- **The deep's travel map draws its own distances** (`components/DeepView.vue`, a projection, not a
  distance); every other distance by longitude and latitude is `kmBetween` (`util.ts`) or the
  core's `distKm`.
- The README describes features in long paragraphs; the code's layout is here.
