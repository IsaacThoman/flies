# The Apple TV app

<!-- docs-check: base apps/tvos -->
<!-- docs-check: base apps/tvos/src -->
<!-- docs-check: base apps/tvos/runtime -->
<!-- docs-check: generated apps/tvos/www/ -->
<!-- docs-check: generated apps/tvos/src/generated/ -->
<!-- docs-check: generated src/generated/ops.h -->
<!-- docs-check: generated www/runtime.js -->
<!-- docs-check: generated www/game.js -->
<!-- docs-check: generated www/real-game.js -->
<!-- docs-check: generated www/config.json -->
<!-- docs-check: generated www/brain/connectome.bin -->
<!-- docs-check: generated runtime.js -->
<!-- docs-check: generated game.js -->
<!-- docs-check: external packages/brain/data/connectome.bin -->

`apps/tvos` runs the game's own JavaScript (the same game entry point, bundled separately for tvOS) on an Apple TV. There is no
WebView: tvOS's WebKit is private API. Instead an Objective-C++ host runs the script in the
public JavaScriptCore framework, with a small browser in TypeScript (`apps/tvos/runtime`) that
fakes enough of the DOM and Web APIs for three.js and the game. three's ordinary
`WebGLRenderer` draws through a home-made WebGL 2 that records calls into shared command
buffers, which native code replays on OpenGL ES 3.0. 2D canvases are CoreGraphics, and the fly's
brain is C++ on a thread of its own, one per fly. Built with WeatherKit, a Swift service tells the game the
weather outside. The target links public frameworks; that does not establish App Review acceptance.

The app follows one fly. The [Shelf](playing.md#the-shelf) starts with
Lab bench and also offers Garden table and Windowsill. The
[physical-device soak](#physical-device-soak) exercises Café table as a
fourth place. Its inclusion on the TV Shelf awaits a qualifying result.
Room sockets and extra brain threads remain available to bridge tests.

Paths beginning `src/`, `runtime/`, `weather/` or `tests/` in this document are relative to
`apps/tvos/`; `packages/`, `apps/`, `scripts/` and `assets/` are relative to the repository root.
Build outputs under `apps/tvos/www/` and `apps/tvos/src/generated/`, and `Flies.xcodeproj`, are generated.

Historical measurements below are retained observations, not fresh verification of current code.
Their stated dates and machines are the available metadata; unrecorded build identities, capture
dates and hardware details are unknown. Raw captures were not available for this documentation
check, so the results remain independently unverifiable.

## How it works

Three principal host execution contexts in the default render mode, plus one thread per brain
(other queues and system tasks also run):

| Thread | Owns | Code |
| --- | --- | --- |
| Main | UIKit: the layer frames are shown in, the remote's presses and touches, the GameController framework, the splash | `src/main.mm`, `src/Remote.mm` |
| JavaScript | The JavaScriptCore context: runs `runtime.js`, then `game.js`, animation frames from a `CADisplayLink`, timers, events | `src/Host.mm`, `runtime/` |
| Render | The OpenGL ES context: replays WebGL and 2D canvas commands a frame behind JavaScript, presents | `src/Renderer.mm`, `src/Executor.mm`, `src/Canvas2D.mm` |
| Brain, one per fly | Its own `fly_brain`: loads the connectome, steps the simulation whenever time is waiting | `src/BrainBridge.mm`, `packages/brain-native` |

Built with WeatherKit, the weather outside is found on the main thread (Core Location, timers)
and in Swift's own tasks (the request), and read from the JavaScript thread
([The weather outside](#the-weather-outside)). The main thread also
handles [VoiceOver](#accessibility) and the system keyboard.

WebGL calls that return nothing are encoded into one of four 4 MiB command buffers and run later on the render thread. Object handles are numbered in
JavaScript, so creating a buffer or texture doesn't wait. Calls that need an answer
(`getParameter`, shader and link status, `readPixels`, `getBufferSubData`, `getImageData`)
can hand the buffer over and wait for the render thread to catch up (cached answers need no query): see [Reading pixels
back](#reading-pixels-back). 2D canvas drawing goes into the same stream, so a `CanvasTexture`
sees earlier drawing commands before its upload.

WebGL's default framebuffer is 640×480 during the world pass. The host scales it with
linear filtering into a 1280×720 `CAEAGLLayer` drawable, where the game composites
the menus and HUD. In legacy mode the game draws both into the 640×480 drawable. The layer
fills the screen by default.

The splash (the launch image) stays up until the screen canvas has `data-ready="true"` (or 30
seconds), then fades. The screen saver is off while the app is open.

## Building and running

Uses a Mac with Xcode (the recorded toolchain was Xcode 27) and XcodeGen (`brew install xcodegen`), and the connectome
(`npm run brain:fetch`). For a device: an Apple TV 4K on tvOS 26 or later, paired with the Mac
(Settings → Remotes and Devices → Remote App and Devices on the TV, then Xcode's Devices window or
`xcrun devicectl manage pair`), and a paid developer team signed in to Xcode. Builds sign with
`TVOS_TEAM_ID` (default `PX72AL9366`) and `TVOS_BUNDLE_ID` (default `com.isaacthoman.flies`).
The app used to be `com.isaacthoman.appletvfly`: a TV with that one installed gets this as a
separate app, with its settings starting fresh, and the old one can be deleted.
`TVOS_WEATHERKIT=1` builds in the weather outside, which needs the App ID set up first: see
[Turning it on](#turning-it-on-for-the-owner). A normal build without
the switch omits WeatherKit and location access. [iCloud saves](#enable-icloud-saves)
have a separate build switch.

```sh
npm run tvos -- build                    # the game, for an Apple TV
npm run tvos -- build --sim              # ...for the tvOS simulator
npm run tvos -- build --sim --test-scene --stand-in-brain
TVOS_WEATHERKIT=1 npm run tvos -- build  # with the weather outside (WeatherKit)
npm run tvos -- run --sim <udid>         # install and launch, printing the console
npm run tvos -- run --device <udid> --config '{"script":"game.js","stats":2}'
npm run tvos -- run --device <udid> --detached --config '{"script":"game.js","stats":10,"logFile":true}'
npm run tvos:soak -- --device <udid> --minutes 30 --warmup 5
npm run tvos:check                       # the simulator check (below)
npm run tvos:check -- --weatherkit       # ...with the real weather service
npm run tvos -- archive --version 0.1.1   # archive for the App Store (docs/release.md)
```

`build`:

1. writes `src/generated/ops.h` (the command stream's opcodes) and the asset catalog from
   `assets/` (`scripts/tvosAssets.ts`);
2. bundles the runtime (`runtime/index.ts`) with rolldown into `www/runtime.js`;
3. builds the page as one classic script, `www/game.js`, with Vite (`apps/tvos/vite.config.ts`):
   `apps/web/src/main.ts`. With `--test-scene`, the game is saved as
   `www/real-game.js` and `apps/tvos/tests/scene.ts` becomes
   `game.js`. The host
   has no module loader. The build inlines modules and copies public assets.
4. copies `packages/brain/data/connectome.bin` to `www/brain/` (and stops, saying how to get
   it, if it isn't there);
5. generates `Flies.xcodeproj` (XcodeGen, `project.yml`, with `weather.yml` and
   `weatherkit.yml` merged in when the weather is wanted, and `local-rooms.yml` for a room server
   without TLS: [Playing together](#playing-together)) and builds it with xcodebuild.

The Xcode project includes the source directory `packages/brain-native/src/` with the tvOS target flags (`-O2 -DNDEBUG -ffp-contract=off`). `--stand-in-brain` compiles
`apps/tvos/tests/brain-stand-in/` instead: a fake `fly_brain` with predictable answers, for
checking the bridge. The build stops with a message if the brain folder has no sources.

The home-screen icon, Top Shelf banners and launch image come from `assets/`
([assets/README.md](../assets/README.md)); `npm run tvos:art` renders them from the game
itself.

### The launch config

JSON, from `--config` on the command line, else `www/config.json` (what the home screen runs).

| Key | Meaning |
| --- | --- |
| `script` | The script to run, under `www/`: `game.js` |
| `url` | The page's URL (`location`); its origin maps to the app's files. Default `http://fly.local/` |
| `fit` | `fill` (default) stretches the drawable over the screen. `contain` letterboxes it |
| `pixelated` | Nearest-neighbour scaling, default `true`; `false` for linear |
| `overlayResolution` | `720p` (default) composites UI at 1280×720. `legacy` uses a single 640×480 drawable |
| `mode` | `2` (default): GL runs on the render thread a frame behind. `1`: on the JavaScript thread at the end of each frame. `0`: as each call is made, for comparison |
| `fps` | Caps the frame rate (default 60) |
| `stats` | Logs frame timings every N seconds as `stats {json}`: fps, JavaScript and GL ms per frame, draws, memory, and `cpu`, the percentage of a core each of the host's threads used since the last line: the JavaScript and render threads, each fly's brain (`flies.brain.N`), the rest as `other`, and `total` |
| `logFile` | Redirects stderr to `Library/Caches/performance.log` in the app container, replacing the previous run's log; defaults to `false` |
| `profile` | With `stats`: time spent in each WebGL and 2D canvas method |
| `gpuTiming` | `glFinish` after every frame, to time the GPU (slows it down) |
| `thermal` | Reports this thermal state (0 nominal to 3 critical) to the game in place of the TV's own, to check how it holds itself to what the TV can sustain ([Holding to what it can sustain](#holding-to-what-it-can-sustain)) |
| `deferReads` | Reads into a pixel-pack buffer wait for their copy rather than for the GPU ([Reading pixels back](#reading-pixels-back)): on by default on a device, off in the simulator |
| `glDebug` | Checks `glGetError` after every GL command |
| `typed` | Answers for the keyboard in unattended runs: each keyboard shown is answered with the next after 1.5 s, as if typed and confirmed (`null`: as if the player went back). The check uses it; nothing else should |
| `storage` | For unattended runs: a string suffix for the localStorage key (`flies.localStorage.<storage>`), so runs can use a fresh profile without touching the player's save. The check and measurements use it; nothing else should |
| `drive` | Scripted remote input for unattended runs, waiting on the canvas's `data-*` state: `[["wait", {"ready": "true"}], ["press", "ArrowRight", 650], ["swipe", "ArrowUp"], ["touch", 0.5, -0.2, true], ["sleep", 500], ["log", "mark"]]`. Presses, swipes and touches go through the same native code as the remote's (`runtime/report.ts`) |

`devicectl ... --console` (what `run --device` uses) attaches a debugger, which slows
JavaScript down in historical observations (about 1.5x; capture date and machine unknown).
Use detached runs for measurements.

### Physical-device soak

Build for the paired Apple TV with the real brain and local storage.
`tvos:soak` installs the last device build and launches it detached in
an isolated profile. Its URL `?soak=1&alone` exposes the full place list
for this measurement. Running the command only starts the drive.
Keep the TV awake and the app in the foreground. An interruption after
the measurements start invalidates them even if it fits between samples.
The scripted gestures need the remote. When VoiceOver has it, the host
logs an error and skips the drive. Check VoiceOver separately with the
physical remote. Reduce Motion is supported. The drive presses Select
to start the first Rewind clip if the preference opens it paused.

```sh
FLIES_ICLOUD=0 npm run tvos -- build
npm run tvos:soak -- --device <udid> --minutes 30 --warmup 5
```

`scripts/tvosSoak.ts` first checks the controls. It waits for the native
brain, tests the eight-second fade and wake presses, visits the Shelf and
About, exercises all five tools and opens Inside, Focus and Eyes. It pairs 100
tagged swipes with 100 opposing or perpendicular clicks, checking each
result. It plays, pauses and scrubs Rewind, steps between events and
checks Back at the root. These are injected inputs.

For the physical remote check, start with Sugar in Fly, controls visible
and VoiceOver off. Repeat this sequence 25 times, lifting between gestures.
That gives 200 inputs. Pause the count for wake presses. Record the remote
model and any missed, doubled or unexpected changes.

| Swipe on the surface | Then click the ring | Expected state after the click |
| --- | --- | --- |
| Left | Right | Fly with Bitter |
| Up | Left | Fly with Sugar |
| Right | Up | Inside with Sugar |
| Down | Down | Fly with Sugar |

A swipe alone should move only the aim. Check the selected key and the
depth stop after **each** gesture. The target is zero wrong changes.
Run the [VoiceOver check](#accessibility) separately.

An optional warmup at Café table precedes the timed sections. Each
place gets an active run followed by a comparison in Fly with controls
hidden, the Tray moving between Sugar and Bitter, then controls hidden
again. `--minutes` sets the active Café table interval alone. Allow extra
time for the other places, comparison windows and state waits. A timed
warmup cannot guarantee a hot start. On an already hot Apple TV, use
`--warmup 0`. Drawing the Café beforehand can trigger the thermal governor
and leave that place at a reduced resolution when the measured run begins.
Check the first active samples for heat and picture size. A cool start or
a reduced picture already rules out qualification, though the rest of the
run can still reveal performance problems. Keep the normal governor on.

Keep `profile`, `gpuTiming` and `glDebug` off. Wait for `drive: done` in
`Library/Caches/performance.log`. Copy the log out **before relaunching**
and check it with the analyzer.

```sh
xcrun devicectl device copy from --device <udid> \
  --domain-type appDataContainer --domain-identifier com.isaacthoman.flies \
  --source Library/Caches/performance.log --destination /tmp/fly-performance.log
npm run tvos:soak -- --analyze /tmp/fly-performance.log
```

`scripts/tvosMeasurements.ts` reads two-second samples. It counts game
frames drawn and uses their timestamps, since the host may receive
display callbacks on which the game draws nothing. An incomplete drive,
missing samples or a nonempty `issues` list fails the check.

- Each place must report serious or critical heat at the start of its
  active phase **and** at the first sample. Leave the thermal override
  unset. A cool run can diagnose an issue but cannot qualify the scene.
- Active coverage must reach 60 seconds each at Lab bench, Garden table
  and Windowsill, and 1,800 seconds at Café table. Every complete
  two-second sample must reach 30 fps. The report also shows the slowest
  rolling ten-second active window. All phases must keep Classic at
  640×480 with a 1280×720 UI. Check both the canvas state and the
  actual framebuffer and drawable sizes. The small temporary surface
  used while the host starts is allowed before measurement.
- The moving Tray may add at most 0.5 ms of JavaScript per drawn frame
  over the mean of the two hidden comparisons for that place. Check the
  worst complete Tray sample as well as the average. The first counter
  reading in each phase can include activity from the previous phase
  and only supplies the starting point.
- The exercise must continue throughout. It checks for changing regional
  glow, Feather contact, full Air, eye updates, each camera depth and
  Rewind. Check that eye samples and native brain replies continue to
  advance throughout each active minute. The script also reports
  memory and host timing tails.

Use a fresh log. The host snapshots `nativeDrawn`, `nativeDrawnAt`
and `nativeJsMs` together at successful presentations. Subtract two
snapshots to get draws, elapsed milliseconds and the JavaScript time
spent through the same frame, including callbacks that skipped drawing.
The last field accumulates unrounded times. Multiplying rounded averages
by callback counts can hide a small overrun. The screen's `drawn`
counter updates less often and does not prove presentation.

Reports include the canvas state, elapsed `atMs`, and `thermalState` (0 nominal, 1 fair,
2 serious, 3 critical). `intervalMs` measures animation-frame starts; `completedIntervalMs`
measures render-thread frame completions. Neither is a hardware scanout measurement. Check
their tails as well as average FPS, and compare early and late windows for slowdown and memory
growth. `bitmapUploadBytes` totals the converted canvas and image texture bytes submitted during
each stats window. The host retains 4096 frame records (about 68 seconds at 60 FPS). Choose a stats interval
shorter than the history at the measured frame rate.

A separate `--url` run samples a single page. It skips the exercise
and cannot qualify a place. The drive waits for `data-ready="true"`,
logs `drive: page sample start`, then logs `drive: page sample complete` after the requested
duration. Stats are logged every five seconds. Use `--overlay legacy` or `--overlay 720p`
to choose the composite resolution.

```sh
npm run tvos:soak -- --device <udid> --minutes 1 --url '?alone&ui=gallery'
```

## The Web APIs that exist

This is a partial browser API implementation; some missing operations are inert shims rather
than exceptions. JavaScriptCore provides modern JavaScript features, including `Intl`, typed arrays, `Promise`, `WeakRef`,
`FinalizationRegistry`. There is no JIT. The historical estimate was about 16 times slower than a
desktop browser; capture date, workload and comparison machine are unknown.

- **Window**: `window`/`self`/`globalThis`, `addEventListener` etc., `innerWidth`/`innerHeight`
  (fixed at 1920×1080), `devicePixelRatio` (1), `screen`, `matchMedia` (static answers),
  `getComputedStyle` (the element's own `style`), `location` (URL getters and writable hash; navigation methods log and do not navigate), `history` (inert), `navigator` (`getGamepads()` is always empty).
- **Document**: `document.getElementById`, `querySelector(All)` (tag, `#id`, `.class` and
  combinations; no combinators), `createElement`, `body`, `head`, `activeElement`,
  `visibilityState` and `visibilitychange` (when the app goes to the background), `fonts`.
  `<canvas id="game">` is in the body before the script runs, as in `apps/web/index.html`.
  Elements are a tree with attributes, `dataset`, `style` and `classList`, but nothing is laid
  out or drawn: every element reports the screen's size.
- **Events**: `Event`, `CustomEvent`, `KeyboardEvent` (the remote; see below) with capture and
  bubbling. `MouseEvent`, `PointerEvent` and `WheelEvent` exist as classes. Native remote input does
  not generate them; an element's `click()` dispatches a synthetic `MouseEvent`.
- **Canvas**: `getContext('webgl2')` on one canvas (the screen canvas; a second WebGL canvas
  gets `null`) and `getContext('2d')` on any number of others. No WebGL 1, no
  `OffscreenCanvas`, no `toDataURL` (returns `data:,`) or `toBlob` (gives `null`).
- **WebGL 2**: all of it that three.js uses, on OpenGL ES 3.0. Only the runtime's explicit extension whitelist is exposed, subject to native support.
  The recorded simulator observation had `EXT_color_buffer_half_float` but not `EXT_color_buffer_float`: `RGBA16F`
  render targets work (the test scene checks one), `RGBA32F` ones are incomplete. three warns
  "EXT_color_buffer_float extension not supported" at start-up because it asks for that
  extension whenever it makes an `RGBA16F` target, which `PMREMGenerator` does for the
  reflections; they render all the same. Use `HalfFloatType` or `UnsignedByteType` render
  targets, never `FloatType`. No timer queries, no
  transform feedback, no `KHR_parallel_shader_compile`: a shader compiles the first time it's
  drawn, which stalls that frame; warm materials up (`renderer.compile`) while the splash is up.
  `antialias: true` requests up to 4× MSAA, bounded by the GPU's sample limit. The game uses
  `false` on the context and multisamples its Classic world target separately.
  Fences (`fenceSync`, `clientWaitSync`, `getSyncParameter`) are real.
- **2D canvas**: CoreGraphics. Paths, `roundRect`, `Path2D`, fills and strokes, gradients
  (linear, radial, conic), patterns, line dashes, shadows, clipping, every
  `globalCompositeOperation`, transforms, `drawImage`, `get`/`putImageData`, `fillText`,
  `strokeText`, `measureText`, `letterSpacing`. Not: `filter` (accepted, ignored),
  `isPointInPath`/`isPointInStroke` (always false), `direction` (stored but not passed to native drawing).
  Text uses the fonts the page has loaded with `FontFace`, else a system font, with a monospaced fallback for monospace.
- **Fonts.** The runtime implements `FontFace`, `face.load()`,
  `document.fonts.add(face)` and `document.fonts.ready`. The game bundles
  IBM Plex Sans 500 and 600 and IBM Plex Mono 500 as WOFF2
  (`apps/web/src/ui/fonts.ts`). `src/Fonts.mm` asks CoreText for font
  descriptors from the data and can fall back to system fonts. Verify
  the faces and line breaks on a TV. There is no CSS `@font-face`.
- **Images**: `Image`/`<img>`, `createImageBitmap` (from a `Blob`, an image or a canvas),
  `ImageBitmap`, from the app's files, `blob:` and `data:` URLs (PNG, JPEG, anything ImageIO
  reads). Decoding happens off the JavaScript thread. No remote images.
- **Files**: `fetch` of the app's own files (GET only; relative URLs resolve against
  `http://fly.local/`), `blob:` and `data:` URLs. `Response` (`arrayBuffer`, `json`, `text`,
  `blob`, `bytes`; `body` gives the whole file as one chunk), `Request`, `Headers`, `Blob`,
  `File`, `URL`, `URLSearchParams`, `URL.createObjectURL`. This fetch shim serves local files only: anything
  else rejects. (The weather service's requests are native: [The weather outside](#the-weather-outside);
  the [test socket bridge](#playing-together) is native too.) No
  `XMLHttpRequest`, `WebSocket`, `EventSource`.
- **Storage**: `localStorage`, kept in `NSUserDefaults`, which tvOS limits to 500 KB in all (keep it
  small: settings, and each fly's record of at most 96 KB, [From launch to launch](simulation.md#from-launch-to-launch)).
  Every write to `localStorage` here copies the whole store into `NSUserDefaults`.
  `sessionStorage` lasts as long as the app runs. No IndexedDB, cookie jar or Cache API (`document.cookie` is only a string property).
- **Timers and frames**: `setTimeout`, `setInterval`, `requestAnimationFrame` (the display
  link, 60 Hz; a frame isn't started while two are still on their way to the screen),
  `requestIdleCallback`, `queueMicrotask`, `performance.now()` (no marks or measures),
  `console` (to the device console), `reportError`.
- **Misc**: `crypto.getRandomValues`, `crypto.randomUUID` (no `crypto.subtle`),
  `structuredClone`, `atob`/`btoa`, `TextEncoder`/`TextDecoder` (UTF-8, UTF-16LE, Latin-1),
  `AbortController`, `DOMException`, `ResizeObserver` (fires once, at the screen's size),
  `IntersectionObserver` and `MutationObserver` (inert).
- **Not there**: `Worker` (it is `undefined`: the brain is `__native.brain`), modules and
  `import()` at run time (Vite inlines them; `import.meta.url` is `http://fly.local/game.js`),
  WebGPU, WebXR, video, the Gamepad API, pointer and touch events, `alert` (logged), `confirm` (returns false),
  `navigator.clipboard` and `navigator.share`.

## The remote

Per `packages/contracts/src/remote.ts`, all on `window`:

| Remote | Event |
| --- | --- |
| Clickpad outer ring up/down/left/right (or 1st-gen edge tap) | `keydown`/`keyup` `ArrowUp`, `ArrowDown`, `ArrowLeft`, `ArrowRight` (`code`: key name) |
| Touch-surface swipe up/down/left/right | `keydown`/`keyup` `ArrowUp`, `ArrowDown`, `ArrowLeft`, `ArrowRight` (`code`: `"Swipe"`) |
| Clickpad centre (click) | `Enter` (`code`: `"Enter"`) |
| Back (Menu on the first Siri Remote) | `Escape`, except at the root (below) |
| Play/Pause | `MediaPlayPause` |
| Finger on the touch surface | `remotetouch` CustomEvent, `{ x, y, touching }`, -1 to 1, y up |

Buttons come from UIKit presses (`src/Remote.mm`). A held button repeats: `keydown` with
`repeat: true` after 400 ms, then every 100 ms, until `keyup`. Swipes (UIKit swipe recognisers)
are an arrow `keydown` and `keyup` at once with `code: "Swipe"` and no
repeat. Play and Rewind ignore that pair because continuous
`remotetouch` already moves the hand or playhead. On the Shelf a swipe
steps focus.

The touch surface's position comes from the GameController framework: the remote's micro
gamepad with `reportsAbsoluteDpadValues`, whose dpad is where the finger is (UIKit only says how
a touch moved). Whether a finger is down comes from UIKit's touches; the dpad reads exactly
(0, 0) once the finger lifts, and that is ignored so `x` and `y` keep their last values. The
app reads no buttons from GameController, so no press is reported twice. A click is a finger on
the surface too, so `remotetouch` events come with it; the game freezes touch-surface aim for
80 ms on a centre press (`Select`) so clicking the dome doesn't spoil the aim.

In [Play](playing.md#controls-in-play), Left and Right move along the
Tray and Up and Down move between depth stops. Centre uses the tool.
In Focus, Left and Right step through the anatomy and a slide orbits it.
Play/Pause opens Rewind. There, Left and Right step through events,
Centre toggles playback and a slide scrubs. Play/Pause or Back closes
Rewind. The first click after the controls hide wakes them and consumes
the press through repeats and release.

Holding Up stops at Focus. Press Up again to open Eyes.
Back leaves the selected structure first. From Eyes, Focus or Inside it
returns to Fly. From Fly or Place it opens
the Shelf. Play/Pause on the Shelf returns to Play. The Shelf is the
root. The game assigns `window.__flyAtRoot` (`AT_ROOT_PROPERTY`) and
the runtime forwards changes to native code. At the start of a Back
press, the main thread reads that flag. At the root, tvOS takes the
press and can leave the app. The scripted drive logs that handoff and
keeps running. See [Accessibility](#accessibility) for VoiceOver input.

## The brain

`globalThis.__native.brain` is `NativeBrainBridge` (`packages/contracts/src/brain.ts`),
implemented in `src/BrainBridge.mm` over `packages/brain-native/include/fly_brain.h`:

- `start(seed)` starts this bridge's brain thread, once (8 MB stack, QoS user-initiated: below the JavaScript
  and render threads). It requests memory mapping where safe for the bundled `www/brain/connectome.bin` (38 MB) and builds
  the brain there; the main and JavaScript threads never wait for it. `status()` is `loading`
  until then (and before `start`), then `running` or `failed` with `error()`.
- `spawn()` on the first bridge makes another bridge, with its own brain and thread when
  `start(seed)` is called on it, reading the same bundled connectome. A spawned bridge's
  `stop()` wakes its thread to end and frees the brain; reducing the fly count calls it through
  `NativeBrainDriver.dispose()`. The first brain is kept by the host. Each bridge has its own
  senses, time waiting, results and locks; no brain waits for another.
- `neurons()`, `connections()`, `eyeDirections(side)` (a new `Float32Array` each call),
  `eyeAcceptance()` and `rateNames()` are fixed once running; ask once.
- `submit(dtMs, scalars, lightLeft, lightRight)` copies the senses (`Float32Array`s; scalars in
  `SENSE_ORDER`, light one value per facet, or `null` with the eyes shut) under a lock the brain
  thread holds only to copy them out, adds `dtMs` to the time waiting, and returns. Time waiting
  is capped at 100 ms: while the brain is busy, submitted time piles up to one step of at most
  100 ms, and anything beyond is dropped, so a brain slower than real time runs slow rather
  than falling further behind. The newest senses replace older ones. Submits before `running`
  are ignored.
- The brain thread sleeps until time is waiting, takes all of it as one `fly_brain_tick`, and
  publishes the result.
- `read(out)` copies the latest state (`COMMAND_ORDER`, then `STATE_STATS`, then one rate per
  `rateNames()` entry) into a `Float32Array` and returns how many states there have been. The real
  brain reports 84 rates: nine neural readouts, the 63 regions (`region.<id>`) and the 12
  vision stages. Nothing on this side assumes a count: the bridge sizes everything from
  `fly_brain_rate_count`, and the stand-in reports as many rates so the simulator check can check the count and last rate (not every value). `NativeBrainDriver` copies the regions into its `regionRates` in the catalog's order,
  without allocating.

A historical simulator observation of the real brain (`packages/brain-native` as of 15 November 2026) loads in about 150 ms
and keeps up with real time at 60 submits a second, on an M5 Pro. This is not a direct Apple TV brain-throughput measurement; hardware game observations are below.

The app opens one brain, even with an older multi-fly save. The bridge
still supports `spawn()` and `stop()`. The [November 2026 multi-fly
measurements](#several-flies-on-peev) put the memory increment at about
58 MB per native brain on peev. Those tests used a different roster,
camera and scenes.

## The weather outside

Build with `TVOS_WEATHERKIT=1` to offer **Real weather** on the Shelf.
It starts off on a fresh install. Until it is enabled the game uses its
generated forecast and summer day. Turning it on lets the app use local
conditions, sunrise and sunset ([Outside weather](world.md#outside-weather)
and `apps/web/src/scene/outside.ts`).

`globalThis.__native.weather` is
`NativeWeatherBridge` (`packages/contracts/src/weather.ts`), made by `src/WeatherBridge.mm` over a
Swift service it finds by its Objective-C name (`FlyOutsideWeather`). A build without the service
has no `__native.weather`, and the game keeps its made-up forecast.

- `weather/Shared/OutsideWeather.swift` holds what the JavaScript thread reads (status, error,
  the last answer as JSON, Apple Weather's attribution, a version that counts answers) under a
  lock it holds only to copy, and keeps the last answer in `NSUserDefaults` (the conditions and
  when they were fetched, never where) for the next run.
- `weather/WeatherKit/Service.swift` finds the answer, on the main actor. `start()` (the game
  calls it on entering Play with **Real weather** enabled, or when enabled on the Shelf) asks for When
  In Use location permission the first time; after that it takes one location fix at a time
  (`requestLocation`) and uses it for six hours, a TV not being one to move. It rounds the
  coordinates to two decimal places (about a kilometre) and asks WeatherKit for the current
  conditions and today's daily forecast (for its sunrise, sunset and solar noon) in one
  request. It asks again every 20 minutes while the app is open (not before WeatherKit's answer
  expires unless the one-hour maximum interval wins), and after a failure sooner, backing off from a minute to
  20. Timers don't fire while the app is suspended; when it becomes active again it asks if the
  answer is 20 minutes old. A relaunch within 20 minutes of the last answer uses the kept one
  and doesn't ask. Apple Weather's attribution is requested separately at startup and kept for the run after
  success, with another attempt after a weather answer if retrieval failed, so a kept weather
  answer can also have attribution. `stop()` stops it asking.
- `start` and `stop` dispatch to the main actor; other bridge reads copy under a lock.
  The game polls `version()` every two seconds and parses conditions
  on change. The status and error strings also feed canvas diagnostics.
- What JavaScript gets (`OutsideConditions`): cloud cover, precipitation (mm an hour), visibility
  (m), wind speed (m/s), WeatherKit's condition (`foggy`, `snow`...), whether it is day, the
  observation's time, and sunrise, sunset and solar noon as local hours (null where the sun
  doesn't rise or set). Not the location. `status()` says what it has: `locating`, `fetching`,
  `ok`, or why it has nothing: `denied` (location permission refused or restricted),
  `no-location`, `offline`, `unauthorised` (WeatherKit refused the app: the capability isn't on
  its App ID), `failed`; `error()` says more. The game logs `weather outside: <status>
  (<error>)` on the console each time it changes, and puts it on the canvas as `data-outside`,
  with `data-outside-age` (seconds), `data-weather-from` and `data-sun-from`.

### What Apple's documentation says it needs

The following external requirements were recorded in November 2026. Account state, pricing
and platform policy were not revalidated by the source-only check; consult the linked Apple
documentation before enabling the service:

- [WeatherKit](https://developer.apple.com/documentation/weatherkit) is on tvOS from 16 (this
  app targets 26), and so is
  [`WeatherService.weather(for:including:_:)`](https://developer.apple.com/documentation/weatherkit/weatherservice/weather(for:including:_:)).
  The recorded quota interpretation was one request per call however many data sets it includes ([Apple, on the
  developer forums](https://developer.apple.com/forums/thread/750791)).
- Core Location is on tvOS with
  [When In Use authorisation only](https://developer.apple.com/documentation/corelocation/requesting-authorization-to-use-location-services)
  (Always is for "All platforms except tvOS and visionOS"),
  [`requestWhenInUseAuthorization()`](https://developer.apple.com/documentation/corelocation/cllocationmanager/requestwheninuseauthorization())
  and the one-shot
  [`requestLocation()`](https://developer.apple.com/documentation/corelocation/cllocationmanager/requestlocation())
  (tvOS 9); `startUpdatingLocation()` isn't on tvOS. The prompt shows
  `NSLocationWhenInUseUsageDescription`, which Info.plist must have ("Authorization requests
  fail immediately if the required keys aren't present"), and only while the app is in the
  foreground.
- The [WeatherKit entitlement](https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.developer.weatherkit)
  (`com.apple.developer.weatherkit`), on an App ID registered with
  [WeatherKit ticked under App Services and under Capabilities](https://developer.apple.com/help/account/configure-app-services/weatherkit/).
  A wildcard App ID can't have it, so a device build signs with an explicit one.
- [Attribution](https://developer.apple.com/weatherkit/get-started/): an app that shows weather
  data from Apple must "clearly display the Apple Weather trademark ( Weather), as well as
  the legal link to other data sources", and one that shows it changed ("value-added") must
  attribute it to " Weather" "along with a notice that the data provided by Apple has been
  modified". tvOS can't open the link, and
  [`legalAttributionText`](https://developer.apple.com/documentation/weatherkit/weatherattribution/legalattributiontext)
  (tvOS 16.4) is the "text that should be made available to users for apps that cannot display
  the attributionURL contents in a Safari view". The Shelf’s About page shows the mark, that the game
  has modified the data, the legal text and the legal page's address, all from
  `WeatherService.attribution`. Watch keeps the display clear. The game shows no weather
  alerts, which have rules of their own.
- [Quotas](https://developer.apple.com/weatherkit/): 500,000 calls a month come with the
  developer membership; more is a subscription (a million a month for US$49.99, up to 200
  million). Unused calls don't roll over.
- Privacy. See the [privacy manifest](../apps/tvos/src/PrivacyInfo.xcprivacy),
  [policy](privacy.md) and [App Privacy draft](app-store-answers.md).
  WeatherKit receives a rounded location. The JavaScript bridge receives
  conditions and solar times without coordinates. Apple excludes responsibility for data collected by Apple in its
  [App Privacy guidance](https://developer.apple.com/app-store/app-privacy-details/).
  The shipping edition never joins a room or contacts its directory.
  The weather service's required-reason API is `NSUserDefaults` for its last answer (CA92.1);
  Core Location is not a required-reason API.

### Cost

At an assumed one request every 20 minutes while the app is open and Real weather is on: 72 a day for a TV
that shows the fly around the clock, about 2,200 a month, so the recorded 500,000 quota would cover
about 230 TVs doing that, and none while a TV sleeps (tvOS suspends the app). Attribution requests are separate and may retry after failure; their quota treatment was
not established by this source check.

### Turning it on (for the owner)

The recorded setup used a wildcard profile; current account/profile state is unknown.
WeatherKit needs an explicit App ID and matching entitlement. Ordinary builds leave it off
unless requested, and the game uses its made-up forecast.

1. In [Certificates, Identifiers & Profiles](https://developer.apple.com/account/resources/identifiers/list)
   for team `PX72AL9366`, open the App ID `com.isaacthoman.flies` (or whatever
   `TVOS_BUNDLE_ID` is), or register it: Identifiers → + → App IDs → App, Explicit Bundle ID.
   WeatherKit set up on the old `com.isaacthoman.appletvfly` doesn't carry over: this is a new App ID.
2. On its **Capabilities** tab tick **WeatherKit**, and on its **App Services** tab tick
   **WeatherKit** too (the usual missing step when WeatherKit refuses an app). Save.
3. Build and install with the switch on: `TVOS_WEATHERKIT=1 npm run tvos -- build`, then
   `npm run tvos -- run --device <udid>`. Xcode's automatic signing (`-allowProvisioningUpdates`)
   makes an explicit development profile for the App ID with the entitlement, in place of the
   wildcard one.
4. On a fresh install, check that Play opens without a location request.
   Open the Shelf, turn **Real weather** on and allow location access
   while the app is in use. Check the Apple Weather attribution in
   **About**. With Light at **Now**, inspect
   `data-weather-from` and `data-sun-from` separately.
5. If conditions are missing, check the device console for
   `weather outside: …`. The status
   `unauthorised` with a `WDSJWTAuthenticator` error means WeatherKit doesn't accept the App ID
   yet (check both tabs; Apple's side can take a while), `denied` that location was refused
   (Settings → Privacy → Location Services on the TV).

Keep building with `TVOS_WEATHERKIT=1` from then on: a build without it has no weather service,
and the game goes back to the made-up forecast.

### Checking it

The simulator check (below) builds the stand-in service (`tests/weather-stand-in/Service.swift`,
`--stand-in-weather`): with no WeatherKit and no location, it answers with fixed conditions. The check verifies
their keys and values and the attribution service name, but not the whole attribution payload;
it also checks that the service reports `fetching` then `ok`, and that stopped it says `idle`.
`npm run tvos:check -- --weatherkit` builds the real service instead, grants the app location
(`simctl privacy`) and sets the simulator's, and checks that it asks WeatherKit and either returns conditions or reports
`unauthorised`. It does not assert a particular error string. A real answer needs a signed build on an App ID
with the capability.

In browser tests, `feedWeather` in `apps/web/e2e/settings.ts` supplies
observations directly to `__fly.outside.feed`.

## Playing together

The shipping Apple TV edition does not start a room client or listen
for invitations. These retained bridges are exercised by the simulator
test scene. The [rooms harness](online.md#running-it-locally) runs in
a browser. The device measurements below describe earlier builds.

### The line to the room

`globalThis.__native.socket` is `NativeSocketBridge` (`packages/contracts/src/socket.ts`), made
by `src/SocketBridge.mm`. Each line is an `NSURLSessionWebSocketTask` in an ephemeral session
whose delegate runs on a queue of the bridge's own, never the JavaScript or main thread.

- What arrives waits in the line's inbox until the game takes it, once a frame
  (`apps/web/src/online/native-socket.ts`): `next` copies a binary message straight into the
  game's one 64 KiB `ArrayBuffer` (`JSObjectGetArrayBufferBytesPtr`); JavaScript caches a
  `DataView` per message length, allocating one when it first sees that length; the room's rare JSON comes back as a string. A frame with nothing new is two
  native calls, each a lookup under a lock (the check times them: about a microsecond a frame in
  the simulator).
- It keeps what a browser's line keeps (`apps/web/src/online/socket.ts`): at most 256 messages
  or 256 KB waiting to be taken, and as much waiting to go. A line that falls further behind is
  closed with 1000, "line fell behind", its backlog dropped; the game opens it again and the
  room gives it the table as it is now. A binary message bigger than the game's buffer closes the
  line with 1009 (the server's 4 KiB limit applies to incoming client messages, not all outbound JSON).
- A line that can't open, fails or drops is closed with 1006 and no reason, as a browser's is;
  the room's own close keeps its code and reason. The line reports closed only once everything
  that came before the close has been taken, as a browser hands on its messages before its close
  event.
- On backgrounding (`sceneDidEnterBackground` in `src/main.mm`), the
  page sees `visibilitychange` and open lines close with code 1001.

The simulator test build uses `--local-rooms` to exercise the bridge
against a local echo server. That setting, `ROOMS_URL` and launch URL
parameters do not expose rooms in the TV edition.

### Typing

`globalThis.__native.keyboard` is `NativeKeyboardBridge` (`packages/contracts/src/text-entry.ts`),
made by `src/KeyboardBridge.mm`. `ask(title, value, kind, done)` returns at once; on the main
thread the host presents an alert titled with the field's label, holding what the field holds,
brings up tvOS's full-screen keyboard for it, and calls `done` on the JavaScript thread with what
was typed (OK), or null (Cancel, or Back). The kind sets the keyboard: `code` (ASCII, no
autocorrection or capitals), `name` (words capitalised), `password` and `new-password` (hidden,
marked as one or the other for the system). One question at a time: asking while one is up
answers the first with null, and the new one comes up once the first is down; `close` takes it
down the same way. The game's frames go on under it, but the remote is the keyboard's: while it is
up `Remote` sends the game nothing, and what the game was holding (the Select that asked) is let
go as it comes up.

The game types through a `TextEntry`, polled each frame, as it does a browser's hidden input:
`NativeTextEntry` (`apps/web/src/ui/text-entry.ts`) asks the bridge when a field is begun, and
when the keyboard answers the field takes the whole of what was typed at once (to its length),
ending as Return (`done`) or Escape (`cancel`) would.

### Eight flies on a TV

This earlier drive paired one native fly with seven synthetic clients
walking in circles and sending state 20 times a second. It opened an
unlisted room at midday in clear weather, fed the fly, threw a ball
every 20 seconds and then watched the automatic camera. The timed
phases each took half the requested duration. The current
[soak](#physical-device-soak) uses a different drive and a single fly.

Measured 16 November 2026 on an Apple TV 4K (3rd generation), tvOS 27.2.1, release build, against
a room server on a Mac over the local network (by address, with no ATS exception), `--minutes 20`.
The TV was warm from an earlier soak and reported thermal state 2 (serious) throughout.

| Phase | FPS in 10-second windows | Mean JavaScript a frame | Its p95, median window and worst | Draws a frame (host's mean) |
| --- | --- | --- | --- | --- |
| Playing at the table | 55–60, mean 59.9 | 7.5 ms | 13.1 ms, 26.6 ms | 48.7 |
| Screensaver at the table | 59.9–60 | 6.2 ms | 8.9 ms, 18.6 ms | 48.4 |

This was one locally simulated fly and seven sent from elsewhere. All seven others were there
throughout, with no reconnects; memory stayed at 183–187 MB. The
host's draws are a mean over every frame: with the eyes at 20 Hz, two frames in three are the
usual 34 and the third refreshes the eyes (about 83). `state.calls` is one frame sampled every
200 ms, every twelfth frame at 60 fps, so it can lock onto the eyes' frames and read about 85
for minutes on end; it never read more than 93. In steady state a frame that rebuilds the reflections defers the eyes' refresh
(`apps/web/src/eyes/eyes.ts`); the first picture, with no previous light, can bypass that deferral.
The historical reflection rebuild was reported as 34 draws. Brought back from the background with Settings in front,
the same run of the app was in its own seat 3 s later; a capture of the TV's screen at a room
decodes to the room's link.

## Reading pixels back

The TV targets 30 Hz for six 32×32 views of the world and up to 60 Hz
while a ball swoops. The 20 Hz observations below used the earlier Low
setting. See [The eyes](simulation.md#the-eyes) for how a view becomes
facet samples. Both of three's ways work and are checked by the test scene (`tests/scene.ts`, a
32×16 target, red on the left and green on the right, checking red, green and alpha at one sampled pixel on each side; blue and other pixels are not asserted):

- `renderer.readRenderTargetPixels(target, ...)` is synchronous: one `readPixels` query, so
  the JavaScript thread hands over its commands and waits until the render thread has replayed
  everything submitted so far (in mode 2 that can include the end of the previous frame), and
  the GPU has finished drawing the target. It also undoes, for that frame, the overlap between
  JavaScript and GL replay that mode 2 exists for.
- `renderer.readRenderTargetPixelsAsync(target, ...)` reads into a pixel-pack buffer, sets a
  fence and polls it. The fence is real: the render thread writes the newest signalled fence
  into shared memory, so zero-timeout polling reads that shared state without a query; nonzero timeouts can synchronise. When it has signalled, `getBufferSubData` is
  still a query (it waits for the render thread to catch up, but not for the GPU). The answer arrives later through timer polling and represents an earlier picture; its age
  depends on completion and scheduling.

  On the Apple TV, OpenGL ES's `glReadPixels` into a pixel-pack buffer waits until the GPU has
  drawn what it reads. The fly's eyes are drawn just after the frame's scene, so reading them
  held the render thread for the GPU's whole frame, and the next frame could only start once
  the GPU was idle: JavaScript, GL replay and the GPU in turn rather than side by side. Where the
  GPU took most of a frame, that was 40 frames a second (the bar and the restaurant, "Measured
  on peev"). So the executor reads an RGBA8 picture
  in two halves (`Executor::deferRead`): at once, a blit on the GPU into a renderbuffer of its
  own, with a GL fence after it; then, when the render thread finds that fence signalled, the
  `glReadPixels` from its copy into the page's buffer, which no longer waits. WebGL fences the
  page makes in between are held until the read is done, so a fence after a read still
  signals after it, and anything that would see the buffer (`getBufferSubData`, deleting it, new
  data in it, `finish`, a `clientWaitSync` with a timeout) finishes the reads into it first:
  several flies' eyes, each read into a buffer of its own, don't wait on one another. Other formats, and
  the multisampled default framebuffer, are read at once as before. The simulator renders in
  software, with no GPU for a read to wait for, so there it reads at once unless the launch
  config asks otherwise (`deferReads`): the simulator check's test scene does, so its
  `readbackAsync` goes this way, and its real game doesn't. With the deferral on, the real game's
  table of eight in the simulator, which already stalls for 10 to 30 seconds rendering in
  software, lost its room more often: 1 of 5 checks passed against 3 of 5 on `dev`, run turn
  about. With it off there, 3 of 5 against 4 of 5, the same stalls and the same failures on
  both: that part of the check is at the mercy of how busy the Mac is.

Historically measured in the simulator (M5 Pro, the software renderer, mode 2; capture date unknown): the synchronous read takes
0.08 ms on average (0.5 ms at most) on tvOS 27 and 0.11 ms (1.9 ms at most) on tvOS 26, and the
frame rate is the same with or without it (60 fps); the async read resolves about 5 ms after it
starts, before the next frame (most of that is three's 4 ms polling interval). These say the
path is correct and cheap on a Mac; they say nothing about the Apple TV, where the wait is for
its render thread and GPU. On a device, run the test scene (`build --test-scene
--stand-in-brain`, `run --device <udid>`) and read `readback` and `readbackAsync` in its
`report` lines. The game uses the async path with at most one read in flight per fly, retaining the last
completed facet values while it waits. Resolution changes wait for the read before disposing
its target, and keep the previous light until the new picture arrives. `data-eyes-updates`
counts completed pictures; `data-eyes-ms` includes submission and resampling CPU time, excluding
the asynchronous wait. A readback's final data copy can still wait for queued render-thread
commands; this is not a fully asynchronous native transfer.

## Holding to what it can sustain

The host exposes `ProcessInfo.thermalState` through
`__native.thermalState()` and logs changes. `Warmth` in
`apps/web/src/quality.ts` lowers the frame cap first and then the
world resolution. The UI stays at 1280×720 in the standard composite.

| Level | Frame cap | World pixels |
| --- | --- | --- |
| 0 | 60 fps | 640×480 |
| 1 | 40 fps | 640×480 |
| 2 | 30 fps | 640×480 |
| 3 | 30 fps | 320×240 |
| 4 | 30 fps | 214×160 |

- It asks once a second. Fair for 15 s steps down a level, and another each minute it stays fair;
  serious steps down at once and every 45 s while it lasts; critical every 15 s.
- It steps back up only after the TV has been nominal for a long while, a level at a time: 10
  minutes at first, twice that each time a place warms the TV (once a spell, however many steps
  it took), up to two hours. A step up that warms the TV within 10 minutes comes straight back
  down.
- Each place keeps its last level and recovery wait in
  `localStorage` (`flies.warmth`). The thermal governor leaves the brain
  clock and eye detail alone. At 40 fps on a 60 Hz display the frames
  alternate one and two refreshes apart (`apps/web/src/main.ts`).
- Read `data-warmth` for the level, `data-thermal` for the device state
  and `data-fps` for the cap. Browsers and iOS use the separate
  [adaptive quality](web.md#running-on-what-people-have) path.

**Historical comparison.** On peev on the night of 16 November 2026, starting cool, the picnic's, the windowsill's, the lab's
and the bar's screensavers at midday and at night held 59.9–60 FPS at level 0, nominal
throughout. The restaurant, from a fresh install, held 59.7–60 FPS in every 10-second window of
10 minutes of its midday screensaver and 10 of its night one, at level 0 and nominal; run again
straight after, with its weather and light sweep first (56.6–60 FPS), the same, until the TV went
to sleep for want of a press of its remote. The TV never warmed that night, so the governor had
nothing to do there; its steps are checked by `apps/web/tests/warmth.test.ts`, and on a TV by
the launch config's `thermal`. Earlier the same day, on a TV already hot from hours of tests,
the restaurant at 60 sank as low as 15 FPS ("Measured on peev").

## Checking it

For current measurements, use the [physical-device soak](#physical-device-soak).
For bridge and input checks, use the [simulator check](#simulator-correctness-check).
The following runs used earlier interfaces, place rosters and scripts.
Their **Restaurant** was the full bistro. None of them qualifies the
single-table Café scene. The `--flies` and `--table` flags mentioned in
the November records belonged to those older scripts.

### Measured on peev

Measured 16 November 2026 on peev, Apple TV 4K (3rd generation, A15), tvOS 27.2.1: signed
Release, 640×480, mode 2, real 166,700-neuron connectome, Low eyes except for the High phase, no
WeatherKit. `tvos:soak --minutes 30` ran detached, with 10-second stats written to the app's
cache, on the code that reads the eyes back without waiting ([Reading pixels back](#reading-pixels-back)),
draws behind a black veil into one pixel, and shades the bar and the restaurant more cheaply
for the same picture (`docs/places.md`, "The Apple TV's budget"). It finished (`soak complete`)
in 53 minutes 46 seconds, with no drive timeouts or runtime errors. A TV whose display is asleep
launches the app but draws nothing (`frames: 0`, a 300×150 framebuffer): wake it first.

The splash lifted 2.4 seconds after the host started. Steady screensaver by place; the windows
at the start and end of each 3-minute phase are left out. "Built" is the place's
`data-place-ms`, the JavaScript that builds it behind the veil, and "Select to arrival" runs from
the press on the former Place control until the veil lifted.

| Place | Built | Select to arrival | FPS, midday / night | Mean JavaScript per frame | Highest window's JavaScript p95 | Mean GL replay per frame | Draws per frame | Memory |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Picnic | 568 ms (at launch) | 2.1 s | 59–60 / 59.9–60 | 3.48 / 3.40 ms | 7.78 ms | 7.5 ms | 33–39 | 182 MB |
| Windowsill | 1,100 ms | 2.5 s | 59–60 / 60 | 2.73 / 2.86 ms | 6.85 ms | 14.0 ms | 25–28 | 166 MB |
| Lab | 1,273 ms | 2.8 s | 59.1–60 / 59.9–60 | 3.09 / 2.90 ms | 7.10 ms | 13.8 ms | 25–27 | 210 MB |
| Bar | 1,130 ms | 2.5 s | 59.1–60 / 60 | 2.80 / 2.95 ms | 8.44 ms | 13.9 ms | 25 | 176 MB |
| Restaurant | 2,137 ms in steps (longest 416 ms) | 4.1 s | 15–60 / 15.3–37.6 | 4.30 / 4.54 ms | 17.68 ms | 32.4 ms | 18–20 | 229 MB |

The same soak on `dev` at `8e50250`, before these changes: the bar at 40–58 FPS (about 50) and the
restaurant at a flat 40, with GL replay 17.0 and 22.0 ms a frame; select to arrival 4.2–4.7 s for
the windowsill, the lab and the bar and 11.1 s for the restaurant; GL replay about 14 ms
everywhere else.

- **The render thread waited for the GPU at every reading of the fly's eyes.** With the eyes off,
  or only their read skipped, the restaurant and the bar ran at 60 FPS and the restaurant's GL
  replay fell from 20 to 0.4 ms a frame (`gpuTiming` on): the eyes are drawn just after the
  frame's scene, and the pixel-pack read of them waited until the GPU had drawn it, so JavaScript,
  GL replay and the GPU took turns. Read a frame later, they no longer do ([Reading pixels
  back](#reading-pixels-back)). The GL replay that remains, about 14 ms where a place's GPU work
  fills most of a frame, is the render thread waiting to present, not working: the picnic's is
  7.5 ms.
- **The bar holds 60 FPS.** Every 10-second window of its screensaver, at midday and at night,
  was 59.1–60 FPS, and the TV stayed thermally nominal.
- **The restaurant holds 60 FPS while the TV is cool, not for long once it is hot** (the game now
  holds itself to what the TV can sustain: [Holding to what it can sustain](#holding-to-what-it-can-sustain)). Its GPU work
  fills most of a frame at 60 FPS, where the read's waiting had held it to 40, and the TV heats
  up: its thermal state went to serious (2) during its weather sweep and stayed there, and the
  screensaver fell from 60 to as low as 15 FPS as the TV slowed its GPU and CPU (JavaScript rose
  from 2.5 to 12 ms a frame). Shading it once a fragment and drawing its street only through the
  shop front (after this soak) gave, in a restaurant-only run starting serious: the weather
  sweep at 39–59 FPS (mean 55), the midday screensaver at 60 FPS for over 3 minutes until the TV
  went critical (3), then 20–55; the night at 36–58 (mean 39). The other places, at nominal,
  never left 59–60. To hold 60 hot, the restaurant's per-pixel work has to fall by about a third
  again: the largest costs left are the casters' exact shadows (a quarter to a third of its GPU
  time in desktop measurements), its transparent layers, its clear coat and its reflections.
- **The restaurant comes in after about 4 seconds, against 11.** Behind a black veil the world is
  drawn into one pixel, so the frames that build it and send each part of it to the GPU don't
  wait for a full picture of the room. The first visit after an update compiles its two big
  programs, about 2 seconds each on the TV (the arrival in a verification run was 8.0 s); tvOS
  keeps them compiled after that, across launches.
- Memory goes down again when the fly leaves a place (210 MB at the lab, 176 MB at the bar next).
  The restaurant is the largest, at 229 MB.

These historical single-player measurements did not include Online. The current app uses
the native socket bridge described above, including the separate eight-fly observation.

### Several flies on peev

Measured 16 November 2026 on peev, Apple TV 4K (3rd generation, A15), tvOS 27.2.1: signed
Release of pull request #106 at `52c93dbb`, which let an Apple TV live four, with the host's
per-thread `cpu` in its stats; 640×480, mode 2, the real connectome, Low eyes, no WeatherKit.
Each case ran `tvos:soak --flies N` detached with 10-second stats. Alone: the whole tour (each
place in every weather and light, then its screensaver at midday and at night), `--minutes 10`
for one fly and `--minutes 2` for three and four, about 27 minutes each. At a table:
`--table --flies 4 --minutes 10` against a room server on the Mac over the local network, the
TV's four flies and four fake devices' (a table of eight, full as tables then were), at the picnic. The first window
of each phase is left out. Two flies weren't measured.

The screensaver, FPS over its 10-second windows (mean, and lowest to highest):

| Place | 1 fly | 3 flies | 4 flies |
| --- | --- | --- | --- |
| Picnic | 59.9 (59.1–60) | 59.6 (57.8–60) | 54.7 (45.2–58.9) |
| Windowsill | 59.9 (59.0–60) | 58.1 (50.3–60) | 53.8 (50.5–57.6) |
| Lab | 59.9 (58.9–60) | 58.1 (49.5–60) | 57.8 (46.7–60) |
| Bar | not reached; 40–58 in [Measured on peev](#measured-on-peev) | 30.1 (29.9–30.8) | 30.1 (30.0–30.9) |
| Restaurant | 41.0 (40–43.1) playing, at launch | 18.9 (17.8–21.8) | 20.4 (17.9–25.8) |

At the picnic, where the flies meet most: its sweep through every weather and light, then its
screensaver (at the table, playing among the others, then its screensaver):

| | 1 fly | 3 flies | 4 flies | 4 at a table of 8 |
| --- | --- | --- | --- | --- |
| FPS | 58.9 / 59.9 | 56.1 / 59.6 | 54.6 / 54.7 | 45.5 / 54.7 |
| Frame-start interval p95 (mean of windows) | 19.3 / 19.2 ms | 26.8 / 26.1 ms | 26.1 / 25.8 ms | 30.7 / 23.3 ms |
| JavaScript a frame (mean; highest window's p95) | 3.79; 11.2 / 3.76; 9.8 ms | 6.62; 12.7 / 5.30; 9.3 ms | 7.94; 14.5 / 9.27; 18.0 ms | 13.56; 31.2 / 11.69; 21.5 ms |
| GL replay a frame | 13.8 / 13.5 ms | 10.5 / 12.3 ms | 9.3 / 7.9 ms | 7.8 / 5.4 ms |
| Draws a frame (host's mean) | 38 / 38 | 72 / 67 | 77 / 78 | 83 / 74 |

Over each whole run:

| | 1 fly | 3 flies | 4 flies | 4 at a table of 8 |
| --- | --- | --- | --- | --- |
| Each brain thread, mean share of a core | 39% | 15–17% | 19–24% | 8–24% |
| Any brain thread's busiest 10 s | 87% | 71% | 64% | 48% |
| JavaScript thread | 28% | 34% | 40% | 72% |
| Whole process, mean (busiest 10 s) | 75% (146%) | 91% (232%) | 131% (276%) | 131% (214%) |
| Memory | 162–221 MB | 271–334 MB | 327–405 MB | 333–336 MB |
| Thermal state, share of windows | serious 95%, critical 1% | nominal 34%, serious 63%, critical 4% | nominal 30%, serious 70% | serious 98% |

- **The earlier client capped the TV roster at three** (`NATIVE_MOST`). With four the screensaver misses 60 fps
  at the picnic (54.7, windows down to 45) and the windowsill (53.8); with three it keeps 58 to 60
  in the lighter places, as one fly does.
- **No brain ran short.** Each thread stayed well under a core, the busiest 10 seconds of any at
  87% (the one fly, in the lab's sweep). A lone fly's brain was busier than each of several's.
- **The frame is the limit.** JavaScript a frame doubles from one fly to four (3.8 to 7.9–9.3 ms at
  the picnic, 13.6 ms playing at a full table), and frames come later than JavaScript and GL
  replay together account for: frame-start p95 is 26 ms with three or four against 19 with one.
  That is time neither counts, and most likely the eyes' readbacks, from three flies one every
  frame, waiting for the render thread ([Reading pixels back](#reading-pixels-back)).
- **The bar and the restaurant fall with any company from three flies.** Already held by the render
  thread with one fly (40 FPS in the restaurant), their GL replay grows from 21 to 35–40 ms in
  the restaurant and 17 to 23–24 ms in the bar, to about 20 and 30 FPS with three as with four.
  Fewer flies won't bring them back; fewer eye refreshes with company would.
- **Memory grows by about 58 MB a fly**, as expected of a native brain: 405 MB at most with four,
  in the restaurant.
- **It runs warm.** Every run reached serious (2) within four minutes, even one fly's, and the
  nominal windows with three and four were mostly in the bar and the restaurant, where frames are
  fewest. Critical (3) came briefly in the lab's sweep with three and in the bar with one.
- The one-fly run stopped writing its log 24 minutes in, during the bar's sweep just after a
  critical window, though its process was still there an hour later; it isn't known why, and it
  has no bar or restaurant screensaver.

### Sustained performance on Rufus

Measured 15 November 2026 on Rufus, Apple TV 4K (3rd generation, AppleTV14,1), tvOS 27.2.1
(24K157): signed Release, 640×480, mode 2, real 166,700-neuron connectome, Low eyes except for
the High-eye interaction phase. The runs were detached, with 10-second stats written to the
app's cache; no console, GPU timing or GL debug was attached.

The measured build completed `tvos:soak --minutes 20` in 23 minutes 3 seconds: interaction phases
followed by ten minutes each of midday and night screensaver.

| Phase | FPS in steady 10-second windows | Mean JavaScript per frame | Highest window's JavaScript p95 | Memory |
| --- | --- | --- | --- | --- |
| Midday screensaver | 59.9–60.0 | 4.22 ms | 10.40 ms | 140.4–142.5 MB |
| Night screensaver | 59.9–60.0 | 4.60 ms | 11.84 ms | 142.5–143.5 MB |

Feeding, sixteen ball throws, the Low/High eye picture, pause/settings, and waking the
screensaver all completed. There were no runtime errors or drive timeouts, and every thermal
sample was nominal. The last six complete 10-second windows all reported 60 FPS. Memory
increased about 3 MB after interaction warmup; this run does not establish an overnight bound.

This meets the sustained average 60 FPS target on this device, not an every-frame guarantee.
Startup and lighting changes had 10-second averages as low as 58.6 FPS. In steady screensaver,
the worst window's frame-start interval p95 was 19.71 ms and render-completion interval p95
was 20.83 ms, so some pacing variation remains even when average FPS is 60. These intervals
are CPU-side measurements, not display scanout. Raw logs, CSVs and test evidence are outside
git; this table is the retained summary.

### Simulator correctness check

`npm run tvos:check` (`apps/tvos/tests/simulator.tvos.ts`) builds the
test scene and the game with a stand-in brain, iCloud disabled and the
local echo server permitted. It boots a fresh Apple TV 4K simulator.
Use `--no-build` to reuse a compatible build or `--runtime tvOS-26-0` to
select the older system. The first launch checks the native bridges.

- a held Right repeats (the check accepts two to four repeats in 650 ms), Select, a swipe, Back and Play/Pause arrive as
  the right keys in order; a second Back, after the scene has said it is at its root, doesn't
  reach the game and the host says tvOS took it;
- three touches arrive, and the finger lifts where it was;
- text measured and drawn on a 2D canvas, used as a `CanvasTexture`;
- the render target reads back correctly both ways, with timings;
- the game's two render passes (`apps/web/src/stage.ts`): the depth clear between the backdrop
  and the table takes effect, in a render target and on the screen; an `RGBA16F` target renders
  and keeps values over 1; and the game's lawn and table top seen from a fly's height, which
  must be clipped, are all table at the bottom of the picture. The last is asserted on any
  renderer but the simulator's, which gets it wrong (see below); the check prints how wrong;
- `localStorage` keeps a value; `fetch` reads a bundled file;
- the brain bridge: the stand-in reads the bundled connectome header and reports its neuron and
  connection counts (not a whole-file integrity check), its eyes and selected rate names; the
  rate count is 84, as in the real brain, and the last value is checked. Selected commands
  check sweet taste, male taste, grounded input and light asymmetry; a 600 ms burst is submitted, and the largest reported step observed must be positive and
  at most 100 ms (pending time beyond the cap is dropped);
- the weather bridge, against the stand-in weather service: its conditions arrive with the expected keys and values, and its
  attribution service name is checked (not its complete payload), and its status goes `fetching`, `ok`, and
  `idle` once stopped (with `--weatherkit`, the real service: above);
- the socket bridge, against an echo server the check runs: a text and the bytes of a view both
  ways, the bytes copied into the scene's buffer; a URL that is no WebSocket's, and a port nobody
  listens on, give lines closed with 1006 and no reason; a message bigger than the buffer closes
  its line with 1009; a line sent more messages than it keeps closes with 1000, "line fell
  behind", with nothing left to take; the server's close (4321 and a reason) comes after the
  message it sent before it; a line the game closed is forgotten; and what a frame with nothing
  new costs;
- the keyboard bridge, answered by the launch config's `typed`: asked twice at once, the first
  is answered with null and the second as typed; a press while it is up goes to it and not the
  scene, and the press that asked is let go as it comes up; frames go on meanwhile;
- the host's frame stats.

The second launch runs the bundled game with the same stand-in brain in
a fresh profile. It uses `instrumentDrive()`, the controls section of the
[physical-device soak](#physical-device-soak). The game must publish
its own readiness, fade and wake the controls, use the tools, navigate
the Shelf, change places, show Inside, Focus and Eyes and replay a real clip
of the stand-in’s actions. The stand-in has no named region rates.
Its regional glow must stay empty. Sampled game draw counts and host
window means must stay below 150 during the measured interaction.

The check writes screenshots of the test scene, Inside, Focus and paused Rewind,
and an instrument log, to a temporary directory outside the repository.
It prints the paths and shuts down and deletes its simulator. The
simulator’s software renderer and the Mac’s CPU cannot establish frame
rates or thermal limits on a TV.

### The simulator's renderer loses clipped triangles

The historical simulator investigation used Apple's software renderer ("Apple Software Renderer",
`APPLE-22.0.12` on tvOS 26, `APPLE-24.0.2` on tvOS 27), and reported clipping failures: some triangles
that have to be clipped (against the near plane, or against the sides of the picture) are
dropped, whole or in part. Which ones depends on where their vertices are and in what order they
come; unclipped triangles were reported to draw in that investigation. In the game, close to the fly, this
punches wedges out of the table top and the napkin, all meeting at the table's middle (the
table top is one fan of 96 triangles), through which the lawn of the backdrop pass shows, and
cuts stripes out of the jars. The whole-table view, where nothing needs much clipping, looks as
it does in a browser.

The historical investigation attributed this to the renderer rather than the host: the same three.js triangles, one per draw, are dropped with or without
multisampling, depth testing, culling or primitive restart, on the screen or in a render
target, and the host passes draws to GL untouched. Drawn by the Mac's GPU in Chromium (ANGLE on Metal), every one matches the same
triangle clipped by hand. On an Apple TV, OpenGL ES runs on the GPU, which clips in hardware,
so the device should not show it; until a device has run the test scene, that is a strong
expectation, not a measurement (its `clipping` report must say `wrong: 0`).

The recorded investigation found no clean workaround in the simulator: the renderer ignored `gl_ClipDistance`
(`GL_APPLE_clip_distance` is listed, but a distance of -1 clips nothing), and suggested clipping on the CPU or another renderer. These findings have no retained
capture date or independent verification here. Judge the look of anything near the camera
in a browser.

## Enable iCloud saves

The Apple TV builds local-only unless `FLIES_ICLOUD=1`. The existing Apple
Developer team must enable **iCloud with CloudKit** and **Push Notifications**
on App ID `com.isaacthoman.flies`, then associate
`iCloud.com.isaacthoman.flies` and refresh the provisioning profiles.
The phone and tablet app use the same App ID, container and resolved KVS
identifier. Follow the shared portal, schema deployment and TestFlight steps
before shipping. [Enable iCloud saves on both targets](ios.md#enable-icloud-saves).

Build for a device with `FLIES_ICLOUD=1 npm run tvos -- build`, or compile
without signing using `FLIES_ICLOUD=1 npm run tvos -- build --sim`.
Use the signed development build on the Apple TV's default user, with the
same test Apple Account as the iPhone or iPad. Open **iCloud**
on the Shelf and choose **Use iCloud**. Check handoff to the other device
and back, including a foreground transition and loss of network. The
app follows one fly. The original local save remains available through
**Play locally**. The TV runtime lacks the compression streams needed
for manual code and file transfer.

## What isn't verified

- **Performance.** The older runs cannot establish the current
  [hot-device result](#physical-device-soak), an overnight bound or the
  cost of an individual brain step or readback.
- **The real remote**: the original check did not use the Simulator window or keyboard; every press, swipe and touch in the check is
  scripted, through the same native code as real input from the point UIKit hands it over. The
  headless simulator does connect a micro gamepad, so the GameController path is set up there.
  On a device, check: presses and repeats on the clickpad ring and centre; swipes; that the
  touch surface reports absolute positions with y up through the 2nd-generation remote's dpad,
  and that lifting the finger reads exactly (0, 0) as assumed; that a click doesn't also arrive
  as a GameController button (none is read, so it shouldn't); that Play/Pause reaches the app
  as a press (it isn't the Now Playing app); and that Back at the root really leaves the app.
- **Clipping**: that the device's GPU draws the triangles the simulator loses (above). Run the
  test scene on it and read `clipping` in its `report` lines.
- **The weather outside**: no retained signed WeatherKit run is established by these observations. Unchecked: the location prompt on a TV and the
  location a TV gives; signing with the explicit profile; real conditions, sunrise and sunset
  reaching the game, and how the mapping looks under them; the attribution WeatherKit returns
  and how it lays out in About (and that the Apple logo in " Weather" draws there, which
  CoreText's font fallback should give it); refreshing across suspend and resume over a day;
  the calls a day it really makes.
- The home-screen icon's parallax and the Top Shelf banner on the home screen.
- **VoiceOver.** The bridge and its automated checks still need validation
  with VoiceOver and a Siri Remote on an Apple TV.

## Accessibility

The OpenGL layer has no native controls. With VoiceOver active,
`apps/web/src/accessibility/tvos.ts` reads the same `MenuAccess` model as
the [browser mirror](web.md#accessibility). It publishes the active
surface’s ordered controls, labels, values, focus and design-space bounds
through `__native.voiceOver` (`packages/contracts/src/voice-over.ts`).
Session and surface numbers guard against stale updates. Secret fields
omit their contents. Announcements of new action results are spaced at
least three seconds apart.

On the main thread, `src/VoiceOverBridge.mm` reuses
`UIAccessibilityElement` objects by id. They also act as tvOS focus
items. Their bounds follow the displayed canvas, including letterboxing.
Focus, activation, adjustment and Escape return to the JavaScript
thread. When a control reports a focus change, its reply updates the
snapshot without taking focus back from a later remote gesture. The
host avoids announcing over a system sheet or keyboard.
Turning VoiceOver off removes the elements and releases a held tool.
The host also forwards Reduce Motion and the preferred text size.

While VoiceOver is on, `src/Remote.mm` lets the system handle navigation
and suppresses ordinary gesture input. Play/Pause retains its direct
path. Back can dismiss the current surface and passes to tvOS on the
Shelf. `apps/web/tests/tvos-accessibility.test.ts` checks the JavaScript
bridge. Run the [VoiceOver checks](testing/voiceover.md) on a TV.
Verify focus after system sheets as well.

## Host components

The host consists of: the host (`Host.mm`, `JSHost.h`, `Host.h`), the command executor
(`Renderer`, `Executor`, `Canvas2D`, `Fonts.mm`),
the runtime (`dom.ts`, `web.ts`, `webgl.ts`, `canvas2d.ts`, `color.ts`, `glConstants.ts`,
`ops.ts`, `native.ts`), the frame-stats and `drive` hooks (`runtime/report.ts`), the XcodeGen
spec, the privacy manifest, the build script, the asset-catalog pipeline and App Store archiving
(`scripts/apple.ts`, [release.md](release.md)).

The runtime has no network HTTP `fetch`, browser `WebSocket` or
`EventSource`, `crypto.subtle` or Now Playing integration. Optional
weather and iCloud services use native networking.

Other components include: the remote (its own `Remote` class; Play/Pause is its own key; key repeat;
the touch surface through GameController; the root flag pushed from JavaScript instead of polled
from the game's state), the brain bridge and its stand-in, real WebGL fences, `FontFace` in
place of fonts bundled by file name, `sessionStorage` in memory instead of sharing
`localStorage`'s store, readiness from `data-ready`, nearest-neighbour
stretch by default, the test scene and the simulator check, game artwork rendered by script, and
the test socket bridge, the system keyboard and the VoiceOver bridge.
