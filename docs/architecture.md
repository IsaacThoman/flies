# Architecture

Flies follows one fruit fly on Apple TV, iPhone, iPad or in a browser.
You can feed it, startle it and watch it. A spiking model of the fly's
central nervous system supplies its movement and activity commands
from sensory input and internal state. The body and animation supply
stand-ins for biology the model does not reproduce.

The game has no sound, by design.

## The parts

| Path | What it is |
| --- | --- |
| `packages/brain` | The TypeScript nervous-system model. Its reference FlyEM male CNS connectome has an expected 166,700 neurons (CC-BY 4.0). [Model and limits](../packages/brain/README.md). |
| `packages/brain-native` | The C++ implementation of that model ([comparison limits](../packages/brain-native/README.md#where-it-cant-be-the-same)), behind the C interface in `packages/brain-native/include/fly_brain.h`, for the Apple TV, and built as WebAssembly for browsers. |
| `packages/body` | Movement, senses, hunger, daily rhythm and the body reflexes that interpret brain commands. |
| `packages/world` | Collision shapes, walkable surfaces, food and place geometry, apart from how they are drawn. |
| `packages/fly` | The fly's appearance: a 3D model that knows how a fly moves its legs, wings and mouthparts, with its nervous system drawn inside it. |
| `packages/ui` | Reusable menu state, navigation, hit targets, drawing, QR codes, and the retained UI layer the menus are drawn with: cards on atlas pages, effects, springs ([The UI layer](rendering.md#the-ui-layer)). |
| `packages/contracts` | The interfaces the parts agree on: the remote, the fly's pose, the brain driver, the weather outside, a table's line to its room, typing into a field the game draws. |
| `packages/net` | How flies share a table: the wire format, the room's clock, other flies as they are heard of, the shared food, balls and bubbles, and what a player may do. Runs in a browser and in Node. |
| `apps/web` | Integrates the fly, world, camera, tools and controls in `apps/web/src/game.ts`. The browser and Apple hosts share this code. |
| `apps/server` | Optional Node/WebSocket [room server](online.md) for development and protocol tests. It runs no brains and draws nothing. |
| `apps/tvos` | The Apple TV app: a native host that runs the web build's JavaScript in JavaScriptCore and draws it through OpenGL ES. |
| `apps/ios` | The iPhone and iPad app: the web build in a `WKWebView`, served from the app's bundle, in a small Swift shell ([ios.md](ios.md)). |

## How it fits together

The app runs one fly. A [saved record](simulation.md#from-launch-to-launch)
keeps its identity, body state and learned mushroom-body weights. The body
estimates changes during time away. Hosts with a save bridge can hand off
the fly through iCloud. Transfer codes and files are available where the
host supports them.

`apps/web/src/main.ts` selects an edition. `apps/web/src/instrument.ts`
defines its Shelf and the six Fader stops. The browser offers Lab bench
alone. Apple TV adds Garden table and Windowsill. The full app on iPhone
and iPad also offers Café table. A TV soak can exercise the full roster
before Café table clears the [hardware check](apple-tv.md#physical-device-soak).
The [private rooms harness](online.md) keeps the older six-place roster,
companions and networking. Ordinary launches ignore saved visits, extra
flies and tours, skip the directory and open no room socket.

The Tray selects a tool. The Fader drives the orbit, transparency, optical
zoom and eye maps. The Trace and Rewind share a recording of inputs, neural activity,
commands and actions (`apps/web/src/why/`). Looking back takes a snapshot.
The life loop and recorder continue. The Shelf is the navigation root,
with the current place, readings, settings, About and available save
controls. See [Playing](playing.md).

Each life step ([Life](../apps/web/src/life.ts)) works out what each body feels: taste, touch,
wind, smell at each antenna, whether it is on its feet, and the other senses. It sends these,
hunger and clock/sleep state, and the latest completed eye picture to a
[`BrainDriver`](../packages/contracts/src/brain.ts). The eyes sample the
scene separately: at most one fly's eyes refresh per rendered frame, subject
to sampling cadence, readback and reflection work. The followed fly has
priority during an approaching ball; it does not necessarily get a picture
every frame (`apps/web/src/eyes/eyes.ts`). The brain answers asynchronously with
commands read from descending and motor neurons: walk, turn, back up, take
off, beat the wings, groom, feed and sing. The game moves the body accordingly
and poses the model (`FlyPose`). What its mushroom body has learned travels the
other way on request, as bytes tied to the connectome: the driver's
`exportMemory` and `importMemory` (packages/brain/README.md, Learning).

In a browser, including the iPhone and iPad app, each brain runs in its own Web
Worker. It uses `packages/brain-native` built as WebAssembly by default where
supported. The worker also bundles the TypeScript implementation for other
browsers and for [offline upgrades](web.md#getting-the-brain-to-the-browser)
with the full connectome but no current module. `?brain=wasm` and
`?brain=typescript` select one explicitly. The browser downloads compressed
connectome parts and tries to keep them in persistent storage where available.
Missing, changed or evicted parts need downloading again. `InTurn` serializes
brain-file loads so they do not download the same inputs concurrently
(`apps/web/src/brain/create.ts`). The iPhone and iPad
app bundles the inputs. The browser build is plain files for a static host
([web.md](web.md)). The Apple TV build treats JavaScript JIT as unavailable
and runs `packages/brain-native` on a thread per brain. The first is exposed
as `globalThis.__native.brain` (`NativeBrainBridge`); `spawn()` makes another
and `stop()` requests its cleanup. The extra drivers are for multi-brain tests. Each brain uses the same `BrainDriver` interface.

Built with WeatherKit, the Apple TV app also supplies outside conditions and
solar hours through `globalThis.__native.weather` (`NativeWeatherBridge`).
The app uses them when available and enabled, with a generated forecast
and summer day as the fallback. The Shelf can override the scene's light.
The fly's daily rhythm follows device time and available solar hours
([the weather outside](apple-tv.md#the-weather-outside)).

The remote reaches the game as DOM events (`packages/contracts/src/remote.ts`):
key events for the buttons, a `remotetouch` event for the touch surface. A
browser's keyboard and game pad are the same buttons; a mouse, a trackpad or
a finger points at the screen itself (`apps/web/src/input.ts`), and what it
presses is whatever was drawn there, or the fly's world under it; in play,
`apps/web/src/controls.ts` says what each gesture means for the tools and the
camera. A host that wraps the web build says what its screen's notch covers through
`packages/contracts/src/screen.ts`.

The same controls also supply the browser and native accessibility trees
through `apps/web/src/accessibility/model.ts`. Browsers enable the mirror
by default. The iOS and tvOS hosts follow VoiceOver. The tvOS bridge uses
native elements because JavaScriptCore has no browser accessibility tree.
Real screen reader and remote checks remain open.

The [room tests](online.md) can run multiple local flies through
`apps/web/src/company.ts`. Each brain stays on its owner's device. One
connection carries that device's flies and one hand. The server relays
poses and keeps shared state for the place, food, balls and visitors.
Other flies enter through the eyes and body contacts just like scenery.

## Rules

These are contributor rules; the input/readout separation is also checked
when constructing a brain.

1. **The brain decides.** Read movement and activity commands from the brain.
   Label body reflexes and procedural animation as stand-ins, including the
   idle head and antenna movements and breathing in `packages/fly/src/rig.ts`.
   Flight has a procedural wing-drive floor that holds and then decreases
   while airborne (`packages/body/src/behavior.ts`, [Flight](../README.md#flight)).
   Escape takeoff, its direction forward or back, and air steering use brain
   commands; falling off a surface also activates the floor. Neural wing drive can exceed it. No neuron is
   both driven and read by a command; what is read only for display (the regions,
   the vision stages) feeds no command. Document departures from the connectome
   in `packages/brain/README.md`.
2. **Say what is real.** Anything shown to the player as "the brain doing X"
   has to be the brain doing X.
3. **World pixel budget.** On the Apple TV the world renders at 640×480 by
   default and is scaled to 1280×720, where the game composites the UI.
   On iPhone, iPad and the web the full frame targets twice that world
   area (614,400 pixels before rounding). Dimensions follow the screen
   between aspect ratios 1:4 and 4:1. More extreme shapes stretch it.
   Adaptive quality can reduce the world independently of the UI and
   camera projection (`apps/web/src/display.ts`, [quality levels](web.md#running-on-what-people-have)).
4. **Keep TV JavaScript small.** See [AGENTS.md](../AGENTS.md).
5. **Draw the visible game in engine.** Menus and text fields too.
   Accessibility hosts can mirror the active surface's semantics for assistive technology.
   Widget names, values and actions come from the same controls the game draws.
   Browser text entry uses a hidden `<input>` for keyboard, input-method and password
   manager integration; the Apple TV uses a native keyboard. A hidden DOM
   probe also reads the browser's safe-area insets (`apps/web/src/ui/text-entry.ts`,
   `apps/web/src/display.ts`).

## The brain belongs to this project

Model changes are made here directly. `packages/brain` is the TypeScript
reference and `packages/brain-native` is its C++ implementation, with the
comparison limits linked above.
