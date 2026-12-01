# Playing

[Documentation index](../README.md#documentation).

Flies opens from black onto the fly in its home place, and eases into Play
about a second later. There is no loading screen: in a browser, while the
brain downloads and wakes, the world and the fly are on screen and a small
pill at the bottom measures the download (a moving bead while the brain is
built, which can't be measured). The fly waits, doing nothing of its own,
until its brain runs; the tools work meanwhile. If the brain can't wake, a
panel says why with **Try again**. Take the fly to other places in solo play
or join a shared room. After 20 minutes or more away, a small welcome-back
card tells what the away sums know when you enter Play: the time away, the
hours it slept by its clock, a need that is now notable, the next envelope
in reach and the day's three. The corner pictures step back while it shows.
It appears once for that absence and slides away by itself. For the rest of
that visit, the first time the fly walks onto each kind of piece you built,
a small print says so ("On your ramp"); it adds nothing to the notebook.

## Arrival

The first launch (`apps/web/src/arrival.ts`): from black, the picnic table
at the hour it is, then the camera moves down from the whole place to the
fly. A card rises with the fly's portrait and a suggested name: Select (or
a tap on the check) keeps it; the pencil, or a tap on the name, types
another (the Apple TV's keyboard, a browser's keys, a phone's keyboard).
Back keeps the name shown. Named before the brain is awake (in a browser on
a slow connection), the world waits, calm, with the download pill; any press
goes into Play to look round. Once the brain runs, Play begins and the name
lands on the badge with a little burst of sparkle. A moment later the Ring
opens by itself on sugar, beside the fly and clear of it (below it on a tall
screen), with the button that takes it shown over the sugar (the remote's
clickpad lit, Enter, A, a tap, or a mouse's button lit). That one press drops
the sugar at the fly's mouth, and the camera eases round to its side. Closing
the Ring is fine: the hand holds sugar, and its button shows at the hand
until the fly has food, and again if ten seconds pass without a meal. Taking
something else from it is the player going their own way, and the arrival
ends there.

Whenever its brain makes it eat, its first notebook entry is that meal,
shown before any other sighting since the launch, once the fly has been
eating for a moment. Then the way Home is shown once: the Home button glows
for a pointer, or a small card at the top pairs Back's button with Home's
icon. The next time Home opens, the Notebook's tile glows once. The corner
pictures stay away during the arrival and come back six seconds after; other
prints, the Ring's own button and the picture of what's held beside the hand
wait 15 seconds.

A fly that is more than a day old, or has eaten in the notebook, has
arrived: existing players never see this. A fly met before names were
asked, still with the name it was given, is offered the name card once, a
moment into Play.

Later firsts are taught as they come, with the same glyph bubble where the
action is, until it has been done, and never with **Hints** off in Settings:
the first piece built (at its ghost), the first picture (at the fly), the
first companion followed (at its dot, for a pointer), and coming back from
the first screensaver.

## Home

In Play, press Back (Escape on the keyboard, B on a pad) or tap the Home
button at the top right while pointing. Home shows eight tiles over the
world. The fly keeps living behind them.

| Tile | Opens |
| --- | --- |
| Your fly | [Fly book](#your-flies) |
| Notebook | [Notebook](#notebook) |
| Album | [Album](#album) |
| Places | [Postcards, travel and choosing a home](places.md) |
| Lessons | [Lessons](#lessons) |
| Visit | [Online](online.md#playing) where supported, or Coming soon |
| Watch | The [screensaver](#screensaver-and-displays), at once |
| Settings | [Settings](#settings) |

Use the arrows and Select, or tap a tile. A tile opening a screen grows
into it over about 0.45 seconds. Back goes up one level. At Home, Back
returns to Play in the browser and on iPhone and iPad. On Apple TV, Back
from Home leaves the app. Play/Pause (Space or Tab on a keyboard, Y or Start on a pad) returns to
Play from any of these screens. Input wakes Watch into Play.

## Your flies

Choose **Your fly** on Home or tap the followed fly's badge in Play to open
its book for its portrait, name and profile. Tap a companion's dot in the
badge to follow that fly.
**Needs** shows hunger, thirst, crop fullness and sleep pressure from its
body, along with how long it has been awake or asleep. **Today** counts what
it has done since midnight. **Memories** shows wiring changes for smells
that reached its antennae. A line joins smells whose readings share wiring.

In **Companions**, add, name, follow or let a fly rest. Up to four flies live
here together, or three on Apple TV. Each keeps its own record, even while
resting off the table. The camera, pointer, eyes, nervous system, stats and
journal follow the fly you choose. All living flies see and meet each other,
share a pantry and feel the world and the tools where they are. At an online
table the room seats as many as it has room for.

## Lessons

**Lessons** on Home lists the five smells the scent drops give off (banana,
ripe fruit, vinegar, fly food and soda), each with its memory reading as the
fly book shows it (sugar-linked and fright-linked wiring), a check if the fly
has met it, and two lessons: **sweet** pairs the smell with sugar,
**fright** with the ball. They need the scent drops, which the notebook
unlocks when the fly first arrives at the kitchen, or at 8 sightings (not
counting the quiet ones every fly gives by itself); until then the screen
shows that moment and the count. A
lesson needs the brain awake, and the fly at its own place rather than at a
table with others.

A lesson runs in Play. The game sets the smell's scent drop beside the fly,
puts sugar or the ball in your hand, and marks the spot just ahead of its
mouth with a ring of dashes that follows it: drop the sugar there, or swoop
the ball at it. With the lesson’s tool in hand, the remote’s clickpad
centre acts at the mark. The camera keeps the fly and mark together and
makes room for the ball as it gets close. Should the fly walk off, the
drop is set down by it again.
A strip at the top shows the smell, plus the sugar or the ball, and the
lesson's progress. The smell's bubble lights while the smell is at the
antennae, and the bar under it is the Kenyon cells' eligibility in the
brain's learning rule ([Learning](../packages/brain/README.md#learning)):
full while they fire with the smell at the antennae, draining over about 2
seconds after. The brain reports all the Kenyon cells' rate, not one smell's,
so they count as the lesson's smell's only while it is there. The sugar's or
ball's bubble lights while the sugar is tasted or the ball swoops, and glows
with the teaching dopamine neurons' rate. A pairing is those neurons firing
within that window: PAM (the cells sugar teaches through) for 5 seconds in
all, or PPL1 (the loom-responsive ones) answering 5 swoops. Each pairing pops
and sparkles. A lesson ends at that, after 75 seconds, or with Back (or the
close button when pointing). Nothing in it decides what the fly learns; the
brain's rule does that, lesson or not. New sightings wait for it to end.

Beside the fly (over it, on a phone held upright), a brain lens shows its
mushroom bodies from above. They glow with its Kenyon cells' firing, on a
log scale from 0.01 to 1 Hz since one smell fires a hundred times as many as
another, and the PAM and PPL1 dopamine neurons glow at their true cell
bodies with their own rates. The lens labels the three rates Smell, Reward
and Fright. Press Down or tap Brain lens to see the cell names.
These are display-only readouts of the brain. Under sugar, PAM fires from a
labelled stand-in, sugar's taste driving it as the wiring here doesn't
([Learning](../packages/brain/README.md#learning), Reward and punishment);
PPL1 answers the ball's loom through the wiring.

When the lesson ends, its drop is taken away, and with a sweet lesson the
sugar dropped during it: sugar left under the mouth while the smell's cells
are still eligible would go on teaching, many times what the lesson did, so
that one lesson would be the whole climb rather than a step of it. The lesson
settles for 5 seconds before the game asks the brain for its
memory: the smell's cells stay eligible for a few seconds, and a smell going
away makes PPL1-γ1 fire for 2 to 5 seconds, which teaches as well. The lens
fades as the result card rises. The card shows the measured progress and
"Reading its wiring" while it waits, and can be put away once the reading
arrives. It then shows
the smell's reading before the lesson and after it, and under it any other
smells whose readings moved too, which happens when smells share Kenyon
cells. A change of less than a point in the taught reading is called a tiny
change, with its size; none is called no change. **Again** repeats the
lesson. The notebook's memory entry comes as it does from any saved change.

These numbers say how much the smell's Kenyon cells' connections in those
compartments have weakened; they don't say what the fly will do. What
reaches behaviour from them is small (the README's Learning).

### What a lesson does

Measured on 30 November 2026 with `node scripts/lessons.ts --repeat 3`: the
browser build with the brain as WebAssembly, a fresh fly for each smell and
kind (hungry, at the picnic in the morning), each lesson three times on the
same fly. A scripted player dropped sugar on the mark whenever the fly wasn't
tasting any, or threw the ball while the smell's cells were eligible. Every
lesson reached its goal, in 5 to 55 seconds.

| Lesson | Round | Seconds | Sugar-linked | Fright-linked | Others that moved (sugar / fright) |
| --- | ---: | ---: | --- | --- | --- |
| Banana, sweet | 1 | 8 | 0% → 26.8% | 0% → 0.9% | vinegar 0%→11.9% / 0%→1.5%; fly food 0%→12.1% / 0%→0.4% |
| Banana, sweet | 2 | 26 | 26.8% → 55.2% | 0.9% → 17.3% | ripe fruit 0%→3.0% / 0.3%→1.3%; vinegar 11.9%→29.7% / 1.5%→23.7%; fly food 12.1%→27.6% / 0.4%→6.8% |
| Banana, sweet | 3 | 5 | 55.2% → 36.4% | 17.3% → 9.1% | ripe fruit 3.0%→0.4% / 1.3%→1.4%; vinegar 29.7%→20.8% / 23.7%→9.9%; fly food 27.6%→15.6% / 6.8%→3.1% |
| Banana, fright | 1 | 20 | 0% → 0% | 0% → 37.4% | ripe fruit 0%→0% / 0%→7.8%; vinegar 0%→0% / 0%→47.0%; fly food 0%→0% / 0%→16.5% |
| Banana, fright | 2 | 20 | 0% → 0% | 37.4% → 30.9% | ripe fruit 0%→0% / 7.8%→8.8%; vinegar 0%→0% / 47.0%→27.9%; fly food 0%→0% / 16.5%→12.8% |
| Banana, fright | 3 | 24 | 0% → 0% | 30.9% → 38.8% | ripe fruit 0%→0% / 8.8%→9.7%; vinegar 0%→0% / 27.9%→41.4%; fly food 0%→0% / 12.8%→14.7% |
| Ripe fruit, sweet | 1 | 5 | 0% → 77.5% | 0% → 0% | banana 0%→1.6% / 0%→0%; vinegar 0%→7.1% / 0%→0%; fly food 0%→3.8% / 0%→0% |
| Ripe fruit, sweet | 2 | 5 | 77.5% → 60.0% | 0% → 0% | banana 1.6%→4.0% / 0%→0%; vinegar 7.1%→17.8% / 0%→0%; fly food 3.8%→6.6% / 0%→0% |
| Ripe fruit, sweet | 3 | 5 | 60.0% → 65.6% | 0% → 4.5% | fly food 6.6%→8.9% / 0%→0.4% |
| Ripe fruit, fright | 1 | 55 | 0% → 0% | 0% → 43.2% | banana 0%→0% / 0%→1.3%; vinegar 0%→0% / 0%→5.0%; soda 0%→0% / 0%→1.2%; fly food 0%→0% / 0%→5.6% |
| Ripe fruit, fright | 2 | 19 | 0% → 0% | 43.2% → 47.2% | vinegar 0%→0% / 5.0%→3.5% |
| Ripe fruit, fright | 3 | 18 | 0% → 0% | 47.2% → 45.8% | vinegar 0%→0% / 3.5%→2.0% |
| Vinegar, sweet | 1 | 10 | 0% → 41.6% | 0% → 10.8% | ripe fruit 0%→0% / 0%→1.0%; banana 0%→8.8% / 0%→2.1%; fly food 0%→6.4% / 0%→1.1% |
| Vinegar, sweet | 2 | 5 | 41.6% → 52.8% | 10.8% → 8.6% | ripe fruit 0%→4.0% / 1.0%→1.0%; banana 8.8%→10.3% / 2.1%→1.6%; fly food 6.4%→8.2% / 1.1%→0.9% |
| Vinegar, sweet | 3 | 5 | 52.8% → 55.0% | 8.6% → 15.0% | ripe fruit 3.0%→5.3% / 1.0%→1.4%; banana 10.3%→10.9% / 1.6%→2.7%; fly food 8.2%→8.6% / 0.9%→1.5% |
| Vinegar, fright | 1 | 29 | 0% → 0% | 0% → 29.4% | ripe fruit 0%→0% / 0%→2.0%; banana 0%→0% / 0%→5.1%; fly food 0%→0% / 0%→2.8% |
| Vinegar, fright | 2 | 20 | 0% → 0% | 29.4% → 35.1% | ripe fruit 0%→0% / 2.0%→2.9%; banana 0%→0% / 5.1%→6.2%; fly food 0%→0% / 2.8%→3.3% |
| Vinegar, fright | 3 | 33 | 0% → 0% | 35.1% → 33.3% | — |
| Fly food, sweet | 1 | 21 | 0% → 32.6% | 0% → 9.1% | ripe fruit 0%→34.6% / 0%→4.5%; banana 0%→22.1% / 0%→5.0%; vinegar 0%→12.1% / 0%→6.8%; soda 0%→7.3% / 0%→2.2% |
| Fly food, sweet | 2 | 8 | 32.6% → 17.4% | 9.1% → 23.6% | ripe fruit 34.6%→26.1% / 4.5%→10.4%; banana 22.1%→14.0% / 5.0%→21.4%; vinegar 12.1%→9.6% / 6.8%→28.2%; soda 7.3%→7.0% / 2.2%→9.9% |
| Fly food, sweet | 3 | 5 | 17.4% → 45.7% | 23.6% → 17.1% | ripe fruit 26.1%→33.9% / 10.3%→8.6%; banana 14.0%→28.0% / 21.4%→11.4%; vinegar 9.6%→11.9% / 28.2%→6.6%; soda 7.0%→16.7% / 9.9%→7.2% |
| Fly food, fright | 1 | 22 | 0% → 0% | 0% → 22.8% | ripe fruit 0%→0% / 0%→9.5%; banana 0%→0% / 0%→19.7%; vinegar 0%→0% / 0%→27.1%; soda 0%→0% / 0%→6.3% |
| Fly food, fright | 2 | 16 | 0% → 0% | 22.8% → 33.5% | ripe fruit 0%→0% / 9.5%→18.0%; banana 0%→0% / 19.7%→27.1%; vinegar 0%→0% / 27.1%→40.0%; soda 0%→0% / 6.3%→8.2% |
| Fly food, fright | 3 | 16 | 0% → 0% | 33.5% → 32.9% | ripe fruit 0%→0% / 18.0%→17.1%; banana 0%→0% / 27.1%→26.6%; vinegar 0%→0% / 40.0%→37.3%; soda 0%→0% / 8.2%→9.1% |
| Soda, sweet | 1 | 8 | 0% → 41.5% | 0% → 2.0% | vinegar 0%→1.2% / 0%→0.6%; fly food 0%→5.1% / 0%→0.3% |
| Soda, sweet | 2 | 11 | 41.5% → 29.4% | 2.0% → 14.0% | vinegar 1.2%→0% / 0.6%→0.3%; fly food 5.1%→3.7% / 0.3%→1.2% |
| Soda, sweet | 3 | 5 | 29.4% → 29.1% | 14.0% → 13.7% | — |
| Soda, fright | 1 | 19 | 0% → 0% | 0% → 22.2% | vinegar 0%→0% / 0%→1.8%; fly food 0%→0% / 0%→1.4% |
| Soda, fright | 2 | 19 | 0% → 0% | 22.2% → 43.7% | vinegar 0%→0% / 1.8%→4.0%; fly food 0%→0% / 1.4%→2.7% |
| Soda, fright | 3 | 21 | 0% → 0% | 43.7% → 39.1% | vinegar 0%→0% / 4.0%→1.8% |

A lesson is a step. A fresh fly's first lesson moved the taught reading by 27
to 42 points with sugar (ripe fruit's, whose few sugar-linked connections go
quickly, by 78) and 22 to 43 with the ball. After three lessons the readings
were at 29 to 66% for sugar and 33 to 46% for the ball. They don't climb
steadily to the top: a lesson can take a reading back down (banana's
sugar-linked reading from 55.2% to 36.4% in its third), because the smell's cells firing
after the dopamine gives strength back, the rule's backward half, and the
readings settle where the two halves balance. Smells that share Kenyon cells
move together: a banana lesson moves vinegar's reading (vinegar's few cells
are nearly all banana's too) and the fly food's, whose smell has all five
odorants. A sweet lesson can also move the smell's fright-linked reading, by
up to 11 points in a first lesson here, from the smell going away at its end.

## Play

The fly's badge at the top left shows its enamel dot, what it is doing as an
icon, and an icon for each need while it is notable (hungry, thirsty,
sleepy). With companions, their dots sit beside it. Your hand is a glowing ring in the world. It waits in front of the
fly's mouth and drifts back there after 15 seconds without moving. The
In-hand carousel at the bottom shows what you hold and the neighbouring
kinds. The Sky slot also shows a weather bubble. The Home button appears
at the top right while pointing.

### The Ring

The Ring dims the world while the fly lives on. Its eight slots run
clockwise from the top. Number keys **1–8** take these slots in order.

| Slot | Kinds | Use |
| --- | --- | --- |
| Food | Sugar, honey, water, raspberry, coffee, bitter sugar, jam, banana, scent drops, clear dropped | Drop food where the hand is. Clear dropped removes your offerings, including those still falling. |
| Feather | Feather | Rest it on the fly for a light touch. Hold to stroke it. |
| Fingertip | Fingertip | Put it down or lift it. Moving it carries a fly standing on it. |
| Breeze | Gentle, strong | Hold to blow toward the hand. |
| Ball | Beach ball | Send it swooping at the spot. |
| Camera | Photo mode, From above, Fly's eyes, Inside it, Why? | Take a picture or choose a way of looking. |
| Build | | Arrange pieces and blueprints at home. |
| Sky | Now, morning, midday, golden hour, dusk, night | Choose the light. Select or tap the weather bubble to step the weather. |

Each slot remembers its kind during play. Raspberry, jam, banana, scent
drops and some building pieces appear once the [Notebook](#notebook)
unlocks them. See [Food](world.md#food) for what the fly senses from each
offering.

Open the Ring with Up or Play/Pause, or tap the centre of In hand. The
arrows move between slots. A remote swipe or a push of the pad's left
stick points to a slot in that direction. Select, Enter, A or a tap takes the
slot and closes the Ring. Back, Play/Pause or a tap outside closes it
without changing what's in hand.

### Controls in Play

| Remote | Pad | Keyboard | Does |
| --- | --- | --- | --- |
| Swipe | Left stick | | Move the hand. Turn the camera with Camera in hand. In Why?, move through the replay. |
| Select | A | Enter | Use what's in hand. Hold for Feather or Breeze. With Sky, step the weather. In Why?, switch between the summary and details. |
| Left / Right | D-pad Left / Right or shoulders | ← / → | Take the previous or next kind in the slot, wrapping at either end. |
| Up or Play/Pause | D-pad Up, Y or Start | ↑, Space or Tab | Open the Ring. |
| Down | D-pad Down or right stick press | ↓ | Step through Close, Follow, Wide, Whole place and From above. |
| Back | B | Escape | Open Home. |
| | Right stick, triggers | Q / E, W / S, + / − | Turn the camera round the fly, tilt it, or zoom. |
| | | R or Home | Return to Follow's distance and height. |

A tap or click in the world uses what's in hand. Drag to move the fingertip,
feather or breeze where it is held, or to turn the camera. Pinch or use the
wheel to zoom. A trackpad scroll turns the camera, as does dragging with
two fingers or with the right or middle mouse button outside the HUD.
Double-tap or double-click the air to return to Follow. In hand, tap a
neighbour to take that kind, or swipe horizontally or scroll to step through
the kinds.

On Home and other screens, tap or click the drawn controls. Arrows move
focus and Select activates it. After pointing, an arrow brings back the
focus ring. Use a screen's Back control to go up a level.

The hint beside In hand shows how to open the Ring and goes away after
you open it once. Settings → Controls → Hints turns it off. A pad that can rumble
(`apps/web/src/haptics.ts`) gives feedback for actions such as dropping food,
throwing the ball and holding the feather. Android can vibrate for the same
actions. The iPhone and iPad app plays its own haptics. Settings → Controls
→ Rumble turns pad and Android feedback off. Rumble is off in Watch.

### Build

Take Build from the Ring. The camera eases up over the work area, and
Back returns to the earlier view. Use Left and Right to pick from the
bottom palette. Pieces are grouped into dishes and tiles, nature, walls and
ramps, and blueprints. The preview snaps to a grid. It turns red and shows a
reason icon when the spot is blocked.

On the remote, click to place a piece or pick one up. Up turns an eighth,
Down toggles removal, and Play/Pause undoes. The pad uses A, B and Y for
click, Back and undo, and the keyboard uses Enter, Escape and Space.

With a pointer or a finger, drag out of the palette to place a piece or drag
a built piece to move it. Use the curved arrow beside the preview to turn
it. Drop a held piece on the bin to remove it. The two arrows beside the
palette undo or redo an edit.

A blueprint goes down as one arrangement. Home keeps up to 40 pieces
between launches. Away from home, the Build slot offers to go home.
The fly can stand on the pieces, see them, and walk into them. Food dropped
into a dish lies in its well. [What you build](world.md#what-you-build)

### Photo mode and views

Take Camera from the Ring to enter Photo mode. Swipe or drag to frame a
shot. Up and Down, the triggers, a pinch or the wheel zoom. The ring on the
fly warms as it comes into frame, fills more of it, and faces the camera
with a clear view. Press Select or tap the world to take the picture.

The shutter flashes and the print lands in the viewfinder. It stays large
for a few seconds with its stars and a short framing note. Focus or hover
over it to keep it large. When the photo matches a notebook entry, its glyph
appears beside the book button. Use Right to reach the book and print, or
tap either. Pin the photo to make it the entry's picture, or open the print
in the Album to choose from all the entries it shows.

Back returns to the screen that opened Photo mode. In the Ring, focus Camera
to see its views. Press Up to enter them, then use Left or Right and Select.
Tap Camera to bring up the choices on touch. From above looks down on the
fly. Fly's eyes opens a larger view beside the fly, or above it on narrow
screens. Inside it shows the nervous system through the glass body.
[Why?](#why) replays its last seconds.

A launch starts with Food and sugar. The last framing is kept. A chosen
time of day or weather is kept for six hours, then it returns to Now so
the screensaver follows the clock and forecast. Sky's weather steps
through Now, clear, overcast, mist, rain, heavy rain, thunderstorm, snow
and sleet.

## Why?

**Camera → Why?** answers "why did it do that?" with what its nervous system
did, and nothing else (`apps/web/src/why/`). The game keeps the followed
fly's last six seconds all the time, 30 times a second: each region's firing
rate as the nervous-system display gets it, the rate of each group of neurons
a command is read from, the commands, every sense as its body sent it, and
what the body did with them. Choosing Why? takes a copy of that and plays it
back at a quarter of the speed, over and over. The first view shows a few
icons for the senses that rose, the nervous system glowing as it did, and the
recorded action. The timeline marks when the body acted. Select or tap
**More** for the In and Out bars and the firing rates of the highlighted
neurons. The nervous-system view uses the same drawing and glow as the
[corner panel](rendering.md#its-nervous-system). The model's song command
is absent from the table because play offers no way to elicit it.

What it plays is the most striking thing the body began in those seconds: a
take-off, then feeding, backing up, grooming, singing, a turn either way, and
walking; the latest of the same. Each is the body's own state, so it begins
where the body acted on a command (the take-off where the giant fiber passed
its threshold). Marked on it: that command's row in Out, and rings round the
somata of the neurons the brain package reads it from (DNp01 and the flight
power motor neurons for a take-off, MN9 for feeding, MDN for backing, DNg12
for grooming, pIP10 for song, the DNa02 of the side it turned to, DNg100 for
walking), brighter as they fired, with their rates on the timeline and their
names over it. Marked before it: each sense whose bar rose by a tenth in the
second and a half before, and each region where senses come in (the eyes'
pathway as far as the visual projection neurons, the antennae, the bristles,
the taste organs, the legs' and wings' sensors) whose glow rose by 0.15. The
light (a mean over both eyes, which a ball at one eye hardly moves), hunger
and thirst (which move over minutes) aren't picked; with its eyes open a ball looms in
its eyes' regions, not in the Loom bars, which carry only the loom felt with
them shut. While something is marked, the rest of the drawing glows at 0.35
of what was recorded, so the marked parts stand out; nothing is lit that
didn't fire. If it began nothing in those seconds, it shows what it is still
doing, without a run-up; if it did nothing at all, the last three seconds,
unmarked. That something rose first doesn't say it caused what followed:
Why? shows what came before and what fired.

It pauses nothing: the fly lives on behind the card, and its brain keeps
running. Going through it is the camera's gesture: a swipe on the remote with
Why? in hand, Q and E, a pad's right stick across, or a drag with a mouse
or finger. A drag to the right goes later, and the screen's width covers
the whole replay. You can also tap or click the timeline to jump to a
recorded moment. It holds for a moment and plays on. The accessibility mirror
reads the highlighted activity and recorded signals. Its Replay timeline
pauses at the selected sample, and Play replay resumes from there. Reduce
Motion opens the replay paused.

Change kinds or slots,
or press Down to return to the camera. Coming back to Why? takes a fresh copy.
The replay is never kept between launches. It is this device's own: nobody else at a table
sees it, and it sends nothing.

## The fingertip

**Finger** puts your fingertip in the fly's world (`apps/web/src/tools/finger.ts`): a
finger laid along the table, its rounded tip and nail, rising at the knuckle
toward a hand out of the picture, at the fly's scale (15 mm across, a fly 2.5 mm
long). Unlike the ring, it is really there: the fly's eyes see it, its body
bumps into it and stands on it, its antennae feel it as they feel any wall. It
comes in from above where your hand is, pointing at the fly, and is held a
little way up; Select (Enter, A, a click or a tap) puts it down on whatever is
under it, and again lifts it. Moving the hand moves it (a swipe, the left
stick, the mouse, a finger on the screen), as fast as your hand goes. It
stays where you leave it: unlike the ring it never drifts back to the fly,
which would carry a fly standing on it along, or press on one under it. It
never presses into anything: lowered onto the fly it comes to rest on its back
or its head, a light touch felt where it rests (its notum and wings, or that
side's eye: [the senses](simulation.md#the-flys-senses)), slid into it rides up
over it (a full touch), and slid onto a sugar cube or a crumb it rests on that.

Nothing about it steers the fly. A fly walks onto it if its brain walks it
there: on its feet over the finger's skin, it is standing on it. Lifted and
moved, the finger carries whoever stands on it (its feet stay where they
stand: the body's contact with a moving surface), and the fly feels the air
of being carried as wind and sees the world go by through its own eyes. Set
down, it walks off when its brain walks it off; and if it takes off from the
finger, it takes off. Put away (another tool, the screensaver), the finger
sets down where it is and lifts away once nothing stands on it.

One stand-in: the body walks up nothing steeper than 65° (Physics, in
[what the body adds](simulation.md#what-the-body-adds)), where a real fly's
feet climb a finger's side. So the finger's skin flares where it meets what it
rests on, as a pressed fingertip's pad spreads, and is never steeper than 61°:
drawn exactly as it is felt.

What its brain makes of it, measured on the real connectome:

- **Walking onto it.** A fly set down facing the finger, the edge of its tip
  4 mm ahead of its head, walked onto it in 0 of 5, 0 of 5 and 2 of 7 tries
  of up to a minute each, over 5 minutes of its life at 10:00, seeds 1 to 3
  (`node scripts/finger.ts`, its eyes given a ray-cast picture of the
  finger, the table and the sky). Most of that time it rests. A fly stood on
  it by hand in the game walked off 1 to 15 s after it was set down, in six
  runs. Carried on it lifted, in the last three runs it stayed on in 2 of 7
  tries, walked off its edge and fell in 4, and took off in 1
  (`apps/web/e2e/finger.e2e.ts`).
- **Seeing it.** Down in front of it, 6 to 13% of its facets see the finger
  (114 to 225 of 1,772 at midday, in eight runs). Its skin is drawn as skin
  reflects: about 0.6 of red light, a third of green and a quarter of blue
  (Anderson & Parrish 1981), so a fly's outer photoreceptors take 0.32 of a
  white's light from it, as they take 0.31 from real skin. A photograph's skin
  colour, the finger's first, gave them 0.43. In the eyes' picture, skin
  against the picnic table now has a contrast of 0.40, from 0.30 before.
  Real skin on white paint would give 0.58
  ([the eyes](simulation.md#the-eyes)); the picture loses some of it.
- **A fast finger.** Slid along the table at it at 600 mm/s and at 15 mm/s,
  from straight ahead, from its front right (70°) and from its right side
  (90°), three times each, in six runs: it took off in none of the 54 fast
  approaches, nor of the slow. Its looming detectors peaked at medians of
  0.8 to 3.9 Hz either way, and its giant fibre's escape command at 0.05 to
  0.28. The ball, in the same runs, drove them to 5.8 to 9.2 Hz. In this model
  a finger coming straight at its face doesn't startle it at any contrast,
  even black, because the looming detectors that face forward (LPLC2) hardly
  answer here. From its side one can, through LC4, if it is dark enough
  against what is behind it: a 12 mm disc at 600 mm/s and real skin's
  contrast (0.57) took it off for 2 of 6 seeds from its front right, and 0 of
  6 at the contrast skin had in the picture
  (`packages/brain/scripts/fingertip.ts`). Skin on the table, as the game's
  eyes see it, isn't dark enough. With its brain's eyes shut, the tip looms as the
  ball does, fully when fast and 0.26 when slow, and both drove escape to 1
  (`apps/web/tests/finger-loom.test.ts`).
- **Asleep under it.** A fly asleep (01:00, still five minutes), the finger
  held over it and lowered onto it: its round end resting on all of it, it
  was felt on its notum (0.40), its wings (0.08), its eyes (0.10) and the
  front of its head (0.13), and it slept on for the 20 s watched (one run;
  `apps/web/e2e/finger.e2e.ts`, (e)).

At a table with others, the finger is yours alone ([online](online.md#who-owns-what)).

## Camera

The camera in play (`apps/web/src/orbit.ts`) is a plain orbit round the
fly, on three numbers that only you change: how far round it is, how far up,
and how far out. A drag turns it round and up by the same amount for the same
distance dragged, every time, at every zoom, and stops when you stop; it can
go from just above the table to nearly overhead; a trackpad's two-finger
scroll turns it the same way. The wheel or a pinch brings it in or takes it out, from near enough for the fly
to fill the picture to the whole place, and changes nothing else: the fly
remains the tracking target and zoom leaves the field of view unchanged. HUD
layout and aspect changes can offset the target or alter the field of view. The
camera goes along with the fly, a little smoothed so a stride doesn't shake
the picture, but never turns by itself: not when the fly turns, not after a
while, not to find a better side. Where you leave it, it stays.

The camera follows your orbit through scenery. A prop or wall can block the
view of the fly as you turn or zoom past it.

Down steps through five framings on the same orbit. Follow is nominally
11 mm out, low over the table. In a historical TV-sized reference the fly
was about 170 pixels long in Follow, about twice that in Close and a third
in Wide. Framing depends on the screen's shape. Whole place goes out to the
side the screensaver films from. You can turn and zoom from any framing.
R, Home or a double-click or tap in the air returns to Follow's distance and
height, on the same side of the fly.

At the launch, behind Home, and in the screensaver, the cameraman
films the fly (`apps/web/src/cameraman.ts`). It moves when the fly has turned
its back for more than a second, something is in the way, or another
background fits the shot. A spring smooths the movement. When the fly walks
it keeps pace a little ahead, and when the fly jumps it pulls back and
widens. Play eases from the current shot into your orbit.

## Screensaver and displays

After a period without input in Play or Home, Watch takes over. Change the wait with Settings → Screensaver →
Starts after. It defaults to two minutes, with choices from 15 seconds to
five minutes and Never. Automatic Watch waits while the followed fly is
eating, while a lesson is running, and for a few seconds after a reward print.
Deliberate mouse movement wakes the screensaver.
In solo play, the screensaver stays in the current place by default. With
Settings → Screensaver → Places tour set to Each in turn, it carries the fly
to the next place after 20 minutes watched in one. Waking the screensaver
returns the fly to its solo destination ([The world](world.md)).
Its camera can take long slow shots of the
fly from one angle after another instead (Calm), or change them more often
(Lively), or keep the whole place in view with a slow drift (Whole place).
Activity sets how its day goes: Lively, the default, keeps it about through
the day and the evening and asleep in the small hours; Natural is a male
fly's day, busy round dawn and dusk, with a long midday siesta and the night
asleep ([Sleep and the daily rhythm](../README.md#sleep-and-the-daily-rhythm)).
Recognized game buttons, pointer gestures and deliberate mouse movement
bring the controls back; unrelated keyboard keys need not wake it. The wake
event is consumed, though held inputs can act on subsequent frames.
See [eye-picture details](simulation.md#the-eyes) and
[neural display details](rendering.md#its-nervous-system).

Watch shows the living scene without input cues, and keeps the HUD and
corner pictures hidden by default. To show a corner picture,
choose Settings → Display → Fly's eyes, Nervous system, or Stats. Choose
Screensaver to show one only in Watch, or Always to show it in both Play
and Watch. Build and the full camera views keep the corners clear.

On a new shot and at least once a minute, Watch fades any active corner
pictures and brings them back in another corner. The movement reduces
how long bright glass edges and lettering stay in one place on an OLED
screen. Burn-in remains possible. Corner size and Corner opacity adjust
how much space and brightness the pictures use. A picture fades when the
fly needs that part of the screen.

## Stats

Settings → Display → Stats shows a small panel (`apps/web/src/stats/`).
It starts off. Stats content chooses Its brain, Its day, Brain + day or
In and out. The brain view shows spikes a second, active neurons and speed
against real time, under a trace of the last twenty seconds. The day view
shows how far the fly walked, its meals, its take-offs, and its time flying
and grooming.
The day is counted from what the fly's life did (`life.ts`: its displacement while
on its feet, a meal on the first bite or when it resumes at the same serving
after at least ten seconds, each leap into the air, each
second it was flying or grooming), once each, kept across launches as
`flies.day` and begun again at midnight. It is the followed fly's: the first
in line, the same fly from launch to launch. The panel sits across the screen
from the other pictures, at the same edge (at the top left while you play),
and moves round with them; on a screen too narrow for that, under them; its
cells two to a row on a narrow screen, and its brain beside its day on a
short one. It retains the values and their units, without repeating the
behaviour caption. In and out is a bar for
each sense going into the brain as the body sends it (a loom at either eye,
touch, either antenna, wind, sweet, bitter, water, smell (the strongest odorant at either antenna), weight on its legs, a male's taste on
its front legs, wingbeat, its legs stepping (the faster side), and the light, the mean over every facet), and its hunger and thirst, and for each
command coming out (walk, steer, back up, escape, wings, groom, feed, sing),
with the firing rate of the neurons each is read from (DNg100, the two DNa02s,
MDN, DNp01, the flight motor neurons, DNg12, MN9, pIP10) in Hz: the senses beside the commands, under them on a narrow
screen, or split in two on a short one. It is drawn again only when a figure
or a bar it shows changes, at most four times a second.

## Notebook

Choose **Notebook** on Home to open the book. It records the first time one
of your flies does or encounters something, from taking a bite to landing
on a high perch. Each entry records
when it happened, which fly witnessed it and where. Each sighting comes from
what actually happened in the fly's life or surroundings. A well-framed
photo from the Album can become part of the entry. Browse chapters to find
unseen, seen and photographed entries, and open a sighting to see its
details or view its picture in the Album. A sighting has slots for seeing it,
seeing it in another place or at night, and keeping a three-star photo.
Meal entries require a sweet bite attributable to one fly. Shared tables
with confirmed food receipts account for bites across the whole device.

Sightings earn stamps and unlock foods, building pieces and places. Each
unlock follows a sighting that leads to it (`UNLOCKS` in
`apps/web/src/notebook/notebook.ts`): honey eaten opens jam, jam eaten opens
the kitchen, arriving at the kitchen opens the scent drops and the lessons,
the fly walking on a piece you built opens the next piece, and the fly
walking on a place's landmark (the kitchen's peach, the sill's sea glass,
the greenhouse's trowel, the lab's forceps) opens the next place. Each place
also opens on something a player who only watches sees at home: the fly's
first sleep opens the kitchen, a raindrop the windowsill, waking up the
greenhouse, a gull's shadow the lab, a passing leaf the restaurant. Each
also opens at a count of sightings, the slow way for everyone. There is one count everywhere: every sighting but the quiet ones.
What every fly does by itself in its first minutes (steps, a pause,
grooming, a takeoff, flight, a changed connection) is kept quietly: no
print, and it counts towards nothing. Rare sightings count like the rest
and are never needed. Each local day offers up to three
unseen sightings suited to where and when you start watching, from
different chapters. When all three are seen, the last one's print carries
the three and the day's stamp is pressed onto it; Home's card then shows
the stamp and tomorrow's three as silhouettes, which that day keeps. The
Notebook's first page has the week's days over the stamps, each with its
stamp when its three were seen, opening to a page of each week. Under
Today's sightings, **Next** lists the next sealed things with the moment
that opens each and the count (n/N); choose one to read both routes or
Try the moment. Locked places and the Lessons tile show the same.

A rare sighting's print is larger, framed in foil, and stays longer.

A new sighting seen in Play shows as a print of its snapshot, coming out of
the fly; a stamp it earned is pressed onto it; then it flies into the stack
of new pages at the top corner. An unlock opens from its envelope and its
food goes into your hand if you hold food and aren't in the middle of using
it, or else is what the Food slot gives next (a piece is chosen the next
time Build opens; a place or the lessons glow on Home). Rewards wait for Play with the
fly in view and nothing over it, and a print more than about 20 seconds
past its moment isn't played: it waits in the Notebook as new, counted on
the stack, and Home's Notebook tile glows, until the Notebook is opened.

## Album

Open **Album** on Home or inside the Notebook. It shows the fly’s prints, newest first. Filter them with **All**,
**Your photos** or **Firsts**. Use the arrows to find a print and Select to
open it. The focused or hovered print's full title and date appear below
the grid. An empty **Your photos** filter offers a shortcut to Photo mode.
Left and Right browse the open prints. With a pointer or a finger,
tap a print to open it and use the side arrows or swipe to browse. Swipe or
use the wheel to turn the gallery pages.

A print shows its date, place and fly. The stars on your photos reflect
framing, size, the direction the fly was facing, visibility and steadiness.
Open a linked notebook entry from the print. **Pin photo** lets you choose
which sighting this print represents.

Two kinds of picture are in it. The player's own, taken in Photo mode,
and the fly's firsts, each kept once in its life and pictured as it happens:
its first flight (a second of its wings beating in the air), its first meal of
each food, its first groom (half a second of it), the first time it walks
from one thing onto another, its first escape (its brain's escape command
taking it off), its first sleep, and its first visit to each place. Each is
read from what its life did (`apps/web/src/journal/moments.ts`, from the
same counts and activity the day's tally keeps), never from a guess at how it
felt. A first's picture is taken as the camera films it: the best-framed
frame of the next two and a half seconds, scored as your own photos are (the
fly's size, facing, not hidden, steady), or failing that the first frame
within ten seconds that shows the fly well: in front of the camera, clear of
the picture's edges, big enough to see, nothing fading over it. The frame
must still show the activity or subject. A company sighting needs both flies
visible and distinct. Arriving
somewhere, the picture waits three
seconds for the place to be seen. A first with no such frame in time is kept
with its icon instead. In Build, a separate follow camera frames the fly
while the builder's view stays in place. Pictures are read back
asynchronously and made into JPEGs a millisecond at a time. Your hand's
ring is left out of the frame, so it blinks out for that one frame.

Other players at a shared table cannot see the Album. A browser or mobile
album can keep up to 240 pictures, with player photos up to 960 pixels across.
The Apple TV keeps up to 16 pictures within its storage budget, with player
photos up to 448 pixels on the long side. The Album shows the count.
When space runs out, loose player photos go first, then pictures of firsts.
A first keeps its row even if its image goes. Attached photos have the
highest retention priority. A picture opened big offers **Save** on
download-capable hosts or **Share** as a postcard on touch devices that
offer file sharing.
**Remove** deletes a player photo and clears any notebook links to it after
confirmation. Each album belongs to the followed fly
([From launch to launch](simulation.md#from-launch-to-launch)).

## Settings

Choose Settings on Home. Use Left and Right to change groups from the
tabs, and Up and Down to move between rows. On a row, Left and Right
step through a choice or set a toggle. Select also flips a toggle. With a
pointer, tap a tab or row control. Drag or scroll to see more rows.

| Group | Rows |
| --- | --- |
| Screensaver | Starts after, Camera, Places tour, Real weather, Activity |
| Display | Fly's eyes, Nervous system, Stats, Stats content, Corner size, Corner opacity, X-ray, Pixels, Vision detail, Frame stats |
| Controls | Hints, Rumble |
| About | About Flies, iCloud and transfer |

Real weather appears where the host supplies outside weather. Places tour
appears when there is more than one place. About Flies
opens the app's credits and acknowledgements. iCloud and transfer opens
the sync and transfer controls where available.

<!-- docs-check: base apps/web/src -->

<!-- docs-check: base packages/body/src -->

<!-- docs-check: generated packages/brain/data/anatomy.bin -->
