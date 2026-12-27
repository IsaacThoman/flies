# Design

[Documentation index](../README.md#documentation) · [Playing](playing.md) · [Architecture](architecture.md#rules)

One fruit fly lives in a world that keeps going while you look closer. Start
beside it, with a hand in its world. There are three controls.

| Control | What it tells you |
| --- | --- |
| Tray | Which tool is in your hand |
| Fader | How closely you're looking, from the whole place to the fly's eyes |
| Trace | What the fly sensed and what it did next |

This is the design target. [Playing](playing.md) describes the controls in
the current build. Sizes and timings below are in design units (du) and
seconds, to be checked on hardware.

## The simulation

An action gives you two reliable signs of contact. The key moves, and
something in the world moves with it. Sugar lands, a feather bends, air
swirls or a ball passes. The nervous system decides what follows. A fly
that carries on walking is a valid result. Keep decorative effects out of
the image the fly sees.

Describe observations in order. A neuron fired **before** take-off. The
recording can't say **why**. Label modelled needs and body reflexes. Avoid
claims about mood, affection or training. A change in a smell pathway can
be saved even though the model doesn't use that change to choose an action.

The app is silent. Every control must work with sound and haptics off.
After eight seconds without input the controls leave. At the chosen idle
time the camera takes over. Keep that view free of text and corner pictures.
On Apple TV the first input wakes the controls without using the tool.

## The Tray

Five keys share one housing with the Trace. The selected key sits lower,
filled with ink, its drawing reversed. Changing tools shows the name for
1.2 seconds. During play the remote changes tools directly. Save the focus
outline for places where the user moves between controls.

| Tool | Gesture |
| --- | --- |
| Sugar | Press to drop sugar near the mouth or where you aim |
| Bitter | Press to drop bitter sugar |
| Feather | Hold to stroke the face or back |
| Air | Hold to blow towards the hand |
| Ball | Press to send a ball past the fly |

Keep the six most recent drops. The oldest fades when a new one arrives.
Differences in aim, appetite, sleep pressure, wind and time of day give
reasons to try the same tool again.

## The Fader

| Stop | View |
| --- | --- |
| Shelf | A row of worlds above a plate of controls and readings |
| Place | The whole table, framed for that place |
| Fly | Follow the fly at 11.1 mm, the starting view |
| Inside | See the live nervous system through the body at 5 mm |
| Focus | Choose a structure in the 4× overview and follow it in motion |
| Eyes | Two maps of the facets, with the fly still visible below |

The first view briefly points to Inside. The label is itself a target.
Zoom continuously between Place and Focus. Use camera distance to fade
the cuticle to glass from 8.5 to 5.5 mm. Beyond Inside, stay at 5 mm and
magnify the part under the pinch or pointer. The Focus tick centres the
head. A short tap follows one structure. A long press previews its
reading until the finger lifts. In Focus, replace the tool row with the
structure's name, reading and a pair of arrows to reach hidden layers.
Keep the Trace in place. On touch and desktop, put pause and speed at
its ends. A hold in Focus steadies the fly and shows a magnifier clear of
the finger. Slide to aim and lift to follow the part shown. Back restores
the framing from before the tap.

The scale bar measures distance in the plane of the part in focus. Choose
a legible step from 10 mm down to 2 µm. Update its length
with the camera and change the label only at a step. Hide it on Shelf and
Eyes.

Reserve Eyes for a tap or release on the eye, or a fresh Up press at Focus.
On the way to Eyes, line the camera up behind the head and stop it before
the facets spread into maps. Each point carries the real facet brightness.
Keep left and right stable even as the fly turns. Hold the view through
a take-off and cut to a distant landing as the feet touch down. Reverse
the unfold on exit.
With Reduce Motion, change views at the midpoint of a 0.2 second fade.
On the split bench or entering in flight, keep the angle fixed and fade
in the maps as the lens pulls back. Mark a view the brain isn't using as
*Picture only*.

## The Trace

Time runs towards the right at 30 du per second. **Blue above** the line
shows input, **red below** shows output. A bar lasts as long as the event.
A tool drawing marks the user's input. An open head marks a world event,
such as wind. The gap between bars shows the delay. If there is space
beside a new action, show its name for 1.3 seconds. Keep the bars intact
when there is no room for the word. A quiet Trace is flat.

Give feeding, backing, grooming and take-off full bars. Walking gets a
thin line and turning can wait for rewind. Show the strongest overlapping
action. A solid bar shows brain drive. Hatch the part of a flight where
the body's reflex exceeds the brain's wing drive. Put the key beside the
hatching when it appears in rewind.

Pull back the Trace or press Play/Pause to open the recording. Start at
quarter speed up to 0.30 seconds before the relevant stimulus or action.
Scrubbing and later loops include the full lead-in. With no marked
action, show the last three seconds unmarked. The live world keeps moving
behind the recording. Show the recorded nervous system, rates and event
lanes together, with amber for intermediate and descending neurons.
Close the recording to return to the live fly.

## The Shelf

Open on the world you left. Keep the user's camera angle behind the
plate. Use one row of postcards. On a narrow screen leave a glimpse of
the next one when there are more. A tap takes you there. The web edition
offers Lab bench. Apple TV adds Garden table and Windowsill. iPhone and
iPad also offer Café table. Adding Café table on Apple TV depends on
sustaining 30 fps for 30 minutes from a hot start at full picture quality.

Below the pictures, one flat plate holds the light wheel with a *Now*
stop, modelled hunger and sleep pressure, pace, idle delay, real weather
where available, and About with the model's limits, credits and licences.
Show at most three learned smells, only when there is a reading. Separate
connections changed with food and with fright. Say plainly, “Changed
connections. They don't change what this model does.”

## Controls by platform

- **On Apple TV**, slide a thumb to aim and press the centre to use the tool.
  A swipe moves the hand. Physical left and right presses change tools,
  or step through structures in Focus.
  Up goes deeper and down comes back out. In rewind, slide to scrub, step
  between events with left and right, and press to pause or play. Back or
  Play/Pause returns to now. Back leaves the selected structure first.
  Back from Inside, Focus or Eyes returns to Fly, and
  Back from Fly or Place opens the Shelf. Only Back on the Shelf leaves
  the app.
- **On iPhone**, drag with one or two fingers to orbit. A tap acts at the
  point touched. A finger resting for 300 ms picks up the tool for aiming.
  Keep the tip 28 du above the finger and offer the loupe for precise strokes. Drag
  the Fader with a thumb or pinch to zoom. Any haptic reading of a region
  represents its average firing rate.
- **On iPad**, portrait uses the phone layout. In landscape give the fly
  about 60% of the width and the nervous system or eyes the rest. Keep
  the Tray and Trace together. A Pencil works as a precise finger.
- **On the web**, aim with the mouse. Two-finger scrolling and right-dragging
  turn the camera. Pinch or Ctrl-scroll to zoom. Keys 1–5 choose tools,
  Space rewinds and Escape goes back. During
  download use actual progress for the Trace's centre line.

## Look

The world carries the colour. Use warm, matte surfaces for controls and
reserve colour for signals. Change the whole palette at dusk and dawn
without interpolating through low-contrast greys. Each ink and signal
has at least 4.5 to 1 contrast against both the housing and the cap.

| Role | Day | Night |
| --- | --- | --- |
| Housing | `#EDE8DD` | `#24262A` |
| Keycap | `#F7F4EC` | `#33363B` |
| Ink | `#1E1D1A` | `#EDE8DC` |
| Soft ink | `#5A564D` | `#A9A69D` |
| Input | `#1A5FC4` | `#77B4FF` |
| Between | `#8F5300` | `#FFC05C` |
| Output | `#C2243B` | `#FF7583` |

### Type

Use [IBM Plex](licenses.md) Sans for words and Mono for measurements, so
changing digits hold their place. Use sentence case. Allow 1.2× text and
measure with the same face, weight and scale used to draw it.

| Use | Size in du | Face and weight |
| --- | --- | --- |
| Action heading in rewind | 28 | Sans 600 |
| Tool and stop names | 22 | Sans 600 |
| Rates | 20 | Mono 500 |
| Rows and settings | 18 | Sans 500 |
| Scale bar and axes | 14, the minimum | Mono 500 |

### Keys and focus

A fixed recess with a 1 du dark line along the top holds a soft shadow,
a moving cap and a 28 du silhouette. The cap darkens by 4% towards the
foot and catches one unit of light on the top edge. Keep surfaces still
at rest, without a glow, gloss band or texture.

| State | Physical cue |
| --- | --- |
| Pressed | Sink 2 du on the next frame, scale to 0.97 and tighten the shadow from 6 to 1.5 du |
| Selected | Stay seated with ink fill and a reversed drawing |
| Focused | Lift 4 du, scale to 1.06 and leave a 2 du gap before a 3 du ink outline |
| Focused and selected | Keep the ink fill while lifting and outlining the key |

Use the existing springs, with response and damping of 0.18 and 0.70 for
release, 0.16 and 0.85 for changing tools, and 0.22 and 0.80 for a Fader
stop. Bring controls in from their own edge over 0.30 seconds and send them
out over 0.22, both critically damped. Accept another input mid-move.
Spatial navigation uses the resting layout. Hit testing follows the drawing.

### Sizes

The TV frame is 854 × 480 du. A 390 pt phone is 312 du wide. Keep the
Tray at bottom centre, with the Fader on the right, above the Tray on a
phone. The housing has a 16 du radius. Inset its keys 8 du and use an 8 du
radius on them.

| Part | Apple TV | iPhone |
| --- | --- | --- |
| Safe margins | 36 sides, 27 top and bottom | Device safe area plus 8 |
| Tray | 328 × 100 | 296 × 104 |
| Key | 56 × 44, gap 8 | 51 × 48, gap 6 |
| Trace | 312 × 34 | 280 × 34 |
| Fader | 36 × 244 | 36 × 204 |
| Smallest target | 44 | 36 (45 pt) |

Give each Trace lane 14 du, with a 2 du gap on each side of a 2 du centre
line. Bars are 9 du high with 2 du stripes every 4 du. The Fader has a 6 du
track and a 28 × 16 thumb with a 5 du radius.

## Accessibility

Expose each tool as an action with a selected state. Offer named targets
for the face and back, and start and stop actions for holds. Give Depth
and rewind sliders descriptive values. Read the latest Trace event,
the scale and modelled readings on request. Announce only responses to a
user action, at most once every three seconds. Use position, hatching,
height and fill to preserve meaning without colour.

Reduce Motion replaces travel with fades and removes spring overshoot.
Check type at 720p from the sofa and test focus, Back and spoken actions
with a real remote before claiming Apple TV accessibility parity.

## How it's drawn

`@fly/ui` exports `instrumentTheme(night)`, `instrumentFont(size, weight, mono)`
and `paintKeycap(g, x, y, w, h, night, selected, focused)`. The last draws
the cap top and optional outline. The caller owns the well, shadow and
glyph. The browser and iOS load the three bundled WOFF2 files locally.
The TV registers the same bytes with CoreText.

Draw stable images into the shared atlas once. Move, scale, clip and tint
quads in the [UI layer](rendering.md#the-ui-layer). Share silhouettes
between Tray and Trace. Reuse rectangles for live marks and move the
playhead over an already drawn recording. The TV composites controls at
1280 × 720 over a 640 × 480 world.

Open `?ui=gallery&sky=noon` or `?ui=gallery&sky=night` in a development
build. **Keys** shows the day and night states together, with all three
signals and type samples. Left and right move through the kit. At rest
both samples should stay on the atlas without another upload.
