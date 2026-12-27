# Rendering and the nervous-system display

[Documentation index](../README.md#documentation).

## Its nervous system

The living fly and its diagram share the same nerve geometry and activity.
[Rewind](playing.md#rewind) has a separate copy of the activity.

- **Inside.** The cuticle turns to smoky glass as the lens approaches the fly.
  The head turns the brain, the legs carry their nerves as they walk and the
  proboscis carries its labial nerves as it feeds. The X-ray follows the
  camera from 8.5 to 5.5 mm, even if you reverse the move. It also fades out
  as the fly shrinks from 110 to 60 world pixels long. In Watch it comes and
  goes on occasional shots (`apps/web/src/nerves/xray.ts`).
  Touching a structure at Inside or Focus projects the posed triangles on demand.
  The nearest hit wins, giving the transparent rind lower priority. Just
  outside a triangle, a vertex within seven design units can still give a
  name and mean firing rate (`apps/web/src/nerves/region-at.ts`).
- **Focus.** Past Inside the camera stays at its 5 mm orbit. The lens
  magnifies up to 4×, centring the posed head. Pinch or Ctrl-scroll can pick a
  vertex of the nerve under the pointer instead. The lens eases the pose
  in body coordinates so it follows a moving fly without amplifying every
  twitch. The ruler uses the current depth of the chosen tissue. A direct
  trip from Inside to Eyes skips this magnification. A selected structure
  tracks the posed centre of its joint bounds and is framed according to
  its rest span. Only the selected surface is rebuilt at higher resolution.
  Once the dark field covers the display we can skip drawing the hidden
  world. The fly and its eyes continue to run.
- **The bench.** In landscape on a touch screen at least 400 design units
  high, the world takes the left 60%. On the right, the brain and cord hold
  a fixed pose seen from above, head up, the fly's left on the left. The
  first two triangles fill the field behind them with a dark matte.
  [Eyes](simulation.md#the-eyes) replaces the diagram in that space.
- **[Rewind](playing.md#rewind)** shows the nervous system alongside the
  recorded Trace. `glowSeries` in `apps/web/src/why/replay.ts` runs the live
  envelope over the recorded rates and keeps the result separate from the
  living fly. The chart is drawn once per event. Playback moves the playhead
  and changes the rate digits by swapping masks on the atlas.

**A mirrored fly** ([Handedness](simulation.md#handedness)). The wiring
drawn and run is one real male's, and half the flies are his mirror image.
For one of those, each side's rates are exchanged before anything is drawn
(`apps/web/src/brain/mirror.ts`): its left optic lobe, its left DNa02 and
every region on its left glow with what the brain's right side does, which is
what that side of the mirrored fly does. The Trace and Rewind use the
same convention. The neuropils are drawn symmetrically. The command groups'
cell bodies stay at their traced positions, a few micrometres off for a
mirrored fly. In Eyes its left eye is the brain's right, reflected, with
the 12 extra facets of that eye.

**The anatomy** (`packages/fly/src/nerves/`). The neuropils are measured from
the FlyEM male CNS v1.0's own neuropil meshes (one male's brain, neck and
cord in one EM volume, CC-BY 4.0) by `packages/fly/scripts/nerves.ts`, which
writes `packages/fly/src/nerves/measured.ts`: each neuropil's surface as radii derived from subsampled mesh vertices
within 15° of each direction, filling gaps, smoothing neighboring directions
and rounding the radii (left side only, mirrored, so the drawing is symmetric); the
lamina as a curved plate round the centre of the sphere that fits it; the
mushroom body's peduncle and lobes and the protocerebral bridge as rods
through slices of their meshes; the ellipsoid body as the torus that fits it;
and where each of the cord's nerves leaves it. The brain is drawn at 0.88 of
nominal atlas size (using a 2.4 mm body length; the model's head is a little narrower than a real male's, its
eyes true to size) and tipped 7° nose-down so the subesophageal zone sits over
the proboscis; the cord at nominal atlas size, tipped up 6° to lie along the thorax's
floor, its leg neuropils over the coxae and their nerves leaving where the
dataset's do (the hind leg's straight back off T3, as in the fly). The
dataset is a CNS dissected out of the fly, so its brain–cord posture isn't
the fly's: the two are placed separately and joined by a connective through
the neck. The retina isn't in the dataset; it is drawn as a cup bent to the
model's eye, a schematic plate 0.026 body lengths thick at most: 62.4 µm in the
2.4 mm atlas convention, 65 µm at the game's 2.5 mm fly scale. Nerves follow the
literature and the dataset's nerve stubs: each leg's motor axons go as far as
the tibia (there are no muscles in the tarsus), its sensory axons from the
tip of the tarsus; the flight motor axons up the posterior dorsal
mesothoracic nerve to the indirect flight muscles and the wing's steering
muscles; the wing nerve, the haltere nerve, the cervical nerve to the neck
muscles, the labial nerves down the proboscis, the antennal nerve's smell
and Johnston's-organ strands, the abdominal nerve trunk with a branch to
each segment. Sense organs are small clusters: the bristles' sockets where
the model's bristles are, the femoral chordotonal organs, the campaniform
sensilla on the legs and at the bases of the wings and halteres.

**Where each region is drawn** (`apps/web/src/nerves/regions.ts`). The 61
placed regions each light their own anatomy. The `unplaced` group mixes
neurons whose annotations do not establish a location; `head-sensory-other`
has no recorded organ. Their rates are retained but light nothing. The
connective's midline and pharyngeal nerves stay as unlit anatomical context,
rather than assigning those neurons to an unsupported location or organ.
Every lit part belongs to exactly one region or command group (a test holds it).
Where several regions share a place in
the fly, each is drawn as what is its own there: motor neurons as their
cell bodies at the cord's edge and the nerves their axons leave by, sensory
neurons as the organs and nerves they come in from, descending and ascending
neurons as the tracts they run in, and the neuropils go to the neurons that
fill them.

| Regions | Drawn as |
| --- | --- |
| retina, lamina, medulla, lobula, lobula plate (each side) | their corresponding optic structures (the retina is an organ) |
| optic lobe, other · visual projection · visual centrifugal | the inner chiasm's fibres · the optic tracts into the central brain · fibres back out |
| antennal lobe, mushroom body, superior protocerebrum, lateral horn, ventrolateral (with the optic tubercle), inferior and ventromedial, subesophageal (each side); central complex | their neuropils; the mushroom body as calyx, peduncle and lobes; the central complex as bridge, fan-shaped body, ellipsoid body, noduli |
| central brain, other | the rind of cell bodies round the central brain, drawn as an edge (that is where those neurons' cell bodies are) |
| smell · Johnston's organ · head bristles · mouthparts | the third antennal segment and its strand of the antennal nerve · the second segment's organ and its strand to the AMMC · the head's bristle sockets · the labellum, the pharynx's taste organs and the labial nerves' sensory axons |
| head sensory, other | organ unknown; no activity assigned to a specific organ |
| head motor · neuroendocrine | the labial nerves' motor axons · the pars intercerebralis, its nerve to the corpora cardiaca, the frontal ganglion |
| descending · ascending (each side) | tracts from the brain down the neck and along the cord's top · from the cord's floor up into the brain |
| unplaced | not assigned an anatomical location; no activity drawn |
| front, middle, hind leg motor (each side) · wing and haltere motor · neck motor · abdomen motor | cell bodies at the leg neuropil's edge and the leg nerve's motor strand · cell bodies over the wing tectulum and the dorsal nerves · the cervical nerve · the abdominal trunk's motor strand |
| leg sensory · wing, haltere and thorax sensory · abdomen sensory · proprioceptors · body bristles | the leg nerves' sensory strands · the wing and haltere nerves · the abdominal trunk's sensory strand · the chordotonal organs and campaniform sensilla · the body's bristle sockets |
| cord interneurons (each side) · cord, midline · cord, efferent | the leg neuropils T1, T2, T3, the abdominal neuromeres and the neck, wing and haltere tectulum of its side · the cord's ventral midline · its dorsal median fibres and median nerves |

The cord is drawn segment by segment, so when the brain reports its
interneurons by their available segment annotations only this
table changes.

**How a rate becomes a glow** (`apps/web/src/nerves/glow.ts`). A region's
glow heads for min(1, rate / fullHz): its mean firing rate over all its
neurons (a 100 ms average in the brain) on the scale the brain package
measured for it, where strong stimulation comes near 1 and busy rest shows
at under a quarter. It rises toward that with a 50 ms time constant and falls
with 400 ms, so a burst of tens of milliseconds is seen for half a second and
nothing flickers between brain states. **How a glow is drawn**
(`packages/fly/src/nerves/materials.ts`, one function for both views): a
part's colour goes from its tissue's toward its role's, blue for sensory
neurons, amber for the neurons between, red for motor and neurosecretory
ones, by (glow / 0.35)², all the way at 0.35, covering more of what is behind
it as it does, and it gives off light in that colour in proportion to
glow². The square keeps the low hum of background activity near the tissue's
colour and lets a burst stand out: an uncaptured historical ball sample reported optic-lobe glow from
about 0.07 to 0.35 (capture date and machine unknown). Nothing else lights a part. Its tissue is drawn
unlit by activity: in the world lit by the scene's lights like the rest of the
fly, with a faint constant cool tone strongest at its edge so the shape
reads in a dark room (the same at all times for every part, as an X-ray
shows bone); in the panel a faint constant stain on the dark glass, as a
neuropil stain shows anatomy in a micrograph.

**Command-group somata** (`packages/fly/src/nerves/somata.ts`). The 68
neurons already read for walking, steering, backing, escape, flight power,
grooming, feeding, song and which way a take-off leans are also drawn as tiny cell bodies at their actual
`somaLocation` from `packages/brain/data/anatomy.bin`. `node packages/fly/scripts/somata.ts`
regenerates the static atlas after validating the anatomy/connectome SHA-256
pair. The same fitted brain and cord frames used for the neuropil meshes
register these points; they retain the specimen's asymmetry. Every member is
included, with no subsampling and no `tosomaLocation` fibre fallbacks. A
3.6 µm nominal glyph radius is enlarged to a two-pixel diameter when necessary.
This is a display convention, not a measurement of soma size.
They are merged into the existing nervous-system geometry: no extra draws.

These are **group-rate markers, not individual spike flashes**. Every soma
in a readout shares that group's actual smoothed mean rate, normalized by
a documented display reference. `packages/fly/scripts/soma-rates.ts` measures
the existing readouts over seeds 1, 2 and 3: 60 seconds of rest after two seconds of
settling, each full scalar sense, the combined senses, a looming pulse and
the region calibration's vision battery. The reference is the larger of
the observed peak, four times the largest resting mean and 5 Hz, rounded
upward to two significant figures; the two steering sides share the larger
reference. The atlas uses these measured references: walking 55 Hz,
steering 44 Hz,
backing 35 Hz, escape 340 Hz, flight 170 Hz, grooming 44 Hz, feeding 28 Hz,
song 14 Hz, and the lean's DNp02 190 Hz and DNp11 150 Hz.
The pinned measurements, connectome hash and brain-tree revision are in
`packages/fly/src/nerves/soma-rates.ts`. To recalibrate, run
`node packages/fly/scripts/soma-rates.ts`, then
`node packages/fly/scripts/somata.ts`.
These are observed reference rates, not biological maxima. The command
decoder is unchanged. Display envelopes retain the same 50 ms rise and
400 ms fall as the regions. A bright point does not
establish that this individual neuron fired. The workers and the native TV
already report these nine rates; no new messages, counters, simulation work
or inferred axon paths are added. A host missing a readout leaves its group
dark. Region surfaces remain region averages. The static blue tissue stain
and outline have higher contrast; only activity changes their warm glow.

**What stays dark, and what it can't show.** The retina has no direct
sensory drive: light enters at the lamina. The smell neurons fire only for an
odour, near food that gives one off ([world.md](world.md#smell)), and are
silent elsewhere.
Body inputs also include antenna displacement, wind, smell, sweet, bitter and water taste, male taste,
leg load and wingbeat, as well as touch; sensory regions must not be assumed
silent. Historical observations put the mushroom body, lateral horn, superior
protocerebrum, antennal lobe and central complex under 2 Hz on a 5 Hz scale;
these are observations, not enforced activity limits. A region glows with the mean of all its neurons, so in its regional surface a command
carried by a few hardly shows: each side's giant fibre is one neuron among roughly
660 descending ones (662 left, 654 right), and what shows of an escape is the optic lobes, the
visual projection neurons and the motor neurons it sets going (the jump's
are among the middle leg's). The cord's interneurons light their side's
whole cord together, for now. The region shapes are an anatomical drawing; only the command-group somata
are individual measured positions. The canvas reports
the live view in `data-xray`, `data-bench` and `data-eyes-view`. `data-glow`
lists regions glowing at 0.05 or more, brightest first. With `data-rewind`
true, `data-why` names the recorded action or says `nothing`. The
`data-why-neurons`, `data-why-commands`, `data-why-senses` and
`data-why-regions` fields identify the marked signals. `data-why-at` gives
the playhead time in seconds relative to the selected event.

## The frame

Apple TV draws a 16:9 view into 640×480. The host stretches it to 1280×720
before the controls are drawn. Heat can reduce the world to 320×240 or
214×160. The UI and the fly's eye targets keep their own resolutions.

In browsers and on iOS the frame follows the window between aspect ratios
1:4 and 4:1. The two dimensions are rounded independently around 614,400
pixels, twice the TV's area (`apps/web/src/display.ts`). The UI uses device
pixels up to 2 per CSS pixel and 2560×1600 pixels in total, with at least
enough room for that frame. The controls and pointer share design units
regardless of resolution.

Where multisampling is supported, the renderer keeps single-sample and
multisample targets in the same format at full frame size. A change in
[quality](web.md#running-on-what-people-have) changes the viewport.
`WorldViewport` moves each dimension by at most 4% per picture toward the
new scale. Only a full-size world can use multisampling. Normally the
world resolves straight to the UI size. When the touch loupe needs to read
it, it resolves to the frame first (`apps/web/src/stage.ts`). Resizing or
turning the screen changes the layout without rebuilding the place.

## The UI layer

The controls share a retained layer (`packages/ui/src/cards/`, on the GPU
in `apps/web/src/ui/cards.ts`) drawn in one instanced call. The eye maps
and nervous system have their own draws. A full-canvas redraw and upload
every frame once cost Apple TV a quarter of its frame rate at 720p. Moving
a card leaves its pixels alone.

- A **card** (a panel, a tile, a sheet) owns a rectangle of an atlas page, a
  shared 2D canvas, and draws its content there with the kit's usual
  drawing only when `invalidate`d. Only the rectangles drawn are uploaded
  (`texSubImage2D` from the canvas, which the Apple TV's host crops natively).
- Every quad (card, icon sprite, effect) has a layout rectangle in design
  units and a transform over it: offset, scale, turn, opacity, tint, and a
  clip from a parent that `clipChildren`. Children move with their parents.
  Springs (`Spring`, critically damped or bouncy, solved exactly each step)
  and tweens drive them; `slideIn`, `popIn`, `fadeTo` and the rest move a
  card without drawing it again.
- The shader draws the steady ink outline (`FocusRing`), matte surfaces
  (the kit's `Glass` quad) and scrims (`Scrim`) from signed distances.
  They need no clock or texture. The gap and line width match the focus
  outline on an atlas keycap.
- Icons (`packages/ui/src/icons/`) are drawn onto the atlas the first time
  each is wanted (`Kit.icon`) and shown as sprites after that.
- A pointer is mapped back through each card's current transform to the
  target its drawing recorded (`UiLayer.hitAt`), and a card belongs to a
  screen (`Card.owner`) as the legacy hit map does.

### The component kit

The kit (`packages/ui/src/kit/`) uses the [instrument palette and type
scale](design.md#look) from `packages/ui/src/instrument.ts`. Labels are
measured and drawn in the same face. `packages/ui/src/kit/type.ts` cuts
a long label with an ellipsis and wraps a sentence to a few lines.

A `Surface` owns the widgets on one screen, their focus outline and their
pointer targets. Spatial focus (`packages/ui/src/kit/focus.ts`) prefers the
same row or column and remembers where a group was left. Arrows use the
settled layout, ignoring the lift of a focused key. The outline and pointer
targets follow its drawn bounds through the move.

`?ui=gallery` opens the two palettes side by side or stacked, followed
by the kit samples (`apps/web/src/ui/gallery.ts`). Use `&sky=night` or
`&sky=noon` for the light behind them. Run it with
`node scripts/play.ts --query ui=gallery`. Its TV soak is
`npm run tvos:soak -- --device <udid> --minutes 2 --url '?alone&ui=gallery'`.
The layer's per-frame CPU cost has a budget (`apps/web/tests/ui-cards.budget.ts`),
and so does a screen full of the kit's components animating at once
(`apps/web/tests/ui-kit.budget.ts`).

## Framing and drawing the world

Shots are framed for 16:9. A wider screen sees more to the sides. A narrower
one keeps seven tenths of the extra height as field of view (`fieldOfView`
in `display.ts`). Place keeps the whole table in view. The Tray, Fader and
Trace share the safe area with the shot. A design unit is 1/480 of the
shorter side, with a minimum of one CSS pixel or 1.25 on touch screens.
Apple TV uses 854×480 design units.

`apps/web/src/tools/contact.ts` draws the falling shadows and landing rings
together, gives a new crystal a short hop and bends the feather's barbs.
The shadow and ring feedback stays out of the fly's visual input. The list
in `apps/web/src/tools/view.ts` includes the food, the feather, the ball
and the ball's own shadow.

At the Garden table, the backdrop (sky, clouds, hills, lollipop trees, lawn, daisies,
lake) and the table are two passes with their own depth ranges. Static things
are merged by material into a handful of meshes with vertex colours and frozen
matrices (the crumbs, pips and saucer go into those too, and the small things'
contact shadows are one merged mesh); seeds, sugar grains, dew, trees,
daisies, clouds, bubbles, fireflies, puffs and dropped food are instanced. Rain and lingering wetness use
three instanced meshes, each gated separately: the streaks (one quad per drop, positioned in the shader from shared
camera, offset and weather uniforms; JavaScript advances the shared offset), the splashes (a pool of 56, each
a ring and a crown of droplets in one instanced mesh) and the beads on the fruit, which can remain while it dries;
the table's own beads and puddles are in its shader, as many as there are
pixels for. The ripple round food that has just landed is one draw for under
a second. Each visitor is one draw while it is about, the gull's shadow is
in the table's and the fly's own shading, with reusable animation state.

Footprints, damp spots and the rings left by finished drops share one
instanced draw while any marks remain (up to 192 marks, two triangles
each). Each mark is written once. The shader multiplies it into the
surface and handles shrinking and fading.

Up to five sugar specks follow the fly's posed joints. They share one
instanced draw with any specks still falling, hidden when empty. Like
the surface marks, they stay out of the fly's eye pictures.

`apps/web/src/scene/feeding-fx.ts` uses that same draw for saliva
under sugar crystals. The followed fly's 5.3 Hz labellar pulses start
small rings on liquid food. Six ring slots share one instanced draw,
separate from the larger waves a place draws in its pools. A translucent
sphere follows the mouth during crop bubbling. Both meshes stay hidden
when idle and under Reduce Motion. Only the player's camera sees these
effects.

At Fly and Inside, 28 camera-facing dust motes share one instanced draw.
They fade as the camera pulls back or the light goes. After dark the Lab
bench's lamp can still catch them in its beam. Neither the marks nor the
dust enter the fly's eye pictures.

The overlay canvas uploads when dirty, normally at most 30 times a second
between resizes. A resize permits an immediate redraw. The kit composites
its cards from the atlas.

## Performance

Read the current counts and times from `data-calls`, `data-triangles`,
`data-frame-ms` and `data-eyes-ms`. The Play, pointer and rooms end-to-end
checks fail at 150 draws or 500,000 triangles. See [web quality](web.md#running-on-what-people-have)
and [physical Apple TV measurements](apple-tv.md) for the separate limits.

### Earlier Chromium measurements

These figures describe the former picnic view, corner panels and six-second
Why? recorder on an M-series Mac. The exact model and capture date were
not recorded. The current [Trace](simulation.md#trace-and-rewind) holds
twelve seconds.

| Earlier scene | Draws | Triangles | Cost |
| --- | --- | --- | --- |
| Ordinary play | 23 | About 106,000 | Browser JavaScript took about 1–2.5 ms per frame. |
| Rain | 26 | 118,000 | About 0.07 ms more JavaScript. |
| Eye refresh, whole frame | About 70 | 280,000 | The end-to-end run saw up to about 85 draws and 300,000 triangles. |
| Eye refresh alone | About 45 | | 1.5–2.5 ms, mostly read-back. |
| Footprints | 1 extra | Up to 256 extra | About 7 µs per frame in V8’s interpreter. |
| Corner view of the eyes | 1 extra | About 3,500 extra | No measurable JavaScript. The panel and facets shared one instanced quad. |
| X-ray | 1 extra | About 16,000 extra | The corner panel repeated the draw and geometry with two backdrop triangles. |

A butterfly, ladybird, falling leaf, gull, boat and juice drop together
added 0.04 ms and a draw per visible visitor. The X-ray used one mesh,
the body’s joint uniforms and 24 vec4s for 93 glow values. The glow,
X-ray easing and corners together took about 12 µs per frame in V8’s
interpreter.

The old recorder kept each peak between samples and copied fewer than
100 numbers into a preallocated ring at 30 Hz. Earlier M5 Pro measurements
recorded 0.18 µs per frame for recording and 0.16 ms to copy the ring
and compute the glow on opening Why? The open panel added two draws,
one for the anatomy and one for a card redrawn at most 15 times a second
during playback. It added none while hidden. The current budget lives in
`apps/web/tests/why.budget.ts`.

<!-- docs-check: base apps/web/src -->

<!-- docs-check: base packages/body/src -->

<!-- docs-check: generated packages/brain/data/anatomy.bin -->
