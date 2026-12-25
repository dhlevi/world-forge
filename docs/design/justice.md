# Arrest, the court and prison

From play (19 December 2026): yielding to the watch put a few lines about an arrest and a
magistrate in the log, passed the whole sentence in an instant, and let the wanderer go where they
were taken, often to die at once of hunger, thirst or a wound left open. This document makes an
arrest something the wanderer goes through: taken, led to the court, sentenced, held in a real cell
with their wounds seen to, and let out at the prison's gate, or breaking out.

Read with combat.md (stage 4: the yielded, the fallen and the law), reputation.md (sentences by
standing) and dungeons.md (the prisons: keeps and forts, their three levels).

## What exists

- **The law's record** (`world/law.ts`): each settlement's crimes not yet answered for, and the
  sentence for them by the people's harshness (`harshness`, 0.6 to 1.7): a fine (days in the cells
  for what cannot be paid), days in the cells, the stocks, the brand, or the rope.
- **The watch** (`world/strife.ts`): called by a cry, they come to arrest; one standing over a
  yielded or fallen wanderer arrests them (`Justice.arrest`).
- **Prisons** (core `gen/prisons.ts`, `dungeons/prison.ts`): a prison keep in every realm's capital
  and about half the other great cities, and prison forts far from any town (an island, a crag, a
  marsh, a moor). Each is three levels below its prison block: the gatehouse and yard (the
  turnkeys' room, the infirmary, the stores, the debtors' ward), the cell galleries (barred cells,
  a common cell, the condemned cell) and the pit (the oubliette, forgotten cells, the drain, and
  a tunnel someone is digging behind a loose stone).

## Decided (19 December 2026)

- **Who takes the wanderer alive: by the harshness of the law.** The law (the watch, the wardens of
  the road, the army) takes a yielded wanderer alive, but where the law is harsh a wanderer the
  court would hang anyway may be cut down where they kneel. Beasts, monsters, foreign soldiers and
  cultists never take a yield.
- **A dialog, never a missable line.** Taken, the wanderer sees who holds them and the charges,
  and chooses to go quietly, to break free, or to fight on. Before the magistrate they see the
  charges and the sentence; a fine can be paid, or refused by breaking free or fighting.
- **Time is never skipped.** The walk to the court takes its minutes; days in the cells are spent
  in a cell on the local map, a day (or an hour) at a time. The prison feeds them, gives them
  water enough and sees to their wounds. Served, they are let out at the prison's gate with what
  was taken from them.
- **No prison in the town: a lockup, and the cart for long terms.** A few days are served in the
  watch-house lockup; a longer term is served in the nearest prison keep or fort, carted there
  over real days on the travel map, with a chance to break free on the road.
- **Ways out:** the cell's lock picked (a pick hidden from the search, or found); a turnkey bribed
  with coin hidden from the search, or talked round at mealtimes; digging through the cell's wall
  with a tool, or the half-dug tunnel in the pit; and a rescue by someone from the wanderer's life.
- **After an escape:** escaping is a crime of its own, and the sentence stands and grows; the watch
  of every town of the realm know the wanderer's face; there is a price on their head, and bounty
  hunters on the road; what was taken stays in the prison's stores, to be fetched on the way out or
  lost.

## Stages

1. **J1, the arrest and the court.** A yield the law will not take where it is harsh; the arrest's
   dialog (go quietly, break free, fight on); led to the court (the town hall, the keep, the
   prison), the minutes passing; the court's dialog (the charges, the sentence; a fine paid or
   refused); the stocks and the brand there; the condemned held until dawn. Days in the cells are
   still passed as before, but fed, watered and tended, and let out at the court.
2. **J2, the cells.** Held in a real cell: the prison keep's galleries in a city with one, the
   lockup elsewhere for short terms; searched, the gear to the stores; bread and water twice a day,
   the infirmary's care; a day or an hour waited at a time; the condemned cell; let out at the
   prison's gate with the gear given back.
3. **J3, the cart.** A longer term in a town with no prison: carted to the nearest prison keep or
   fort on the travel map, days on the road, a chance to break free at the night's halt.
4. **J4, escape.** The lock, the turnkey, the wall and the tunnel; the stores; escape as a crime,
   wanted across the realm, bounty hunters.
5. **J5, rescue.** Someone from the wanderer's life comes to break them out (a quest of theirs),
   or a cellmate breaks out with them.

## Proposed numbers

- **Cut down kneeling** (J1): only where the court would hang the wanderer; a chance of
  `(harshness - 0.9) × 0.8`, at most 0.6 (none under 0.9; 0.08 at the usual 1.0; 0.32 at 1.3;
  0.6 at 1.65 and over).
- **Breaking free** (J1): Athletics against Routine (35), 10 harder for each other of the watch
  within 3 tiles; failing, a beating (bruises) and led on all the same, and resisting arrest added.
- **The walk to the court** (J1): the distance at a walk (1.2 m/s), and 10 to 30 minutes waiting
  on the magistrate. Wounds that bleed are bound on the way (the watch's rough care, 0.3).
- **The cells** (J1, until J2): wounds seen to on the first day (a gaoler's care, 0.5); bread twice
  a day (850 kcal each) and water to slake the day's thirst.

## J1, as built (19 December 2026)

- **The arrest** (`game/law/court.ts`, `Court`; `game/law/justice.ts`, `arrest`): one of the watch
  standing over the yielded or fallen wanderer takes them. Where the court would hang them, a
  harsh law may cut them down instead (`cutDown`: the chance above; the watch about set on them to
  kill, and the host told as when set upon). The road's wardens and the army's own keep their own
  ways (a fine on the road, the captain for a deserter).
- **The dialog** (`screens/court.ts`, `views/CourtView.vue`; `SessionHost.court`): every other
  window closed, it shows who holds the wanderer, the charges and the fine against the purse, and
  the choices, numbered: go quietly, break free and run, fight on. Fallen, senseless or too hurt to
  stand, only going quietly. Escape does not put it aside. Every line is also put in the log, to
  be read again there.
- **Breaking free** (`breakFree`): Athletics against 35, 10 harder for each other of the watch
  within 3 tiles; resisting arrest goes on the record either way. Free, the watch within 12 tiles
  come after them; failing, a beating (bruises) and held all the same. **Fighting on** ends the
  yield, with the watch set on them again.
- **To the court** (`toCourt`): the town's hall, else its keep, prison, barracks or hall (the
  settlement's places of note), the nearest; the walk's minutes at 1.2 m/s and 10 to 30 minutes
  waiting on the magistrate pass with the wanderer held (the bubble waits), and they stand at its
  door after. With no such place known, the magistrate comes to them. A bleeding prisoner is bound
  up roughly first (care 0.3).
- **The magistrate** (`court` stage): the charges and the sentence in words (a fine, with the days
  for what the purse cannot pay; days in the cells; the stocks; the brand; the rope). A fine alone
  is paid, or refused by breaking free or fighting; anything more is accepted, or refused the same
  ways (a failed break adds to the charges, and the sentence is read again).
- **The condemned:** held until the dawn, then hanged at six (since J2, in the condemned cell).
- **The cells** (`Justice.jail`): the gaoler sees to the wounds the prisoner comes in with (care
  0.5), bread twice a day, and water whenever thirst runs low. Since J2 only the army's days in
  the ranks and the den raids' days are passed so; a court's sentence is served in a cell.
- **Without a dialog** (the tests, `court-test.ts`): the wanderer goes quietly and takes the
  sentence.

## J2, as built (19 December 2026)

- **Where** (`game/law/prison.ts`, `Prison.commit`; `worker/prison.ts`, the `prisonCells` request):
  in a settlement with a prison keep among its places of note, a plain cell of its galleries (a
  barred gate, three squares by three, no notable inmate's), one by the game and the day; for the
  rope, the condemned cell. The walk to the keep passes (its distance, and ten minutes at the gate).
  Elsewhere the lockup: the roofed building the wanderer stands in after the court (floor bounded
  by its doors, at most 400 tiles), its doors locked; with none, held under guard where they stand,
  chained (`heldFast`).
- **The search:** all but the clothes they stand in (not armour, not jewels) and the purse go to
  the stores (kept with the prisoner, `PrisonData.gear`), given back at the end.
- **Locked in:** the cell's barred gate (or the lockup's doors) will not open (`lockedAt`, through
  the map's `barred`). While held, the street about them waits (the bubble does not run), and no one
  can arrest them again. Nor can they take to the travel map or open the town's view (from play,
  19 December 2026: the road was a way out): `PlaySession.heldWhy`, also while before the court.
- **The prison's day** (`tick`, after the body each action: `TIMED_ORDER`): bread and a jug of
  water at 8 and 18, water between when thirst runs low, the gaoler's care at 9 (0.5). The time
  runs only as the wanderer waits it.
- **Waiting** (the cell's dialog, `screens/court.ts`, also opened by the rest key): wait an hour,
  wait a day (the rest of the term if less), wait a week (with more than three days left), serve out
  the rest of the term (with more than a day left), or look about the cell. The hours pass one by one,
  asleep by night and resting by day, and are not broken off by a wound's alarm.
- **Let out** (`release`): the term (and a day in the stocks after, with its shame) served, the
  gear and the purse given back, the record answered for (`Law.served`; a deserter's sentence
  cleared), and set down outside the prison's gate (or the lockup's door); told so in the dialog.
- **Condemned:** at the dawn, the rope (`hang`).
- **Out before their time** (`escaped`): one found off the cell's floor (or another level) has
  escaped: resisting is put on the record, and what was taken stays with the prison (J4 makes the
  stores a place, and the escape a hunt).
- **Saved** (`SaveParts.prison`). Tested in `court-test.ts`.

## J3, as built (19 December 2026)

- **When** (`Prison.commit`, `cartTo`): a term of more than five days (`LOCKUP_DAYS`) in a settlement
  with no prison keep; five or fewer are served in the lockup. The condemned are not carted.
- **Where to** (`worker/prison.ts`, the `nearestPrison` request): of the prison keeps (their
  cities) and the prison forts of the realm the court sits in, the nearest; with none in the
  realm, the nearest of all. Only where the road leaves a day at least of the term to serve in the
  cell (else the lockup).
- **The road:** searched and bound, the wanderer is on the travel map in the cart (the travel map's
  journeys, the local map and the town's view refused: `heldWhy`). The cart goes 4 km an hour from
  six in the morning to seven at night (52 km a day), on a straight line from the court to the
  prison, the party's marker moving along it; fed and watered as in the cells. The days on the
  road count toward the term.
- **The cart's dialog** (`cartView`): by day, ride on to the night's halt; at the halt, sleep until
  the morning, or try to slip the bonds; and always, ride on to the prison.
- **Slipping the bonds** (`slip`): once a night, Sleight of Hand or Athletics (the better) against
  50. Free, the wanderer is on the travel map where the cart halted, resisting is on the record,
  and what was taken stays in the cart; failing, beaten and bound tighter, with no more trying that
  night.
- **At the prison** (`deliver`): off the cart onto the local map at the keep (its prison block
  among its city's places) or the fort, and into a cell as in J2 (handed over at the gate, already
  searched); with no cell to be had there, chained under guard.
- **Saved:** the cart and the km left (`PrisonData.cart`); a game loaded in the cart or the cells
  opens its dialog again. Tested in `court-test.ts`.

## J4, as built (19 December 2026)

- **The search hides things** (`Prison.search`): Sleight of Hand against 35 keeps lockpicks, a knife
  or a key (palmed from the pack, at the belt after) and up to 40 copper hidden.
- **The stores:** in a prison keep, what the search takes is laid at the galleries' guard post
  (`worker/prison.ts`, `stores`), to be given back from there at the end, or fetched on the way out.
  In the lockup and the cart it stays with the watch.
- **The lock** (`game/below/locks.ts`): the cell's barred gate (a fine lock) and the lockup's door
  (a common one) are locks to pick (Lockpicking, with picks) or force (Athletics, loud: half the
  time the turnkeys come running, beat the prisoner and add 3 days).
- **The cell searched** (the dialog, once a day: Survival against 55): a bent nail and a strip of
  tin that do for picks.
- **The turnkey** (at the meals, 8 and 18; "Wait for the turnkey's round" waits to the next):
  bribed (30 copper by the law's harshness, from coin hidden) or talked round (Persuasion or
  Deception, the better, against 60; a bribe eases it by 25), once a meal. Success leaves the gate
  unlocked; a fumble is reported, and 2 days added.
- **The wall** (in a prison keep's cell, with a knife, or better a pick or spade): a night's
  scraping at a time, a fourteenth of the way with a knife, a quarter with a tool; caught one night
  in twelve or so (the hole filled, 3 days added). Through, the old drain lets the wanderer out
  beyond the walls.
- **Loose** (off the cell's floor): not yet escaped. On the street the road is open to them
  (`heldWhy`); out once 20 tiles from the gate, or on the travel map; missed at the turnkey's next
  round while still within (the bell rung, and escaped all the same); taken by the watch while
  loose, dragged back to the cell with 5 days added.
- **Escaped** (`escaped`): a crime of its own (`escape`: the term left, and 10 days more by the
  law's harshness), at the court that sentenced them; a fugitive of the realm (`Prison.fugitive`).
  Slipping the cart's bonds (J3) counts the same.
- **Known across the realm** (`Justice.recognise`): the watch of any town of the realm may know the
  face, as they know a wanted one; taken there, the escape and the term left are answered for
  there (and cleared where they were sentenced).
- **Bounty hunters** (`game/events/wayfarers.ts`, `HUNTERS`): on the roads and in the wilds of the
  realm, at most every four days, two riders with manacles who come straight for the fugitive and
  set on them; yielded or beaten down, they cart them to the nearest prison (J3) for the term left
  and the escape's days.
- **Saved:** the held and the fugitive (`SaveParts.prison`; a J2 or J3 save, the held alone, still
  loads). Tested in `escape-test.ts`.
- **The pit and J5:** see below.

## Pursuit by what is known, and wanted posters (19 December 2026, from play)

- **The watch know only what they see or are told** (`world/strife.ts`). Every pursuer keeps
  `seen`, the last place and time the wanderer was known to be. A pursuer who can see them (within
  14 tiles, in the light, through their sneaking and any veil: `Wanderer.hide`) updates it and calls
  out to other watch within 18 tiles; one who can't goes to where they were last known and casts
  about within 6 tiles. Out of sight too long (3 minutes; the watch, 10), they give up. The old
  pursuit, which always knew where the wanderer was and let go at a distance, is gone.
- **Told:** a crier calling the watch gives them the place of the crime; townsfolk who can see the
  wanderer point them out to watch searching with stale knowledge ("There! Over there!"), at most
  every 10 seconds, within 12 tiles of the townsman and 40 of the watch.
- **The prison's turnkeys:** when the bell rings for a missed prisoner (`Prison.missed`), three
  turnkeys come out of the gaol (`Justice.turnkeysOut`), knowing only the empty cell, and hunt by
  the same rules.
- **Wanted posters** (`game/town/wanted.ts`, on the notice board): the town's own outlaws (none or
  one in a village, one or two in a town, two or three in a city, the same through a week), each a
  name and byname, a crime, a drawn face and a price; and the wanderer's own, where they are wanted
  there or have broken out of a gaol of the realm: their face as the town remembers it (clean, scars
  kept), described, named only where they are notorious, the crimes and the price (20 + half the
  fine + 4 a day of the term, +150 for the rope, +40 + 4 a day left for a gaol broken; at most 2000
  copper). The face and the sum show to anyone; the words are read like any notice. Tested in
  `escape-test.ts`.

## The pit, as built (20 December 2026)

- **Who is thrown in it** (`game/law/pit.ts`, `throwIn`): in a prison keep with a pit (core
  dungeons/prison.ts; `worker/prison.ts`, `pitOf`), one caught trying to escape (taken again while
  loose, caught at the wall, heard forcing the lock), and one with a term of 120 days or more, from the
  start. Its cell is the one the old tunnel opens from, behind a door with no window (a fine lock to
  pick, as the gallery's gate).
- **The cellmate:** another prisoner in the cell with them (a person on the map, kept there; saved,
  and brought back after a load). Talked with once a day: Persuasion or Deception, the better,
  against 50, 8 easier for each day shared; won round, they pull out the loose stone and show the
  tunnel.
- **The stone:** or found by searching the cell (Survival against 40), or seen in passing (the
  secret door found, game/below/hidden.ts); either way the cellmate is in on it. The tunnel's tiles
  count as the cell's.
- **The tunnel:** about 60 in a hundred dug already. A night at its face: a twelfth of the way with
  bare hands, an eighth with a knife, a quarter with a pick or spade; twice that with the cellmate
  digging too. Found one night in about thirty, or by the turnkey finding the prisoner in it at a
  round (8 and 18): walled up for good, a beating, 10 days added.
- **Through:** out by the old drain beyond the walls, an escape like any other (J4); the cellmate
  comes out with them, grateful (+40), and goes their own way.

## J5, rescue, as built (20 December 2026)

- **Who comes** (`game/law/breakout.ts`, `plan`): held in a cell or the lockup with 6 days or more
  to serve, once a term: the one of the wanderer's living people (a parent, a brother or sister, a
  love, an old friend, master or contact: game/story/life.ts) who thinks best of them, counted by kind (a
  love most, a contact least), if they think well enough of them (25 or more). Whether they set out:
  (regard − 15) / 70, between 15 and 80 in a hundred.
- **When:** word goes home in a day and a day for each 60 km; they ride 35 km a day; they come at
  the evening round of the day they arrive, if that is a day or more before the term ends. Waiting
  stops at their coming.
- **At the door:** they have paid the night turnkey. Go with it, or send them home: nothing else
  until it is settled. Gone with, the cell (or lockup) is unlocked at two in the morning, a knife
  slipped in if they had none; out, the rescuer waits beyond the walls, and they part (a lift in
  mood for five days; the rescuer thinks better of them). It is an escape all the same (J4). Sent
  home, they leave ten copper.
- **The cellmate's break-out** (the other half of J5) is the pit's tunnel, above.
- Tested in `pit-test.ts`.

## J6: the law and the beasts for the people as for the wanderer (decided 20 December 2026)

Asked by the user: the people meet the same law and the same beasts as the wanderer. Decided in
review: the full court for the people; a beast that kills to eat feeds by the body; beasts set on the
people anywhere on the local map.

## J6, as built (20 December 2026)

- **One set on** (another person out to kill or rob, or a beast): answered as the wanderer is
  (game/law/rescue.ts, `setUpon`). The victim fights back if they have the nerve, else runs from the
  attacker crying for the watch (`Resident.fleeFrom`); those about who see it help (two at most), or
  run crying for the watch; children run; the watch near come, or more are sent for and come while
  the fight goes on (`Justice.sendWatch`, `upon`). Against a were in its frenzy the watch come to kill
  it (lycanthropy, magic.md Stage L1); against one who can yield, to take them for the law.
- **The record** (game/law/folk-law.ts, `FolkLaw`): an assault for setting on another (the victim
  tells it); murder for one dead of another's wounds, if it was seen (`Resident.harmedBy` holds who).
  A were in its frenzy has none.
- **Taken:** the watch keep after one they would take until they yield, fall, or leave off fighting,
  then take them (world/strife.ts, `onTaken`). With no court here, or nothing seen against them, they
  are let go with a warning.
- **The court:** the place's law, as for the wanderer (world/law.ts, `sentenceFor`, shared with
  `Law.sentence`): the fine from their purse, days in the cells for what cannot be paid; days in the
  cells, out of the world until then (`Population.isAway`); the stocks, a day, after any days in the
  cells, standing bound in the square (or where they were taken) and shown as such; the brand, which
  shows when they are looked at; and the rope where murder hangs, cut down where they kneel where the
  law is harsh. Saved (`SaveParts.folkLaw`).
- **Wanted:** one with a crime not yet answered for, seen by the watch within ten paces, is taken.
- **Beasts on the people** (world/fauna.ts, world/beast-fights.ts): any person on the local map is
  noticed by a beast within fourteen paces and set on by the same ways as the wanderer (a pack at night
  or in winter, a surprise close, stalking the weak or helpless, from the water, trodden on, pressed,
  monsters on sight, the biting madness). The beast's blow: the person's dodging and armour, the wound,
  a fall, or death (the body left as any death). A person who strikes a beast is answered by it as the
  wanderer is (`Fauna.provoke`, `by`). A hunter whose prey dies stands over the kill and feeds.
- **Tests:** `folklaw-test.ts`.
- **Not yet:** a gaol the wanderer can visit them in. (Robbery in earnest and the stocks: J7.)

## J7: robbers who rob, and the stocks (decided 20 December 2026)

Asked by the user: NPC robbers take things from those they rob, and the stocks are seen. Decided in
review: a robber takes what a robber takes from the wanderer; what is still on them when the watch
take them goes back to the one robbed; the stocks are set up in a town's square when first needed.

## J7, as built (20 December 2026)

- **Robbed:** a robber (a fight to rob) over one who has yielded or fallen comes close, takes their
  purse, their jewellery and the weapon in their hand (as `Justice.robbed` does the wanderer's), and
  makes off, running from them (world/strife.ts, `onRobFolk`; game/law/folk-law.ts, `robbed`). Theft
  goes on the robber's record with its worth (copper and the things' worth), so the court fines three
  times that, and a second theft brings the brand. The watch, already called, keep after them.
- **Given back:** when the watch take the robber, what they still carry of it (the copper, as far as
  their purse goes, and the things) goes back to the one robbed, before the fine; for the dead, or one
  not about, the court keeps it.
- **The stocks:** a new object tile, `stocks` (packages/core local/tiles.ts; painted in
  scripts/tileset-art/things.ts: two posts and a hinged board with holes for the neck and wrists, refuse
  about). Set up on a free tile in the square the first time the court of a place sends someone to
  them (where they were taken, if the square is not known); kept in the save by the settlement's id,
  and laid again when the map is made afresh. The one sentenced stands on it, bound, for the day.
- **Tests:** `folklaw-test.ts` (robbed, given back, the stocks set up and saved).

## J8: going without clothes (decided 21 December 2026)

Asked by the user: walking about without clothes causes a reaction, and is unlawful in some places;
less so in hot lands and among tribal peoples whose faith is not strict. Decided in review: by the
people's ways, their faith and the land's warmth.

## J8, as built (21 December 2026)

- **Naked and bare above** (game/law/modesty.ts): naked is nothing worn over the waist or legs; bare
  above, nothing over the body. Excused in the water, at a bathhouse, and in a beast's shape.
- **Strictness** (0 to 3): 1, and 1 more for a zealous faith, a half for Legalists, a half for a cold
  land (or far north or south), 0.3 for a city; 1 less for a hot land (or near the equator), 1 less
  among the tribes (a realm where coin is scarce), 0.3 less for a people open to strangers. Bare above
  counts one less.
- **What comes of it**, among those in sight within eight paces: under 0.5, nothing; up to 1.5,
  stares and laughter, a little worse regard (once an hour each); 1.5 and over, gasps and worse
  regard, and in a settlement the watch say to cover up, and a minute later it is indecency (a new
  crime: a fine of 15 by the law's harshness, world/law.ts), the watch coming to take them.
- **Tests:** `playfixes-test.ts`.

## J9: hunters of what the people fear (decided 21 December 2026)

Asked by the user: witch, mage, vampire and other hunters where these things are illegal, with work
on the boards or through a guild. Decided in review: the hunters, their work, and an order to join.

## J9, as built (21 December 2026)

- **A company** (game/events/slayers.ts; an event, `slayers`): a captain and two, of four kinds:
  witch-finders where witchcraft (necromancy, enchantment) is forbidden; mage-hunters where sorcery
  (evocation, conjuration) is; vampire hunters (the Order of the Stake) where vampires, ghouls or
  wights haunt the country; were-hunters (the Silver Hounds) on the roads and in the wilds where
  wolves run, and always for one who bears the curse. In town, on the road and in the wilds, a
  company of a kind once in five days at most.
- **The wanderer:** witch-finders and mage-hunters take one charged here with that magic, or known for
  a mage (to the court, as the watch do: yield, or fight them); were-hunters know one cursed by a
  silver ring held to the skin (35 in 100 at meeting), and the beast in sight at once, and come to kill.
- **Talk:** their lore (the were's cures among it); work for another hunter (a contract, as the boards
  give: a lair cleared, a beast's bounty), which their order counts; and asking to join their order
  (a faction of the realm: one who can fight or track, at 20, and is not their prey).
- **The boards:** the monster-hunter schools' houses (core lore/orders.ts) already post contracts.
- **Tests:** `playfixes-test.ts`.
- **Not yet:** hunters going after the weres of the world (they hunt the wanderer only). (Witches
  named by the folk: J10.)

## J10: witches and sorcerers denounced (decided 21 December 2026)

Asked by the user: where witchcraft or magic is banned, some townsfolk report to the watch or the
witch-finders. Decided in review: the wanderer and the folk too.

## J10, as built (21 December 2026)

- **Where:** a settlement whose people forbid witchcraft (necromancy, enchantment) or sorcery
  (evocation, conjuration): game/law/denounce.ts, looked at once a day while the wanderer is there.
- **The wanderer:** named by those who saw them work it (in the last month) or who know them for a
  mage (a name of 15 or more): a fifth of a chance a day, a tenth more for each who saw (at most
  seven in ten). The charge is laid (the rope where the faith is zealous), the wanderer sees the
  whispering, and the witch-finders or mage-hunters are sent for (a company comes to the town:
  game/events/slayers.ts, `Events.sendFor`), coming to take one charged.
- **The folk:** fifteen in a hundred a day, one of the town is named: one of a wise woman's trades
  (a herbalist, a midwife, an astrologer, a healer) seven times in ten, else anyone. The watch near
  come to take them (game/law/folk-law.ts): the court, a fine and the cells; where the faith is
  zealous and the law harsh, the fire (told as such: they are to be burned).
- **Tests:** `roads-test.ts`.
