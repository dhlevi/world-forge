# Water: swimming, boats, crossings and the sea

From play (15 December 2026): deep water held no danger, even swum with a full pack and no
Swimming; there was no way to cross a lake or a deep river on the local map but to swim it; and the
ports, though joined by sea lanes for trade, offered no passage. This is the plan for water, in
five stages, decided with the user on 15 December 2026.

## What exists

- **The local map:** deep water (`water_deep`, `river_deep`) is swum at four seconds a tile, the
  load slowing it (game/game.ts); a Swimming check every two minutes, very easy, went under only on
  a fumble or when spent (game/practice.ts). Drowning is a condition of the body (actors/health.ts):
  it lowers the breath, and at its full the wanderer dies; it eases out of the water. Senseless in
  deep water, the wanderer drowns (game/body-care.ts).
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
- **Swimming on the local map** (game/practice.ts): a check every 30 seconds (some seven tiles).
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

## W2: rafts, punts and hired boats (proposed)

- **Craft as things on the map:** a raft (four logs and two ropes, Carpentry against 15, two hours,
  at the water's edge, with an axe; "a raft of pine") and a punt (eight planks and two bundles of
  nails, Carpentry against 30, five hours, with a saw and a hammer). Each is an object on a water tile
  beside the shore, the wanderer's own (`owner`), and stays where it is left.
- **Aboard:** walking onto it from the shore boards it; with a pole in hand (a `pole`, or a long
  stick), each step moves the craft and the wanderer over deep water (a raft at a slow walk, a punt
  at a walk; Athletics, harder in a river's current, which carries it downstream on a failure);
  stepping onto the shore leaves it moored. No swimming, and the load is kept dry. A raft may come
  apart in a strong current on a fumble; a punt holds.
- **Carrying:** a beast of burden or a cart does not go aboard a raft; a punt takes one pack animal.
- **Hired boats:** at a town's docks or a ferryman's landing, a rowing boat hired by the day (a fee,
  Sailing or Athletics to row it), returned to its pier; a ferryman rows one across for a fee.
- **The travel map's raft** stays as it is (the quick crossing), and a punt or boat of one's own
  carried on a cart could later serve there too.

## W3: bridges and ferries at deep crossings (proposed; a change to the world's making)

- **More bridges:** where a road crosses a deep river with no bridge within a day's walk, the road
  gets one (core: the roads' river crossings), so the main ways are safe.
- **Ferries:** where a road meets a lake's narrows or a river too wide to bridge, a ferry: a landing
  on each bank with a ferryman and his boat (as the deep's ferries, U5), a fee to cross on the
  travel map and on the local map.
- **Routes** prefer bridges and ferries over swimming, and the route's warnings before setting out
  name a deep crossing with no bridge or ferry, and the chance of swimming it.
- Generator version raised; the fingerprint recorded anew.

## W4: docks and voyages (proposed)

- **At a port's docks:** passage to each port on its sea lanes (worker/markets.ts), by a ferry (the
  near ones, daily) or a merchant ship (the far ones, every few days), for a fare by the distance and
  the class (deck or cabin); or working one's passage as crew (Sailing, else Athletics), paid little
  but carried free.
- **The voyage:** days pass, the party's marker moving along the lane on the travel map; meals and
  water from the ship's stores (a deck passenger brings their own); each day an event may come in
  words, with a choice where it matters: a storm (Sailing to help, or seasickness), pirates (fight,
  hide or pay), a sickness aboard (illness.md), a calm, a man overboard, a fellow passenger's tale
  (a quest's lead). Landing at the other port's docks.
- **Later:** a deck on the local map for the events that come to blows; a ship of one's own.

## W5: the sea lanes' life (proposed)

- **Work at the docks:** quests that go between ports joined by a lane (a cargo to see delivered, a
  letter, a passenger to escort, a deserter fled by sea, a debt owed in the other port), posted at
  the docks and in the harbour taverns.
- **News and rumour** travel the lanes in days, not weeks: what happens in one port is talked of in
  its neighbours soon after (game/gossip.ts).
- **Plague** comes by ship (illness.md already spreads along the lanes): a port with sickness aboard
  its ships carries it faster, and a quarantined port turns ships away.
