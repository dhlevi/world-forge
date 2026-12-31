# The quest generator

How the world gives the player things to do, from a single errand to an epic. Part of the design
vision ([vision.md](vision.md#stories-the-quest-generator)). Each part is marked **Decided** (the
user's design) or **Proposed** (a suggestion to agree or change).

## Structure

**Decided.**

- **Quests are made of parts** that add up to a coherent whole, from simple one-off tasks to full
  epic adventures.
- **Five levels:** **Task, Job, Chapter, Story, Epic.** A Task is a single goal; a Job is 1 to 3
  Tasks; a Chapter is 1 to 3 Jobs; a Story is 1 to 3 Chapters; an Epic is 1 to 3 Stories.
- **Jobs and above** tie their parts together with a coherent story.
- **The player may not know how long a quest is;** not every part is revealed.
- **Stories and Epics** can be large, need a lot of travel, and may have a **Big Bad**.

### A task

**Decided:** each task has:

| Field | Holds |
|---|---|
| Quest giver | Who asks |
| Requirements | Skills, reputation with a faction, a previous Task, Job, Chapter or Story completed |
| Type | Collect X things, find, retrieve, escort, explore or map, hunt |
| Type attributes | What the type needs: which items and how many to collect, whom to escort and where |
| End date and time | A deadline, or none |
| Reward | Its type and tiers, perhaps by how well it was done |
| Story | Its description |

**Proposed additions to the task:**

- **Location:** where it happens (a place, a region, or "wherever the trail leads").
- **Outcome options:** the ways it can end (done, done well, done another way, failed, refused,
  overtaken by events), each with its consequences.
- **Revealed:** what the player knows of it so far (see "What the player sees").
- **Source:** the thing in the world it comes from (a curse, a lair, a war, a household's
  trouble), so it can be checked against the world and brought to an end when the world changes.

**Decided (25 November 2026): the task types, grouped by the mechanism under them.** Many tasks
told differently in the story are the same check with different settings, so the engine has one
check for each row and the story gives it its words. The first decided types fit in: collect and
hunt for pelts or meat are Collect, find and retrieve are Retrieve, escort is Escort, explore or map
is Explore, and hunting a named beast is Defeat.

| Group | Type | What the engine checks | Examples |
|---|---|---|---|
| Getting things | Collect or harvest | So many of a kind of item carried (`InventoryCount >= N`) | Gather ten lumps of bog iron; hunt four wolves for their pelts |
| | Retrieve or recover | One particular thing held (`HasUniqueEntity`) | Fetch an heirloom, steal a ledger, bring back a body |
| | Make | A thing made to a specification and quality (`CraftEntity`) | Brew a potion, forge a blade, cook for a feast |
| Places and going | Deliver or smuggle | A thing handed to a person, or left at a place (`TransferEntity`) | Carry a sealed letter; get contraband past the watch |
| | Escort or guide | A person brought somewhere alive (`EntityAtLocation && Alive`) | Guide a pilgrim, lead a prisoner out, drive livestock |
| | Explore or survey | So much of a region seen, or a place found (`MapCoverage`, `Discover`) | Map a dungeon's level, find a lost shrine, scout an army |
| People | Talk or negotiate | How a conversation ended (`DialogueOutcome`) | Persuade a mayor, apologise, carry terms, blackmail |
| | Perform or rite | A deed done at a place and time, with a check (`ExecuteActionAt`) | Play at a wedding, perform a burial rite, preach |
| | Work or tend | Time spent at a place on a labour (`SpendTurnsAt`) | Mind a shop, bring in a harvest, stand watch on a wall |
| Strife | Defeat or neutralise | A person or beast dead, fled or taken (`EntityState`) | Slay a beast, drive off bandits, take a fugitive alive |
| | Protect or hold | Someone or somewhere kept safe for a time (`SurviveTimer`) | Guard a caravan, hold a bridge until dawn |
| | Sabotage or plant | A thing changed, perhaps unseen (`ModifyWorldObject`) | Poison a well, plant evidence, burn siege engines |
| | Rescue or free | A constraint lifted and the person safe (`RemoveConstraint && Safe`) | Free someone from the stocks, cure a miner who cannot move |
| | Survive or endure | The wanderer alive and within the terms for a time (timer and condition) | Spend a night in a haunted crypt; a week in the wild without a town; a trial by ordeal |
| Mysteries | Investigate or deduce | Enough clues to a mystery found (`ClueScore >= threshold`) | Question witnesses, read tracks, name a killer |
| | Lift or break | A curse's or hazard's lifting condition met (`SatisfyCondition`) | Return stolen bones to a barrow, reconcile feuding ghosts |
| | Dispose or banish | A thing or creature got rid of, the reverse of retrieving | Be rid of a cursed item, bury a body in consecrated ground, lure a beast out of a territory without killing it |

## Making it coherent

**Proposed: story first, then tasks.** A coherent whole is easiest to make from the top down: each
Job and above starts from a **premise** taken from the world, and its parts are the steps that
premise needs.

1. **A premise comes from the world's state,** not from a list: a curse on a village
   (`nature/curses.ts`), a lair or dungeon with its hook (`dungeons/`, `lairs/`), a war's
   aftermath (`lore/world.ts`), an abandoned village's fate, a prisoner's story
   (`dungeons/inmates.ts`), an organisation's aims (`lore/orders.ts`), a household's trouble (the
   generator's residents and their ties, `people/residents.ts`), a shortage at market, a festival.
2. **A premise names roles:** the one who wants something, the one in the way, the one who knows,
   the victim, the prize. Roles are filled with real people and places from the world (a named
   miller, the real crypt three valleys over), so the quest belongs there.
3. **A story template gives its shape:** a short sequence of beats such as *hook, investigate,
   complication, confrontation, aftermath*, or *debt, errand, betrayal, reckoning*. Templates are
   data; each beat becomes a Job or a Chapter, and each Job's steps become Tasks of the types
   above.
4. **Text is written from the parts,** in the voice the generator already uses (its lore, curse
   rumours and dungeon keys), with names in the world's languages.

**Decided (25 November 2026; see "Story templates"): built a step at a time.** Only the parts the player has reached are made in full; the
rest is a sketch (the premise, roles and remaining beats). When a part ends, the next is made in
the light of how it ended: a witness the player frightened off is gone from the next step; a
bribe taken changes who is waiting at the end. This keeps quests reactive and keeps their length
hidden even from the game until it is decided. (What keeps a quest made this way from breaking is in "Keeping quests whole",
below.)

**Decided (25 November 2026; see "Story templates"): escalation.** A small quest can grow: a Job to find a missing goat can turn up tracks
that lead to a lair, and the lair's hook can become a Chapter. Each premise has a chance of a
**deeper cause**, revealed by investigation, that lifts it to the next level. Most do not; the
few that do are the memorable ones.

## Keeping quests whole

**Decided (25 November 2026).** A quest is made a step at a time in a world that goes on without
it, so it must never break or leave the player on a dead end without knowing it.

- **Early ends and fallback beats.** Each beat of a story template lists, besides the next beat,
  what follows if a role's state changes first. If the villain dies during *investigate*, the
  remaining beats fold into *aftermath* instead of making a *confrontation* with no one to
  confront. A beat is made only when its preconditions hold; if they do not, its fallback is taken.
- **Roles are watched, not held.** A quest never keeps a person, a thing or a place from the
  world's own course (a giver can die, a prize be sold, a lair be cleared by others). Each quest
  is checked against the state of its roles when the world changes about it, and again when a
  game is loaded (a reconciling pass; the game makes people and places as they are needed, so a
  check against their records is surer than waiting for an event). Every role (giver, target,
  witness, prize) has a policy for when it is no longer valid:
  - **Reassign:** another takes the role (a brother inherits the debt, or the quest).
  - **Pivot:** the task changes to fit (*talk to the miller* becomes *find out what became of
    the miller*).
  - **Overtaken:** the quest closes, with a journal entry that tells what happened.
- **Unreliable, but always actionable.** A rumour may name the wrong culprit or make light of the
  danger, but a lead never ends on an empty place with nothing to find there. A false lead yields
  a clue that rules it out ("the tracks end at the river; the miller lied"), and the journal marks
  the lead as followed to its end, so the player knows to look elsewhere.
- **Facts kept apart from the telling.** What happens in a quest is kept as plain facts (who did
  what to whom, how much, and why: `{ actor: Sigurd, action: demanded, object: 60 copper,
  reason: a gambling debt }`), and the text is written from them when shown, by a grammar of
  parts (in the manner of Tracery) chosen by the character's traits and background. The facts can
  then be checked, reasoned over and retold in other voices (a rumour, a ballad, a court record)
  without being written again.

## Story templates

**Decided (25 November 2026).** Story templates are data: each turns a premise taken from the
world, and the roles bound to it, into a sequence of beats. Each beat becomes a Job or a Chapter,
and each Job becomes Tasks as the player reaches it; the whole tree is never made in advance.

- **Premise and roles.** A premise takes real people, places and things from the world's state
  (`people/residents.ts`, `dungeons/`, `nature/curses.ts`) and gives them roles: `giver`,
  `target`, `witness`, `prize` and `obstacle`, and others a template names (a `creditor`, a
  `loreKeeper`). Each role says where it comes from, what it must be, and what happens if it
  cannot be filled or stops being valid (`onMissing`; see "Keeping quests whole").
- **Beats.** A beat is a stage of the story (`hook`, `investigate`, `complication`,
  `confrontation`, `aftermath`). When a beat begins, it looks at the state of its roles in the
  world as it is then, and makes one to three Tasks.
- **The beat expander.** A beat does not fix every step: its `defaultTasks` are made into live
  Tasks by the state of the world when the player comes to it (an Escort if refugees are stranded
  on the road, an Explore if the way is blocked).
- **Branches and fallbacks.** A beat names the next beat (`nextBeat`), the next beat for each way
  a task can end (`branches`), the next beat when a flag is set as it ends (`onComplete`), and the
  beat to take when its own cannot be made (`fallbackNextBeat`). Bribery, stealth or a rival's
  doing then change the course without a second template.
- **Escalation.** A beat can carry a rule that, when it is met (a clue found, a hazard come
  upon), lifts the quest a level (a Job to a Chapter) and turns it onto a deeper sequence of
  beats. A template gives the level it starts at (`baseLevel`), the level it can grow to
  (`escalatesTo`) and how likely that is (`escalationChance`).
- **The world's clocks.** Before the next beat of a template such as the Big Bad's is made, the
  generator looks at the Big Bad's clock and the rivals' state: if a rival has already beaten a
  lieutenant, or the Big Bad has burnt a bridge, the next beat is made for the world as it now is.

### The first four templates

Kept here as given (25 November 2026). Each is followed by what needs settling before it is
built; the questions common to all are in "Settling the template format", below.

**1. The missing herd** (a mundane Job that can grow into a Chapter). A Collect or Retrieve job
for a resident whose beasts are gone; if the trail leads to a lair or a hidden threat, it grows
into a Chapter of several Jobs.

```json
{
  "id": "tpl_missing_herd_escalating",
  "baseLevel": "job",
  "escalatesTo": "chapter",
  "escalationChance": 0.35,
  "worldPreconditions": ["hasResidentWithLivestock", "hasNearbyWildernessOrLair"],
  "roles": {
    "giver": { "source": "resident", "filter": "ownsLivestock", "onMissing": "abort" },
    "prize": { "source": "livestock", "ownerRole": "giver", "onMissing": "pivotToInvestigate" },
    "obstacle": { "source": "creatureOrBand", "near": "prize.lastLocation", "onMissing": "reassign" },
    "deeperCause": { "source": "lairOrDungeon", "near": "prize.lastLocation", "optional": true }
  },
  "beats": [
    {
      "id": "beat_trail", "role": "hook",
      "defaultTasks": [
        { "type": "Explore", "targetRole": "prize", "locationHint": "prize.lastLocation",
          "clueCheck": { "skill": "Wisdom", "onSuccess": "revealLairSign" } }
      ],
      "onComplete": { "ifFlag": "foundDeeperSign", "escalate": true, "nextBeat": "beat_delve_hook" },
      "fallbackNextBeat": "beat_recover"
    },
    {
      "id": "beat_recover", "role": "confrontation",
      "defaultTasks": [
        { "type": "Defeat", "targetRole": "obstacle", "optional": true },
        { "type": "Retrieve", "targetRole": "prize", "deliverTo": "giver" }
      ],
      "nextBeat": "beat_aftermath"
    },
    {
      "id": "beat_delve_hook", "role": "investigate", "levelOverride": "job",
      "defaultTasks": [ { "type": "Investigate", "targetRole": "deeperCause", "goal": "findWhyLivestockWasTaken" } ],
      "nextBeat": "beat_lair_reckoning"
    },
    {
      "id": "beat_lair_reckoning", "role": "confrontation", "levelOverride": "job",
      "defaultTasks": [
        { "type": "Defeat", "targetRole": "obstacle" },
        { "type": "Rescue", "targetRole": "prize", "fallbackType": "Retrieve" }
      ],
      "nextBeat": "beat_aftermath"
    },
    {
      "id": "beat_aftermath", "role": "aftermath",
      "defaultTasks": [ { "type": "Talk", "targetRole": "giver", "outcome": "claimRewardOrNegotiate" } ],
      "nextBeat": null
    }
  ]
}
```

*To settle:*
- The clue check names `Wisdom`, which the game does not have; Tracking (reading the trail) or
  Survival (the lie of the land) would fit, the better of the two perhaps.
- `giver` is marked `abort` if missing. That suits the making of the quest; once it has begun, the
  giver's death should pass the herd to an heir (Reassign) or close the quest as overtaken, with
  the beasts the player's to keep or sell.
- A herd can stray of its own accord, with no one to blame. `obstacle` would then be optional, as
  its Defeat task already is, and the Explore beat could end in finding the beasts unharmed.
- If the beasts are dead when found, the Retrieve becomes bringing back proof (a carcass, a
  hide), and the aftermath tells the giver; a Rescue's `fallbackType` covers the lair beat only.
- How `escalationChance` and the flag `foundDeeperSign` meet: proposed, the chance is rolled when
  the premise is made (seeded), deciding whether a `deeperCause` exists; the flag is set only when
  the player finds its sign. The deeper beats are then always reachable when the cause exists, and
  never offered when it does not.

**2. The creditor's terms** (an obligation from the task log). For the debts, favours and feuds
left by character creation: not only "pay so much", but leverage, a side errand and a turning
point.

```json
{
  "id": "tpl_creditor_terms",
  "baseLevel": "job",
  "escalatesTo": "story",
  "escalationChance": 0.15,
  "worldPreconditions": ["playerHasActiveObligation", "creditorAliveInWorld"],
  "roles": {
    "creditor": { "source": "obligation.counterparty", "onMissing": "resolveObligationWaived" },
    "debt": { "source": "obligation.record" },
    "thirdParty": { "source": "residentOrFaction", "tiedTo": "creditor", "onMissing": "reassign" }
  },
  "beats": [
    {
      "id": "beat_demand", "role": "hook",
      "defaultTasks": [
        { "type": "Talk", "targetRole": "creditor", "options": ["payInFull", "negotiateTerms", "refuseAndDefy"] }
      ],
      "branches": { "payInFull": "beat_settled", "negotiateTerms": "beat_favor_errand", "refuseAndDefy": "beat_escalation_check" }
    },
    {
      "id": "beat_favor_errand", "role": "complication",
      "defaultTasks": [
        { "type": "Deliver", "targetRole": "thirdParty", "item": "debt.clearanceToken" },
        { "type": "Talk", "targetRole": "creditor", "outcome": "confirmDebtCleared" }
      ],
      "nextBeat": "beat_settled"
    },
    {
      "id": "beat_escalation_check", "role": "confrontation",
      "defaultTasks": [ { "type": "Protect", "targetRole": "player", "threatFrom": "creditor" } ],
      "onComplete": { "ifFlag": "creditorEscalatedToFeud", "escalate": true, "nextBeat": "beat_settled" },
      "fallbackNextBeat": "beat_settled"
    },
    { "id": "beat_settled", "role": "aftermath", "defaultTasks": [], "nextBeat": null }
  ]
}
```

*To settle:*
- The creditor's death: `resolveObligationWaived` when there is no one to inherit, but by the
  rule decided earlier a brother or a widow inherits the debt (Reassign) when there is.
- The Protect task with the player as its target is the new Survive or endure type: the wanderer
  living through the creditor's men (or the law) for a time.
- When the feud flag escalates the quest to a Story, `nextBeat` is still `beat_settled`; the
  template needs the feud's beats (or names another template, a feud, to hand over to).
- `debt.clearanceToken` needs a meaning: a sealed note, a returned pledge, or the third party's
  word, carried back.
- `payInFull` must be offered only when the wanderer can pay; a part payment could lead to
  `negotiateTerms`.

**3. What lingers in the hollow** (a curse or haunting). From the world's curses
(`nature/curses.ts`) and the people of the place: clues, someone who knows the curse's history,
and its lifting.

```json
{
  "id": "tpl_curse_lifting",
  "baseLevel": "chapter",
  "escalatesTo": "story",
  "escalationChance": 0.2,
  "worldPreconditions": ["hasActiveWorldCurse", "curseAffectsSettlement"],
  "roles": {
    "curse": { "source": "worldCurse", "onMissing": "closeOvertaken" },
    "petitioner": { "source": "resident", "inSettlement": "curse.location", "onMissing": "reassign" },
    "loreKeeper": { "source": "residentOrScholar", "knows": "curse.origin", "onMissing": "pivotToSearch" },
    "relic": { "source": "itemOrSite", "linkedTo": "curse.liftingCondition" }
  },
  "beats": [
    {
      "id": "beat_symptom", "role": "hook",
      "defaultTasks": [
        { "type": "Talk", "targetRole": "petitioner", "goal": "learnCurseEffects" },
        { "type": "Investigate", "targetRole": "curse.location", "goal": "observeManifestation" }
      ],
      "nextBeat": "beat_lore"
    },
    {
      "id": "beat_lore", "role": "investigate",
      "defaultTasks": [ { "type": "Talk", "targetRole": "loreKeeper", "goal": "uncoverLiftingCondition" } ],
      "nextBeat": "beat_ritual_prep"
    },
    {
      "id": "beat_ritual_prep", "role": "complication",
      "defaultTasks": [ { "type": "Retrieve", "targetRole": "relic", "optional": true } ],
      "nextBeat": "beat_lift"
    },
    {
      "id": "beat_lift", "role": "confrontation",
      "defaultTasks": [ { "type": "Lift", "targetRole": "curse", "condition": "curse.liftingCondition" } ],
      "nextBeat": "beat_aftermath"
    },
    {
      "id": "beat_aftermath", "role": "aftermath",
      "defaultTasks": [ { "type": "Talk", "targetRole": "petitioner", "outcome": "reportCurseLifted" } ],
      "nextBeat": null
    }
  ]
}
```

*To settle:*
- The curses' ways of lifting are phrases at present ("lifted by returning ..."), not conditions
  the engine can check. Each needs a checkable form (a thing taken to a place, a rite performed, a
  wrong put right) for the Lift task, and the `relic` role to be filled from it.
- `relic` has no policy if missing, and is needed only by some lifting conditions; it could be
  optional, made only when the condition names one.
- `pivotToSearch` for the `loreKeeper` fits the rule on leads: with no one alive who knows, the
  player searches records, a grave or a ruin, and a lead that comes to nothing says so.
- What the Story it can grow into holds (the one who laid the curse, still living?) is not given.

**4. Ash on the trade road** (a Big Bad's campaign). A Story or Epic of several Chapters, driven
by a Big Bad's clock and by rivals on their own schedules.

```json
{
  "id": "tpl_big_bad_campaign",
  "baseLevel": "story",
  "escalatesTo": "epic",
  "escalationChance": 0.5,
  "worldPreconditions": ["hasActiveBigBad", "bigBadClockStageGreaterThanZero"],
  "roles": {
    "bigBad": { "source": "bigBadEntity", "onMissing": "closeOvertakenByRivalOrEvent" },
    "informant": { "source": "residentOrScout", "near": "bigBad.frontier", "onMissing": "reassign" },
    "rival": { "source": "rivalActor", "targeting": "bigBad", "optional": true },
    "stronghold": { "source": "dungeonOrRegion", "controlledBy": "bigBad" }
  },
  "beats": [
    {
      "id": "beat_rumor_and_road", "role": "hook",
      "defaultTasks": [
        { "type": "Investigate", "targetRole": "informant", "goal": "mapBigBadAdvances" },
        { "type": "Escort", "targetRole": "refugeesOrSupplies", "optional": true }
      ],
      "nextBeat": "beat_rival_intersection"
    },
    {
      "id": "beat_rival_intersection", "role": "complication",
      "defaultTasks": [ { "type": "Talk", "targetRole": "rival", "options": ["ally", "compete", "sabotage"] } ],
      "nextBeat": "beat_breach"
    },
    {
      "id": "beat_breach", "role": "confrontation",
      "defaultTasks": [
        { "type": "Explore", "targetRole": "stronghold", "goal": "reachInnerSanctum" },
        { "type": "Defeat", "targetRole": "bigBad" }
      ],
      "nextBeat": "beat_aftermath"
    },
    {
      "id": "beat_aftermath", "role": "aftermath",
      "defaultTasks": [ { "type": "Deliver", "targetRole": "authorityOrFaction", "goal": "confirmThreatEnded" } ],
      "nextBeat": null
    }
  ]
}
```

*To settle:*
- `refugeesOrSupplies` and `authorityOrFaction` are used as roles but not declared among them.
- `rival` is optional, yet `beat_rival_intersection` needs one; the beat should be skipped (or a
  rival heard of, not met) when there is none.
- What growth into an Epic holds is not given (no beat carries an escalation rule).
- Big Bads, their clocks and rivals do not exist in the game yet; this template waits on them.

### Settling the template format

Proposed, to agree before the first template is built. *Built as proposed (stage Q2b, 27 November
2026; see "The quest engine, as built"),* with the policies named more shortly: `onMissing` is
`abort` or `skip`, and `onInvalidated` is `reassign`, `pivot`, `overtaken`, `waive` or `ignore`.

- **Two policies for a role,** not one: what to do if it cannot be filled when the quest is made
  (`onMissing`: abort, or leave it out if optional), and what to do if it stops being valid later
  (`onInvalidated`: reassign, pivot or overtaken), since a quest that has begun should not simply
  vanish.
- **One list of names:** the policies (`abort`, `reassign`, `pivotToInvestigate`,
  `pivotToSearch`, `closeOvertaken`, `resolveObligationWaived`), the world preconditions, the
  sources of roles and the goals and outcomes of tasks are each a fixed list, checked when the
  templates are loaded, so a mistyped name fails a test rather than a quest in play.
- **Every role a beat uses is declared,** and every beat a branch or flag names exists; every
  sequence reaches an aftermath, and every optional role's beats can be skipped.
- **An aftermath with no one left** (the giver dead, the curse's petitioner gone) closes with a
  journal entry rather than a Talk to no one.
- **In the code,** the templates are typed data (TypeScript, as the generator's other tables are),
  written as above, so the compiler checks their shape as well as the load-time checks.

## What the player sees

**Decided:** not all parts are revealed, and the player may not know a quest's length.

**Proposed.**

- **The journal shows what the character knows,** in their words: who asked, what for, what was
  promised, what has been learnt, and leads not yet followed. No quest markers, no "1 of 3".
- **Leads are things to follow,** not waypoints: a name, a place described, a rumour that may be
  wrong. Knowledge skills and senses decide how much a clue tells.
- **Deadlines are known only if someone said so;** the world's clocks (below) run regardless.

### The task log

**Decided (design notes for now):** what character creation leaves owing (a debt, a favour owed
or owing, a feud, a rival, a promise) should appear as tasks in a task log, alongside the quests.

**Proposed.**

- **Every obligation is a task:** "You owe Sigurd 60 copper" is a task with the creditor (a
  person record, see characters.md, People in your life), the amount and, if one was set, a date
  after which the creditor comes looking (with interest, threats or the law).
- **Ties make tasks and premises:** a contact who owes a favour is a resource to call on; a rival
  or a feud is a threat the storyteller can bring into play; a lost love or a dead parent can
  become a quest premise, as can the Omen card.
- **One log for all:** tasks (small, personal obligations), jobs and the larger quest structures
  share the journal, written in the character's own words as above, with what is known, who is
  involved and where they were last heard of.

### The task log, as built (stage Q3, 27 November 2026)

Built in `apps/game/src/game/story/life.ts`, `actors/creation/hooks.ts` and `worker/ties.ts`; tested by
`life-test.ts`.

- **The start, chosen at creation.** The Finish step offers up to three starts drawn from the
  character's own life and the Omen card (a debt called in, a letter from a love, what became of a
  love lost, a rival's move, the feud flaring, word that a parent is ill, a dead parent's affairs, the
  sign in the cards, or looking for work), then two that begin with nothing in hand: **no starting
  quest** (the obligations of the life are kept) and **a clean slate** (no quest and no obligations;
  the people of the life are still in the world). The first offered is chosen until the player picks
  another.
- **The people of the life are residents of their town** (characters.md, People in your life):
  family under one roof, every other named person in a household of their own, a feuding family and
  the family's creditor households of the town as it is, each house chosen from the plan by the tie's
  key. They keep a resident's day, look as the character remembers them, and are known by name, with
  what they think of the wanderer (family and a love well, a rival and a feud ill).
- **Two to four obligations** besides the first quest (at most four in all), in this order: debts,
  one favour owed, a love who waits or was lost, a rival or a feud, and family at home (a visit, or a
  dead parent's affairs). They are quests of the templates of a life:

  | Template | Tasks | Ways it ends |
  | --- | --- | --- |
  | The creditor's terms | talk to the creditor; an errand; or three days lived through | paid, cleared by the errand, refused |
  | Word for a love | go back to them | done |
  | What became of a love lost | ask kin, then find them (if living) | found, or their grave |
  | Home to the family | go home | done |
  | A dead parent's affairs | settle them with kin | take what was left, or leave it to the family |
  | A favour owed | call it in once | coin, or a good word about the town (regard) |
  | A rival | have it out | peace (Persuasion), warned off (Intimidation), walked away; a failed check leaves it standing |
  | A feud | speak with the head of the other house | peace (Persuasion, hard), blood money, defiance |
  | The sign in the cards | see the ruin nearest home | done |

- **A debt left unpaid.** A debt is due in three weeks (seven days if it was called in at the start).
  When it falls due a tenth more is owed, and again each week after; a week after, the creditor sends
  men asking after the wanderer and thinks the worse of them; three weeks after, the creditor goes to
  the law in their town, and the wanderer is wanted there for a debt unpaid (a fine of the debt and a
  fifth more). A creditor who dies is followed by their household, or the debt is waived.
- **A debt cannot be given up** from the journal (from review, 28 November 2026): giving it up would
  stop its clocks, so the interest, the creditor's men and the law could be escaped with a click. It
  ends only as its own beats end it: paid, cleared by the errand, or refused to the creditor's face
  (the template's `binding`, which the journal shows in place of "Give it up"). Other work can be
  given up as before.
- **Options with a skill** (Persuasion, Intimidation) can fail, and a failure leads elsewhere
  (`<option>:fail` in the template's branches, checked when templates are loaded).
- **Not yet:** ties whose lives took them to other towns, word sent by letter, and the people of a life moving,
  prospering, falling ill or dying in the world's ticks.

## Rewards

**Decided:** a reward has a type and tiers, perhaps by performance.

**Proposed.**

- **Types:** money, goods, land or a house, a favour owed, reputation with a person or faction,
  standing in an organisation, knowledge (a spell, a recipe, a map, a teacher), a title.
- **Tiers** by how it was done. **Decided (25 November 2026):** four marks, kept as the task is
  done, judge every task, rather than a scoring of its own for each:
  - **Fast:** done in under half the time allowed (or, with no deadline, under a fair time set for
    the task).
  - **Clean:** no one killed or hurt who was not meant to be, no alarm raised, nothing damaged.
  - **Thorough:** the optional parts done (clues found, more brought than was asked, a second aim
    met).
  - **Secret:** done unseen, with no witness and no suspicion on the wanderer.

  Each task type names the marks that count for it (stealing counts Clean and Secret; a rescue
  counts Fast and Clean). Each mark met raises the reward a tier, as far as the giver can pay.
- **Rewards come from the giver's means:** a poor village pays in food and gratitude, a guild in
  coin, a lord in land; givers can also refuse to pay, haggle or pay late.

## The Big Bad

**Decided:** a quest that makes a Big Bad affects the world in a major way. Others may deal with
it first (other adventurers), which makes the quest fail if they do. Slaying a nefarious dragon
draws attention and competition; the player can eliminate the competition, or join them.

**Proposed.**

- **A Big Bad has a clock:** its plan or its harm advances whether or not the player acts (a
  dragon's raids spread, a necromancer's dead multiply, a usurper gathers men). Each step changes
  the world: villages burnt or abandoned, prices up, roads closed, refugees in the towns,
  rumours everywhere.
- **Rivals are actors with clocks of their own:** named adventurers, a lord's knights, a
  witch-hunter, a rival organisation, each making progress toward the same end. The player hears
  of them, meets them, and can race them, join them, hire on with them, help them, mislead them
  or remove them; each choice has its own reputation.
- **The end can come without the player:** a rival slays the dragon and takes the glory; the
  Big Bad wins and the world lives with it. The quest then ends as overtaken by events, and the
  world remembers who did what.
- **Big Bads are rare.** **Decided (25 November 2026):** one or two at work in a world at a time,
  and only one of them growing near the player. Two make for a world under strain (a necromancer
  rising in the east while a trade war chokes the west); one close at hand keeps the player from
  facing several clocks of doom at once.

### The warlord, as built (24 December 2026; backlog N49)

The first Big Bad. Built in `rules/menace.ts` (its kinds, steps and numbers), `game/story/menaces.ts` and `game/events/refugees.ts`, with its
work in `game/quests/tpl-menace.ts`; tested by `menaces-test.ts`. In the code a Big Bad is a "menace"; the player is told of "great foes".
Like the rivals it is reckoned with on paper, and stands on the map only where the wanderer goes.

**His clock.** Each step changes the country about one town, and less so the towns near it.

| Step | Days | What it does |
|---|---|---|
| 1. Gathering men | 6 | Talk, and a notice nobody has signed: men wanted |
| 2. Taking toll of the roads | 11 | Robbers on every road out of the town; trade costs more; work is posted against him |
| 3. Burning villages | 12 | A village within 35 km burnt every five to ten days: its ground black, nearly half its people gone for forty days, some of them on the road; food and iron dear |
| 4. Holding the country about | 12 | The roads of the towns near by too; people taken |
| 5. Marching on the town | 10 | The defence of the gates is called |
| Then | 90 | With strength enough he takes it (a city's walls or the realm may stop him), and is its master until his own men end him |

- **Strength** (0 to 100) grows with each step. It sets how many keep his camps, whether he can take the town, and whether another in the
  trade can bring him down. Everything done against him takes from it and sets his clock back. With none left, he is finished.
- **His places** are there from the first, work taken or not: a hold with a palisade (three to nine men; a gate to the south, and a gap at the back), and the
  camps of two captains. Kill a captain, or make them yield or run, and the camp breaks up; a letter there tells of another place.
  The same done to him ends it.
- **A raid** on a village the wanderer is in is a real one: beat them, and it stands.
- **The work:** the campaign (a Story: hear a witness, his captains, the hold, the telling) is always posted within 70 km, and pays more the
  later he is stopped. Besides it, one job a week: his stores, someone taken, a barricade held with two farm folk; and at the last step the
  defence of the town, with four.
- **Others after him:** from his third step, one of the trade sets out for his head every week or two. They can be raced, joined or misled as for any
  other job, and may be found where they fell.
- **How it ends:** by the wanderer, by another in the trade, by the realm, by his having no men left, or by his having his way.
- **How often** (changed twice from play, 24 December 2026; `rules/menace.ts`, `quietDays`): all the kinds share one clock, so that more kinds do
  not make more of them at once. One near the wanderer at a time, one more at most far off. After one has ended, 120 to 365 days of quiet
  in a quiet country. Each kind says how `often` it comes in a country (a warlord 1; 3 among a warlike people, which is a bellicose one,
  warriors or raiders; 1 more if the realm is at war), and the quiet is divided by the sum: 30 to 91 days in a warlike country at war.
  Which kind comes is drawn by the same measure: what would end the world should be a tenth of a warlord or less. The first in a life comes
  between the sixth day and the thirtieth, divided likewise, upon a town within 90 km (or 180, where there is none so near). Towns of a
  warlike people are twice as likely to be the ones upon which it comes.
- **Told of** in talk, on the boards, and in the journal (Great foes). A step taken while the wanderer is elsewhere is told as they next come to a settlement within 110 km.

**The world's end, and serving a great foe,** are designed in great-foes.md.

**Kinds to come.** A new kind is an entry in `KINDS` with its steps, and what its places and its work are. Ideas so far (Dylan, 23 December
2026, and ours):

- **The world's end:** a wizard, lich or vampire who would conquer the world or unmake it, or wake a sleeping god or something older. The longest:
  minions with places of their own, ruins that hold the keys to its defeat (a name, a weapon, a seal), a rite with a date.
- **The lord of the city's thieves:** a ring dealing in drugs, or in people, inside one city. Fought by evidence, informers, the watch (some of them
  bought) and safe houses, more than by the sword.
- **A noble plot** against the ruler of a realm: letters, a marriage, a poisoning, a choice of sides; it ends in a new ruler or a war.
- **A dragon:** raids that spread, tribute, a hoard. **A plague-bringer:** a sickness that is someone's work. **A witch-finder general:** the law itself
  become the foe. **A company** that buys up the grain. **A prophet** whose faithful march.

### Rivals, as built (23 December 2026; backlog N49)

**Decided (23 December 2026):** rivals are reckoned with on paper, not walked about the world. Each has a name, a skill, a job in
hand, a place they have gone to and a memory of the wanderer. They become people only where the wanderer meets them. Nothing of a
fight out of sight could be seen but how it ended, and a roll by skill and danger gives that.

Built in `rules/rivals.ts`, `game/story/rivals.ts` and `game/events/rivals.ts`; tested by `rivals-test.ts`. The player is told of them as
"others in the trade" (a rival, in this game, is also an enemy from one's own life).

- **Who:** three to a city and two to a town, up to six about any place. Each is a fighter, a hunter, a delver or a courier; fair,
  proud, greedy or grim; alone, or with one or two others.
- **The same boards.** Of the notices that suit them, half are taken by someone during the week, and two in five of the rest are
  **open to all comers**: they pay a quarter more, to whoever is first. No more than half of a board is ever taken. A notice that is
  not open belongs to the wanderer once taken. What has become of each is scrawled under it.
- **How it ends for them:** done; back without it (it can be had again, and they mend for eight days); or not back at all.
- **Not back:** they lie hurt where they went for five days. The place is on the travel map once heard of. Tended in time, they get
  home and do not forget it. After that there are bones, their gear and a last page. In time someone else takes their place.
- **Met** on the road, in a town, or already at the place the wanderer has come to. Of a job both are after: a wager (20 copper), going
  in together for half the pay, paying them half its worth to stand aside, a false trail (Deception; it costs them four days, and
  they may find out), or a warning (Intimidation). One with nothing in hand may be hired for a week.
- **They remember.** Beaten, lied to or attacked, some bear a grudge, and come to settle it.
- **The journal** has a page of them (Shift+Q, Others in the trade). They are talked of in the towns.
- **Not yet:** finding one at home in their own town. (They go after a Big Bad: below.)

### Contracts, as built (23 December 2026; backlog N49)

**Who writes it** (from play, 24 December 2026; N50). The clerk takes the money and pins it up; the writing is the wanderer's. It takes reading
the town's tongue at 25 or better, or someone in the company of that people who has letters, by trade (a scribe, a priest, a merchant) or
means (`game/town/lettered.ts`). The same companion reads a board out to one who cannot read it, or not all of it.

The wanderer may put up notices of their own on any town's board, for the others in the trade to take. Built in
`rules/contracts.ts` and `game/story/contracts.ts`; tested by `contracts-test.ts`.

- **What may be asked:**
  - **Goods** by the load (logs, planks, bricks, hay and the like, up to 400 kg), brought to the clerk's yard or to a homestead.
  - **Something carried** out of the wanderer's pack, to another town's clerk or to a homestead.
  - **A place cleared.** It is empty when the wanderer comes, and so are its chests: whoever clears it keeps what they find.
  - **Someone found** who has not come back: brought home alive, or their things.
  - **A homestead kept** for one, two or four weeks. Thieves and robbers come a tenth as often, and the keeper is there to be seen.
  - **Work in hand passed on:** the step the wanderer is at, if it is a thing to carry, a person to see somewhere, a place to look at
    or clear, or beasts to hunt. The wanderer still claims the pay, and answers for it if what was entrusted is lost.
- **The pay** is laid down with the clerk, with 2 copper for ink. The board says what such work commonly pays, by its days and danger.
  Three notices at a time, for two weeks.
- **Who takes it:** one about, of the right bent, who would have it for the money. The greedy want a quarter more, and friends less. At a
  fair price it goes in a day or two. One met may be asked to their face.
- **How it ends:** as their own work does. Money not earned waits at the board, less a tenth. Goods wait there too.
- **Keeping it:** a greedy one who does not think well of the wanderer sometimes goes off with what they were given to carry. It is noted in
  the journal, and may be had back out of them.
- **A place cleared by a rival for someone else** is likewise found empty.

## The storyteller

**Proposed.** As in RimWorld, a storyteller paces what reaches the player:

- **It watches** how the player is living (homesteading, travelling, trading, fighting), how
  long since the last trouble, and how they are faring.
- **It chooses which premises surface** near the player and when: quiet stretches and troubles in
  turn, more personal quests for a settled life, more dangerous ones for an adventurer.
- **It never invents** what the world cannot support: every quest still has a source in the
  world's state.
- **How many at once. Decided (25 November 2026):**
  - **Three to five premises open** about a settlement or region: enough for a real choice (one
    safe and ordinary, one risky bounty, one strange lead) without making the town a board of
    notices.
  - **Two to four personal obligations at the start,** from the ties made in character creation,
    so the player has friction and a direction before speaking to anyone.

### Events and the storyteller, as built (stage Q4, 28 November 2026)

Built in `apps/game/src/game/events.ts`; tested by `events-test.ts`.

- **People in the world.** Each event's people are set down near the wanderer, out of sight, and
  kept in the world while it lasts (the population's `extra` people): they stand at their place or
  come up to the wanderer, and are dealt with by walking up, talking, tending, fighting or leaving
  them be. A line in the log draws attention to them and says which way they are.
- **The storyteller.** Most of a day between events (a quarter less for one who is poor, half as
  long again for one who is hurt), a quiet stretch of one to two days after each, the first not
  before half a day of play, never more than one pressing event at a time, and not the same kind
  again within three days. Hurt, the wanderer is spared ambushes and chases; poor, they are offered
  more work. Travelling a road or track with an event due, the journey stops and the wanderer is set
  down on the local map for it, as robbers do.
- **What can happen:**

  | Where | Event | What can be done |
  | --- | --- | --- |
  | Road | A carter with a wheel off | Help mend it (Carpentry or Strength, half an hour) for a few coins |
  | Road, wilds | A wounded traveller, down | Tend their wounds (the mercy menu) and be thanked and paid, or rob them |
  | Road, wilds | A shepherd's child: a beast at the flock | An ad-hoc bounty on the region's beast, to be done within a day, claimed from the child |
  | Road | A pedlar | Their wares, through the talk |
  | Road, wilds, town | A rival met away from home | They come up to have it out: the rival's quest again, unless settled in peace |
  | Road, wilds | Men of a feuding house | They set on the wanderer (a brawl they began) |
  | Anywhere | A messenger with a letter | Delivered when they reach the wanderer (read aloud to one who cannot read): a parent ill (home to the family), a creditor's reminder, a love writing again, a contact asking a favour in return (a letter to carry) |
  | Town | A thief running from a stall | Catch them (down, yielded or bound) and the stall-holder pays; the town thinks better of the wanderer |
  | Town | A brawl | Two men fight each other; the watch may part them |
  | Town | A house on fire | Help with the buckets (Athletics, an hour): the street remembers |
  | Town | A festival | A good mood for the day |
  | Road | A merchant's caravan halted, with outriders (30 November 2026) | The merchant's wares through the talk, and perhaps work (an escort) |
  | Road, wilds | A lost pilgrim (30 November 2026) | Set them on the way (Survival or Cartography, easy) for a few coins; they may ask to be taken to the town |
  | Town, after dark | A cry for help: two footpads robbing someone (30 November 2026; backlog I7) | Beat them off (down, yielded or bound) and the one saved pays, and the town thinks better of the wanderer |
  | Town, after dark | A drunk spoiling for a fight (30 November 2026) | Talk him down (Persuasion, easy), or a brawl he began |
  | Road, a realm at peace | The wardens of the road: a warden and two men (17 December 2026) | Stopped and looked over; asked how the road is (robbers about this month, beasts off the road, the realm's news) and for work (a place to clear or a bounty). A notorious face is known half the time: pay the warden's fine (30 copper) on the road, or refuse and fight; beaten or yielded, twice the fine from the purse and let go (no court on the road) |
  | Road | A company of pilgrims and their priest or friar, resting by the way (17 December 2026) | Where they are bound (a shrine in a town along the road) and their news; alms (3 copper: thanks, and their faith thinks better of the wanderer); the priest's blessing against a curse a blessing lifts, free after alms |

  *After dark* is 20:00 to 05:00; thieves at the stalls, fires and festivals happen only by day.

- **Kept in a save:** the events under way, their people, and the storyteller's clock (letters not
  yet delivered are not kept).
- **Not yet:** see What is left, below, for what was here.

### Gossip on the boards, as built (30 November 2026; backlog B4)

Built in `apps/game/src/game/town/gossip.ts` and `screens/notices.ts`; tested in `talk-test.ts`. Below
the work, two to four notes pinned up each week (the same through the week), written in the town's
language and read as the work is: banns of marriage, a pet lost, things for sale, and nonsense (a
complaint about the washing, a dog that bites, a debt called out in public, a wager), with the
given names of the people about; word of the places about ("Beware: bandits have moved into the
Black Tower"); and, where the wanderer is wanted, the watch's notice of the crime (not by name: "a
stranger"). They are read (with the keys after the work's), and have nothing to take up.

### Finding people (from play, 28 November 2026)

Built in `apps/game/src/game/town/whereabouts.ts`; tested in `life-test.ts`.

- **Known from the start:** the family home (parents and siblings, under one roof) and the house of
  a love who waits.
- **Asking the townsfolk:** in a talk, "Do you know where I might find ...?" for each person sought
  in that town (the people of the quests in hand, and of the life), once a talk. In a village
  everyone knows; elsewhere kin and neighbours know the house itself, those whose work brings them
  strangers (innkeepers, the watch, merchants, pedlars, priests, beggars) often know, and others now
  and then. One who knows but lives elsewhere tells the part of town (somewhere about a place of
  note, a ring of doubt of 50 to 120 m); one who does not says to ask at an inn. The cold refuse.
- **Asking at an inn, tavern or market** in the city view ("Ask after ..."; ten minutes): most often
  the part of town, sometimes the house, once a day for each.
- **Marked:** on the town's plan in the city view, under "People you know of" (a blue P, with a
  dashed ring of doubt for what was only described), where the party can walk to and then call at the
  house or look about on the local map; and on the local map, a blue ring on the house or a faint ring
  of doubt. The journal says for each person to be talked to whether their home is known, or to ask.
- **Kept in a save.**

### What is left, and who comes (N62, 31 December 2026)

`rules/traces.ts`, `game/events/traces.ts`; `rules/livings.ts`, `game/events/livings.ts`; `scripts/traces-test.ts`. *Proposed numbers, to tune in play.*

**Events leave things behind them.** Each stands on the ground, is marked on the travel map with an icon of its own once it is known, ages in what is said of it, and in the end is gone and the ground as it was. The list of places to go to (G) has them under *What is left*, and people in the country about speak of them.

| Left | When | Stays | What can be done there |
| --- | --- | --- | --- |
| A cart | its carter not helped, or not well enough | 45 days | look through it (little left after four days), mend it and have a handcart, break it up for firewood |
| A burnt-out house | a town fire not helped with, or not put out in time | 300 days | rake the ashes; help build it up again, a day's work, and it is gone |
| A grave | a wounded traveller left lying: a little over half die of it | ten years | stand by it |
| An empty fold | a shepherd's child not answered | 60 days | read the ground |
| An army's old camp | an army that has moved on | 30 days | look through it |

A cart, a house and a camp are known from the first. A grave and a fold are found by passing within 600 m on the travel map, or by seeing them. Villages burnt by a great foe one knows of, and those fallen to the end of the world, are marked beside them.

**The storyteller heeds how one lives,** by what has been practised of late: a day's practice counts 12% less with each day after. A way of life with at least 22% of it all is one lived by: trade, a craft, the land, the wild, fighting, what is not spoken of, healing, magic. The events there were already are the likelier for it (a shepherd's child finds a hunter, a caravan a trader, a cry in the night a fighter), and for each there is one who comes because of it:

| Lives by | Who comes |
| --- | --- |
| Trade | a factor in a hurry, for the best thing carried, at a quarter over its worth |
| A craft | somebody with a broken thing, by the craft practised most |
| The land | a farmer with a failing field |
| The wild | a furrier, for every hide, fur and horn, at three tenths over |
| Fighting | a lad who wants to be able to say he fought you |
| What is not spoken of | somebody with a tip to sell: a piece of the underworld's work |
| Healing | a patient the barber has given up |
| Magic | a pupil with a large book |

On the road the storyteller now goes by these weights; it used to pick evenly among whatever could happen.

**Not done:** things left by the wanderer's own fights; a caravan robbed and found after; the people of a burnt house to be met where they are sleeping.

## Quests the player gives

**Decided (25 November 2026).** The player can give quests as well as take them: the quest giver
role turned about.

- **Posting a contract:** the player makes a task (retrieve iron ore, protect my homestead, clear
  the goblin lair), sets a reward from their own purse or goods, held back until it is done, and
  posts it at a tavern or a guild.
- **Who takes it:** the rival adventurers, with the same clocks as against a Big Bad. They roll
  their skills over time and come back with the goods (and claim the reward), fail or die (a new
  premise for the player: rescue them, or recover what they carried), or run off with what was paid
  in advance (a premise to bring them to account, or recover it).
- This is the first step into management (hirelings, a household, a company), which follows from
  it later.

## The quest engine, as built (stages Q2 and Q2b, 27 November 2026)

Built in `apps/game/src/game/quests.ts` (the engine), `game/quests/model.ts` (the shape of a
quest) and `game/quests/templates.ts` (the templates as typed data); tested by `quest-test.ts`.

**The shape.** A quest has a level (Task to Epic), a giver, roles bound from the world, flags, a
deadline or a fair time, a reward, plain facts, and its parts. A part is one beat of its template,
made only when the wanderer reaches it, with one to three tasks; the parts of a Job are its steps,
the parts of a Chapter are Jobs, and so on up. The parts not yet reached do not exist, so the
length of a quest is hidden even from the game until it is decided.

**Templates as data.** Each template names its premise (where it is posted or who asks it, and what
the world must hold), its roles (each with where it comes from, `onMissing`, and `onInvalidated`),
its beats (each with its tasks, the next beat, branches by how a talk went, a flag that turns it
and grows the quest a level, a fallback, and the roles it needs), its clocks, and its reward. The
names are fixed lists, and `checkTemplates` checks every template when the tests run: an unknown
name, an undeclared role, a beat named that does not exist, a beat that cannot be reached, a way
through that does not end in an aftermath, a beat needing an optional role without a fallback, or a
task type the engine cannot yet check, each fails the test.

**Task types checked:** Collect (things carried, handed over to the role named), Retrieve (beasts
or a thing found, brought, and handed over), Deliver (a thing given into the wanderer's hands,
handed to a person, or to anyone at an inn, tavern, market, hall or guild of a town), Explore (a
place reached, or leads followed), Investigate (clues found by a check, every half hour at the
place, until enough), Defeat (so many of a kind killed once the part has begun, dying of wounds
dealt counting too), Talk (with a person, or at a place, with options that branch), Survive (so
long lived through), and Escort (a person seen safely to a place: see "Escort, as built", below).
Make, Lift and Dispose came later, and Perform, Work, Protect, Sabotage and Rescue last (see "Holding, freeing,
spoiling, performing and labouring, as built", below): every type in the table is now checked.

**In the code** (docs/architecture.md, The quest engine): every type's check is in
`game/quests/checks.ts`, one entry per type: run each turn (Explore, Investigate, Survive), on a kill
(Defeat), or when a thing is handed over or said (Collect, Retrieve, Deliver, Talk: what it offers
in a talk or at a place, and the doing of it). A type the templates may use must have a check, and
the tests hold the two lists equal. The world's side (roles reconciled, clocks) is
`game/quests/world.ts`, and the journal's words `game/quests/telling.ts`, apart from the facts.

**Keeping quests whole.** Roles are checked each turn and so also on loading. A person dead is
replaced by their household (Reassign; the giver's household is noted when the quest is made), or
the quest closes (Overtaken), or a debt with no one left to claim it is waived. A role marked Pivot
turns its task into what can still be done (beasts found dead: telling the giver their fate, for
half the pay). A beat whose needed roles are missing takes its fallback. Leads may be wrong, but a
false one gives a clue there that rules it out, and the journal shows it followed to its end.

**Escalation and clocks.** A template's escalation chance is rolled when the quest is made (seeded),
deciding whether a deeper cause exists; the flag that turns the quest onto the deeper beats is set
only when the wanderer finds its sign. A clock changes the world while the wanderer is at work (the
herd's beasts, left four days with a predator about, are dead).

**Marks and pay.** Fast (done in under half the time allowed, or the fair time), Clean (no crime,
seen or unseen, while it was in hand), and Thorough (every optional task and clue done) count where
the task types allow, and each raises the pay a quarter, as far as the giver's means allow (a poor
giver a quarter at most, a rich one double, a place three quarters). Secret is named but not yet
judged (it needs the witnesses of a deed done for a quest).

**The templates so far.**

- **Seven single-step jobs** (stage Q2), posted by a town's places and asked by its people: game, fish, hides or
  pelts of a regional beast, herbs, a bounty on a regional predator (the hunt, then the claim), a
  letter to a town within 40 km, and a ruin within 15 km looked into (going, then the report).
- **The missing herd** (template 1, settled as proposed in its notes): asked by those who keep
  beasts. A trail with a sure lead and a neighbour's wrong one (Tracking or Survival, the better,
  for the clue); the beasts found, rounded up (Animal handling, half an hour) and driven home, with
  the culprit killed if the wanderer can (optional, for Thorough). A deeper cause (35 in 100) turns
  it into a Chapter when its sign is found: what lairs at the nearby ruin found out, two of the
  culprits killed, the beasts brought home. Left four days with a culprit about, they are dead.
- **The creditor's terms** (template 2, settled as proposed): started by an obligation (stage Q3
  makes these from character creation). Pay in full (only with the coin), ask what else would clear
  it (a sealed note carried to the creditor's agent in a nearby town, then told), or refuse (three
  days lived through; a feud may grow it to a Story, whose own beats are a later template).
- **What lingers in the hollow** and **Ash on the trade road** (templates 3 and 4) wait on the
  curses' lifting conditions in a checkable form, and on Big Bads and rivals.

**Notice boards** (from play, 27 November 2026) stand in every lived-in village, town and city:
beside the well or fountain nearest the middle, and in a town or city beside its other wells and
fountains too (up to three), on open ground clear of the buildings and the streets (core
`towns/manager.ts`, a `notice_board` point on the plan; a `notice_board` object on the local map,
which raised the local map's version to 11). On foot, the skill menu at a board reads it; in the city
view, "Read the notice board" is offered at the places within 80 m of one. Every board in a
settlement shows its notices.

**Written in the town's language.** Each notice is written in the language of the settlement's
people and drawn in its script (core `lang/script.ts`; `game/town/writing.ts`). The wanderer reads it by
how well they read that language (characters.md, Reading): 60 and over, or following nine words in
ten, all of it as written; 25 to 59, the notice as written with the words not understood left in the
language; 10 to 24, its letters sounded out; less, only the letters, and it cannot be taken up.
Speaking the language is not enough. One
who cannot read at all cannot use the boards. Reading a notice takes a minute and teaches a little
of the language's writing.

**What the player sees.** Notice boards (three to five notices a week, from the town's own places)
and "Is there any work going?" in a talk; what can be said or handed over for a quest appears in
talks and at places in the city view; rounding up beasts appears in the skill menu where they are
found. The journal (Shift+Q) shows the work in hand and behind, its level, the part under way and
what is left to do in it, the leads and what was found at them, the marks it was done with, and
what has happened, told in the first person from the facts.

**Not yet built:** Big Bads other than the warlord, template 3, and a grammar of telling chosen by the character's
traits (the facts are kept apart from the telling, in `game/quests/telling.ts`, so it can come
later). The storyteller's pacing came with stage Q4 (see "Events and the storyteller, as built").

## Holding, freeing, spoiling, performing and labouring, as built (23 December 2026; backlog N49)

The last five task types. Built in `game/quests/deeds.ts` (protect, rescue, sabotage) and `game/quests/labour.ts` (perform, work), with
their work in `game/quests/tpl-deeds.ts`; tested by `deeds-test.ts`. All of it is work of the land above, not of the deep.

**Spots.** Protect, sabotage and some rescues happen at a spot out in the country: a broken wagon, a sheepfold, a camp of outlaws. What
lies there is laid on the map once, on the best open ground near the spot, as the wanderer comes near, and its people stand there until
they are beaten, dead or gone.

| Type | How it goes |
|---|---|
| Protect | A spot kept for so many hours, from when the wanderer comes there (after dark, for a night's watch). Two to four robbers, or beasts of the country, come once or twice from out of sight and make for it; work, waiting and sleep stop when they do. Left at it four minutes (beasts ten), they have what they came for, and so too if the wanderer is not there within a quarter of an hour. One coming lost of two: half the pay. All of them: it has failed |
| Rescue | Someone bound in an outlaws' camp, or lying hurt in a ruin beyond its first room. They are cut loose (a minute), or patched up (Medicine, twenty minutes, tried again if it fails), and then go home with the wanderer as one escorted does. Dead, it has failed |
| Sabotage | The stores of a camp, each spoilt quietly (five minutes) or burnt (half a minute, but the blaze rouses the camp); or, for the underworld, a stolen ring left at someone's house (Sleight of hand, if anyone is looking) |
| Perform | An evening's music, tale or dance at an inn, words at a graveside, the music for a wedding: at its hours, by whichever skill the wanderer chooses |
| Work | So many days of a labour, one a day, at its hours: a shop minded, the harvest, the night watch on a wall |

- **Camps by night.** From ten to five all but one of the outlaws sleep.
- **Creeping up on robbers.** Any robber now notices the wanderer from less far off when they sneak (14 tiles plainly; about half that
  unskilled, less with skill), and one awake at a quest's camp by night from two thirds as far. Before, sneaking made no difference.
- **Secret** is a mark now, for sabotage: none of the camp fought, nothing burnt, nobody looking on. It raises the pay a quarter.
- **Performing and working** are always done; how well sets the pay (a third of it to a fifth over, the mean of the days), and all of it
  done well is Thorough.
- **A turn** (three in ten): a wagon's carter knows where the robbers came from, and their stores can be spoilt too.
- **Rivals** take rescues and the spoiling of stores, as they take clearing. Contracts cannot hand any of these on.

## Escort, as built (28 November 2026)

**Decided (28 November 2026).** Built in `game/quests/escort.ts`, with the template `job_escort`
(`game/quests/templates.ts`); tested by `escort-test.ts`.

- **How they go.** The person escorted follows the wanderer on the local map, a step or two behind,
  and goes along on the travel map (set down beside the wanderer on coming back to the local map).
  While they follow or wait, the population leaves them out of the run of their day
  (`Resident.kept`, world/population.ts), and keeps them in the world wherever the wanderer goes.
- **Asked in a talk:** "Wait here for me" (they stay where they stand; left two days, they go on
  alone), "Come with me again", and "Go on by the road alone": they arrive after the walk (4 km an
  hour, the road a third longer than the straight way), robbed on the way the more likely the
  farther it is (5 to 45 in 100), and nothing is owed for an escort not given; robbed alone, they
  think the worse of the wanderer.
- **What fails it:** their death (the role's `fail` policy, a new one), or their being lost: fallen
  more than 30 tiles behind and not found again (within 8) inside the hour. The journal says when
  they have fallen behind.
- **Robbed with the wanderer:** what they carry is taken too; the pay and the regard won are halved
  (`payFactor`), and the work is no longer Clean. It is not failed.
- **Done** when they come to the place with the wanderer (within 400 m of a hamlet, 600 m of a
  village, 1 km of a town, 1.8 km of a city), and the pay follows at once.
- **One template for many askers** (`wordsByTrade`): asked by clergy and pilgrims (to make their
  devotions at the temple of a town near), merchants (with goods for its market), and weavers,
  tailors, scholars, clerks and widows (to their kin there). Paid 6 copper and 0.8 for each km,
  with a fair time of three days for the Fast mark.
- **Not yet:** escorting a stranger met as an event on the road, escorting more than one person,
  a place within a town as the end (a temple, rather than the town), and Escort's other forms in the
  table (leading a prisoner out, driving livestock).

## More templates, as built (stage Q2c, 29 November 2026)

**Decided (29 November 2026).** Sixteen more templates, all of them made from the task types already
built, in `game/quests/templates.ts` (`TRADE_JOBS` and `TIE_JOBS`); tested in `quest-test.ts`.
Their premises come from the world: what the asker's trade wants, the country about, and the
asker's own people.

- **From the trades and the town** (asked by the trade named, or posted at the place):
  firewood (bakers, smiths, inns), mushrooms (cooks, inns), fruit and nuts (bakers, millers),
  feathers (fletchers, bowyers), antler and horn (carvers, cutlers; only where beasts with hides
  are about), venom (apothecaries, alchemists, colleges), physic carried to a town near
  (apothecaries, temples), a pack of goods carried to a buyer in a town near (merchants,
  chandlers), rats in the stores (millers, bakers, granaries; killed, then told), and a night and a
  day watching a ruin near (reeves, watchmen, barracks: reach it, live through the watch, report).
- **From the asker's ties** (core people ties, as the talk tells them): a debt owed to the asker,
  pressed (Persuasion), threatened (Intimidation) or let be; a feud or rivalry to end (Persuasion,
  or a well-told apology by Deception); a letter for a sweetheart; a parcel for kin; a repayment
  carried for one who owes; looking in on a friend or partner. The one tied is a real resident,
  found at home through the new role source `giverTie` (the tie's words name them), and the words
  `{otherTrade}` and `{otherOver}` say what they do and what the quarrel is over. An asker with no
  such tie, or whose tied neighbour is not about, has nothing of the kind to ask.
- **Paid only when it went well.** `reward.noPayOn` names the outcomes that earn nothing: a debt not
  collected, a peace refused. The quest still ends, and the asker is told.
- **What an asker asks** is now the first, in an order of their own each week, of all the templates
  their trade allows that the world can supply, rather than one picked and given up on when its
  roles could not be found.
- **`fixedSpecies`**, a role source for one named beast (the rats), checked against core
  local/fauna.ts when the templates are checked.
- **Not yet:** premises from the town's state (thefts in the crime record, the season's harvest,
  the sick of a household); those want the facts kept where a template can ask for them.

## Monster contracts, as built (stage Q2d, 29 November 2026)

**Decided (29 November 2026).** Three contracts on monsters, posted on the notice boards and asked
by reeves, headmen and the watch (`CONTRACTS` in `game/quests/templates.ts`; the monsters and their
banes are monsters.md's). New in the engine:

- **Role sources:** `regionMonster`, a monster of the country's bestiary, and `belowMonster`, one
  of the sewers (or crypts, or caves). Both give the words `{beastLore}`, `{beastSigns}` and
  `{beastBane}`.
- **Preconditions:** `country.monster`, and `town.sewer` (the town's ways down include a sewer).
- **A clue's own words** (`clue.said`): what reading the ground tells.
- **A beast that waits** (`waitsAt`, `byNight`): it is placed at its place as the wanderer comes
  near (`game/quests/contract.ts`, the defeat task's turn check).
- **The word `{town}`:** the giver's settlement, in every template.

Monsters are kept out of the common bounties and hide jobs (`regionPredator`, `regionHide`).

## Work in the places, as built (30 November 2026)

Four templates on the places below and about (`PLACE_JOBS`; monsters.md, Work in the places):
clearing a ruin or a tower (Defeat at a place), laying a crypt's dead to rest and lifting a curse
at its heart (Lift, now built), and fetching an heirloom lost in a ruin (Retrieve from a place:
the thing is planted in the place when it is first stocked). A task names the role whose place it
is (`at`), and the checks read what the game knows of the place (`game/below/sites.ts`;
`game/quests/places.ts`). The `nearLair` role can now ask for kinds of place (`kinds`) and for a
cursed one (`cursed`), whose story fills `{ruinStory}`.

**The curses' own work** (1 December 2026; `CURSE_JOBS`; monsters.md, Cursed lands): six more
templates, one for each kind of curse lifted in its own way. The `nearLair` role can ask for a curse
of a kind (`curse`, a pattern), and then takes only a land's heart. A new task type is built,
**Dispose** (`game/quests/places.ts`): the thing planted at the heart is found and carried, then
burnt in a fire, buried in a graveyard, or set back by a road; or (`kindle`) a fire is lit at the
heart itself with three bundles of firewood carried. It is done from the skill menu where the
wanderer stands, and a task marked `lifts` lifts the curse on its land when done.

## Vermin, and word home, as built (from play, 2 December 2026)

- **Vermin at the stores** (`game/sickness/pests.ts`): a job to kill rats at a windmill found no rat in
  days. Now rats get into the places that keep grain and food (mills, granaries, warehouses,
  bakeries, breweries, inns and taverns) about one fortnight in twelve (one in seven in autumn and
  winter), six to twelve of them, more each week they are left; near the place they are about it, a few at
  a time. The job (job_rats) is offered only where they are, for as many as there are. Left alone a
  fortnight, they draw a fox by night, which takes some of them, and the job_fox to be rid of it.
  Cleared, a place is free of them for three weeks. (The economy will decide more of this later:
  the stores lost, what the town pays; and livestock drawing wolves.)
- **Kills where they are wanted:** each defeat task says where its kills count. With no place
  named, anywhere: a bounty on the wolves taking from the flocks takes any wolf, wherever and
  whenever. With a place (`near`: a role, or the vermin's place) only within so many metres of it
  (`nearM`, 300 if not given): the rats at the stores within 300 m (a town's rats are not
  another's), the plague's rats within 1.5 km of the giver, a contract's beast within 2 km of the
  ruin where it was seen, and what comes by night or lurks in the sewers within 3 km of the giver.
  The load-time check catches a distance with no place to measure it from.
- **Word home** (from play: "Check in at home" was pointless when the game begins at home): the
  obligation to send word to the family is owed only when the family lives in another town. The
  start "Word from home" is now "{parent} is ill" (tpl_family_ill): the bedside, where the physician
  wants healing herbs for the fever, then the herbs brought; the parent mends. A letter that a
  parent is ill (game/events.ts) gives the same.

## Work in and below the deep, as built (4 December 2026)

See docs/design/underworld.md (Fleshing out the deep). In a city of the deep in peace: a bounty on
a beast of the caverns about (`deep_bounty`, the beast placed in its cavern at the deep's level), a
fallen city cleared of its holders (`deep_clear`: any of its beasts or monsters count, a role's
species may name several, comma-joined), the horror of an abyss or a burning rift slain
(`deep_horror`), and a merchant seen through the tunnels (`deep_caravan`, an escort). The war's
ransom (`war_ransom`) names its captive, who is freed to the wanderer and followed home (an escort,
`captive` and `giverTown` roles). In a town of the land near a way down: goods carried down to the
nearest city of the deep (`below_goods`), and word sought of one who went down (`below_word`).

## Quest depth, as built (10 December 2026)

Most work was a single task. Now a plain notice or a request may hide a turn that grows it, as the
wanderer comes to it, through the Chapter (and, for trouble at home, to an Epic); the guilds post
their own work; trouble waits at home; and a soldier may begin as a deserter. Decided: a job that
grows stays one quest in the journal (not linked quests); a deserter is wanted in the realm, loses
standing, is hunted by its patrols and camps in war, and can clear it; trouble at home may be any of
the four; the broad scope.

**The engine** (`game/quests.ts`, `game/quests/templates.ts`):

- **Hidden turns** (`turns`): when a quest's deeper cause is rolled (`escalationChance`), one turn
  whose roles are filled is chosen by weight and its flag set; a beat's `onComplete` (now one or a
  list) takes that flag to its own beats, growing the quest a level or to a level named (`to`), and
  never above `escalatesTo`. A quest that grows has at least 14 days more to run.
- **Found and learnt** (`found`, `learnt` on a beat): what is found or learnt as the beat begins,
  said in the log and kept in the journal ("I found...", "I learned...").
- **Roles bound later** (`later`, and `binds` on a task): a task done in a town (a letter handed
  over, a talk, a town reached) makes one of its people the role, of a trade wanted where one is
  about, and their home is told to the wanderer. A binding may wait on a turn (`ifFlag`). Beats on
  such a role need it, with a fallback.
- **Places worked in** (`at`: a ruin cleared, a thing fetched from it, a curse lifted there) are
  only ruins and lairs that are places on the map (with an id), or the quest could never be done;
  `checkTemplates` holds every such role to the country's lairs (from review, 10 December 2026).
- **Other roles:** `townFolk` (one of the giver's town of a trade: an interloper, a thief within),
  and `named` (someone of the story never met: a dead traveller, a missing cousin). A nearby town or
  lair also gives its own distance and direction (`{kinTownKm}`, `{ruinDir}`).
- **Options with a cost** (`cost`, `{cost}` in its words), and an obligation that brings its deeper
  cause with it (`deep`). `Quests.resolve` settles a part from outside the engine, the way it went.

**Jobs that grow:**

| Job | Turn | What follows |
| --- | --- | --- |
| A bounty (`job_bounty`) | the victim | The remains of a traveller the beast killed, and a letter on them for kin in a town about; the kin found there (bound on delivery), told how it was; they ask for the family's strongbox from a ruin, and pay for it. Then the bounty. |
| | the den | The beast's den at a cave, and its grown young killed there. |
| A letter (`job_letter`) | a reply | The one it was for (bound on delivery) pays for an answer carried back. |
| | a plea | It was a demand for money; carry back what they can pay, press them, or take a little and say they were never found (no pay from the giver). |
| A ruin looked into (`job_scout`) | a vault | An old journal there tells of a vault: the ruin cleared, its chronicle brought back. |
| | a beast | A monster's signs: it is killed where it lairs. |
| Herbs (`job_herbs`) | a fever | The physic made from them carried to a town with a fever. |
| A guild's crate (`guild_shipment`) | short weight | The one who took it says it is a third short: vouch for the guild, or carry their complaint back. |
| A stolen masterwork (`guild_masterwork`) | one of their own | A note names the townsman who let the thieves in: make them confess, or keep the name. |

A shepherd child's bounty on the road (game/events.ts) stays a plain job: it must be done today.

**The guilds' work** (posted at the merchants' guildhall and the halls of the guilds; done for a
guild, it counts as work for it, game/law/factions.ts): stone for the masons' lodge, mushrooms for the
alchemists' stills, a crate for the trade's hall in a town about, an interloper selling without
leave (persuaded to pay the dues, warned off, or bribed into silence), a runaway apprentice found
in a town about (persuaded home, or let be), a stolen masterwork fetched from a ruin, and a survey of
a ruin and a town for the cartographers. The warriors' and adventurers' halls post bounties, and
the cartographers', adventurers' and mages' halls the ruins to look into; the physicians' hall the
herbs.

**Trouble at home** (`tpl_family_visit`): half the time (always, when a letter from home asks the
wanderer to come because of it: game/story/life.ts), going home grows it at once to a Chapter, by what
is learnt there:

- **A debt:** the family owes one of the town (bound on arriving): pay it yourself, ask for time
  (Persuasion) or threaten (Intimidation); failing, stand by the family while the bailiffs come
  (two days).
- **A feud:** with a household of the town: an end sought (Persuasion), blood money, or defiance;
  failing, three days of what they send against the family.
- **What it costs** (the debt, or the blood money) goes by the family's standing (from review, 10
  December 2026; `FAMILY_STAKE` in game/story/life.ts): a peasant family 60 copper, townsfolk and clergy 90,
  a craftsman's family 140, a merchant family 260, minor nobility 420, a noble house 800, each moved
  a quarter either way by the quest's own roll.
- **Someone missing:** a cousin gone to a ruin: the trail read there, the ruin cleared, the cousin
  brought home.
- **Beasts at the fold:** killed when they come by night, near the family's home.
- **A curse on the land:** its sickness traced to a cursed place (a Story when its signs are read),
  and lifted there; at the land's heart, the curse lies on the whole land, and the visit home
  becomes an **Epic**, ended when it is lifted at the heart.

**The deserter** (`game/law/desertion.ts`; the scenario `deserter`, offered only when the last career
chosen was a soldier's, and not in the deep): on the road some 8 km from home with a spear, bread
and water, a day out of the camp run from.

- **Wanted in the realm:** each settlement of the realm the wanderer comes to has the charge posted
  against their own name (`Law.charge`); its watch may know them by the description (8 in 100 each
  look, a quarter of the chance for a face seen at a crime). A disguise hides them. The sentence:
  twenty days in the cells by the law's harshness, or the rope where it is harsh (1.3 or more).
  Served, the name is cleared.
- **Held** (from review, 10 December 2026; game/law/justice.ts, `jail`): in the cells two meals a day of
  bread (850 kcal each) and water enough (1.6 litres each), and a soldier's rations in the ranks
  (1,000 kcal); while held, the people, events and fights about the wanderer wait (before, a long
  sentence could starve, die of thirst, or be set on by the street's footpads).
- **Standing:** the realm -40, the soldiers -30, and a name as a criminal in the realm.
- **Patrols and camps** (game/events.ts), while the realm the wanderer is in is at war: a patrol (a
  sergeant and two men) comes along the road, and a camp (a sergeant, four soldiers and a sutler)
  lies by the road or in the wilds. A deserter of that realm may be known (half the time, a third
  of that disguised: a patrol's sergeant on meeting, a camp's soldiers each hour near it), and the
  soldiers come to take them. Taken by the army out of reach of a court, a deserter is flogged and
  held fourteen days in the stockade, then made to serve out the term; where the law is harsh and
  the realm at war, hanged. To anyone else the sergeant gives news of the war and work (a dispatch
  carried to a town about, `war_dispatch`), and a camp takes them into service for a month (60
  copper, a name as a warrior in the realm, its regard).
- **Clearing it** (the quest "Deserter", which cannot be given up): at a keep, barracks, town hall or
  watch house of the realm, buy a pardon (200 copper), give oneself up and serve out the term (30
  days in the ranks, 60 copper pay), or ask a pardon as one the realm knows well as a hero or a
  warrior (50 or more); give oneself up at a camp; serve a sentence; or leave the realm behind for
  good (a week beyond its borders: no longer hunted abroad, but still wanted at home).

Tests: `depth-test.ts`.

## Monster hunts, and turns made common, as built (from play, 11 December 2026)

From play: nearly all work felt like a single task, and a contract on what comes by night could not
be looked into: the beast came only where the wanderer happened to be. Decided: a contract is a
Chapter of its own, hunted down step by step; hidden turns are common (35 in 100, to be tuned from
play); and the journal and travel map say where a beast waits.

**Monster contracts as a hunt** (`HUNT` in `game/quests/tpl-places.ts`; `contract_lair`,
`contract_night`):

1. **Where it struck** (`struckSpot`, a place 0.6 to 2.2 km from the giver: the last farm it took
   from, the place it was last seen): its signs read there (Tracking or Survival) tell what it is
   and what harms it.
2. **Tracking it** (leads `track`, `from` the place it struck): a sure trail toward its lair, with
   its direction and distance, and an older false one that leads nowhere.
3. **The kill:** at its lair (asleep by day, if it goes by night), or after dark where it struck
   (`alsoAt`, within 260 m; `game/quests/contract.ts`). The contract on what comes by night now has
   a den (`denNear`): a cave, ruin, crypt, catacomb, mine, camp, tower or barrow of the country
   within 8 km of where it struck, or, where there is none, a den 2 to 4.5 km off.
4. **The claim** of the bounty.

A hunt may grow (35 in 100) to a **Story**: its tracks show it was not alone, and its mate is killed
at the lair before the claim.

**Turns made common.** `escalationChance` is 0.35 on the bounty, the letter, the ruin looked into,
the herbs, the guilds' crate and masterwork, and the contracts. New turns:

| Job | Turn | What follows |
| --- | --- | --- |
| Game for the table (`job_game`) | mauled | The last hunter who brought game was mauled by beasts in the woods: two killed, then the giver told. |
| Rats at the stores (`job_rats`) | the nest | A giant rat at the nest, within 400 m, killed. |
| An escort (`ESCORT`) | word home | Safe there, the one escorted has word carried back to their home town, and pays for it. |
| Stone (`guild_stone`) | the quarry | Something has taken the quarry: killed there. |
| A survey (`guild_survey`) | a beast | A monster of the country waits at the ruin surveyed. |

The plague's flight and the deep caravan have no turn. Over 40 weeks of boards, about one notice in
six now hides a turn (`depth-test.ts`).

**A hint** (`hint` in `game/quests.ts`): taking work that hides a turn, the wise may sense it ("Something
about it does not add up: there may be more to it than it seems."), kept in the journal. The chance is
20 in 100, and 4 in 100 more for each point of Wisdom above 10 (5 to 66 in 100), rolled once for
the quest from its seed. It is never given where there is no turn, nor for an obligation.

**Where a beast waits:** a task to kill a beast says in the journal where it lairs or comes, with
the distance, and where to wait for it after dark; both are destinations on the travel map
(`destinations`, ", by night").

Tests: `quest-test.ts`, `depth-test.ts`.

## How it could be built (proposed)

- **Data, not code:** premises (with the world conditions that allow them), roles, story
  templates and task types are data tables, so the content can grow without new code.
- **A quest is a tree** of parts (Epic to Task), each with its fields, its state (unknown, known,
  active, done, failed, overtaken) and its source, saved with the game.
- **Seeded:** each quest is generated from the world's seed and the event that started it, so it
  can be tested and repeated, like the rest of the generator.
- **Checked against the world:** when a quest's source changes (the giver dies, the curse is lifted,
  a rival wins), the quest is updated or closed.

## Open questions

The four questions first asked here were answered on 25 November 2026 (the task types, judging
performance, how many quests and Big Bads, and quests the player gives; above). Still open:

- **The fair time for a task with no deadline** (for the Fast mark): by the type and the distance,
  or by the giver's expectation. For now each template sets its own (`fairDays`).
- **Rivals off the map:** how far a rival adventurer is simulated (a clock and rolls, as proposed,
  or a person who can be met on the road and followed), which the contracts rely on as much as
  the Big Bads do.
- ~~The order of building~~ **Followed as proposed:** the engine, the templates and the journal
  (Q2, Q2b), the task log of a life (Q3), and events with the storyteller (Q4) are built; Big Bads,
  rivals and contracts are next.
