# Water: swimming, boats, crossings and the sea

From play (15 December 2026): deep water held no danger, even swum with a full pack and no
Swimming; there was no way to cross a lake or a deep river on the local map but to swim it; and the
ports, though joined by sea lanes for trade, offered no passage. This is the plan for water, in
five stages, decided with the user on 15 December 2026.

## What exists

- **The local map:** deep water (`water_deep`, `river_deep`) is swum at four seconds a tile, the
  load slowing it (game/game.ts); a Swimming check every two minutes, very easy, went under only on
  a fumble or when spent (game/wanderer/practice.ts). Drowning is a condition of the body (actors/health.ts):
  it lowers the breath, and at its full the wanderer dies; it eases out of the water. Senseless in
  deep water, the wanderer drowns (game/wanderer/body-care.ts).
- **The travel map** (navigation.md, Deep rivers; rules/crossing.ts): a route goes round by a
  bridge within a day's detour; else the party stops at the bank to swim (Swimming, harder with a
  load and in the cold) or build a throwaway raft (Survival with Carpentry, an axe and wood about).
- **Boats** stand on the plans as objects (a pier's boats; the boats and ferries of the sunless seas
  in the deep, U5, with their boatmen). Towns have **docks** among their places (`dock`).
- **Sea lanes** (worker/markets.ts): each port joined to its four nearest within 700 km, carrying
  trade, prices and (illness.md) sickness.
- **Voyages** were decided in principle (navigation.md, Land and sea): passage between ports, days
  passing, with storms, pirates and landfall.

## Decided (the user, 15 December 2026)

- **Drowning:** deep water can drown. Checks as one swims, harder with the load, the weight of gear,
  armour and the cold; failing tires, then goes under, then the wanderer blacks out and drowns. A
  warning before swimming out with poor odds.
- **Rafts and punts:** craft that are boarded. Built at the water's edge (a raft of logs and rope; a
  punt of planks and nails), stepped onto and poled across deep water with a long pole, the load
  kept dry; left where they are moored. Rowing boats at docks hired the same way.
- **Voyages:** days pass, with events in words. At a port's docks, passage on a ferry or a ship is
  paid, or worked as crew; the days pass along the lane on the travel map, with events at sea told
  (a storm, pirates, a sickness aboard), and the wanderer lands at the other port's docks. Playing
  events out on a deck may come later.
- **The order:** the risk first, then the crossings: (1) drowning and the warnings; (2) rafts,
  punts and hired boats; (3) more bridges and ferries at deep crossings (a change to the world's
  making); (4) docks and voyages; (5) the sea lanes' quests, news and plague.

## W1: the risk of deep water (built 15 December 2026)

- **Keeping afloat** (rules/crossing.ts, `swimMods`, `swimChance`): Swimming against 10 in still
  water and 20 in a river's current, less for the load as it slows the swimmer (60 a step of it),
  the weight of gear against the body (the first sixth of the body's weight free; 80 for each
  body's weight beyond: one's own weight in gear is all but hopeless), armour worn (1.5 a kilogram),
  the cold below 10 degrees (to -25) and wounds to the arms and legs. A fair swimmer (30) unladen in
  mild water keeps afloat 80 times in a hundred; no swimmer, 35; in a mail shirt, 55; with their own
  weight in gear, 2.
- **Swimming on the local map** (game/wanderer/practice.ts): a check every 30 seconds (some seven tiles).
  Each stroke tires (the physical pool, more weighed down); a failure tires much more; spent (under
  a sixth of it) a failure goes under (drowning 0.12: "Your gear drags you under... Shed it, or get
  out of the water"), even a stroke that holds swallows water, and a fumble goes under longer (0.15,
  0.3 spent). At half, "You are drowning"; the breath fails, the wanderer blacks out, and senseless
  in deep water they drown (as before). Out of the water, it eases.
- **The warning** (game/game.ts, `swimWarn`; game/session.ts): stepping from the shore or shallows
  into deep water with less than 60 in a hundred to keep afloat, the wanderer is told the odds and
  what drags them ("With the weight of your gear you would keep afloat only with great difficulty (2
  in a hundred each stretch), and could well drown. Walk on again to swim out"); a second step swims
  out. None for a swimming beast's form or one floating by magic.
- **The travel map** (rules/crossing.ts, `crossRiver`; components/TravelView.vue): a river swum on
  the same terms (its current); the button shows the chance ("Swim across (24%)"), and under half it
  asks a second click with a warning. Weighed down, a failure goes under too, and a fumble (swept
  away) may drown the wanderer outright.
- **Tests:** `scripts/water-test.ts`.
- **Not yet:** the townsfolk and companions swimming (they keep to bridges and boats); shedding a
  pack in the water as an action of its own (the inventory's Drop does it).

## W2: rafts, punts and hired boats (built 15 December 2026)

- **Craft as things on the water** (core local/tiles.ts: `raft`, `punt`, `rowboat`, kept at the end
  of the objects; painted in scripts/tileset-art/things.ts; game/water/boats.ts): each a thing on a water
  tile of the local map, saved with the map's changes, never placed by the generator.
- **Building** (data/recipes/wood.json, "Rafts and boats"; Carpentry): a raft of four logs (worked
  where they lie) and two ropes or cords, with an axe or a hatchet (against 15, two hours); a punt
  of eight planks and two bundles of nails, with a saw and a hammer (against 30, five hours, from
  10; a carpenter's bench helps). Each is set down beside the wanderer (`raft`, 160 kg; `punt`, 70).
- **Launching:** right-clicking open water (deep or shallow, nothing on it) beside a raft or a punt
  lying at hand: "Launch your raft here".
- **Aboard:** walking onto it from the shore or the shallows boards it ("You step aboard the
  raft"), as does climbing on from the water. Aboard, the wanderer is not in the water: no swimming,
  no checks, the load kept dry, whatever it weighs, and no warning.
- **Going:** a step onto open water takes the craft along (game/game.ts asks game/water/boats.ts): a raft
  four seconds a tile, a punt two and a half, a rowing boat two. A raft or a punt needs something to
  push with, carried (a pole, a staff, a spear or a halberd; "You have nothing to push the raft along
  with"); a rowing boat has its oars. In a river's current each stroke is tried (Athletics, against
  20 on a raft with a clumsy raft's -5, 10 in a punt or a boat): a failure is held back where it is;
  on a raft, a fumble breaks it up beneath the wanderer, who is in the water.
- **Leaving it:** a step onto the shore or the shallows leaves it moored where it is. From the
  shore beside a raft or a punt: "Draw the raft up onto the shore" (an item again on the
  wanderer's tile).
- **Hired boats** (game/town/conversation.ts): a fisher, boatman, ferryman, dockhand, waterman or
  stevedore met at work in a settlement hires out a rowing boat for the day (12 copper), set on open
  water beside the wanderer (or "come down to the water's edge"); one at a time. Stepped off after
  the day is up, it is rowed away.
- **Tests:** `scripts/water-test.ts` (W2).
- **Not yet:** beasts of burden and carts aboard; a river's current carrying a craft downstream (it
  only holds it back); the travel map's crossings by a craft of one's own; stealing a moored boat.

## W3: bridges and ferries (built 15 December 2026; generator version 17, local map 35)

Decided with the user: a town a river divides always has a bridge to get across; rivers in the
wild where no road crosses may have a few makeshift crossings kept by travellers, but only near
settlements; the remote wild has none, but now and then a fallen tree over a smaller river.

- **Towns a river runs through** (core towns/city.ts): after the gates' streets, every part of the
  town on dry land not joined to the market but over water gets a street to the market over a
  bridge (the nearest way). On the local map a street or road over a river is laid as a bridge deck
  (local/chunk.ts), not cobbles over the water.
- **Makeshift crossings** (core local/crossings.ts): chances are looked for every half kilometre
  along each river's segments, each kept or not by a hash of its place (the same world, the same
  crossings, from any chunk or cell), where the river runs in fact (the meanders' warp undone), and
  across it the bearing that reaches dry land soonest both ways.
  - **Near a settlement** (out of its plan; a city's reach 9 km, a town's 6, a village's 3.5; none
    within 1.5 km of a road, which has its bridge; none of the deep or abandoned): a chance of 25%
    (city) or 20% (town, village) at each place, falling off to none at the edge. By the river's
    half-width: a **footbridge** (rough planks over trestles, new ground `footbridge`) up to 8 m; a
    **timber bridge** (`bridge` ground) up to 25 m near a town or city; else a **ferry** up to
    150 m (a village's up to 80 m).
  - **The remote wild** (beyond 12 km of any settlement): only a **fallen tree** (new ground
    `log_bridge`) over a river up to 10 m in half-width, a 2% chance at a place.
  - **A ferry** on the local map: a landing of planks out from each bank, a bell on a post on the
    shore in line beyond it (new object `ferry_bell`), the flat ferry boat moored by one landing
    (new object `ferry_boat`). The banks by the river's own measure, the same from every chunk.
- **Ringing the bell** (game/water/ferries.ts; beside it): from 05:00 to 21:00, the fare (3 copper), a
  wait of 5 to 25 minutes and the crossing at 40 m a minute; the wanderer is set down on the far
  landing (found across the water in line from the bell over the near landing). At night no one
  answers; without the fare, no crossing.
- **The travel map** (core local/travel.ts): a river cell at a crossing is no ford and no swim: over
  a bridge, footbridge or log as dry going; by a ferry 25 minutes more and the fare (or, with no
  coin, half an hour working the ferryman's rope). Routes find them as they find bridges.
- **The route's warning** (game/travel/travel-ui.ts): a deep river with no bridge or ferry, to swim or raft,
  with the wanderer's odds of swimming it ("you may drown" below even); the ferries on the way and
  their fare.
- Tests: `crossings-test.ts` (on a real world: where they lie, the same each time, dry from bank to
  bank, a ferry's landings and bells, the travel cells, the warning, river towns whole on foot);
  `water-test.ts` (ringing the bell, by day and night, with and without the fare; the travel map's
  fare).
- **From play (15 December 2026):**
  - A main street of a river town ran along in the river (its cost had a river edge ×8 however much
    of it lay over the water), and a second street over a bridge laid it back to cobbles. Now a
    street is dearer by how much of it is over the river (×40 more for an edge wholly in it), so it
    crosses and does not run along; and a bridge stays a bridge under the next street.
  - A river swum on the local map was walked over on the travel map: a cell was a river only if its
    middle was in it, so a step between two middles went over unnoticed; and rivers 12 to 24 m wide
    had a deep channel on the local map but were fords on the travel map. Now a cell is a river if the
    river's line passes within reach of its corners (gen/river-index.ts `nearest` by the line, a
    margin for the meanders); the same river over two cells is waded, swum or ferried once; and the
    local map's deep channel is only where the travel map swims (`FORD_HALF_M`, 12 m half-width,
    local/chunk-shared.ts). Local map version 36.
- **Not yet:** ferries over a lake's narrows; a ferryman to talk to at the landing; roads' own
  river crossings (gen/settlements.ts already bridges them); a log rolling under a heavy load.

## W4: docks and voyages (built 16 December 2026)

- **At a port's docks** (screens/place-scene.ts, the docks of a town on the coast; game/water/voyages.ts,
  screens/voyage.ts): "Ask at the docks for a passage by sea" lists a passage to each port on its sea
  lanes (worker/markets.ts: each port to its four nearest within 700 km), nearest first:
  - a **ferry** to a port within 100 km: four sailings a day (06:00, 10:00, 14:00, 18:00), at
    12 km an hour, the crossing in hours;
  - a **merchant ship** to a farther one: one sails on a lane one day in three (by the lane and the
    day, the same each time), at dawn, 140 km a day, the voyage in whole days.
  - None to a port of a realm at war with this one's (the lane's toll shut), nor to one shut by a
    sickness. A river town's docks have no passage (only fishing boats and river craft).
- **The fare** by the distance and the class: **on deck** (a ferry 2 copper and 0.08 a km; a ship 4
  and 0.06 a km; bring your own food, water from the cask), or **a cabin** (twice the deck, and 6 a
  day: a bunk and the ship's three meals). Or **work one's passage** as a hand, for the fit (not
  the badly hurt): fed, and paid off on landing (2 copper a day whose work was done: Sailing, else
  Athletics, an easy check each day).
- **Waiting** at the docks till it sails, the hours going by (and the night's sleep).
- **The voyage**: a day at a time (a ferry's crossing in one go) with the clock running, the
  party's marker moving along the lane on the travel map; the ship's meals and water at 08:00,
  13:00 and 19:00 (a deck passenger eats from the pack, if hungry and carrying food); the night's
  sleep from 22:00 to 06:00 (a bunk 0.85, a hammock 0.6, the deck 0.45). Each day at sea one of:
  - a **fair day** (40 in 100), told in a line;
  - a **calm** (8): a day lost;
  - a **storm** (14): help work the ship (Sailing, else Athletics: thanked, and a hand paid more; or
    thrown against the rail, bruised), or stay below and be sick (the stomach emptied); a storm
    may drive the ship a day off her course;
  - **pirates** (7): fight (the best of one's weapon skills, hard: beaten off and 8 to 15 copper
    from the master; or cut, bound up after, and 30% of the purse taken), hide (Sneak: missed, or
    half the purse taken), or pay one's share (a fifth of the purse, 5 copper at least);
  - **a sickness aboard** (6): nurse the sick (Medicine; the flux caught by 1 in 10, or 4 in 10 if
    the nursing goes badly), or keep away (3 in 20);
  - **a man overboard** (6): dive in (Swimming, hard: saved and 10 copper, or half drowned), throw
    a line (Athletics), or leave it to the crew;
  - **a fellow passenger's word** (19): what fetches a good price at the port ahead (a good half
    again dearer there than here, by the markets), or the talk of the ports.
  A ferry's crossing is quiet (a word now and then).
- **Landing** at the other port: ashore at its docks, its city view opened there.
- **Kept in a save**: a voyage under way goes on when the game is loaded (its window opened again).
  The same voyage (from the same port on the same day) has the same days.
- **From play (16 December 2026):** the passage could not be found. The docks were left out of the
  places that can be used on foot (they had had nothing to offer), so standing at them opened no
  menu; and their place lay in the middle of the piers, out over the water. Now the docks are a
  place on foot too, set at the landward end of the pier nearest the town's middle; and until the
  markets are known the passage is offered (the window asks along the quays until they come)
  rather than refused.
- **From play (16 December 2026), again:** a hand died of thirst on the ship's three cups a day (and
  nothing to drink while waiting days at the docks). Now water is drunk as it is wanted, every waking
  hour, aboard (the cask) and waiting (a town's well), and the hungry eat from the pack while waiting;
  distances shown in whole kilometres; the list of passages scrolls within its window.
- **The ship seen to sail** (from play, 16 December 2026): each day is sailed an hour at a time a
  frame apart, the party drawn as a wooden ship under sail on the travel map (game/draw/markers.ts
  `drawShip`) moving along the lane, the view following it, and the sea and coasts within 8 km of
  her deck discovered on the way, so that the route can be mapped. At sea the voyage's window keeps
  to a corner of the map, which can be panned and zoomed and the way on from the port ahead planned;
  but not walked (game/travel/travel.ts `heldBy`) until the ship comes in.
- **Courses by sea** (from play, 16 December 2026: ships had sailed a straight line between the
  ports, over the land between them). Core gen/sea-route.ts:
  - **The lanes** (worker/markets.ts): each port to its four nearest within 700 km (straight) only
    where a way runs over the world's water (sea, or the same lake) on the world's grid, no longer
    than 2.2 times the straight way (or it and 150 km) nor than 1,400 km; the lane's length is that
    way's (for trade too).
  - **The course a ship sails** (worker `seaRoute`, charted when the docks are asked): within 45 km
    of that way, on a grid of 1.2 km (2 km for the longer) of the water as the travel map draws it,
    from open water off one port to open water off the other, round headlands and islands; failing
    that, within 140 km on a 2.5 km grid; then pulled taut where open water allows. A lane whose
    strait the coast's detail closes is not sailed ("no way there by sea").
  - **Its length sets the voyage**: the passage's distance and days, and the ship drawn along it on
    the travel map hour by hour (lying still in a calm or a storm's driving, and in port).
  - **Ports on the way**: a port within 25 km of the course, at least 30 hours from either end and
    36 from another, is put in at for water and stores: stay aboard (half a day in harbour) or go
    ashore there and leave the voyage (the fare not given back; a hand paid for the days worked).
- Tests: `voyage-test.ts`.
- **Not yet:** a sailor or ship's master to ask in talk; a deck on the local map for the happenings
  that come to blows; a ship of one's own; the river craft between river towns.

## W5: the sea lanes' life (built 16 December 2026)

- **Work at the docks** (game/quests/tpl-sea.ts): posted at a port's docks (which now have a
  notice board) and in its harbour taverns, inns, chandleries, counting-houses and warehouses, and
  asked by its seafolk and merchants, only in a port with ships sailing to another (`town.port`):
  the far port (`seaPort`) one of the three nearest on its lanes (game/quests.ts `portsOf`: not at
  war, not shut).
  - **A cargo for {port}:** a sealed chest seen into the factor's hands; deeper, the factor finds it
    short weight, and it is pleaded, made good out of one's purse, or left to quarrel over.
  - **A letter by sea:** carried over; deeper, the reader sends an answer back for coin.
  - **Deserted at {port}:** a hand who ran from a ship, found working on the far quays: talked back
    aboard (Persuasion), handed to the watch (Intimidation), or let be.
  - **A debt in {port}:** a merchant who sailed without settling, found and made to pay
    (Intimidation or Persuasion), the purse carried back; or forgiven.
- **News over the sea** (game/water/sea-news.ts): what the ships bring into a port from the ports on its
  lanes, in days: a sickness there (the plague above all) and a quarantine; its realm's war, a
  dearth; the stranger wanted there, once a ship has had the lane's days to bring the word; and what
  sells well there. Talked of in a port (game/town/talking.ts: seafolk, traders and innkeepers tell it
  all, others a line) and pinned up on its boards as "Word from the ships" (game/town/gossip.ts).
- **Sickness by ship** (game/sickness/epidemics.ts; worker/towns.ts gives each port its lanes and their
  days): an outbreak in a port goes over the sea to the ports on its lanes more readily than down a
  road (a chance a day of 2 × the illness's spreading × the share sick, over the voyage's days);
  a port shut by a quarantine sends no ships and lets none in (no passages from or to it). A ship
  out of a port with a sickness about it is likelier to have one aboard (24 more in the day's odds),
  and it is that sickness.
- Tests: `voyage-test.ts` (the sea lanes' life).
- **A passenger over the sea** (from play, 17 December 2026; tpl-sea.ts `sea_escort`): a pilgrim,
  merchant, scholar or one going to kin in a port asks to be seen over the sea to a port on its
  lanes. They go along as an escort does (game/quests/escort.ts: following on the local map, along on
  the travel map, aboard with the party), and are done when brought ashore there. The wanderer pays
  the **fares of the party** (game/water/voyages.ts `fareFor`): a fare a head in the class taken (the
  wanderer's none as a hand, a companion's then on deck), refused if the purse will not stretch to
  all of them; the reward (14 copper and 0.16 a km) makes it good. Sent on alone, they take the next
  ship (a day's wait and the voyage) rather than walking. Deeper, safe over the sea, they have word
  to be carried back home.
- **Not yet:** (see W6, below) a ship of one's own and its crew; the deck as a place to walk.

### From play, 17 December 2026 (the smaller water todos)

- **Passage asked in talk** (game/town/conversation.ts `passage`): a sailor, mariner, boatswain, mate,
  ship's master, harbour hand, dockhand or stevedore in a port, asked "What ships are sailing, and
  where?", opens the docks' passages (the voyage window) where they stand; one who will not deal
  with the wanderer says so.
- **Riverboats** (worker/river-lanes.ts; game/water/voyages.ts, the vessel `river`): a town or city on a
  river wide enough for a laden boat (half-width 17 m, the town within 6 km of the water) has
  passages by riverboat to the other such towns on its river system, down its main stem and up its
  navigable tributaries, up to 400 km. They are asked for at the same docks as the ships, and go as
  a voyage does (the hours aboard, meals, sleep, the boat on the travel map), at 7 km an hour
  downstream and 3.5 upstream, leaving at seven in the morning. The river's days are quiet: no
  storms, pirates or sickness, but a sandbar now and then (one day in eight, half a day hauling off). In the world made for the tests, 1,073 of 1,906 river towns have lanes.
- **A cargo of one's own** (game/economy/cargo.ts): goods bought by the hundredweight lot at a port's docks
  at a little over its market's price (×1.08), shipped with the wanderer on a passage (freight of
  0.0002 copper a kg and a km, with the fare), and sold by the lot at the docks where it lands at a
  little under that market's price (×0.92); bought and sold, it moves the markets' stocks as other
  trade does. A storm may spoil a lot in the hold; pirates who have their way take half; a cargo
  landed waits in that port's warehouse until it is sold or shipped on. Shown in the voyage window.
- Tests: `voyage-test.ts` (by river; a cargo of one's own).

## W6: a ship of one's own, a crew and a party (proposed 17 December 2026; not built)

Decided with the user (17 December 2026): **free sailing anywhere** in a ship of one's own, with a
crew to pay and feed, each hand given a post (cook, surgeon, helmsman and the rest); pirates to meet
or to be; and the **deck as a place**, gone to at any time as going on foot is from the travel map,
walked about, with the crew and passengers talked to, and a fight with pirates fought there. The
crew grows into a **party**: companions who may come ashore with the wanderer, or a party brought
aboard. Too much for one stage; split as below, each its own piece of work, in this order.

### W6a: the party (land first)

*Now designed on its own, in stages P1 to P5: [party.md](party.md) (proposed 22 December 2026).*

The base the rest stands on. Today only an escorted person (game/quests/escort.ts) or a summoned
servant follows the wanderer.

- **Companions:** a person hired (a guard, a guide, a porter, later a hand) or who joins for a
  reason of their own, kept by id with their own sheet (skills, gear, wounds, needs in brief), saved.
- **On the local map** they follow, fight beside the wanderer (game/combat/fights.ts as allies), and can be
  told to wait, follow or keep watch; on the travel map they go along at the slowest one's pace.
- **Their keep:** a wage a day, paid from the purse (owed and resented if not), and their food
  eaten from the pack or bought at an inn; unpaid or ill used, their regard falls and they leave.
- **Talk:** the party's own talk window (orders, pay, dismissal, what they think).
- **Escorts become one kind of companion**, so voyages, fares (`fareFor` × party) and the escort's
  walking code are shared.

### W6b: the deck

- **A ship's deck as a local map** (a small fixed plan by the ship's size: a cog, a carrack, a
  riverboat; masts, rails, hatches to the hold and cabins, the wheel or tiller), entered from the
  voyage window as going on foot is from travel; time passes there as it does ashore.
- **Aboard:** the crew at their posts and work (drawn, with routines), the passengers and the
  party; talked to as townsfolk are (the crew's gossip, a passenger's story, sea-news).
- **Pirates on deck:** a pirate attack, if fought, is fought there: the pirates' boat alongside,
  boarders over the rail; the crew fight on the ship's side, the passengers keep below. The odds of
  the present roll become the boarders' numbers; won, the ship sails on, and the pirates' boat may
  be taken (W6e).
- **The sea about:** water beyond the rails (falling in: drowning as W1), weather on deck.

#### W6b, as built (23 December 2026)

`rules/ship.ts` (the plans, who is aboard, what they say), `game/water/deck.ts` (the place), `game/water/boarding.ts` (pirates).

- **Going there:** "Go up on deck" (G) in the voyage's window, at any time under way; T goes back. The ship is laid out on the local map where
  she is, in a patch of water of its own (3 by 3 chunks in place of the worker's), and taken up again after. What is left lying aboard is kept with her
  till she lands. A game saved on deck is taken up on it, everyone where they stood, and pirates still
  aboard if they were (`game/scene.ts`).
- **Three plans:** a merchant ship (29 by 9: the master's cabin, a mast, the tiller; below, the passengers' berths, the hold with the galley, the
  forecastle), a riverboat (22 by 6, with a cuddy, between its banks) and a ferry (18 by 6, benches). Each ship has a name.
- **The voyage goes on** by the world's clock. Each hour she makes way; the bell goes for meals (the wanderer's company fed with them, in a cabin); and what
  happens at a day's end opens the window over the deck, the ship waiting on the answer.
- **Aboard:** nine crew (master, mate, helmsman, cook, boatswain, four sailors) in two watches, and two to five passengers, the same all the voyage. Asked, the crew
  tell how she goes and the talk aboard; passengers, why they travel. The cook sells a bowl (2 copper; nothing to those the ship feeds). An hour at the
  ropes, once a day, teaches Sailing and is remembered.
- **Pirates** fought are fought on deck: six to ten, over a broken rail from a boat alongside. The crew arm and fight with the wanderer and their company; the
  passengers go below; the hurt are dragged clear. Left to the crew alone the ship is held about three times in four. Held: 8 to 15 copper from the
  master to one who struck a blow, four minutes to search the fallen, and their boat cut loose. Lost (yielded, or robbed, or nobody left standing): half the cargo.
  They are answered as before if not fought (hidden from, or paid).
- **Overboard,** the crew throw a line. No camp or fire is made aboard.
- **Not yet:** the weather's motion on deck (a storm is still answered in the window), their boat taken (W6e), and caravans walked with in
  the same way.

### W6c: a ship of one's own

- **Bought** at a shipwright's in a port (new: shipwrights' yards at the larger ports) or taken
  (W6e): a riverboat, a cog or a carrack, each with a hold (lots of cargo), berths, a crew wanted to
  sail her, a speed and a seaworthiness; kept in repair (storm damage, a careening at a port).
- **Sailing free:** a course plotted on the travel map to any sea point or port (the sea route of
  core gen/sea-route.ts, its days by the ship's speed), with landing anywhere on a coast by boat;
  the hours at sea as a voyage's are now, the wanderer the master.
- **Moored** at a port (a harbour due a day) or at anchor off a coast; the ship and her hold saved.

#### W6c, as built (23 December 2026)

`rules/own-ship.ts` (the ships and their numbers), `game/water/ships.ts` (owning and sailing them), `screens/ship.ts` (the yard, and where each lies).

- **Bought** from the shipwright at a port's docks: a cog at a town or city (12,000 copper; 30 lots; 140 km a day), a carrack at a city (36,000; 80 lots;
  170 km a day), a riverboat at a town on a navigable river (3,500; 8 lots; between the towns of her river). Renamed at will; sold back for half, less as she is worn.
- **The crew:** W6d, below.
- **Sailing** is a voyage like another (`VoyageData.own`), the wanderer her master: the same days, chances, answers and deck, with no fare or pay. She lies
  (`lying`) till told where to go. A course is laid in the voyage's window to one of the ports about, or to any place clicked on the travel map
  (`seaCourse` of the worker: up to 4,000 km), told in km and time before the anchor is raised. She may be hove to anywhere at sea, and sent elsewhere.
- **Ashore:** at a port, to its docks; anywhere else rowed to the nearest land within 12 km (`landfall`), the ship at anchor and her crew aboard. Shift+B, within
  12 km of her, rows back. Moored, she owes the harbour 2, 6 or 14 copper a day, and is kept till it is paid.
- **Wear:** a little each day at sea, and more in a storm (much more in one badly met). Strained, she is slower, by up to half; mended at any port in some days.
  At the end of it she founders: ship and cargo gone, the wanderer and company ashore from the boat.
- **Her deck:** the cog has the merchant ship's, the riverboat her own, the carrack one of her own (35 by 11, three masts, and a great hold below). What is left lying on it stays aboard.
- **Her hold** takes cargo loaded at a port's docks, free of freight, and landed at another's.
- **Not yet:** a ship at anchor seen from the shore, or troubled while
  the wanderer is away; a ship taken (W6e).

### W6d: the crew

- **Hired** at the docks (seamen, and the posts: a mate, a helmsman, a cook, a surgeon, a
  carpenter, a boatswain), each a companion (W6a) with a skill for the post; the crew the ship needs
  or she sails slow and unsafe.
- **Kept:** wages paid at each port, food and water for the days at sea (the hold's stores eaten
  each day: short rations sour them, none starves them), a share of prizes.
- **Posts that matter:** the helmsman for the ship's speed and storms, the cook for the food going
  further and their humour, the surgeon for wounds and sickness aboard, the carpenter for damage,
  the mate standing for the wanderer.
- **Their humour:** pay, food, danger and success; low, they grumble, desert in port, and at worst
  mutiny.
- **Ashore with the wanderer:** any of them may be taken into the party on land (W6a), and a party
  brought aboard.

#### W6d, as built (23 December 2026)

`rules/crew.ts` (posts, wages, stores, humour), `game/water/crew.ts` (the crew), `screens/crew.ts` (its window: C aboard, or "Crew and stores" at the docks).

- **For hire** on a port's quay, the same faces all the week: 8 to 13 sailors in a city and 4 to 7 in a town, and now and then someone for a post. Each has a name, a
  skill and a wage (3 copper a day for a sailor, 4 to 8 for a post, more for skill, and by the port's price of labour). They are the same people on her deck, voyage after voyage.
- **Hands:** a riverboat wants 3, a cog 7, a carrack 12, the wanderer's company counted; she sails with four in ten of them, slower (down to half) and worse off in storms.
- **Posts:** the *mate* keeps them in heart, and may bring her through a storm while the wanderer is below; the *helmsman* makes her faster and storms less; the *cook* makes
  stores last up to three tenths longer, and cheers them; the *surgeon* has the hurt and sick up in half the time, and sees to the wanderer's wounds; the *carpenter*
  mends her a little each day, up to nine tenths sound; the *boatswain* steadies them, and drills them for a fight. One of the company who knows the craft stands in.
- **Pay** at every port, from the purse. **Stores** bought at a port take room in the hold (a lot to 30 days of one's food): eaten each day at sea, half at anchor, none in
  port. Under three days' left, half rations; none, hunger, and after a week of it they begin to die.
- **Humour** (0 to 100, each their own): moved daily by food, pay, too few hands, a cook or none, more than 25 days at sea, the wanderer's Leadership, the mate; and by storms,
  pirates beaten or not, a death, one saved from the sea, a night ashore stood them (4 copper a head), a purse shared out (a week's pay). Low, they grumble, and say why; lower,
  they leave at the next port; and at sea, when most of them are past it, they **mutiny**.
- **Mutiny:** talked down (Leadership), bought off (what is owed, and a fortnight over), let go at the next port, given the ship, or fought on deck: those who like the wanderer (and the
  mate, mostly) stand by them; it is capstan bars, not knives, and stops when one side has plainly lost. Lost, the wanderer is put in the boat, and the ship is gone.
- **What happens at sea** happens to them: the one overboard is one of them, a sickness lays some up, a storm may hurt one, and the dead are missed.
- **Ashore:** any of them content enough comes along as one of the company (sort `crew`, on the ship's wages), and goes back to their post when the wanderer goes aboard. The rest stay with her: in harbour on
  their wages, drifting off when three weeks unpaid; at anchor on her stores, till they have had enough and take her in to the nearest port.
- **Not yet:** talk among them. (A hand raised to a post: W8.)

### W6e: pirates, hunted and as one is

- **Hunted:** pirates met at sea (as now, by the lanes' danger) chase, board or are fought off from
  one's own deck (W6b), or outrun; prizes taken or ships lost.
- **Being one:** another ship hailed and boarded, its cargo and purse taken; the realms' navies and
  the ports' watches then hunt the wanderer (a price on their head at sea; ports of that realm shut
  to them); a pirates' haven (a lawless port) where prizes are sold and pirate crews hired.

#### W6e, as built (23 December 2026)

`rules/piracy.ts` (the sorts of ship, a chase, prices), `game/water/piracy.ts` (what is met with, and what comes of it), `game/water/boarding.ts` (two ships rail to rail). All of
it aboard a ship of one's own; a passenger's voyage is as it was.

- **A sail** on about one day in six: a coaster, a merchantman, or now and then a pirate. Let by, hailed (news, and a gladder crew), or chased. Pirates come after one as they always have, and so,
  near the ports of a realm that wants the wanderer, do its ships of war (7 to 25 days in a hundred, by the price on their head).
- **A chase** goes turn by turn: by the two ships' way (hull, soundness, hands, helmsman), Sailing, and the wind. Run from, a third of the cargo can go over the side for speed; pirates can be bought off (a
  fifth of the purse, a quarter of the cargo); one may turn and fight. Run after, a friendly flag may do it at once (Deception).
- **Come up with,** she may strike when called on (Intimidation, and the hands at each rail), or is boarded. The two ships lie rail to rail, hers laid out whole beside one's own, with her hatch and what is
  below it, and the crews fight from deck to deck. Honest sailors give up with a third of them left; pirates with a fifth; marines not at all.
- **A prize** stays alongside till one is done with her: her chest (half to the hands, or all of it kept, and they remember that), as much of her cargo as there is room for, a few of her people who will sign,
  a look round her on foot, a prize crew to sail her in; then let go, or burnt. A pirate's go to any honest port; anyone else's only to a haven.
- **Piracy** (any but a pirate taken) puts a price on the wanderer's head in the realm whose ship she was: 250 to 1,500 copper, 150 for each of her dead, a part of what was taken, and 400 for burning her. That realm's
  ports are shut to one's ships, ships of one's own lying there are seized within the week, and the charge is posted in its towns (`piracy`, world/law.ts: from 900 the rope, unless the law is mild; under it, a fine and
  weeks in the cells). It fades by 1.5 a day; a pardon is had at a keep or town hall for half as much again. Honest hands take it ill, and may leave; greedy and cruel ones like it.
- **Taken** by a ship of war (given up, or beaten): the ship is lost, and the wanderer is carried in irons to the realm's nearest port, tried, and put in its cells, or the condemned one.
- **Pirates** taken: 45 copper a head from any honest harbourmaster, and a name for it.
- **Havens:** about one in nine of the smaller ports asks no questions. Learnt of from a pirate's crew, or by going there. Marked cargo sells there (three quarters of the price) and nowhere else, and so do stolen
  ships; nobody is posted or seized; nine to fourteen rough hands are for hire, who mind nothing.
- **Then not yet:** a letter of marque; pirates met twice by name; one's own ship attacked while the wanderer is ashore. All three are W7.

## W7: the sea again (built 23 December 2026; backlog N47)

`rules/rovers.ts` (who the captains are, and the numbers), `game/water/rovers.ts` (what has passed with them), `game/water/marque.ts`, `game/water/raids.ts`;
`scripts/rovers-test.ts`.

- **Pirates with a name.** Every haven, and every port with a crime of 50 or more, has a captain who sails out of it: some 35 to 45 in a world. Each has a name and what they are called, a ship known from far
  off, a temper, their own skill at arms, and a price of 300 to 1,300 copper. Within 900 km of home they are talked of in the ports and warned of on the boards, and six pirates in ten met there are one of them.
  Pirates are met with nearly twice as often close to such a port, and a third less where there is none.
- **By temper** they are bought off: the courtly for less of the purse and none of the cargo, the greedy for more of both, the cruel not at all.
- **They remember.** Paid once, they ask less. Let go with their lives, they let the wanderer by, once. Their ship burnt or taken for a prize, they come back in another after 50 days with a grudge: they are three times as
  likely to be the one met, and will not be paid. Beating the wanderer settles it.
- **An end to them.** The captain is on deck with the rest. Dead, or put in irons, their price is added to the bounty any harbourmaster pays. After 70 to 140 days somebody else sails out of the same port.
- **Letters of marque.** A hall of a realm at war gives one for a bond of 1,200, to whoever has a ship, no price on their head there and no quarrel with the town's watch. The enemy's ships are then lawful prizes: cargo unmarked, the ship
  sold at an honest yard, and the hands content. A fifth of the worth is the crown's, paid at its harbours within 60 days; else the letter goes and the realm wants the wanderer. The enemy still puts a price on them, at half, and never as much as
  hangs. Any other ship taken is piracy as before, and ends the letter and the bond. The peace ends it too, and the bond is had back.
- **Left at anchor,** a ship may be come after: about one day in 120 anywhere, up to four in a hundred close to a captain's home, more with a grudge. In a harbour, never. Going ashore, the wanderer is told whose waters they are.
  - Within rowing distance the wanderer hears the horn, and has three hours to row out (Shift+B) and meet them at the rail.
  - Else her crew settle it, by their number and skill: they hold her; or half her hold and stores go; or she is taken. A full crew lose her about one time in four.
  - A ship taken is not sunk. Word of it comes in days, by the distance; and if it was a captain with a name, they sail her till she is taken back from them.

## W8: what was left of the sea (built 23 December 2026; backlog N48)

- **Fishing over the side** (`game/field/fishing.ts`), from the rail of any ship, one's own or not: with a rod, or one of the
  ship's hand-lines, baited with the cook's leavings. The open sea has cod, haddock, herring, mackerel and sardines, and five
  fish of its own: ling, halibut, bonito, dorado and tunny. From a riverboat, the river's fish.
- **Her stores:** fish the wanderer carries may be given to the cook (the crew's window). At anchor or hove to, "Fish here a
  day, for the stores" puts all hands at the lines: a day like the last or a better or worse one, and on the whole a little
  more than they eat, so that a ship short of food can last.
- **Raised to a post** (the crew's window): a sailor for a post nobody holds, the likeliest of them, at its pay. They begin with
  part of what they know of ropes, better for a mate or a helmsman than for a cook or a surgeon, and learn as they go, up to 60.
- **Her boat** lies at the water's edge where the wanderer was rowed ashore. It says which way she lies and how far, takes
  them back aboard, and may be rowed about in meanwhile.

### Not in W6

A swimming fish's form (magic: fish are not beasts of the world yet, only catches, so there is no
fish form to learn), naval battles between fleets, and ships built by the wanderer's own hands.

## Pirates by the waters, as built (24 December 2026; backlog N50)

`waters` in `game/water/rovers.ts`: what the odds of pirates at sea, of a pirate among the sails met, and of a raid on a ship at anchor are multiplied by.
Off a colony 1.8, and among the ports of a sea power (a thalassocracy) 1.5, less the further off to 900 km; the Old World's seas 1; over 1,500 km from
any port 0.4; off the wild New World 0.15. No captain sails from, and no haven lies in, the wild New World (one already known stays). Ports say what
their waters are like when they have no captain to talk of.
