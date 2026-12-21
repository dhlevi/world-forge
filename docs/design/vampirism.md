# Vampirism

The user's design (21 December 2026), after lycanthropy ([magic.md](magic.md), Stage L1): vampirism is a
curse, caught from the bite of a vampire. Each part is marked **Decided** (the user's design, or
their answers in review) or **Proposed** (numbers and details to agree or change in play).

## Decided (21 December 2026)

- **Caught** from the bite of another vampire; like lycanthropy, it is a curse, borne and lifted as one.
- **The body:** no more need to eat or drink, but still to rest and sleep; no ageing (effectively
  immortal).
- **Silver:** the cursed cannot wear or hold silver, and silver wounds them the worse.
- **Blood:** the vampire may drink the blood of people. Drinking keeps them "human". The longer they go
  without, the stronger they grow (traits, healing, gifts such as going unseen), but the more monstrous
  they look, the more plainly what they are, and the harder the sun is on them.
- **A craving:** blood is habit-forming, with the same withdrawal as other dependences.
- **The end:** too long without blood, they become a monster for good, a katakan; that **ends the
  life** (as death does), and the katakan stays in the world.
- **Held off:** an amulet with curse warding resists the change.
- **Cures, hard ones:** Remove Curse at the highest power, or slaying the vampire who made them within
  their first month; never after.
- **Whom they drink from:** the helpless (asleep, held by a spell, bound, yielded, knocked down) and
  the willing (one charmed, or a lover who knows and lets them).
- **The drained:** one drunk to death rises, now and then, the next night: most often as a feral
  vampire (a katakan), rarely as a higher vampire.
- **The vampires of the world:** higher vampires as masters of towers and keeps, others hidden in
  cities, and katakan, feral, in the wilds, ruins and crypts.

## Stages

1. **V1, the curse and the thirst.** Caught from a katakan's bite (the katakan come into the wild with
   it); the body; silver; the thirst and its stages; drinking from the helpless and the willing; the
   craving; the sun; being seen for what one is; the end; the amulet; Remove Curse; slaying the
   katakan that gave the bite.
2. **V2, the vampires of the world.** Higher vampires: masters of towers (thralls, the drained, a bite
   that passes it), and hidden ones in cities who feed on the sleeping (pale victims, rumours, the
   hunters); the drained rising; slaying a higher sire; the hunters of vampires knowing one.

## Proposed (numbers to tune in play)

- **Caught:** a katakan's or vampire's wounding bite passes the curse three times in ten, before
  Constitution's resisting (as lycanthropy). It takes hold at the next dawn: until then, the fever.
- **The thirst:** the days since the last full drink set the stage:
  | Stage | Days | Gifts | Looks | The sun |
  |---|---|---|---|---|
  | Sated | 0 to 2 | dark sight; strength +1 | pale | dazzled (as the folk of the deep) |
  | Thirsting | 2 to 5 | strength +2, agility +1; wounds heal twice as fast | grey, red-eyed: a close look may tell | dazzled and tiring |
  | Starved | 5 to 9 | strength +3, agility +2; heal three times as fast; unseen at night while sneaking | gaunt, fangs bared: those near know, and fear | burns, slowly |
  | Ravenous | 9 to 14 | strength +4, agility +3; heal four times as fast | a monster: people flee or cry for the watch; the watch come to kill | burns, fast |
  At fourteen days, the change: the life ends, and a katakan stands where they stood.
- **Drinking** (from one beside: the helpless or the willing): a **sip** (a minute; the clock set back
  two days; they are weak a while), a **full drink** (three minutes; sated; they faint, and are weak for
  days), or to **drain** them (five minutes; sated and a day over; they die). A beast's blood (one held,
  or fresh-killed) sets the clock back half a day only. Seen, a drink is an assault and a draining a
  murder, and those who saw know what the wanderer is.
- **The drained rising** (V2): one in ten, the next night: nine in ten of those as a katakan, one as a
  higher vampire.
- **The craving:** each drink raises a dependence on blood (as on drink: game/alchemy); its withdrawal
  is the same (the shakes, a short temper), on top of the thirst.
- **The body:** hunger and thirst are no more (food is ash in the mouth, and gives nothing); tiredness
  and sleep remain; the age stops where it was.
- **Silver:** a silver thing cannot be worn or held (it burns the skin); a silver blade's wound burns
  for 5 more (as on the were).
- **The amulet:** worn with Protect and Curse laid in it: the thirst comes on slower, by a twentieth a
  point of power (half at most).
- **Cures:** Unbind with Curse at power 10; slaying the vampire that gave the bite (a katakan, or a
  higher vampire in V2) within thirty days of it.
- **The katakan:** a monster of the undead: man-sized, quick, long-clawed; abroad only by night (by
  day in ruins, crypts and caves); its wounds close; silver and fire its banes; the sun burns it.

## Stage V1, as built (21 December 2026)

- **Code:** numbers in `apps/game/src/rules/vampirism.ts`; the curse in `game/magic/vampirism.ts`
  (`Spellcasting.vamp`, saved with the casting). The curse is the game's own (`vampirism`, "The Red
  Thirst", severity 5: `rules/cursing.ts`), not one the world's maker lays, so world generation is
  unchanged (fingerprint and determinism hold).
- **The katakan** is a core species (`local/fauna.ts`): undead, weak to silver and fire, regrows,
  night only, rare (density 0.0008) and only where the bestiary has vampires (forest, mountain,
  temperate, cursed lands). Fights as in `rules/beasts.ts`. Its wounding bite passes the curse
  (3 in 10, Constitution resists); it takes hold at the next dawn.
- **Taking hold:** silver worn or held is torn off; ageing stops (`Identity.agelessFrom`); hunger
  and thirst are held full every turn (fatigue and sleep as ever); food with any nourishment is
  refused ("ash"). Silver cannot go to hand or body (`Inventory.silverBurns`); a silver blade's
  wound burns +5.
- **The thirst** counts in days (an amulet with Protect and Curse slows it 1/20 a point of power,
  half at most). Strength and agility through `Traits.boost` (added in `refreshBody`); sight in the
  dark through `darkSight()`; healing at grace pace from Thirsting, faster still beyond. The sun
  uses the deep folk's glare (`actors/daylight.ts`, `setSunSpec`): dazzled always, tiring from
  Thirsting, burning from Starved (a wound an hour or so; Ravenous, fast). From Starved, those
  within 6 paces who see the wanderer know them and flee (the watch stand their ground), and sneaking
  by night they are hardly seen; Ravenous, the watch come to kill. At 14 days: death ("lost to the
  thirst"), and a katakan stands where they were.
- **Drinking:** of one yielded, fallen or bound (the mercy window: sip, drink deep, drain), or
  asleep (the person's actions; no Stealth check yet, and they do not wake); asking (a person's actions): one fond of
  the wanderer (opinion 40 or more; not the watch or clergy) gives a full drink; others refuse,
  know, and flee (the watch attack). A carcass, fresh (an hour or two), once: half a day (the
  inventory's "Drink its blood"). Unwilling and seen, or the victim awake: assault; a drain is
  murder through the death. Witnesses know. Each drink feeds the `blood` dependence (alchemy:
  craving, withdrawal).
- **Cures:** Unbind with Curse at power 10; slaying the one that bit within 30 days. Ageing goes on
  from where it stopped.
- **Test:** `apps/game/scripts/vamp-test.ts`.
- **Left for V2:** higher vampires (towers, hidden in cities), the drained rising (1 in 10), a vampire
  person's bite, hunters taking the wanderer as prey, and the portrait's pallor by stage (all built in
  V2, below).

## Stage V2, as built (21 December 2026)

- **Code:** `apps/game/src/game/magic/vampfolk.ts` (`Vampirism.folk`, saved with the wanderer's
  curse); numbers at the foot of `rules/vampirism.ts`. Test: `apps/game/scripts/vampfolk-test.ts`.
- **Higher vampires** look like other folk, only pale (the portrait's pallor: `actors/daylight.ts`,
  `setCursePallor`, which the wanderer's own face takes by stage too). In a fight they add fangs, +20
  attack and +15 dodge, and never break or yield (`setFolkFangs`; `strife.fightsToDeath`). Any wound
  but a burn closes at 4 severity an hour; silver burns them (+5). Their wounding bite passes the Red
  Thirst, and slaying that one within 30 days lifts it. True Seeing shows them.
- **Masters of towers:** one tower in four, by its place. The topmost room (the highest floor, the
  last room; chosen when first near, and kept) holds the master ("master of the tower", finely
  dressed) and two thralls. The master sleeps from 6 to 19 and keeps the night. Awake at night, it
  comes at a stranger within 10 paces, and the thralls join it. Once the master is dead, the room is
  not filled again.
- **Hidden in towns:** one grown townsman in 250, by their id (never the watch, clergy, hunters or
  bandits). Each night one sleeper of the town loses 0.7 litres of blood and is "pale". The town talks
  of it for 14 days; at three or more pale sleepers, the old women hang garlic. The wanderer asleep in
  such a town is fed on one night in eight (once a night at most): they wake weak, and are bitten (the
  curse may pass).
- **The stake:** a vampire the wanderer knows for one (a tower's master, one risen, one shown by True
  Seeing, one met as kin), asleep: "Drive a stake through their heart" (a stake, cut in the field)
  ends it. In a town that is a death like any other (murder, if seen); it also earns some renown as a
  hero.
- **The drained rise:** one drained by the wanderer rises 1 time in 10 at the next nightfall, where
  the body lies (if it still lies there and is near: burned, buried or carried off, it does not).
  9 in 10 of those rise as a katakan; 1 in 10 rise as a higher vampire who remembers who drank them
  dry (an opinion of −80), and comes at the wanderer if near.
- **One of the blood:** a vampire wanderer is known by vampires as one of their own (+20). A tower's
  master does not come at them.
- **The hunters:** the Order of the Stake now also comes for a vampire wanderer, and to a town with
  pale sleepers. At a meeting they see what the wanderer is at once from Thirsting, else 35 in 100
  (a silver ring), and come to kill. A vampire may not join them. Their lore tells of a town's hidden
  one.
- **Not yet:** a hidden vampire never drains a sleeper to death. (The hunters seeking a town's hidden
  one came next, and the wanderer's own bite: below.)

## Seen, and hunted (21 December 2026, as built)

The user's ask after V2: hunters seeking vampires; townsfolk alerting the watch and the hunters; the
cursed (vampire or were, the wanderer among them) outed only when someone sees them, otherwise as good
as a disguise; and the towns affected talking of it, with the watch's bounty on the notice board.

- **Code:** `apps/game/src/game/magic/sightings.ts` (`Spellcasting.sightings`, saved with the casting);
  numbers at the foot of `rules/vampirism.ts`. Test: `apps/game/scripts/sightings-test.ts`.
- **A sighting** is kept by the town: the kind (vampire or were); who (a person, the wanderer, or
  not known); whether they were known by face ("outed"); and when. A town counts as haunted for 60
  days after its last sighting, or until the one seen is destroyed.
- **The folk outed:**
  - A vampire seen fighting (its fangs).
  - A vampire's feeding seen: 15 nights in 100, one of the household wakes. Otherwise it is only "a
    vampire", not who.
  - A were seen changing under the moon. The beast seen later, its change unseen, is only "a were".
  - One the wanderer knows for what it is: "Cry out that X is a vampire/were". This covers one shown
    by True Seeing, a tower's master, one risen, or one met as kin.
  - One the hunters search out.
- **The wanderer outed:**
  - Seen at the blood, or the one drunk from awake to tell it.
  - Refused when asking to drink.
  - Seen changing at the full moon.
  - From Starved, the monstrous face is a disguise of itself ("the vampire of the town": a glamour,
    so its deeds are not the wanderer's). Only one who has met the wanderer knows the face, and outs
    them. A stranger sees a vampire, not who.
  - Cured, the towns let the tale go.
- **Outed, in that town:** the watch and the hunters who see them set on them to kill. One coming to
  arrest is turned to killing. Other folk within 6 paces run, crying for the watch. For the wanderer
  this holds sated or not. Killing one known for a vampire or a were is no murder.
- **The hunters:**
  - The Order of the Stake comes to a town where a vampire has been seen, and the Silver Hounds to
    one where a were has been seen. Before this, the Silver Hounds never came into towns.
  - In the town they set on the outed of their prey. They search out a hidden one: from half an hour
    after coming, 25 in 100 each hour. Then word runs through the town, and they set on it.
  - Where the wanderer is outed, they come to kill at once.
- **The talk:** the town tells of its sightings: a grey face in the lanes by night, a beast on two
  legs, who is named, the stranger who came lately, and one destroyed. The towns about tell of
  others' sightings ("In Onson, they say...") for 30 days.
- **The watch's bounty:** templates `watch_vampire` and `watch_were` (`game/quests/tpl-places.ts`).
  - Their preconditions are `town.vampire` and `town.were`; the role source `townCursed` names one
    who is outed.
  - Posted first on the town's board (a template's `urgent`) by the barracks, command, moot,
    guildhall, an inn, a tavern or a temple.
  - Any of its kind destroyed by the wanderer counts (`cursed:vampire`, `cursed:were`, and the
    werewolf of the wild for a were). The pay is 80 copper for the vampire, 60 for the were.

## The wanderer's bite (21 December 2026, as built)

From play review: the wanderer's bite should pass the curse just as a vampire's of the folk does.
(Draining someone to death already had its chance of their rising, 1 in 10, from V2.)

- **Fangs:** a vampire wanderer has an unarmed blow more, "Bite with your fangs" (severity 5, a bite;
  `rules/combat.ts`, `setBlowMore`). Its wounding bite on a person may pass the curse.
- **Drinking:** a sip or a full drink of one who lives may pass it too. A drain kills; the rising
  stands for that.
- **The chance:** as any vampire's bite, 3 in 10, Constitution resisting. The curse takes the bitten
  at the next dawn, and from then on they are one of the town's vampires, hidden as the others are:
  they feed on sleepers, may be seen, and may be hunted (`Vampfolk.bite`, saved).
