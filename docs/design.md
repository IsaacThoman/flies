# Design

[Documentation index](../README.md#documentation).

This is the design that the app's screens and controls are built to. Where
the app and this page disagree, one of them is a bug. [Playing](playing.md)
describes what is built; this page describes what it is for and how each
part should look, move and feel.

## The simulation

You watch a simulated fruit fly driven by the FlyEM male CNS connectome. You
cannot make it do anything. You can change its environment, offer food or
scent drops, touch it with a feather or fingertip, blow a breeze, roll a
ball, and inspect its eyes, nervous system and recent sensorimotor chain
(`Why?`). Everything is open from the first launch: all six places, all
foods and scent drops, every camera and neural view, and multiple flies.

### Pillars

1. **It's alive.** The fly is always there, always doing something of its
   own. The interface never covers it for long and never pretends for it.
2. **One hand.** You have one hand in its world, holding one thing at a
   time. What's in your hand is one gesture away on every device.
3. **Nothing locked.** All six places, all foods and scent drops, and every
   neural display are immediately available—no progression gates, meters,
   currencies or timers.
4. **Calm by default.** Few words. Icons, motion and the world say things
   first. It becomes a screensaver the moment you stop.

### What the app will never claim

The rules in [Architecture](architecture.md#rules) apply to every screen:

- No mood, affection, trust, happiness or boredom. Needs are the modelled
  hunger, thirst, crop fullness and sleep pressure, shown as what they are.
- Memories are changes in the mushroom-body synapses that carry a smell,
  never scripted behaviour or trained tricks.
- Nothing is promised that the model can't do: song, drinking water,
  courtship, trained tricks, refusing bitter food, choosing what to groom.

## Structure

```
Launch ──► Play, beside the fly  ◄─────────────────┐
             │  the Ring: what's in your hand       │
             └─ Back ──► Home: tiles over the world ┘
                  Places · Visit · Watch · Settings
No input for a while ──► Watch (the screensaver) ──► any input ──► Play
```

- **Launch.** Straight into Play, fading in smoothly as the camera eases in
  from the cameraman's shot. No onboarding gates or naming dialogs.
- **Back** goes up one level. From Play it opens Home; from Home it
  returns to Play. On Apple TV, Back on Home leaves for the system, as tvOS
  expects.

## Play

### The screen

- **Status badge** (top left): the fly's activity icon and, only while
  notable, a need icon (hungry, thirsty, sleepy). With multiple flies,
  companion dots sit beside it; tapping a dot (or holding Up on a remote/pad)
  switches the followed fly.
- **The hand**: the crosshair on the table, the cursor in the fly's world.
  A mouse or a finger points instead.
- **In hand** (bottom centre): one glass bubble with what you hold, and its
  neighbouring kinds either side, smaller and dimmer, wrapping at the ends of
  the list. Pointing, the neighbours can be pressed, and the bubble opens the
  Ring.
- **Home button** (top right) for a pointer; the remote uses Back.
- The corner pictures (the fly's eyes, its nervous system, stats) keep their
  settings.

### The Ring

A wheel of seven glass bubbles around the hand, with the held slot tinted
aqua. On a phone the same slots sit in two rows at the bottom, and Camera
opens its views in the same space. The world dims a little and the fly keeps
living.

| Slot | Kinds | Using it |
| --- | --- | --- |
| Food | sugar, honey, water, raspberry, coffee, bitter sugar, jam, banana, scent drops, and Clear | drops it where the hand is |
| Feather | | resting on the fly is a light touch; holding strokes it |
| Fingertip | | sets down or lifts; carries whoever stands on it |
| Breeze | gentle, strong | hold to blow toward the hand |
| Ball | | it swoops at the spot |
| Camera | Follow, From above, Fly's eyes, Inside it, Why? | chooses a view or neural replay |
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
| Down | right stick press | ↓ | the next framing: close, follow, wide, whole place, from above |
| Back | B | Escape | Home |
| | right stick, triggers | Q E W S, + − | turn the camera, bring it in or out |

Pointing: a tap or click uses what's in hand, a drag on the table carries
the hand (or turns the camera when nothing in hand needs dragging), a pinch
or the wheel zooms, and a double tap returns to Follow.

## Places

Six places as postcards (`Picnic table`, `Windowsill`, `Lab bench`,
`Restaurant patio`, `Kitchen counter`, `Greenhouse`), all open from launch.
Choosing one carries the fly there, or makes it home.

## Visit, Watch, Settings

- **Visit**: rooms shared with others ([Online](online.md)).
- **Watch**: the screensaver, at once.
- **Settings**: Screensaver (when it starts, how it films, the tour, number
  of flies, real weather, activity pace), Display (the corner pictures, their
  size and opacity, X-ray, pixel size, the eyes' detail, frame stats),
  Controls (hints, rumble), About (credits, iCloud and fly transfer). Home
  place is chosen in Places.

## One fly on every screen

On Apple devices each fly's record (identity, physiological needs, where it
stood, its mushroom-body synapses) and settings sync through the user's
iCloud. A fly lives on one screen at a time: opening it elsewhere brings it
there, and the other screen says where it went, with a button to bring it
back. The time it was away is lived out by the same away sums. The web build
keeps its flies in the browser and can move a fly in or out with a transfer
code or file.

## Why each platform

- **Apple TV**: the living wallpaper. Observe from the couch, watch as a
  screensaver, inspect the nervous system on a big screen, visit shared rooms.
- **iPhone**: pocket simulation. Quick experiments, the fingertip and feather
  under your real finger, neural views on the go.
- **iPad**: tabletop observation. Wide view of the places alongside the
  nervous system, eyes and stats displays.
- **Web**: try it at once in a browser, keep it on a desktop, share a room
  link.

## Look

Glossy, sunlit glass: translucent frosted surfaces kept calm so that the
world, not the interface, carries the colour.

- **One material.** Frosted white glass with a soft top gloss and a thin
  aqua rim. Colour is reserved for meaning: what you hold, food, needs. It
  reads the same over a bright noon table and a night one.
- **Aqua is focus.** The soap-bubble ring marks the remote's focus; a
  pointer's hover lifts and enlarges a little. Primary actions are aqua
  jelly pills; everything else is clear glass.
- **Type.** Rounded and clear, deep ink for primary text and a softer
  blue-grey for secondary. Nothing smaller than 14 design units (about 31
  pixels on a 1080p television), most labels 18–22, titles 28–34.
- **Icons first.** Every tile, slot and chip has a drawn icon. A label
  shows beneath a tile when it has focus or a pointer wherever the icon can
  stand alone.
- **Things grow from where they come from.** A tile opens by growing into its
  screen while the rest dims (about 0.45 s, easing in and out), and closes
  back into the tile. Cards rise from below (about 0.4 s). A selection
  springs. Nothing just appears.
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
