# Game design

[Documentation index](../README.md#documentation).

This is the design that the game's screens, controls and progression are
built to. Where the game and this page disagree, one of them is a bug.
[Playing](playing.md) describes what is built; this page describes what it
is for and how each part should look, move and feel.

## The game

You keep a real fruit fly. You can't make it do anything. You can set up its
world, offer it things, and watch what its brain does with them. The game is
about **seeing** your fly live, **providing** for it, **building** it a home,
**discovering** everything a fly can do (a notebook you fill by seeing it
happen), and **shaping its memory** (what smells come to mean in its
wiring). Everything it does is real, so every page of the notebook is
something you actually saw.

### Pillars

1. **It's alive.** The fly is always there, always doing something of its
   own. The interface never covers it for long and never pretends for it.
2. **One hand.** You have one hand in its world, holding one thing at a
   time. What's in your hand is one gesture away on every device.
3. **Discover, don't grind.** Progress is a notebook of real sightings and
   what they unlock. There are no meters to fill, currencies or timers.
4. **Make it home.** Building is quick and tactile, and it matters to the
   fly: it walks on, climbs and bumps into what you build.
5. **Calm by default.** Few words. Icons, motion and the world say things
   first. It becomes a screensaver the moment you stop.

### What the game will never claim

The rules in [Architecture](architecture.md#rules) apply to every screen:

- No mood, affection, trust, happiness or boredom. Needs are the modelled
  hunger, thirst, crop fullness and sleep pressure, shown as what they are.
- A notebook entry is granted only from what really happened (the fly's
  life, body, world and brain commands), never from a press of a button.
- Teaching changes synapses, not behaviour. Memories are shown as what they
  are: changes in the wiring that carries a smell. The game never says the
  fly will now go to or avoid it.
- Rare things (walking onto the fingertip, dodging the ball at night) are
  celebrated as rare finds and never needed for progress.
- Nothing is asked for that the model can't do: song, drinking water,
  courtship, trained tricks, refusing bitter food, choosing what to groom.

## Structure

```
Launch ──► Play, beside your fly  ◄───────────────┐
             │  the Ring: what's in your hand      │
             │  Build mode · Photo mode · a Lesson │
             └─ Back ──► Home: tiles over the world┘
                  Fly · Notebook · Album · Places ·
                  Lessons · Visit · Watch · Settings
No input for a while ──► Watch (the screensaver) ──► any input ──► Play
```

- **Launch.** Straight into Play, the camera easing in from the
  cameraman's shot. After time away, a small card tells what the away
  sums really know, in icons and a few words: how long, that it slept,
  that it got hungry or thirsty when that need is now notable, the next
  envelope in reach, and the day's three. It slides away by itself, and the
  corner pictures step back while it shows. It never says the fly did
  anything else: no brain ran. While you watch afterwards, the first time
  the fly walks onto a piece you built, a small print says so ("On your
  tile"). The first launch is [Arrival](#arrival).
- **Back** goes up one level. From Play it opens Home; from Home it
  returns to Play. On Apple TV, Back on Home leaves for the system, as tvOS
  expects.

## Play

### The screen

- **Fly badge** (top left): the fly's enamel dot and name, and its activity
  as a small icon. A need icon (hungry, thirsty, sleepy) appears beside it
  only while that need is notable. With companions, their dots sit in a
  row; choosing one follows that fly.
- **The hand**: the crosshair on the table, the cursor in the fly's world.
  A mouse or a finger points instead.
- **In hand** (bottom centre): one glass bubble with what you hold, and its
  neighbouring kinds either side, smaller and dimmer, wrapping at the ends of the list.
  Pointing, the neighbours can be pressed, and the bubble opens the Ring.
- **Home button** (top right) for a pointer; the remote uses Back.
- The corner pictures (the fly's eyes, its nervous system) keep their
  settings.

### The Ring

A wheel of glass bubbles around the hand, with the held slot tinted aqua.
On a phone the same slots sit in two rows at the bottom, and Camera opens
its views in the same space. The world dims a little and the fly keeps living.
It has eight slots:

| Slot | Kinds | Using it |
| --- | --- | --- |
| Food | sugar, honey, water, raspberry, coffee, bitter sugar, then unlocked: jam, banana, scent drops; and Clear | drops it where the hand is |
| Feather | | resting on the fly is a light touch; holding strokes it |
| Fingertip | | sets down or lifts; carries whoever stands on it |
| Breeze | gentle, strong | hold to blow toward the hand |
| Ball | | it swoops at the spot |
| Camera | | Photo mode |
| Build | | Build mode |
| Sky | time of day, weather | steps each |

It opens with **Play/Pause** or **Up** on the remote, **Y** on a pad, **Tab**
on a keyboard, or the In-hand bubble when pointing. On the remote, a swipe
points at a slot as a stick would, and a click takes it. The arrows step
around it. Each slot remembers its kind.

### Controls in Play

| Remote | Pad | Keyboard | Does |
| --- | --- | --- | --- |
| swipe | left stick | mouse | move the hand |
| click | A | Enter | use what's in hand; hold for Feather and Breeze |
| Left / Right | d-pad | ← → | the kind before or after |
| Up, Play/Pause | Y | Tab, ↑ | the Ring |
| Down | right stick press | ↓ | the next framing: close, follow, wide, the whole place |
| Back | B | Escape | Home |
| | right stick, triggers | Q E W S, + − | turn the camera, bring it in or out |

Pointing: a tap or click uses what's in hand, a drag on the table carries
the hand (or turns the camera when nothing in hand needs dragging), a pinch
or the wheel zooms, and a double tap returns to Follow.

### Build mode

Entered from the Ring. The camera eases up to a builder's three-quarter
view, which can still be turned; leaving restores where it was.

- **Palette**: one strip of piece pictures along the bottom, in groups
  (dishes and tiles, nature, walls and ramps, blueprints). Left and Right
  pick a piece. Holding either button skips to the next group. Its glass
  ghost follows the hand on the grid and turns red
  where it can't go, with an icon beside it saying why (the fly, food, a
  slope, the edge, full).
- Click sets it down. **Up** turns it an eighth. Click on a piece you've
  built picks it up, so it can be put down elsewhere. **Down** toggles
  removing. **Play/Pause** undoes. Hold it to centre on the fly. Back leaves.
- Pointing: tap a group or swipe along the palette to browse. Drag a
  piece out of the palette to set it down, or drag a built piece to move
  it. Turn, the bin, and Undo are beside the palette. The centre-on-fly
  button is in the upper left.
- **Blueprints**: ready-made arrangements (a path, a garden, a maze),
  placed as one ghost.
- A small counter (14/40). Pieces land with a little squash and settle;
  removing one pops it.
- Away from home, Build shows a house and offers to go home.

### Photo mode

Entered from the Ring. The HUD gives way to a viewfinder: thin corners and a
zoom bar. Swipe or drag turns, Up/Down or a pinch zooms, click takes the
picture. A print drops into the corner. If the fly was doing something the
notebook records, the photo can go on that entry with a score of one to
three stars, for the picture only: the fly in frame, big enough, facing the
camera, not hidden.

## Notebook

The notebook (`apps/web/src/notebook/`) is everything your fly can do or
meet, in chapters: meals, on its feet, in the air, resting, weather and
visitors, your hand, together, places, memories. Each entry has three
states:

1. **Unseen**: a silhouette, "? ? ?", and a short hint for where to look.
2. **Seen**: its picture (from the moment, when well framed) or icon, the
   date, and which fly.
3. **Photographed**: your own photo of it, with its stars.

It is a book: a two-page spread, entries as pictures in a grid, the count
(38/65) in the corner, chapters as tabs.

- **Stamps** mark milestones (the first entry, 10, 25, 50, a whole chapter,
  a whole place, a day's three sightings). They're round emblems in a list,
  grey until earned; choosing one shows how it was earned.
- **Today's sightings**: three entries a day, chosen to be likely at the
  time and place, from different chapters, on the first page. Never the
  quiet ones, never punished if missed. The third one seen is the day's
  ritual: its print carries all three, ticked, and the day's stamp lands on
  it with a heavy press. Home's card then wears the stamp and shows
  tomorrow's three as silhouettes, chosen then and kept for that day.
- **The week**: a strip of the week's seven days over the stamps, each
  day's stamp pressed in when its three were seen; it opens to a page of the
  week, and pages back to the first. A day not played is plain paper, never
  crossed out.
- **Next**: under Today's sightings, the next sealed things on the road as
  small envelopes, each with the moment that opens it and the count's
  progress (n/N). Choosing one says both routes and offers Try where the
  moment can be set up.
- **Rare finds** are celebrated larger: their print is bigger, in a foil
  frame, with more sparkle, and stays a moment longer.
- **Quiet sightings**: what every fly does by itself in its first minutes
  (steps, a pause, grooming, a takeoff, flight, a changed connection) goes
  into the book without a print, and counts towards nothing.
- **One count.** Every screen counts the same thing: sightings, every entry
  but the quiet ones, rare finds included.
- **Unlocks** each follow a moment that leads to it, from the first hour to
  the second week: the next food after the fly eats one you gave it (honey
  opens jam), the kitchen after it eats the jam, a first lesson on arriving
  at the kitchen, the next piece after it walks on one you built, the next
  place after it walks on this one's landmark. Each place also opens on a
  moment at home a player who only watches can see without lifting a hand
  (asleep, a raindrop, waking, a gull's shadow, a passing leaf), for a screen
  left on as a living wallpaper. Each also opens at a count of sightings,
  the slow way for everyone, pacing the road over the first two weeks. Each is announced once, and
  handed over ready to use. They are things to use, never decoration.

## Your fly

The fly's book: its name, born date and age, which way it leans (left or
right, from its mirrored wiring), its home, its enamel colour.

- **Needs**: hunger, thirst, crop fullness and sleep pressure as four soft
  gauges with icons, and whether it's awake or asleep (and for how long).
- **Today**: distance walked, meals, take-offs, flying and grooming time, as
  small illustrated counters.
- **Memories**: one card for each smell it has met, with two fills:
  wiring linked to sugar, and wiring linked to a fright, read from its saved
  synapses (`game.smellMemory()`). Smells share Kenyon cells, so changing
  one moves its neighbours; linked cards are joined by a line. The one line
  of explanation: "Smell-linked wiring changes."
- **Companions**: up to four flies (three on Apple TV). Add one, name it,
  follow it, or let it rest. Each keeps its own record.

## Lessons

Guided activities in the world that pair a smell with sugar (a sweet
lesson) or with the ball (a fright lesson). Pick a lesson, and the game
sets a scent drop down and marks where the sugar or the ball goes. You do it
with your hand. A brain lens shows the real dopamine neurons firing, and the
smell's memory card fills from the real weights. Lessons can be repeated.
The memory is the reward. No lesson says what the fly will do next.

## Places

Six places as postcards. A locked place is a sealed envelope showing the
moment that opens it (the kitchen: it eats jam; the windowsill: it walks
on the kitchen's peach) and the count route as n/N. Choosing one carries
the fly there. One of them is home.

## Visit, Watch, Settings

- **Visit**: tables shared with others ([Online](online.md)), in the new
  style.
- **Watch**: the screensaver, at once.
- **Settings**: Screensaver (when it starts, how it films, the tour, the
  real weather), Display (the corner pictures, their size and opacity,
  X-ray, pixel size, the eyes' detail), Controls (hints, rumble), About.
  How many flies is in the fly's book; home is in Places.

## Arrival

1. From black, the picnic table at the hour it is; the camera finds a fly.
2. A name card: a suggested name, kept with one press or typed.
3. A “Drop sugar” button appears where the in-hand control goes. Press
   it to drop sugar by the fly’s mouth.
4. When it eats, the first notebook entry arrives, the first stamp pressed
   onto it, and the notebook's tile glows once. That's all: what the fly did
   meanwhile is in the book as new, not printed. A fly that only tastes or
   wanders off doesn't keep the player: after a while the arrival steps
   aside, and the print comes whenever it does eat. Later things are taught
   when first met (the first Build, the first lesson).

## One fly on every screen

On Apple devices the fly's record (identity, name, needs, where it stood,
its synapses), the notebook, unlocks, builds and settings sync through the
player's iCloud, and album photos through its CloudKit private database. A
fly lives on one screen at a time: opening it elsewhere brings it there, and
the other screen says where it went, with a button to bring it back. The
time it was away is lived out by the same sums as now. The web build keeps
its fly in the browser and can move one in or out with a transfer code.

## Why each platform

- **Apple TV**: the living wallpaper. Care for it from the couch, watch
  it as a screensaver, read the notebook on a big screen, visit friends.
- **iPhone**: the pocket pet. Quick visits, the fingertip and the feather
  under your real finger, photos to share.
- **iPad**: the builder's table. Bigger builds, lessons with the brain lens
  beside the world, the album.
- **Web**: try it at once, keep it on a desktop, share a table's link.

## Look

Glossy, sunlit glass: the Frutiger Aero of the rest of the game, made calmer
so that the world, not the interface, is the colour.

- **One material.** Frosted white glass with a soft top gloss and a thin
  aqua rim. Colour is reserved for meaning: what you hold, food, needs,
  chapters. It reads the same over a bright noon table and a night one.
- **Aqua is focus.** The soap-bubble ring marks the remote's focus; a
  pointer's hover lifts and enlarges a little. Primary actions are aqua
  jelly pills; everything else is clear glass.
- **Type.** Rounded and friendly, deep ink for primary text and a softer
  blue-grey for secondary. Nothing smaller than 14 design units (about 31
  pixels on a 1080p television), most labels 18–22, titles 28–34.
- **Icons first.** Every tile, slot and chip has a drawn icon. A label
  shows beneath a tile as a small pill when it has focus or a pointer,
  rather than all the time, wherever the icon can stand alone.
- **Things grow from where they come from.** A tile opens by growing into its
  screen while the rest dims (about 0.45 s, easing in and out), and closes
  back into the tile. Cards rise from below (about 0.4 s). A selection
  springs. Nothing just appears.
- **Teaching.** One idea per card: a dimmed world still moving behind it,
  one sentence, a single button. Or better, a hint drawn in the world
  where the action is. Never a wall of text.
- **Rewards.** A new sighting's print is the moment's own snapshot: it
  grows out of the fly with a burst of sparkle, lands beside it, and flies
  into the notebook's stack of new pages (a small pill at the top corner,
  with the count). A stamp is pressed onto the print that earned it. An
  unlock's envelope opens, a slip slides out, and the new thing flies to
  where it is used: a food into the hand, a piece into Build, a place or a
  lesson to its tile on Home, which glows. Short, bright, and never in the
  way of the fly. A reward plays only in Play with the fly in view and
  nothing over it, and only while its moment is fresh (about 20 seconds):
  otherwise the page waits in the notebook as new, and is never played
  late. Arriving at a place, the place is seen whole first, then its
  postcard comes, postmarked.
- **Layout.** On a television, everything sits inside the title-safe area,
  with large targets and generous gaps. On a phone, controls sit in the
  bottom third within thumb reach, inside the safe areas. On a tablet and
  desktop, sheets open at the side so the fly stays in view.

## How it's drawn

The interface is drawn by the engine in `@fly/ui` (`UiLayer`): cards
drawn once with the 2D kit into a shared atlas, redrawn only when their
content changes, and moved, scaled and faded on the GPU. On the Apple TV it
is composited at 1280×720 over the 640×480 world. Every animation moves
quads and changes no pixels in the atlas: a full redraw of a 720p canvas
every frame costs the television a quarter of its frame rate. Icons are
drawn once into the atlas at start-up. See [Rendering](rendering.md).
