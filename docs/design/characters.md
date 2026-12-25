# Characters and actors

How a person in the game is described and how their body, needs and skills work. The player and
every other person (and, where it fits, animals) are **actors** built the same way, so the same
rules apply to everyone. Part of the design vision ([vision.md](vision.md)).

Each part is marked **Decided** (the user's design) or **Proposed** (a suggestion to agree or
change). Numbers are first guesses, to be tuned in play.

*Built so far: the actor as components (identity, body with its tree of parts, traits with senses
and the luck gauge, skills with caps, languages and regional knowledge, the two-bar pools, mood,
belongings, history and knowledge of the world), made by character creation and saved with the
game (`apps/game/src/actors/`). Wounds, needs, conditions and learning by use are still to come.*

## Traits

**Decided.** Traits are the person's inborn qualities, in three groups and one alone:

| Group | Traits |
|---|---|
| Mental | Intelligence, Wisdom, Willpower |
| Physical | Strength, Constitution, Agility |
| Personality | Charm, Gravitas, Aura |
| Unclassed | Luck |

**Proposed: what each trait does.**

| Trait | Governs |
|---|---|
| Intelligence | How fast skills and languages are learnt, how many languages can be held, reading and complex crafts, memory of what was seen and heard |
| Wisdom | Judgement and intuition: reading people and places, noticing what is wrong, herb lore and healing, knowing when to stop |
| Willpower | The mental pools, resisting pain, fear, temptation and addiction, keeping going when exhausted |
| Strength | Force and damage, lifting and carrying, the physical burst pool |
| Constitution | The physical day pool, blood volume and recovery, resisting disease, cold, poison and hunger |
| Agility | Speed, balance, dodging, fine and quick movement |
| Charm | Being liked: persuasion, bargaining, performance, making friends |
| Gravitas | Being taken seriously: authority, command, intimidation, leadership, standing before lords |
| Aura | **Decided:** social perception and grace: reading subtext, tact, knowing what not to say. A modifier in social situations that also changes which responses are offered (see below) |
| Luck | **Decided:** a gauge rather than a fixed trait (see below) |

**Decided: scale.** Each trait from 1 to 20 (Luck excepted). In the hardcore realism mode the numbers are hidden and traits are
described in words ([survival.md](survival.md#showing-it-numbers-or-hardcore-realism)). **Proposed:** 10 is the human
average and most people fall between 7 and 13. A people's mean differs by trait (the generator's peoples already differ in build:
`people/appearance.ts`); culture, upbringing and age shift them a little. Mental and
personality traits change slowly or not at all: ageing, crippling wounds, long illness.

**Proposed: Aura in conversation.** Charm makes people like you, Gravitas makes them take you
seriously, and Aura lets you read the room:

- **What you notice:** a higher Aura shows more of what lies under a conversation (that a
  merchant is nervous, that a question touched a sore point, that the widow is not grieving).
- **What you may say:** some responses appear only with enough Aura (the tactful way out, the
  question that should not be asked aloud, letting a silence work), and some blunders are flagged
  before they are made.
- **How it lands:** Aura tempers how a risky remark is received, alongside Charm and Gravitas.

With Aura now social, magic draws on Intelligence, Willpower and Wisdom; there is no inborn gift,
but a high Intelligence and Willpower are needed to learn it at all
([magic.md](magic.md#who-can-cast)).

**Decided: Luck is a gauge from 0 to 100**, not a fixed trait: 0 is no luck, 100 is great luck.
It is a flat modifier on chance (attacks, events, finds, loot). Good luck spends it; bad luck
raises it, so fortune evens out over time.

**Proposed: how the gauge works.**

- **Where luck applies,** the gauge tilts the odds a little: at 50 it is neutral, toward 100 it
  favours you and toward 0 it works against you, never by more than a modest amount on any one
  roll.
- **When luck shows,** the gauge moves: an outcome better than expected (a critical hit, a rare
  find, a storm that misses you) lowers it, in proportion to how lucky it was; an outcome worse
  than expected (a fumble, a lame horse, a robbed camp) raises it.
- **Between events** it drifts slowly back toward a personal resting level, which might come
  from the background (some people are born lucky).
- **It is not shown as a number** to the player, only hinted at ("you feel your luck has
  turned"), so it reads as fortune rather than a meter to manage.

**Decided: physical traits can be trained**, with limits by age: the young train more easily.

**Proposed: training.** Hard physical work and exercise build Strength, Constitution and Agility
slowly toward a ceiling set by the person's people, build and age. Training needs food and rest
to count (it draws on the day pool and needs good nourishment). The ceiling and the rate fall with
age, and without use a trained trait slowly settles back toward its natural level.

## Creating a character

Detailed in [creation.md](creation.md) (origin, family, the cards, occupations and terms).

**Decided:** traits are first set by a **background plus a budget**, as in Darklands.

**Proposed, after Darklands:**

1. **Origin:** people (race), culture and homeland from the generated world, sex, and the
   family's standing (peasant, townsfolk, craftsman, merchant, clergy, minor nobility). These set
   the starting trait means, languages and scripts, faith, and how others first see you.
2. **Budget:** a pool of points to raise or lower traits within the people's range.
3. **Life so far:** terms of a few years each in an occupation open to that background (farmhand,
   apprentice, soldier, hunter, novice, scholar, travelling player, outlaw...). Each term adds
   years of age, skills, money, possessions, contacts and a short history line, and may shift
   traits (soldiering builds Strength; study, Intelligence). More terms mean more skill but an
   older start, with the ageing that brings.
4. **The result** is a person with a past that the world can refer to (a master you were
   apprenticed to, a company you served in, a village you left).

## Senses

**Decided.** Eyesight, Hearing, Smell, Taste, Touch.

**Proposed: what they do.** Senses are on the same 1 to 20 scale and, unlike traits, are tied to
body parts, so wounds, illness and age can dull or take them.

| Sense | Used for |
|---|---|
| Eyesight | Sight range by light (day, dusk, night, firelight), noticing details at a distance, aiming |
| Hearing | Hearing actors and events out of sight, sneaking past or being heard, overheard talk |
| Smell | Tracking, smoke and fire, rot and spoiled food, the presence of animals and certain monsters |
| Taste | Cooking and brewing quality, noticing poison or spoilage in food |
| Touch | Fine work (locks, stitching wounds, crafts), working in the dark, feeling the weather |

## Body and identity

**Decided.** Height and Weight; Race, Culture and Gender.

**Proposed.**

- **Height and weight** come from the person's people (the generator's build for each people),
  sex and a random spread, and then shape reach, carrying capacity, how much food and water the
  body needs, blood volume, which clothes and armour fit, and how easily the person hides.
  Weight changes with feeding and starvation.
- **Race** is the people (the generator's human and other peoples, each with its build,
  colouring and marks, `people/appearance.ts`): trait means, senses (for example keener eyes or
  smell), lifespan, and how others receive them.
- **Culture** is one of the world's generated cultures: the languages and scripts known from
  birth, customs, faith, the names given, and how each other culture regards it (the generator's
  relations and prejudices).
- **Gender** affects how people of each culture receive the person according to that culture's
  norms, which vary; it does not change traits.
- **Age** (proposed addition): youth, prime and old age move traits and recovery; the world's
  calendar runs, so the player ages too.

**Decided: body type.** Each person is an ectomorph, a mesomorph or an endomorph, chosen in
character creation (Finish) beside the height and build.

**Proposed: what each does** (small leanings, to tune in play; `BODY_TYPES` in
`apps/game/src/actors/components/body.ts`).

| Type | In a word | Weight for a height | Leans |
|---|---|---|---|
| Ectomorph | Lean and light-boned | A tenth less | A larger day pool and a smaller burst pool; burns food faster and lasts less long without it; feels the cold sooner |
| Mesomorph | Broad-shouldered and muscular | As the people's build gives | A larger burst pool; otherwise the middle way |
| Endomorph | Heavy-set and well padded | A seventh more | Lasts longer without food and burns it more slowly; keeps warm, but overheats sooner; a smaller day pool |

Weight carries its own effects as before (blood, what can be carried, how much food the body
needs). *Built:* the choice in creation (the quick start draws one), the leanings above in the
pools, the needs and the comfortable range of temperature, the build in a word to suit (a lean
ectomorph, a broad mesomorph, a stocky endomorph), and the type on the character sheet and in the
portrait's face, neck and shoulders. A body from before types were kept is given the one its
height and weight suggest. Not yet: the type shifting with long feeding or starvation.

## Health: body parts and wounds

**Decided.** No hit points. Damage is to body parts, by wound type, as in RimWorld and UnReal
World, with blood loss, bandaging and so on.

**Proposed.**

- **The body is a tree of parts** (head with skull, brain, eyes, ears, nose and jaw; neck; torso
  with ribs, lungs, heart, liver, stomach, kidneys and spine; arms to hands and fingers; legs to
  feet and toes). Each part has a size (how often it is struck), whether it is vital, what it
  does, and the armour and clothing layers covering it.
- **Wounds** have a type (cut, stab, bruise, fracture, crush, bite, burn, frostbite), a severity,
  a bleeding rate, pain, an infection risk and a healing time; bad ones leave scars or lasting
  harm (a stiff knee, a lost eye).
- **Capacities** are worked out from the parts, as in RimWorld: consciousness, moving,
  manipulation, sight, hearing, breathing, blood pumping, blood filtering, talking and eating.
  A broken arm lowers manipulation; a lost eye, sight; a punctured lung, breathing.
- **Blood:** a volume from body size and Constitution; wounds bleed it away until bandaged,
  stitched or clotted; losing it brings weakness, then fainting, then death. It returns slowly with
  food, water and rest.
- **Pain** lowers consciousness and can cause shock or fainting; Willpower and remedies resist it.
- **Death** comes from blood loss, a destroyed vital organ, consciousness gone for too long,
  suffocation, or illness; not from a number reaching zero.
- **Treatment** needs skill, materials and time: bandages, cleaning, stitching, splints,
  poultices, setting bones, and later surgery; poor treatment brings infection.

**Decided: the parts of each sex.** A man's body and a woman's have the parts the other has not.

**Proposed.** A woman's: the breasts (on the torso), the vulva, and the womb and ovaries (within
the pelvis, reached only by a deep wound). A man's: the penis and testicles. They are parts like
any other: struck by their size, covered by what is worn on the torso or the waist, wounded,
bleeding, scarring and (the man's) lost; a wound to them hurts more than the same wound elsewhere.
No capacity rests on them yet (fertility waits for families in play). *Built:* as proposed, in a
person's body plan by their sex (`SEXED`, `humanoidPlan` in `actors/components/body.ts`); a body
whose sex is not known has neither set.

*Built (combat.md, stage 1; `apps/game/src/actors/health.ts`, `game/treatment.ts`):* the tree of
parts with every finger and toe, the ribs, the teeth and the pelvis; wounds of each kind with a
severity against the part's toughness, lost and ruined parts, and death by a ruined vital part;
blood from body weight, bleeding by kind, size and part, clotting, and fainting and death from its
loss; pain (eased by Willpower and a remedy) lowering consciousness; the ten capacities from the
parts, slowing steps, shortening sight, dulling hearing and making checks harder; healing by rest,
food and water, scars, crooked bones and lasting harm; festering in the first two days, raced by
immunity; the conditions of dehydration, starvation, hypothermia, heatstroke and drowning, and
frostbite; and first aid with Medicine (bandage, clean, stitch, splint, poultice). Harm so far comes
from thorns, brush cutting, falls, fords, cold and heat, hunger and thirst, and the water; the
blows of beasts came with combat stage 2 (beasts have bodies of their own plans), those of people
come with stage 4. Not yet: surgery, setting bones by
another's hand, illness, healers in towns, and treating another person.

*Crawling and what shows (4 December 2026, from play):* with the moving capacity at 5% or less
(both legs gone or broken past use), the wanderer cannot stand and crawls: each step takes 25 times
as long (10 times at 8% or less), the screen waits between steps so that it feels slow, running is
refused, and every few steps a line says so (`Health.slow`, `crawling`; `game/game.ts`, `move`;
`components/PlayView.vue`). What can be seen of a body's harm, `Health.shows`, is listed on the
character sheet and in the looks of anyone met: lost parts ("Missing the right hand", "A peg leg
in place of the left leg", "Blind in the left eye"), the worst outward wounds ("The left arm in a
splint", "A fresh cut on the face, bleeding"), and a limp or a crawl. A resident's card and a
wounded traveller met on the road show the same (`game/town/person-card.ts`, `game/events.ts`).

## The two-bar pools

**Decided.** Physical and mental stamina each have a **day** pool and a **burst** pool. Effort
draws on the burst pool; when it is empty that effort stops (no more sprinting). Over time the
burst pool refills from the day pool. Traits set the pools' sizes.

**Proposed.**

| Pool | Spent by | Burst refills from day | Day refills by | Sized by |
|---|---|---|---|---|
| Physical burst | Sprinting, fighting, heavy lifting, climbing, swimming | While resting or walking gently | | Strength, Agility, Constitution |
| Physical day | Refilling burst; long marches; hard labour | | Sleep, with food and water | Constitution, Willpower, body size |
| Mental burst | Concentrating: fine crafts, reading hard texts, performing, persuading, rites | While idle or doing easy things | | Intelligence, Willpower |
| Mental day | Refilling mental burst; long study or work; stress | | Sleep, rest, comfort, company | Willpower, Wisdom |

- An empty day pool is **exhaustion**: burst refills only slowly and everything suffers, until
  sleep.
- Encumbrance, wounds, illness, cold and heat make physical effort cost more; stress, pain and
  addiction do the same for mental effort.

*Built (first pass):* the physical burst pool is spent by swimming and by hard going under a heavy
load and comes back from the day pool at rest or walking gently; the day pool is spent by the
day's walking, travel (more laden), swimming and work, refilled by sleep (slower on poor bedding)
and a little by rest; an empty day pool is "spent" and slows every step. The mental pools drain
slowly while awake and refill in sleep.

## Hunger, thirst and sleep

**Decided.** These work in reverse: one meal does not cure starvation. A person can be full
and still starving; still dehydrated and unable to drink more. Regular nutrition is needed to
recover.

**Proposed: each need has three layers.**

1. **What is in you now:** the stomach (fullness, with a capacity from body size) and what has
   been drunk. Eating and drinking stop when it is full; it empties as food digests over hours.
2. **The short reserve:** energy and water the body is using today, filled as the stomach
   digests.
3. **The long condition:** nourishment and hydration over days. A run of short reserves pushes it
   down through hungry, malnourished and starving (with growing penalties and weight loss); only
   days of regular meals bring it back up.

Sleep works the same way: a **sleep debt** builds when sleep is short and is only paid back over
several good nights. Food can later have qualities beyond energy (variety, spoilage, cooked or
raw) for morale and health.

*Built (first pass, `apps/game/src/actors/needs.ts`):* hunger and thirst in the three layers
(stomach, the day's reserve, long-term nourishment and hydration), burned and sweated faster by
walking, travelling laden, swimming and work, by cold (food) and heat (water); fatigue that
builds while awake (tired after about 16 hours, exhausted after about 24) and a sleep debt past
exhaustion, paid back by good sleep; the stamina pools spent and refilled as described below;
basic body heat from worn clothing against the air (the place's climate through the year and the
day, milder indoors) and effort. Each need has a state in words with a bar, slows the person and
brings moodlets as it worsens, stops travel when it gets worse, and at the end brings collapse:
some hours senseless, then coming round weak (no death until health and wounds exist). Food is
eaten and the waterskin drunk from the inventory (E); Q drinks at a river, lake, well or fountain
and fills waterskins; Shift+Z sleeps or rests, in a bed, rolled in a blanket or on the ground; an
inn's meal, drink and room feed the same needs.

**Decided (to design and build later): sleep quality.** Poor sleep (on the ground) should bring
moodlets and modifiers. **Proposed:** a night's quality from the bedding (a bed, a bedroll or
blanket, straw, the bare ground), shelter (a roof, a tent, a lean-to, the open sky), warmth
through the night (cold ground, a fire kept in), wetness, noise and safety (a watch kept, a
locked door), and the sleeper (pain, hunger, a full stomach, drink). Quality sets how fast fatigue
and the day pool recover, the morning's moodlet (well rested, stiff, cold and aching, a bad
night), and, below some level, a chance of waking in the night. *Built so far:* bed, blanket or
ground set the speed of recovery and a moodlet (slept in a bed, slept rough, slept on the cold
ground).

## Keeping clean

**Decided:** travelling builds up grime, which must be washed off: in a river, at a well or a
fountain, in a bathhouse or at an inn. The design is in
[survival.md](survival.md#cleanliness-and-grooming); the portrait shows the dirt and the blood
([survival.md](survival.md#portraits)).

**Dirty and stained clothes** (backlog C4, 22 November 2026; `actors/items/soil.ts`). What is worn
takes the dirt and blood the wanderer takes: the cloak and outer garments all of it, the main layer
and armour most, padding and what is worn beneath least. Dirt washes out. Fresh blood washes out if
washed soon, but sets as the hours pass (about a twentieth of it an hour), leaving a stain that no
washing takes out. A swim rinses out much of the dirt and blood, and rain a little of the blood.
Washing clothes (A in the inventory, at a river, a lake, a well, a fountain or a bath) takes a
quarter of an hour and five minutes a garment, the chosen garment or all that need it: with soap
(one use for the lot) all the dirt and fresh blood come out; without, most of the dirt, and the blood
left sets. Worn clothes are put back on wet. A garment shows as dirty or filthy, bloodied, and
stained or badly stained, in the inventory and the shops. Value: up to 30% off for dirt and 40% for
fresh blood until washed, and up to 60% off for stains for good. Dirty, stained, filthy or bloodied
outer clothes make Social checks harder (2, 3, 5 and 6), beside the wanderer's own dirt, and filthy
or bloodied clothes sour a first meeting as a filthy wanderer does (`clothes-test.ts`). *Proposed
numbers, to tune in play.*

## Conditions: addiction and disease

**Decided.** Addiction and disease as in RimWorld.

**Proposed.**

- **Substances** (drink, herbs, poppy, and stronger things) give effects, then tolerance with
  use; enough use makes a **dependency**, with withdrawal when it is missed, which fades over
  weeks. Willpower resists dependency.
- **Diseases** race the body's immunity against the disease's severity: rest, warmth, food and
  treatment speed immunity. They spread by contact, bad water, wounds and vermin, more readily
  where a town's sanitation is poor (the generator already rates each town's sanitation:
  `people/town.ts`). Some leave lasting marks.

## Skills

**Decided.** Skills improve by use, as in UnReal World; a skill that is not used does not
improve. The highest level each skill can reach is capped by the person's physical and mental
traits. The skill list is in [skills.md](skills.md).

**Proposed.**

- **Learning by doing:** each use teaches a little; harder tasks teach more, whether they
  succeed or narrowly fail; easy tasks teach almost nothing. Intelligence sets the pace.
- **Caps:** each skill names its governing traits (for example, archery: Agility and Eyesight;
  herbalism: Wisdom and Intelligence), and these set its highest level. Gains slow toward the cap.
- **Teachers and books** can speed learning up to a point, but cannot replace practice.

**Decided: rust.** Skills unused for a long time get rusty, but rust is a temporary modifier on
the learnt level, not a loss of it, and practice shakes it off quickly.

**Proposed:** rust grows slowly after a few weeks without use, to a limit (for example a third
of the level), and each use removes it many times faster than new learning would come.

**Proposed: how checks and learning work** (`actors/checks.ts`, `actors/learning.ts`,
`game/wanderer/practice.ts`; numbers to tune in play, with `apps/game/scripts/skills-test.ts`).

- **The check:** a graded d100 roll from the person's own dice (a stream saved with them, so a
  game replays the same). The score is the skill less rust, plus 1.5 per point of the governing
  traits' mean above 10, plus modifiers with reasons (tools and their quality, the load, and the
  body: tiredness, hunger, thirst, cold, a winded or spent body, a mood far from even). The chance
  is 50% when the score meets the difficulty, 1.5 points per point between them, kept between 2%
  and 98%. Difficulties: trivial 0, easy 20, routine 35, hard 50, very hard 65, heroic 80. A
  skill that must be taught cannot be tried untaught.
- **Grades:** a fine success (the best fifth of the successes), a success, a narrow failure (within
  10 of the chance), a failure, or a fumble (the worst rolls, about one in twenty at an even
  chance). Each use says what the grade does (a better bed of it sleeping rough, a price off at
  an inn, a fall on steep ground).
- **Learning:** every check teaches; a task about 5 above the level teaches most, one far below
  almost nothing; a narrow failure teaches as much as a success, a failure half, a fumble little.
  Intelligence sets the pace (0.6 + 0.04 x Intelligence). Learning slows toward the cap. Within
  a day, what more practice teaches falls as the day's learning at that skill mounts (to half
  after about four fair uses, a quarter after about twelve), so that repeating one thing all day
  gives little more; the next day it is fresh.
- **Rust:** after 28 days unused, rust grows to a third of the level over about 150 days. Each
  use shakes off about twenty times what it teaches. The log notes when a skill grows rusty and
  when the knack comes back; the sheet shows the effective level.
- **What the log says:** outcomes in words, and a note when a skill passes a mark (every 5 levels)
  or reaches a new word (novice, beginner, competent, journeyman, expert, master). Levels, caps,
  rust and how much practice still teaches today are on the character sheet only.
- **Teachers** (the city view, at places whose work it is: a smithy smithing, a temple medicine
  and persuasion, a guild of warriors the arms): a teacher's level comes from the size of the
  town (village 30 to 42, town 42 to 58, city 52 to 72); lessons take a pupil to 10 below it, and
  50 at most. An hour's lesson teaches about three uses' worth, for 3 copper and a sixth of the
  teacher's level (double for skills that must be taught; a teacher can start them).
- **Books** that teach say what and how far (`teaches` in the item data; up to 15 to 30). Reading
  one needs letters in some script; an hour teaches about two uses' worth.

**First uses in play.** Swimming (every two minutes in deep water; also eases the cost of
swimming); Athletics (every hour going laden or worn out, and each ford; also eases the cost of
a load); Climbing (steep steps of a journey); Survival (sleeping rough, and searching for water
with Q where there is none); Trading (once a day at a market or shop, setting its prices both
ways; shops now buy what they deal in); Persuasion (a better price at an inn, once a day);
Storytelling (a tale at an inn or tavern); Musicianship (playing for coin, with an instrument);
Cooking (cooking food at a hearth, fire or oven before eating it); and the crafts that mend
things (Tailoring with a sewing kit, Hideworking with an awl, Carpentry with a tool roll, Smithing
at a forge or anvil; `mend` in the item data). Boots and shoes wear with the distance walked.

**Built (23 December 2026, backlog N48): traits that grow with use** (`actors/data/growth.ts`, `game/wanderer/growth.ts`).

- **Strength and Constitution** grow by labour, the road (the more under a load) and swimming; **Agility and
  Intelligence** by practising the skills that lean on them. A full day is some five hours of labour, or three hours'
  study.
- Each day moves a trait a small part of the way toward its limit: 2 points above where the person began up to the
  age of 25, 1 at 45, a half from 60, and less for one who began with more than 12. A week of labour gives about a
  fifth of a point, a season about one and a half.
- The body grows only on food. Idle, it goes back at less than half the pace. Starving or badly ill, it wastes faster,
  to a point and a half below where it began.
- Each half point either way is told in the log. The character sheet shows it beside the trait ("+0.8 by use").
- It is the wanderer's only: companions do not change yet. Proposed numbers, to tune in play.

## Languages

**Decided.** Languages can be learnt; how many and how fast depends on Intelligence.

**Proposed.** The generator already makes each culture's language, its family and its script
(`lang/`), and can translate words into it (`lang/translate.ts`).

- **Fluency** grows by exposure (time among speakers), teachers and books: none, a few words,
  broken, fluent, native. Related languages in the same family come more easily (the generator
  knows the families and cognates).
- **In play,** speech in a language the person barely knows shows partly in that language
  itself, filling in as they learn it. *Built* (backlog N2, 21 November 2026; decided: both the
  words and the language named; `world/speech.ts`): people speak their own language and their
  town's, and those whose work brings strangers (merchants, innkeepers, the watch, sailors) often
  the wanderer's own; a speaker uses the language the wanderer knows best. The log shows
  `Ana (in Varskish): "…"`: fluent (60 and over) the line in plain English; known a little (20 to
  59) the words as said and what is caught of them; not at all, the words alone. The wanderer's
  native tongue needs no note. Hearing a language teaches a little of it.
- **Literacy** is separate, one script at a time; many people cannot read at all.

### The lore windows, as built (30 November 2026)

On the character sheet's second tab, each language and each kind of knowledge opens a window of
what the wanderer knows of it (`screens/lore.ts`), as the atlas tells it, but only as far as they
know it. Parts not yet known are named, with the level they need.

- **A language** (`views/LanguageView.vue`; core `lang/describe.ts`, `lang/script.ts`):
  - **Speaking** opens most of it:
    - its people and their name for themselves (10);
    - the everyday words, more of them the better it is spoken, with a search (10);
    - numbers (15);
    - spelling and how questions are asked (20);
    - pronouns (25);
    - counting (30);
    - grammar (35);
    - examples word by word (50);
    - its sound changes (60).
  - **Reading** opens the script: letters (10), numerals (20), marks (25), words written (30) and
    sigils (45).
  - **The translator** puts English into it from 10. Words not yet known are left as gaps (the
    same words that speech leaves uncaught), and the translation is written in the script once it
    is whole and the script is read at 25.
- **History, law, theology and nature** (`views/LoreView.vue`; the worker's `worker/lore.ts`, from
  the same core lore as the atlas). Each section has the knowledge it needs.
  - **History of a realm:** its overview (0), arms (10), ruler (15), people (20), line of rulers
    (25), houses (30), chronicle (35, more years the more is known), friends and foes (40), wars
    (45), wealth and arms (50), claims (60).
  - **Law of a realm:** who makes it (0), the punishments by its people's harshness (10), the lords
    (20), the faith and the law (30), claims (55).
  - **A faith:** what it is (0), gods (10), doctrine (15), tenets (20), the creation (25), the
    afterlife and scripture (30), stories of the gods and holy places (35), legends (40 on), sects
    (45), the line of its heads (50), the end of the world (55).
  - **The nature of a land:** the land (0), common beasts (5), common plants (15), the less common
    (25), rarer plants (35), the seldom seen (45), the creatures of tales (60).

The sheet's stamina and needs are now one **Condition** panel of bars, each with a word and a short
note: body and mind, food, water, rest, warmth (a scale either side of comfortable), cleanliness,
and pace when slowed. The exact numbers show on hover.

### Reading what is written, and learning languages (30 November 2026)

**Reading a notice** (`game/town/writing.ts`; quests.md, notice boards) goes by how well its language
is read. Anyone can look at a board.

- **Under 10:** only the letters, in the script.
- **10 to 24:** the letters sounded out, as the language spells its words. Words known from
  speaking it are understood in English among them.
- **25 to 59:** read, with the words understood in English among the rest, more of them as reading
  (or speaking) improves. The English is the text as it was written, in its own order, with each word
  not understood left as the language has it (not the words' senses taken one by one, which read
  oddly: from play, 2 December 2026). One who follows nine words in ten or more reads it as written.
- **60 and over:** read in full.

A notice is taken up once it is read, or once it is sounded out by one who follows six words in ten
of it.

**Language lessons** (`actors/learning.ts`, `languagesTaughtAt` and `languageLesson`;
`screens/lessons.ts`) are taught where a place's lessons are, an hour at a time for a fee:

- **Its own letters:** temples, colleges, universities and libraries, in every town and city.
- **In a city, the tongues heard there:** those of the peoples of the towns within about 600 km,
  nearest first, at most four (the worker's `tonguesNear`, sent with the site as `tongues`).
  - Colleges, universities and libraries teach three of them, spoken and written.
  - Counting-houses, markets and docks teach two, spoken.
  - Inns teach one, spoken.
- **How far:** lessons take speaking or reading up to the teacher's limit (at most 50), faster from
  nothing and slower near it. Reading runs no more than 25 past speaking. Beyond the limit, use
  teaches: hearing it spoken and reading it.

## Carrying and inventory

**Decided.** A realistic inventory, limited by what a person can carry and by what each
container holds, in weight and size. Mounts and caravans become essential for trading and
travelling at scale.

**Proposed.**

- **Every item** has a weight and a bulk (volume, with a flag for long or awkward things such as
  poles and spears).
- **Containers** have capacities by weight and bulk: pouch, belt, satchel, backpack, sack,
  basket, saddlebags, packs on a pack animal, cart, wagon.
- **Worn items** go in layers (underclothes, clothes, padding, mail, outer garments, cloak), as
  in Kingdom Come, each covering body parts for warmth and protection.
- **Hands:** what is held in each hand; carrying a sack in one hand leaves only one for anything
  else.
- **Encumbrance** from total load against Strength and body weight: slower, louder, more costly
  in burst and day stamina, and harder to fight in.
- **Mounts, pack animals and carts** carry far more; carts and wagons need roads (the
  generator's roads and tracks), and animals need food, water and care.

**Decided (after the first build): inventory management is to be built** next among the
character's systems: packs and bags, equipping and unequipping, and wear and uses.

**Decided:**

- A character carries only what they realistically can, and a backpack is needed to carry more
  and keep the hands free.
- **Bags:** small, low weight, held in a hand or put in a pack (good for sorting).
- **Satchels:** very small, held, in a bag or looped on a belt, for small consumables (potions,
  ingredients).
- **Packs:** carried or on the back, small, medium or large, for more things and weight.
- **Size matters:** a statue does not go in a pack, even if it could be lifted.
- **Worn places:** head, face, body (shirt), arms, hands, belt, legs (pants), feet, and jewellery
  (earrings, necklace, rings, bracelets, anklets and others), in layers (socks and shoes;
  undershirt, shirt, leather armour, jacket), with a clean way to move things between bags and
  the body.

*Built (first pass, `apps/game/src/actors/items/`):* about 110 kinds of item; containers (pouch,
satchel, herb satchel, cloth bag, sack, basket, small pack, pack, large pack, chests) with room in
litres, the weight they bear and the biggest size that fits (tiny, small, middling, large, huge);
two hands (a few things need both), one thing on the back, a belt with three or four loops; worn
clothing and armour by region in six layers (under, main, padding, armour, outer, cloak), put on
inside out and taken off outside in; jewellery in its own places (earrings, brow, two at the neck,
a brooch, two wrists, four rings, two ankles); stacks that join; quality (poor, common, fine,
masterwork), the people who made it, condition and uses or portions. **Decided (after testing): carrying on the outside.** Shields on the back or a
pack, swords, polearms and bows on the belt or back, and staves and polearms strapped to a pack:
some packs take things strapped outside as well as what is stored in them. *Built:* the back
holds a pack and one thing slung across it besides (a shield, bow, sword, spear, staff, lute or
quiver); the small pack has one strap outside, the pack two and the large pack three, bearing 6,
10 and 15 kg (shields, bows, staves, spears, axes, a hoe, a rolled blanket, rope, a lute, a
quiver); a short bow hangs from the belt in its case, and a sword or axe from the belt or the back;
a quiver holds only arrows. Things strapped to a pack go with it when it is put down. The load counts worn things
at 60%; light up to about a quarter of body weight (more with Strength), then burdened, heavy and
overloaded (moving 15%, 40% and 100% slower, on foot and on the travel map), and nothing more can
be taken up past about 2.6 times the light load. A new character is dressed and packed from their
life's gear. The inventory screen (I) shows the person and every container side by side; things
are dragged between them, or chosen and given an action (also by keys). Things can be dropped,
picked up (G) and put in chests, barrels, crates, wardrobes and shelves, and stay there, saved
with the game. Markets and shops in the city view sell the everyday things of their trade.

**Proposed: how it works.**

- **Containers hold items, and can be nested:** a pouch on a belt, a satchel over a shoulder, a
  pack on the back, saddlebags on a horse. Each container has its own weight and bulk limits, and
  where it is worn (belt, shoulder, back, hand). What can be reached quickly (belt, hands) differs
  from what must be dug out of a pack (taking time, out of reach in a fight).
- **Equipping** puts an item in a slot: a hand (or both, for a two-handed weapon), or a worn
  layer on the body parts it covers (underclothes, clothes, padding, mail, outer garment, cloak,
  headgear, footwear, gloves). Layers stack in order and cannot be doubled (two mail shirts), and
  armour must fit the body (height and build). **Built** (2 December 2026; backlog C3,
  `actors/items/fit.ts`): clothes and armour are cut to a body, off the peg to the middling body
  of the wearer's folk or fitted to one; how they fit the wearer (tailored, fair, poor, bad) sets
  the armour they give, the impression they make and how freely the body moves in them.
- **Sizes** (built 3 December 2026; `actors/items/item.ts` `SMALL_SHARE`, `actors/items/fit.ts`):
  clothes, armour, weapons and tools are made in two sizes, for the small folk (halflings and deep
  gnomes, whose folk weigh under 45 kg) and for everyone else. A small folk's clothes and armour
  weigh 0.45 of the full-sized ones, their weapons and tools 0.55. A thing of the other size cannot
  be worn; a tailor or an armourer (or one's own hand with the skill) can cut a big thing down for
  one of the small folk, never make a small thing big. A weapon of the other size is wielded badly
  (-10 to its skill for a big one in small hands, -5 for a small one in big hands). The small folk
  begin with their own size, their towns' shops sell it and their people wear it; elsewhere the
  shops sell full-sized things and say so. Saves of version 5 mark a small folk wanderer's
  belongings small (save version 6).
- **Height and weight at creation** (fixed 3 December 2026; `actors/creation/resolve.ts`): a
  culture's look gives its figures' height and breadth against a man's, and the folk's measure
  already holds its kind's; so only the culture's difference from its kind (at most 5 % either
  way) is taken. Before, the folk of other kinds were shrunk twice (a deep gnome some 50 cm and
  10 kg, so able to carry almost nothing).
- **Wear and uses:** every item has a condition (from new to ruined) and, where it fits, uses
  (arrows, bandages, torches, food portions, a waterskin's water). Use wears it: a blade dulls and
  nicks, boots wear through with walking, clothes tear and soak, mail rusts in the wet. Condition
  sets how well it works and what it is worth; repair takes the matching craft (Smithing,
  Tailoring, Hideworking, Carpentry) and materials.
- **Quality and make:** items carry a quality (poor, common, fine, masterwork) and their maker's
  culture, which sets look, price and how long they last.
- **On the ground:** items can be dropped, picked up, stored in chests and left in a camp, and
  stay where they were left (saved with the game's changes).
- **The view:** an inventory screen as a popup over the map, with the body and its slots, the
  containers and what each holds, total weight and bulk against the limits, and the encumbrance
  that results.
- **Items are data:** each kind of item is defined in JSON, one file per type
  (`apps/game/src/data/items/`, with a JSON Schema), checked as it is loaded. Mods add or replace
  items with files of the same form, read at start (the desktop app's `mods` folder, or
  `mods/index.json` in a browser); faulty entries are left out and reported.

## People in your life

**Decided (design notes for now; built with the NPCs):** the people character creation names
(parents, siblings, friends, lovers, masters, contacts, rivals, creditors) should be real people
of the world, linked from the character: their information can be seen, and they can be found
and met in play.

**Proposed.**

- **Each tie becomes a person record** when the character is made: name, sex, age, trade, where
  they live (the home town, a household in it, or wherever their life took them), alive or dead,
  and how they feel about the character. They are made in full (as actors) only when met, like
  every other person in a city (see navigation.md, Cities and towns).
- **The character sheet links to them:** a list of people known, each with what the character
  knows of them, when last seen and where they were.
- **Finding them:** family live in the home town's household, which is marked on its city view;
  others are known by town or by rumour, and finding them uses the rumours and marks of
  navigation.md (asking around, a mark with a ring of doubt).
- **They live on:** in the world's summary ticks they can move, prosper, fall ill or die, and send
  word (letters, messengers) that becomes news or a quest.

*Built (first pass):* each named tie carries a small record of the person (`Tie.who` in
`actors/components/history.ts`: sex, age, trade, people, skin, hair and its style, beard, body
type, the colour they wear, their home), drawn when the character is resolved from a seed of
its own, so a re-roll of some other step leaves them as they were; kin share the family's
colouring and the old go grey. Character creation (the Family and Finish steps) and the character
sheet list them as cards with a portrait; a card opens a short sheet of the person (who they
are to the character, age and trade, looks, where they were last known), the dead shown faded.
Characters from before this have the list without the portraits. **Anyone seen in play can be
looked over** the same way (`game/town/person-card.ts`): Shift+I for the nearest person in sight,
Enter on one while looking about (X), or a click on their tile. A stranger shows their portrait,
looks and dress and what they are doing; once spoken to, their household, manner, ties and how
they regard the wanderer as well.

*Built (stage Q3, 27 November 2026; worker/ties.ts, game/story/life.ts):* the living ties are residents of
the home town, family under one roof and the others in houses of their own, keeping a resident's day,
looking as the character remembers them, known by name, and regarding the wanderer as the tie says;
their obligations are in the journal (quests.md, The task log, as built). Not yet: when last seen,
ties living elsewhere, and their lives going on.

## Attraction

*Built (7 December 2026; backlog C6 and C7; rules/attraction.ts, game/town/attraction.ts, game/content.ts).*
Who is drawn to whom, and what it changes. Nothing of it is shown as a number: the game speaks of it
in hints. The numbers below are proposed, to tune in play.

**Content option.** Attraction is one of the game's content options (`ContentOptions`), chosen on
the new-world screen (on by default) beside the seedier side of the towns (backlog N5, off by
default) and harm to children (off by default: then no one, the wanderer or anyone else, can strike,
shoot, shove or fight anyone under 16), with the fantasy peoples (a setting of the world) among
them. Both are saved with the game (`content`; a save from before has the defaults) and can be
changed in play from the keys screen (?). With attraction left out, there is no pull, no change to
talk, nothing on the sheet or the cards, and the impressions already given are kept but count for
nothing (`Opinions.muted`) until it is turned on again.

**Tastes.** Each person, and the wanderer, has tastes rolled from who they are (the same every
time; the wanderer's are rolled, not chosen, and shown on the character sheet):

- drawn to the other sex (82%), their own (7%), both (6%) or neither (5%);
- how many years apart in age still draws them fully (6 to 21), fading over a further 15;
- how much folk not their own draw them (a quarter to all);
- one or two things in looks they like, and (six in ten) one they dislike, never both of a pair
  (tall and short, slender and stout, a beard and a clean-shaven face, long and shorn hair, fine
  and rough clothes).

**Looks (C7).** Read as they are now: tall or short (5% from the middling height of their folk and
sex), slender, strong or stout (the body type), a man bearded or clean-shaven, long or shorn hair,
scars, armour worn, and fine clothes (fine or masterwork, and clean) or rough ones (poor, worn out,
filthy or stained). The residents now differ in height (±6%) and build (three in ten slender, nearly
half strong, a quarter stout), and their weight with it.

**Appeal**, from -1 to 1: none at all where either is under 18. For one drawn to the other's sex, a
spark of its own between the two (0.05 to 0.45), less with a gap in age or for other folk, and a
quarter more for each thing liked, a quarter less for each disliked. For one not drawn to them, a
disliked feature still puts them off a little (0.15 each).

**What it changes:**

- *First impressions.* On meeting, one drawn to the wanderer (0.2 or more) thinks better of them
  ("liked the look of you", up to +12, fading by half in 60 days); one put off (-0.2 or less), a
  little worse ("did not care for your looks", up to -8, 20 days). Once a year at most. A strong
  pull shows ("looks at you a moment longer than there is any need to"), as does a strong dislike.
- *Social checks.* Persuasion and Deception are easier with one drawn to the wanderer (up to +10)
  and harder with one put off (up to -6); haggling with a seller likewise, and harder (up to -8)
  where the wanderer is taken with the seller.
- *Looking someone over.* Whether the wanderer finds them striking, and (once met) whether they seem
  to like the look of the wanderer.

Tested in `scripts/attraction-test.ts`.

## Mood

**Decided:** there is a mood meter, made of **moodlets**: timed positive and negative effects,
as in RimWorld and Project Zomboid. How mood shows and what it does for the player is still to
decide.

**Proposed.**

- **Moodlets** each have a strength and a duration, and the same kind stacks only to a limit:
  a hot meal (+, hours), sleeping in the rain (-, a day), a good night in the tavern (+), a
  friend's death (-, weeks), a successful performance (+), being cold, hungry, in pain or
  dependent and in withdrawal (-, while it lasts), a comfortable home (+, while there).
- **Mood is their sum** against a baseline set by the person (Willpower and Wisdom steady it)
  and their expectations (a lord expects more comfort than a hunter).
- **Effects to choose from:** low mood drains the mental day pool faster, slows learning and
  dulls social skills; high mood does the opposite. For other actors, very low mood can lead to
  breaks (drinking, quarrels, leaving service), as in RimWorld; for the player, perhaps only
  penalties and inner voice in the message log, so control is never taken away. **To decide.**

## Animals

**Decided:** animals are simpler actors: no skills and no personality traits.

**Proposed:** they share the body (a simpler tree of parts per body plan: four-legged, bird,
serpent...), wounds, blood, the physical pools and hunger and thirst, so hunting, butchery,
mounts and pack animals use the same rules. In place of personality they have a temperament
(timid, skittish, aggressive, tame) and, for domestic animals, training and loyalty.

## Open questions

- Whether the player sees the luck gauge, or only hints of it.
- How mood shows for the player and what it does (above).
- The occupations open in character creation: not yet decided; they will follow the skill list.
