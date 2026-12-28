# Browser soak

Run `npm install` and `npm run brain:fetch` first. The harness needs an installed Playwright Chromium (install with
`npx playwright install chromium` if absent). It launches headless Chromium
with GPU flags and a real brain worker in every page; check the logged renderer
to confirm hardware acceleration.
There is no simulated or accelerated time.

```
npm run e2e:soak
npm run soak:web -- --cycles 200 --minutes 5 --wallpaper-minutes 100 --csv /tmp/web-soak.csv
npm run soak:web -- --phases climate,eyes --minutes 10 --interval 10
npm run soak:web -- --phases wallpaper --places picnic --wallpaper-time noon --wallpaper-weather clear --wallpaper-minutes 60
```

`e2e:soak` is a separate quick check, outside CI. It runs four circuits
of the four-place full edition. A separate six-place rooms context
warms one table visit, runs four circuits, then repeatedly rejoins
and leaves the table before a final circuit. Compare checkpoints
within the same edition and place. In particular,
`restaurant` means Café table in the full edition and the original
Restaurant in rooms. Each pair needs at least three checkpoints, including
table cleanup in rooms. Against the first measured checkpoint after
warmup, textures may not grow, geometries may grow by one and programs by
two. Lower counts are accepted.

The default full run uses 200 circuits, 30 minutes per interaction phase, and
60 minutes of Watch **in each public place**.

| Option | Meaning |
| --- | --- |
| `--phases places,climate,tools,menus,eyes,tables,wallpaper` | Select phases; default all, or places/tables with `--quick`. |
| `--cycles 200` | Circuits of the selected edition’s complete roster in the places phase. |
| `--minutes 30` | Minimum real minutes per other interaction phase (0.25 with `--quick`). Climate finishes a complete matrix even if this takes longer. |
| `--wallpaper-minutes 60` | Real minutes per place, in one isolated context per selected place. |
| `--places lab,picnic,windowsill,restaurant` | Full-edition places to watch. Interaction circuits still visit the whole roster. |
| `--wallpaper-time clock` | Clock or a held daylight preset (morning/noon/golden/dusk/night). |
| `--wallpaper-weather now` | Forecast or an injected observation (clear, overcast, mist, rain, heavyRain, storm, snow or sleet). |
| `--interval 10` | Sample interval in seconds (5 with `--quick`). Overruns skip a tick; GCs never queue indefinitely. |
| `--csv /tmp/soak.csv` | Incremental samples; default a unique file in the OS temporary directory. |
| `--built` | Build in instrument-test mode and serve from a temporary `/fly/` site with its service worker. |
| `--url http://localhost:5173/` | Use an existing Vite dev server or instrument-test build. A public build ignores the required edition overrides. |
| `--quick` | Four circuits and strict resource assertions. Keep the places phase when selecting phases. |

The interaction, eyes and rooms contexts run one at a time alongside
one uninterrupted Watch context per selected place. The default full
run can therefore have five contexts active together. Each Watch page
stays in its place and follows the clock and forecast by default. A
held weather observation is refreshed before it goes stale.

| Phase | What it exercises |
| --- | --- |
| places | Select each place through the Shelf, wait for arrival and take a matched checkpoint. |
| climate | Feed each weather observation in every full-edition place. Set five light-wheel hours and Now, hold each for 12 game seconds, then leave and return for a checkpoint after each weather. |
| tools | Use all five Tray keys at Fly, Inside, Eyes and Place. Step through structures in Focus. Hold Feather for contact and Air to full strength. |
| menus | Visit the Shelf, change Light, Pace and Idle camera, open About, return to the focused row and choose a postcard. |
| eyes | Rotate a touch viewport through portrait, short landscape and the tablet split view. At noon and night step through the Fader, Rewind and Watch. Force Off, High and Low directly to include Picture only. |
| tables | Open the directory, join the private table with a fresh browser connection, check the peer's held puff and scene attachment, then leave. Repeat at least four times. |

The rooms context starts an unlisted table on an in-process room server.
One synthetic peer stays connected while the browser leaves and rejoins.
This exercises new connections and remote hands throughout a long run
without hitting the server's limit on new rooms. The brain still runs on
the browser's ordinary clock.

The warmup frames the peer up close and at a distance, and visits the
picnic at night. This uploads the pooled fly's body, wings and wing map,
the stand-ins the camera and eyes see, the shadow, the shared aim texture
and the firefly mesh and glow. One wet print warms the footprint shader
before the fly has a chance to walk through food in a later circuit.
Leaving the picnic clears that print. Only the rooms harness needs this
extra warmup. It also checks every persistent scene actor and its
descendants by identity across an arrival with the peer present.

Every visit, including warmup, checks that the remote hand detaches and
disposes its geometry, materials and instance buffers. The CSV records a
solo `rooms:baseline` before the timed joins and a `rooms:release` after
each one. These rows use the same place, Fly view, clear weather, noon
light and render dimensions. No release may exceed that baseline for
geometries, textures or programs. The separate `rooms:tables` circuit
still checks cleanup across all six places against their own baselines
in the quick run.

Before sampling, the harness warms persistent tool meshes, icon textures,
eye pictures and each place’s pixel-mode shaders. It resets adaptive
quality before travelling so checkpoints use the same render target.
Watch keeps normal adaptive behaviour throughout.

Place checkpoints use the same settings and view. Selecting the current
place leaves its resources intact, so the climate phase leaves and returns
for a fresh scene. Other phases repeat the checkpoints after a full round
if a minute has passed since the last sweep, and again at the end of each
phase. Resource counts can vary during a round.

Only matched checkpoints for a phase and place, and continuous Watch, get
trend verdicts. At least four samples are required. Disjoint early/late
quarters are averaged and their difference divided by elapsed hours. A small
noise band (2% or 256 KiB for heaps, 10% for frame cost/brain speed) labels a
series flat; raw values and hourly rates remain visible. This is evidence for
the duration tested, not proof of an infinite bound. A growing count needs
investigation; changing camera draw counts or lazy uploads alone are not leaks.

Watch samples at least two seconds apart check that game time advances.
With brain eyes active they also check completed eye readbacks. Adaptive quality,
target FPS cap, pixel mode and eye detail are recorded to help interpret changes.
The cap is not a measured presentation rate, and these checks cannot rule out a slowdown.

Each fixed-interval sample forces `HeapProfiler.collectGarbage` in the page and
brain worker, then records page `Performance.getMetrics` heap bytes, worker
`Runtime.getHeapUsage`, backing-storage metrics in both isolates,
`Memory.getDOMCounters` nodes/listeners, localStorage
UTF-16 code units, and the canvas's renderer geometries/textures/programs, calls,
triangles, CPU frame milliseconds and brain speed (simulated/real time).
The worker's `WebAssembly.Memory` buffers found through the inspector are
counted separately, without assuming they are included in backing storage. Inspector handles are released after each query.
The CSV includes edition, screen, focus, table and connection state,
tool, depth, eye view, Trace counts, Rewind state, UI uploads and the
actual world dimensions alongside the clock and weather.

This harness does not report per-page GPU allocation bytes or the TV's resident
memory, thermal behavior or actual scanout pacing. Three's resource counts
are not GPU bytes; JS heaps are not total native memory. Forced GC and
concurrent pages perturb frame timings, so use `--phases wallpaper --places picnic` to isolate one browser page, or
measure on the real device for device performance evidence.

Room sockets bound both unread traffic and stalled sends. A reader that stops
draining reconnects for a fresh snapshot instead of retaining and replaying old
frames. The one-hour transport regression is synthetic; the browser tests separately
inject hidden/visible state into one of two pages, check reconnection after a
server restart, and check frame budgets with 127 synthetic peers. No test combines
OS-level tab hiding, a full room and reconnection on wake.

The [Apple TV soak](apple-tv.md#physical-device-soak) has a different workload
and qualification criteria. Browser samples cannot establish that Café
table sustains full quality on a hot TV. Keep raw CSVs, logs and charts
out of git. Retain a compact results table with the measured revision and
device.

Recheck defaults and assertions in [the browser harness](../scripts/webSoak.ts),
place counts in [the edition lists](../apps/web/src/instrument.ts), automation in
[CI](../.github/workflows/ci.yml), and visibility and peer-load coverage in
[the table tests](../apps/web/e2e/tables.e2e.ts). The
[TV harness](../scripts/tvosSoak.ts) defines the device plan.
