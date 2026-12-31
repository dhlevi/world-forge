/**
 * What people say, as data (world/talk.ts chooses; docs/design/npcs.md, Talk with more in it): greetings by regard and temper, lines by
 * trade and by where they are bound, by season and hour, and the words of one too busy to stop. Plain words, no contractions. In a line,
 * `{you}` is the wanderer's given name and `{part}` the part of the day.
 */

/** How a person comes across, from their traits: what colours their greetings and their lines. */
export type Temper = 'warm' | 'curt' | 'gloomy' | 'timid' | 'pious' | 'proud' | 'sly' | 'plain';

const TEMPERS: [Temper, RegExp][] = [
  ['warm', /Gregarious|Charming|Generous|Trusting/], ['curt', /Wrathful|Cruel|Diligent/], ['gloomy', /Melancholy|Cynical|Sickly/], ['timid', /Shy|Craven|Paranoid/],
  ['pious', /Pious|Zealous/], ['proud', /Ambitious|Brave|Scholarly/], ['sly', /Cunning|Greedy/],
];
export const temperOf = (traits: string[]): Temper => TEMPERS.find(([, re]) => traits.some((t) => re.test(t)))?.[0] ?? 'plain';

export const GREET = {
  hostile: ['What do you want?', 'You. Of all people.', 'Say it and go.', 'I had hoped you were somebody else.', 'Keep your distance.'],
  cold: ['Oh. It is you.', 'Yes? Make it short.', 'I have nothing for you.', 'You again.', 'Well? What is it?', 'I was having a good {part}.'],
  friend: ['{you}! Good to see you.', '{you}! Come here, let me look at you.', '{you}, there you are. I was only just speaking of you.', '{you}! You look as though you have walked far.', 'Now the {part} is better. How are you, {you}?', '{you}! Tell me everything. Or tell me nothing, and stand here a while.'],
  known: ['Good {part} to you again.', 'Ah, a face I know. Good {part}.', 'Back again? Good.', 'Good {part}! Still in one piece, I see.', 'There you are. I wondered when you would come by.', 'Well met again.'],
  met: ['Good {part}.', 'We have spoken before, I think. Good {part}.', 'Yes, I remember you. Good {part}.', 'Good {part} to you.', 'You are still here, then. Good {part}.'],
  stranger: ['Good {part}, stranger.', 'Good {part}, stranger. Are you lost?', 'A stranger, are you? Good {part}.', 'I do not know your face, stranger. Good {part}.', 'Good {part}, stranger. You have the road on your boots.', 'Hello there, stranger. What can I do for you?', 'Good {part}, stranger. From far off, by the look of you?'],
};

/** Greetings of a temper, for a stranger or one hardly known; said about half the time in place of the plain ones. */
export const TEMPER_GREET: Record<Exclude<Temper, 'plain'>, string[]> = {
  warm: ['Good {part}, good {part}! And who is this, then?', 'Well now, somebody new! Good {part}, stranger.', 'Hello, hello! Stop a while, stranger, you make the street look better.'],
  curt: ['Yes, stranger?', 'What is it, stranger? Quickly.', 'Speak up, stranger. I have not got all {part}.'],
  gloomy: ['Good {part}, stranger, if you find it so.', 'Another {part}, stranger. They do keep coming.', 'Is it {part} already? Well, stranger. It will be over soon enough.'],
  timid: ['Oh! I did not see you there, stranger.', 'Good... good {part}, stranger. Do you want something?', 'I have not done anything, stranger. Good {part}.'],
  pious: ['The gods\' peace on you, stranger.', 'Good {part}, stranger, and a blessing on your road.', 'Heaven sends us strangers, they say. Good {part}.'],
  proud: ['You may speak, stranger. Good {part}.', 'Good {part}, stranger. You will know me by name, I expect.', 'Stranger. You have picked the right person to talk to.'],
  sly: ['Good {part}, stranger. New here? With a purse of your own?', 'Well, stranger. What is it worth to you, this {part}?', 'Good {part}, stranger. I notice people. I noticed you.'],
};

/** Greetings of a walk of life (a plan's template), for any not on bad terms or a friend. */
export const TEMPLATE_GREET: Record<string, string[]> = {
  beggar: ['Bless you, traveller.', 'A kind face at last. Bless you.', 'Spare a thought, traveller. Or a copper; I have thoughts of my own.'],
  guard: ['Hold there. What is your business?', 'You there. Where are you bound?', 'Stand where I can see your hands. Good. What is it?', 'Keep it civil and keep it moving. What do you want?'],
  child: ['Who are you?', 'Are you from far away?', 'Is that a real sword? Have you got one?', 'I am not lost. I live here.', 'You talk funny. Say something else.'],
  elder: ['Good {part}, young one.', 'Speak up; my ears have retired before the rest of me.', 'Come closer. No, closer. Ah. Good {part}.', 'Good {part}. You remind me of someone. He is dead.'],
};

export const NIGHT_GREET = ['You are out late.', 'Honest folk are abed at this hour. What does that make us?', 'Who goes about at this time of night?', 'Keep your voice down. People are sleeping.'];
export const RAIN_GREET = ['Get in out of the wet, why do you not?', 'Fine weather for ducks. What is it?', 'You are dripping. Good {part} all the same.'];

/** Lines by trade (a pattern of the trade), while at work: the first that fits. */
export const AT_WORK: [RegExp, string[]][] = [
  [/goldsmith|silversmith|jeweller|lapidary/, ['Everything has its price, and I have a small hammer for finding it.', 'Do not breathe on the scales.', 'People bring me rings to sell and never say why. I never ask.', 'Gold is easy. It is the customers that need heat.']],
  [/smith|founder|armourer|cutler/, ['Mind the sparks.', 'The iron will not wait while it is hot.', 'Horseshoes, nails, hinges: whatever you need, I can make it.', 'Everybody wants a sword. Nobody wants to pay for the nails that hold up their roof.', 'If it glows, do not touch it. You would be surprised how often I say that.', 'Good charcoal is half the work, and more than half the cost.', 'My father had this anvil. He had this elbow, too.']],
  [/baker/, ['The next batch is nearly out of the oven.', 'Up before the sun, every day of the year.', 'They complain of the price, and then they complain that there is none left.', 'You can tell a town by its bread. Do not tell me what you think of ours.', 'The secret is time. The other secret is not telling people there is a secret.', 'Flour in my hair, flour in my bed. I sneeze dough.']],
  [/cooper/, ['Barrels, tubs and buckets, all tight as a drum.', 'The staves will not hoop themselves.', 'A barrel is only wood that has been talked into it.', 'Nobody thanks a cooper until the ale leaks.', 'I can tell what was in a cask by the smell, and how long ago, and whether they paid for it.']],
  [/shipwright|boatwright|net-mender|sailmaker/, ['She will float. They mostly float.', 'Salt gets into everything: rope, bread, marriages.', 'Every captain wants her finished by the tide. It is always the same tide.', 'Tar, oakum and bad language, that is a boat.']],
  [/carpenter|joiner|wheelwright|sawyer|thatcher/, ['Measure twice, cut once.', 'Good seasoned oak is hard to come by this year.', 'That is not crooked. That is how the house is.', 'I have made cradles and coffins this week, and charged the same for both.', 'A wheel is a promise that the road will be kind. I sell a great many wheels.', 'Count my fingers. Go on. All of them, and thirty years at it.']],
  [/mason|bricklayer|tiler/, ['Stone does what it likes. You have to want the same thing.', 'This wall will be here when we are not. That is either a comfort or it is not.', 'They want it by the feast day. They never say which year.', 'Mind your feet; what falls here does not bounce.']],
  [/tailor|seamstress|weaver|spinner|draper|dyer|fuller/, ['Fine cloth, if you have the coin.', 'My eyes are not what they were for this close work.', 'I have seen what people wear under it. I say nothing.', 'That cuff of yours has been mended by somebody in a temper.', 'A hundred ells for the temple, and they want it in a week. Then they will leave it in a chest.', 'You can always let a coat out. It is letting the owner know that is hard.']],
  [/cobbler|shoemaker|tanner|saddler|leather/, ['Look after your feet, and they will take you away from here.', 'You walk on the outside of your heel. I am sorry. I cannot stop noticing.', 'You get used to the smell. Your friends do not.', 'Good hide is dear. The cow thought so too.']],
  [/butcher|fishmonger/, ['Fresh this morning.', 'Mind the floor; it is slippery.', 'Every dog in the street knows my name.', 'They ask for the best cut, and then what the worst one costs.', 'Do not look so pale. It cannot see you.']],
  [/miller/, ['They say all millers cheat. I say all farmers count badly.', 'She turns when there is wind, and I sleep when there is none.', 'My ears have been full of that noise for so long that I hear the quiet.']],
  [/tavern|innkeeper|tapster|potboy|potgirl|serving|alewife|brewer/, ['Ale, a bite to eat, a bed for the night, if you have the coin.', 'It will be busy tonight.', 'I water nothing but the horses.', 'Everyone tells me their troubles. I tell mine to the barrels.', 'If they start singing, that is well enough. When they stop, get behind something.', 'You would not believe what gets left in the rooms. A leg, once. Wooden, but still.']],
  [/priest|acolyte|monk|nun|prior|sexton|shrine|friar/, ['The gods keep you.', 'The doors of the temple are open to all.', 'People come for the comfort and stay out of the rain. We do not mind which.', 'I have been asked today to bless a marriage, a cow and a lawsuit.', 'It is a quiet life, apart from the dying.', 'Candles are dearer every year, and so is sin.']],
  [/hunter|trapper|fowler|gamekeeper|forester/, ['Walk softer. You scared off my supper from here to the river.', 'It is all waiting. The arrow is the short part.', 'The woods are talking today. Nothing good, but they are talking.', 'You smell of town. So do I, now. It takes three days to wash off.', 'There is always something out there that knows it better than I do.']],
  [/fisher|angler|mudlark/, ['They are not biting. They are thinking about it.', 'Up before the light and home smelling of it.', 'The one that got away was bigger. It is always bigger; that is how it got away.', 'You learn patience, or you learn another trade.']],
  [/herbalist|apothecary|wise woman|cunning|midwife|healer/, ['Do not touch that. Or that. That one is all right.', 'They come when it is too late, and are cross that it is too late.', 'Half of it is the herb. The other half is somebody taking an interest.', 'Wash your hands. No, I mean it. Wash them.', 'I dug this root at midnight. It makes no difference, but people ask.']],
  [/physician|surgeon|barber|leech/, ['Show me your tongue. No? Force of habit.', 'Most things get better. The rest is my reputation.', 'If it hurts, that is you. If it stops hurting altogether, call me.', 'I am sharp, I am quick, and I have a bucket.']],
  [/alchemist|glassblower/, ['If it goes green, hold your breath. If it goes black, run.', 'I did have eyebrows.', 'It is very nearly gold. It has been very nearly gold for eleven years.', 'Do not mind the smell. Mind the lack of one.']],
  [/miner|quarry|collier|charcoal|digger/, ['You stop noticing the dark. You do not stop noticing the creaking.', 'It is warm down there in winter. That is the good part. I have told you the good part.', 'Black outside, black inside. I cough up what others burn.', 'When the rats leave, we leave. We do not stop to ask them.']],
  [/guard|soldier|man-at-arms|woman-at-arms|sergeant|captain|turnkey|warden|watch/, ['Move along, and keep the peace.', 'Quiet today. Let us hope it stays that way.', 'Eight hours standing, and what hurts is the hat.', 'If you see anything, tell me. If you did anything, tell me sooner.', 'They gave me a whistle. I had asked for boots.', 'I have broken up three fights this week, two of them my cousin.', 'Everybody walks a little straighter when I look at them. You did.']],
  [/carter|porter|stevedore|dockhand|drover/, ['Out of the way of the load, friend.', 'Heavy work, and poor pay for it.', 'It is always wanted on the far side of town, and always uphill.', 'My back tells the weather better than the priest does.', 'I do not ask what is in them. I only ask whether it is this way up.', 'The ox is the clever one of the two of us. It lies down when it is tired.']],
  [/sailor|mariner|boatswain|ferry|boatman|boatwoman/, ['The ground is moving. No? It will stop in a day or two.', 'On land I drink; at sea I promise not to.', 'I have been to the edge of the chart. There is more water.', 'Never whistle on a deck. Never say why, either.']],
  [/beggar|rag-picker/, ['A copper for the hungry?', 'Alms, for pity\'s sake.', 'I had a trade once. It is a long story, and it costs a copper.', 'You would be surprised what people drop. You would be surprised what they do not pick up.', 'This is my corner. I have it in writing, but I cannot read.']],
  [/hawker|pedlar|tinker/, ['Ribbons, pins and needles! Fresh apples!', 'Best prices in the market, I promise you.', 'You have the look of someone who needs a comb.', 'I have walked from here to there and back, and I sold more there.', 'Only the one left! There were only ever the one, but there is one left!']],
  [/shepherd|swineherd|cowherd|goatherd|dairy/, ['Sheep spend their lives looking for new ways to die.', 'I know every one of them by its face. They know me by my dinner.', 'Something had one of mine in the night. I found the wool.', 'People say it is peaceful. People do not do the lambing.']],
  [/farmer|plough|cottar|gardener|vine|hedger|beekeeper|grape/, ['The weather will make or break us this year.', 'Plenty of work, never enough hands.', 'A third to the lord, a tenth to the temple, a share to the crows. We have what the crows leave.', 'You can lean on that gate. I have leaned on it for forty years.', 'The soil here is good. It is under the stones.', 'Rain is late, or it is early. I have never met it on time.']],
  [/money-?lender|banker|changer/, ['A little now, and a little more later. It is the later that people forget.', 'I am the most popular man in the street, one day in thirty.', 'Everything has its price. That is not a saying, it is a ledger.']],
  [/merchant|factor|trader|shopkeeper|chandler|grocer|shipowner/, ['Trade is slow this season.', 'Everything has its price.', 'Buy it where it is made and sell it where it is missed. The rest is mules.', 'Three days late, and half of it wet. That is a good caravan, these days.', 'If you must be robbed, be robbed on the way there. Not on the way back.', 'I have a cousin in every port. I would not trust one of them with a candle.']],
  [/lawyer|notary|alderman|reeve|bailiff|beadle/, ['Say nothing until I tell you to. That is free.', 'There are two sides to it, and I have been paid by one.', 'It is quite simple, and it will take a year.', 'Everyone wants justice until they see the fees.']],
  [/clerk|scribe|scrivener|copyist|librarian|scholar|teacher|student|tutor/, ['Forgive me, I must finish this before the light goes.', 'Ink, parchment and patience.', 'There is a mistake in line four. It has been there for two hundred years. I have to copy it.', 'I know nine words for snow, and I have no coat.', 'If you find a book, bring it to me. If it is burning, bring it faster.', 'I was right about it. Nobody came to hear me be right.']],
  [/mage|wizard|astrologer|enchanter/, ['Do not stand in the circle. You are standing in the circle.', 'People expect a hat.', 'The stars are quite clear about it. It is the people who are cloudy.', 'It is mostly washing up. They never tell you that.']],
  [/servant|maid|cook|scullion|steward|footman|groom|nurse|laundress|washer/, ['The household does not run itself.', 'Excuse me, I have work to do.', 'I hear everything and I have heard nothing.', 'They ring, I come. One day I shall ring.', 'Up the stairs, down the stairs. If I had gone in a straight line I would be in another country.', 'She wants the good plates out. Somebody is getting married or somebody is getting ruined.']],
  [/minstrel|musician|player|bard|dancer|acrobat/, ['I know a song about you. I know a song about everyone; I change the name.', 'They throw coins if it is good. They throw other things as well.', 'The lute is out of tune, but so are the audience.']],
  [/gravedigger|night-soil|rat-catcher|street sweeper|hangman|executioner/, ['Somebody has to. That is what they say to me, crossing the street.', 'Steady work. It never runs out.', 'You get used to it. Then you go home, and they have not got used to it.', 'I meet everybody, sooner or later.']],
];

/** Where one on the way is bound. */
export const GOING: Record<string, string[]> = {
  market: ['I cannot stop; I am off to the market.', 'To the market, before the good ones are gone.', 'Market. If I do not go now, there will be nothing but turnips.'],
  tavern: ['Off to the tavern. Join me, if you like.', 'To the tavern, and do not tell them at home.', 'The tavern. It has been that sort of day.'],
  temple: ['I am on my way to the temple.', 'To the temple. I have something to be sorry for.', 'The temple. My mother used to go for all of us; now it is my turn.'],
  home: ['Home, at last.', 'Home. My feet decided before I did.', 'Home, if they have left me anything to eat.'],
  bed: ['Home to bed.', 'To bed, and nobody is to wake me.'],
  table: ['Home for a meal.', 'To eat. I can smell it from here, or I am imagining it.'],
  work: ['I am late for work.', 'To work. Somebody has to.', 'Work. They dock you for stopping to talk, you know.'],
  out: ['Off to work.', 'Out to work, while the light holds.'],
  warehouse: ['Off to fetch a load.', 'To the warehouse, and back, and to the warehouse again.'],
  gate: ['Off to the gate with a load.', 'To the gate. They will want to look in every sack.'],
  square: ['Off for a breath of air in the square.', 'To the square, to see who is there and what they are wearing.'],
};

/** By season, out of doors or talking of the days. */
export const SEASON: Record<string, string[]> = {
  spring: ['The first warm days, and everyone has gone soft in the head.', 'Mud up to the knee, and flowers on top of it. That is spring.', 'The larder is at its emptiest now, when everything looks so green. It is a cruel joke.', 'The swallows are back. They had more sense than to spend the winter here.'],
  summer: ['Too hot to work, too light to sleep.', 'Milk turns before you get it home, this weather.', 'The days are so long that I get tired of myself.', 'Drink from the well, not from the river. Not in summer.'],
  autumn: ['Get your wood in. I tell everyone; nobody does.', 'The nights are drawing in. You can smell it.', 'Everything is ripe at once, and then nothing is, for months.', 'The leaves come down, and you can see what the neighbours have been doing.'],
  winter: ['Cold enough to make a dog think.', 'I have on everything I own.', 'We are down to salt pork and stories, and I have heard the stories.', 'It is the dark, more than the cold. You eat your breakfast by candle and your supper by the same candle.'],
};

export const ERRAND = ['Prices are up again.', 'The bread is dearer every week.', 'I came out for eggs. I have been told four secrets, and I have no eggs.', 'They have moved the onions. Why would you move the onions?', 'Do not buy from the end stall. I say no more. The end one.'];
export const LEISURE = ['Sit down; the ale is not bad tonight.', 'One more, and then I go home. I said that before this one.', 'Do not mind him, he always sings that.', 'I am not drinking. I am sitting next to someone who is, and helping.'];
export const MEAL = ['You have caught us at our meal.', 'There is soup. There is always soup.', 'Stand there if you must, but do not look at it like that.'];
export const HOME = ['I had only just sat down.', 'Mind the step. Everyone minds it afterwards.', 'It is not much, but it is dry, mostly.'];
export const RAIN = ['Filthy weather.', 'It has found the hole in my roof. It finds it every time.', 'Rain. The frogs are pleased.', 'My knee told me yesterday.'];
export const CHILD = ['Are you a soldier?', 'Mother says I must not talk to strangers.', 'I can hold my breath longer than anyone. Watch.', 'There is a dead bird behind the wall. Do you want to see it?', 'When I am big I am going to go where you came from.', 'I had a tooth out. It is in a box.', 'My brother says there is a thing in the well.'];
export const ELDER = ['In my day the winters were colder.', 'Sit a while, if your legs are young enough to get up again.', 'I have buried two wells and three priests.', 'They tell me it is a new street. It is the old street with new people falling over in it.', 'I used to know what that hill was called.', 'I remember when that was a field. I remember when I could run across it.'];
export const PLAIN = ['A fair day to you.', 'Can I help you?', 'Mind how you go.', 'I have nothing to complain of. It is most unsettling.', 'You are the first today who has stopped to ask.', 'We get by. That is what we do here: we get by.', 'It is a quiet enough place, if you do not listen.'];

/** The words of one too busy to stop, by temper; some say nothing at all (`null`). */
export const BUSY: Record<Temper, (string | null)[]> = {
  plain: ['Not now. I have work to do.', 'I cannot stop. Later, perhaps.', 'You find me at a bad time. Come back in an hour.', null],
  warm: ['Oh, I would love to, but I am up to my ears. Come back later!', 'Later, later! Any other time, I promise you.'],
  curt: ['No.', 'Can you not see I am working?', null, null],
  gloomy: ['What would be the use? I am busy.', 'Not now. Not later either, I dare say.', null],
  timid: ['I... no. I am sorry. They are waiting for me.', 'Please, I shall be in trouble.', null],
  pious: ['The work of the day first. Go in peace.', 'Another time, if heaven allows one.'],
  proud: ['My time is spoken for.', 'You may try again when I am less in demand.', null],
  sly: ['Time is money, and you have shown me neither.', 'Busy. Unless it is worth my while?'],
};

export const FAREWELL = {
  warm: ['Go well.', 'Safe road to you.', 'Come by again. I mean it.', 'Mind yourself out there.', 'Go well, and go round the puddles.'],
  plain: ['Good day.', 'Good day to you.', 'Off you go, then.', 'Mind how you go.', 'Well. Back to it.', 'Goodbye, then.'],
  cold: ['At last.', 'Good.', 'Do not hurry back.'],
};
export const NO_MORE = ['There is not much more to tell.', 'That is the whole of it.', 'You could write it on a thumb.', 'I will not bore you with the rest. There is no rest.'];
export const NO_NEWS = ['Nothing new that I have heard.', 'Nothing. It is always nothing, until it is something.', 'You have had all I know.', 'If there is news, it has not got as far as me.'];
export const INSULTS = ['I have nothing to say to you.', 'Get away from me.', 'Find someone else to pester.', 'You have some nerve, speaking to me.', 'I would sooner talk to the wall. The wall has manners.', 'Is there no other street you could stand in?'];
export const LOOK_ABOUT = ['Look about you; you have eyes.', 'Walk until you fall over it.', 'What is near here? The way out.'];
export const NO_GOSSIP = ['I do not gossip with strangers.', 'Ask someone who likes you.', 'News? You are the news, and it is not good.'];
