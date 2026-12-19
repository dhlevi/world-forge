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
