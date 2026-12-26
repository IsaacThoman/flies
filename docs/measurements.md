# Measurement provenance

Each result belongs to the revision and setup recorded with it. Dates
without “captured” identify source revisions. Where the original capture
date or machine is unknown, it stays unknown.

The historical frame, browser and fingertip runs predate the Tray, Fader
and Trace. Measurements of the full Restaurant do not cover Café table,
even though both use the ID `restaurant`. Record the edition, actual
world dimensions, eye settings and workload for new [browser runs](web-perf.md).
The [TV soak](apple-tv.md#physical-device-soak) requires its own hardware evidence.

| Evidence | Retained source revision and date | Machine or runtime recorded with it |
| --- | --- | --- |
| [Frame cost](rendering.md#the-frame), [flight and vision](simulation.md#flight) | `11f3a15`, 16 November 2026 | Chromium on an M-series Mac for the frame; Node/browser for flight and vision; exact model not recorded |
| [World queries and build cost](places.md#the-world) | `1c8354f`, 16 November 2026 | Desktop Node/Chromium; exact machine not recorded |
| [Browser comparisons](web.md#measured) | `ac957d9`, 16 November 2026 | M5 Pro, shared under load; WebKit 26 and throttling are recorded; the Chromium version was not retained |
| [Native brain speed and memory](../packages/brain-native/README.md#speed-and-memory) | `7d452a3`, 16 November 2026 | Apple M5 Pro, one thread, release C++; TV figures there are estimates |
| [Neuron engine](../packages/brain/README.md#neuron-model), [region cost](../packages/brain/README.md#cost) | `11f3a15`, 16 November 2026 | M5 Pro; workloads are described; scripts supply default seeds, while capture seeds were not recorded |
| [Fly update cost](../packages/fly/README.md) | `d91c8dd`, 16 November 2026 | Node with JIT and V8 interpreter; exact machine not recorded |
| [Food responses](world.md#food), current columns | `56d9f3b` with `scripts/foods.ts`, captured 17 November 2026 | Apple M5 Pro, macOS 27.0.1, Node 26.12.0, shared host; seeds 1–3, hunger 0.7 and 1, 10 s each; historical before columns retained |
| [Phototaxis](simulation.md#a-light-on-the-table) | `56d9f3b` with `scripts/phototaxis.ts`, captured 17 November 2026 (prior captures `7ea05eea`, `f8a9225`) | Apple M5 Pro, macOS 27.0.1, Node 26.12.0, shared host; 96 trials, seeds 1–8 both sides (1–4 at night/30 mm), 3 min each, paired with unlit controls |
| [What would carry phototaxis](simulation.md#what-would-carry-it) | `56d9f3b` with `packages/brain/scripts/routes.ts`, captured 17 November 2026; the experiment branch `exp-l1-sustained-luminance` (`739a44a`, `c3ac446`) with `scripts/phototaxis.ts` and its lamp script, 17 November 2026 | Current routes: Apple M5 Pro, macOS 27.0.1, Node 26.12.0, seeds 1–3, 50 Hz for 5 s; historical experiment on a shared M5 Pro/Node 26.12.0 host at load 11–16 |
| [Brain response and recovery](../packages/brain/README.md#what-it-does-and-doesnt-reproduce) | `56d9f3b`, captured 17 November 2026; `packages/brain/scripts/report.ts` | Apple M5 Pro, macOS 27.0.1, Node 26.12.0, shared host; seeds 1–3, default 16 ms ticks, 106 scalar and 64 visual recovery cases per seed; costs retained historically |
| [Seeing](../packages/brain/README.md#seeing) | `56d9f3b`, captured 17 November 2026; `packages/brain/scripts/vision.ts` | Same machine/runtime; seeds 1–3, the full battery with withdrawals on and off; 24 additional full-precision right-eye grating comparisons |
| [Taste](../packages/brain/README.md#senses), [hunger](../packages/brain/README.md#hunger), [thirst](../packages/brain/README.md#thirst), [courtship](../packages/brain/README.md#courtship) | `56d9f3b`, captured 17 November 2026; the named taste, hunger, thirst and song scripts | Same machine/runtime; default seeds 1–3, extension/drinking seeds 1–20, held-sugar 20 s, resting hunger comparisons 10 min; costs retained historically |
| [Grooming](../packages/brain/README.md#what-it-does-and-doesnt-reproduce) | `56d9f3b`, captured 17 November 2026; `packages/brain/scripts/grooming.ts` | Same machine/runtime; seeds 1–3, 25/50/100 Hz, 2 s region/pair stimulation and 60 s held dust; pose occupancy counted exactly |
| [Regions](../packages/brain/README.md#how-fast-each-fires-and-fullhz) | `56d9f3b`, captured 17 November 2026; `packages/brain/scripts/regions.ts` | Same machine/runtime; seed 1, 63 regions, the script's complete stimulus set; table and derived display scales refreshed |
| [Learning](../packages/brain/README.md#learning), brain-only assays | `56d9f3b`, captured 17 November 2026; `packages/brain/scripts/learning.ts` | Same machine/runtime; survey/conditioning/dishes seeds 1–3, colour comparison seeds 1–5; independent output probe: fresh brain, 10 ms ticks, 30 Hz for 2 s, pooled seeds 1–3 (old probe window unrecorded); whole-animal captures recorded separately below |
| [Leg feedback](../packages/brain/README.md#senses), [wing feedback](../packages/brain/README.md#what-it-does-and-doesnt-reproduce) | `56d9f3b`, captured 17 November 2026; `scripts/legs.ts`, `packages/brain/scripts/wingbeat.ts` | Same machine/runtime; seeds 1–3, 600 s leg-feedback rest, named grooming/flight/withdrawal controls, leg rates 25/50/200 Hz and wing rates 100/150/200/250 Hz; costs retained historically |
| [Antennal pushes](../packages/brain/README.md#what-it-does-and-doesnt-reproduce) | `56d9f3b`, captured 17 November 2026; `scripts/antenna.ts`, `packages/brain/scripts/antenna-routes.ts` | Same machine/runtime; seeds 1–3, 10 min wall/jar runs and named push/no-bump controls; route stimulation 1 s after 2 s settling |
| [Temperature](../packages/brain/README.md#temperature) | `56d9f3b`, captured 17 November 2026; `packages/brain/scripts/thermo.ts`, `scripts/thermotaxis.ts` | Same machine/runtime; steps/rest seeds 1–3, choice seeds 1–9 for 180 s each way, spot seeds 1–6 for 180 s; triple-rate reading tested separately |
| [Finger](playing.md#the-fingertip) | `56d9f3b`, captured 17 November 2026; `scripts/finger.ts`, `packages/brain/scripts/fingertip.ts` | Same machine/runtime; walking-on seeds 1–3 for 5 min, fingertip seeds 1–6 at 0°/70°, skins 0.69/0.43/0.05 and speeds 600/15 mm/s; named finger-loom test passes |
| [Learning](../packages/brain/README.md#learning), whole-animal assay | `56d9f3b`, captured 17 November 2026; scratch copy of `scripts/ethogram/training.ts` used by `scripts/ethogram.ts --assay training` | Same machine/runtime; Life timestamps aligned to `performance.now()` to match the in-process driver, zero stale-command ticks; original mixed-clock captures retained as invalid diagnostics. 36 trials (18 learning/control pairs), seeds 1–3, both pieces trained; dishes blue/yellow with sugar and swoop, tiles blue/red with swoop, 5 min training plus 3 min test. KC/change counts are learning-on readouts; paired preferences exclude trials with no choice |
| [Neuromodulation](../packages/brain/README.md#slow-neuromodulation), diagnostic limitation | `56d9f3b`, captured 17 November 2026; `packages/brain/scripts/modulation.ts` | Same machine/runtime; sleep comparison seed 1 and none/VL/VPM walking seeds 1–3 complete. VUM seeds 1–2 fail when plastic edges overlap the probe's output gain; seed 3 completes at 32.2%. The older VUM triplet remains attributed to `028eacd4` |
| [Sleep and daily rhythm](../packages/brain/README.md#sleep-and-the-daily-rhythm) | `56d9f3b`, captured 17 November 2026; `scripts/sleep.ts` | Same machine/runtime; natural and still-leg controls at hunger 0.7, six-seed siesta/night/deprived-dawn hours, two-seed other hours; Lively five half-hour rows, seeds 1–2; threshold seeds 1–8. Historical parameter-selection sweeps retained |
| [Flight](simulation.md#flight), [checkerboard escape](../packages/brain/README.md#what-it-does-and-doesnt-reproduce) | `56d9f3b`, captured 17 November 2026; scratch instrumented copy of `apps/web/tests/swoop-escape.budget.ts`, `scripts/ethogram.ts --assay escape` | Same machine/runtime; swoop floor/wing-sensor factorial seeds 1–4, 8 throws each, ON/OFF seeds 1–5, hand-wired loom seeds 1–4, 6 throws each; per-flight ranges. Escape scorecard 8 trials per condition, seed bases 20000/30000; historical browser captures retained |
| [Smell](../packages/brain/README.md#smell), inputs, steering and sparse KC responses | `b73e08e4` (resting taste input, rebased onto smell merge `c0deb562`), captured 17 November 2026; `packages/brain/scripts/olfaction.ts --part audit`, `orn-table.ts --check`, `packages/brain/scripts/olfaction-steering.ts` and `packages/brain/scripts/olfaction-kc.ts` | Apple M5 Pro, macOS 27.0.1, Node 26.12.0, shared host; pinned annotation/DoOR checks; steering seeds 41–50, 130 runs, 20 s rest/5 s stimulus; KC seeds 1–3, seven odour conditions each, 2 s rest/2 s stimulus |
| [Smell](../packages/brain/README.md#smell), current README recovery comparisons | `b73e08e4`, captured 17 November 2026; `packages/brain/scripts/olfaction-controls.ts` with its calibration/summary reducer and `packages/brain/scripts/olfaction-noninferiority.ts` | Same machine/runtime; 40 calibration runs (seeds 101–120 in both contexts), 186 evaluation runs (seeds 21–23), 408 amended-assay runs (control plus 25 odour/25 bristle pulses, seeds 141–148); 20 s settling and 67 s recording each; original scripts and decision rules unchanged |
| [Smell](../packages/brain/README.md#smell) in the world: reaching food, the checks, cost | `24bd6de4` and `7b09b557` (the changes between them change no result), captured 18 November 2026; `scripts/plume.ts` (reach, escape, rest, night, cost) and `scripts/foods.ts` with and without `--no-smell` | Apple M5 Pro, macOS 27.0.1, Node 26.12.0, shared host under load; reach seeds 51–70 both layouts on/off in a draught and in still air (160 runs, 30 s settling and 190 s each); escape seeds 30000–30003 at six l/v each way; rest (10 min) and night (1 h) seeds 1–6 each way; food table seeds 1–3, hunger 0.7 and 1, 282 trials each way; brain cost seeds 1–3, raw CPU |
| [Learning](../packages/brain/README.md#learning), with the brain's own smell | `b73e08e4`, captured 17 November 2026; `packages/brain/scripts/learning.ts --part smells --seeds 61,62,63,64,65,66` | Same machine/runtime; ethyl acetate/isoamyl acetate at full strength on both antennae, each as CS+; seven US/pairing conditions, paired learning on/off (168 trials). Scratch copy adds raw-row output only for exact pooled means/ranges; recorded commands are walk, turn, back, escape and feed |
| [Smell](../packages/brain/README.md#smell), resting-smell diagnostics and provenance limitation | `b73e08e4`, captured 17 November 2026; recovered scratch diagnostics (a local-neuron rate probe and a night-touch comparison, not committed), importing this worktree and explicitly selecting `restingSmell` | Same machine/runtime; local/PN rates: seed 1, 3 s settling/5 s recording, 20 ms ticks; generic night-touch comparison: seeds 200–205, 20 s settling/3 s touch 0.6, 20 ms ticks, clockSleep 1/sleepPressure 0.5/depth 0. These diagnostics do not establish the original README examples' exact setup; those examples and the static completeness grouping statistics remain unresolved |

The smell refresh applies to the current brain README. The pre-registered
[olfaction study](olfaction-study.md) and [gate protocol](olfaction-gates-protocol.md)
retain their original commit-bound captures and are not relabelled. Historical
timings are retained.

[Apple TV](apple-tv.md#physical-device-soak) and [iOS](ios.md) retain their own dated,
named-device measurements. CPU budget thresholds are separate from historical
wall-time observations: `scripts/cpuBudget.ts` calibrates them in M5 Pro CPU
milliseconds, and tests run the budgets serially.

For another measurement, record the capture date, commit, machine/device,
OS and runtime, workload/seed, sample count and whether other work was running.
Keep raw evidence outside the source branch and link a compact results table.

## Single-fly instrument

Captured on 26 December 2026 on a shared Apple M5 Pro running macOS
27.0.1, Node 24.24.0 and Xcode 27.3. The candidate is `e1824c58`. Compared with
`944a3ad7`, the only changes to the built site are styling in the help and
privacy pages and the service worker cache version.
The application scripts match byte for byte. Timings include other work on
the Mac. Browser tests use all 166,700 modelled neurons unless noted.

### Web build and launch

The [one-place build](web.md) with the operator, contact and two URLs
contains 24 files totalling 17,020,359 bytes. The entry script is
1,498,460 bytes, 439,883 with Node gzip. The 22-file default build
totals 16,997,191 bytes. A clean `git archive`, `npm ci` and rebuild with
the same public values and brain data reproduced the configured site
byte for byte. From `dist` the command below returned
`0ba39f3019dd95ac0b0c314345be2813c116313fc0f17eb2f2a6be97e046abc9`.

```sh
LC_ALL=C find . -type f -print | LC_ALL=C sort | xargs shasum -a 256 | shasum -a 256
```

`node scripts/webPerf.ts --build --phases loads` used Chromium
159.0.8154.6. Each profile had three fresh contexts, with a second
visit in each. The local preview served both profiles without HTTP
compression. The phone profile used
390 × 844, 1.6 Mb/s down, 150 ms latency and 4× CPU throttling of
the page only. Times are medians from navigation.

| Profile | First frame | Play with a running brain |
| --- | ---: | ---: |
| Desktop, fresh | 336 ms | 617 ms |
| Desktop, cached | 224 ms | 484 ms |
| Phone profile, fresh | 9.62 s | 81.76 s |
| Phone profile, cached | 675 ms | 1.04 s |

The browser reported zero network bytes up to Play on all six repeat visits.
In three additional cold phone runs an automated tap dropped Sugar while the
brain was loading. It landed 133–162 ms after touch release, 9.75–9.82 s
from navigation. Inside appeared at 10.20–10.46 s. A tool can respond while
the data downloads. The fly needs the first brain reply to react.

The local Docker deployment served the same phone profile with Caddy
compression. Chromium negotiated Zstandard for the scripts and
WebAssembly. The four connectome parts were already gzipped and came
through unchanged. The Linux build differed from the Mac build only in
the gzip header's operating-system byte and the dependent hashes.

In three fresh sessions with this deployment, the first frame took
4.40 s at the median. Sugar landed at 4.59–4.64 s and Inside opened
at 5.06–5.30 s. The brain reached running state at 75.09–75.10 s
after 14.72 MB transferred. The four connectome parts alone account
for about 70 seconds at this rate. Three repeat visits took
0.98–1.04 s to reach a running brain with zero recorded transfer.
These are local throttled tests and exclude public hosting latency.

An earlier WebKit 26.0 test used a 402 × 874 viewport at 3×, 90 ms latency
and a shared 8 MB/s cap. In three interleaved runs per build, median time
to the first live frame with a brain reply fell from 3,683 ms at `377785c5`
to 3,176 ms at `66adfc5a`. The latter starts the first connectome request
while WebAssembly loads. Shader startup and Shelf layout also changed.

### Correctness and offline use

The clean install passed lint, both type checks, the notices check and all
17 end-to-end suites. On macOS all 2,033 regular tests passed.
Both the full suite and a separate rerun on the Mac passed two CPU
budgets and skipped 12 due to contention. In a local arm64 Linux
container running Node 24.24.0, `CI=true npm run test:budgets` passed
all 14 with the same calibration and thresholds. No tests skipped.

At `944a3ad7`, axe found no WCAG A or AA violations on 16 tested views
per browser in Chromium and WebKit. At 320 × 300 with 120% text, the About and
offline Privacy readers passed a review of 152 and 499 scroll stops.
Both 24-character Japanese names and the replacement warning fit above
the keys. Cancelling with touch or keyboard preserved the old save.
The public help heading preserved whole words in both engines at nine
widths from 280 to 1,024 CSS pixels and six text sizes from 100% to 200%.

An upgrade and recovery run passed 64 Chromium scenarios, 12 WebKit
scenarios and 63 Node tests. It included installs from `v0.3.0`
and `51c534ac`, interrupted downloads, damaged or evicted data,
offline reopening and file transfer. In one deliberate failure the old
`v0.3.0` page lacked its WebAssembly module offline while an update was
waiting. Once activated, the new version used the cached connectome with
the TypeScript engine, fetched only the missing module on reconnect and
ran WebAssembly again offline.

In ten two-tab tests, the newer meal count and learned memory size
survived activity in the older tab and an offline reload. Of 12
Chromium exits near meals, 11 saved the exact bytes of the last
completed worker reply. One closed before any reply and had no learned
bytes to save. The eight WebKit exits matched their last completed
replies too. The transfer test checked the original memory at import and
the latest memory at export because the fly can keep learning while
the confirmation is open.

The [store captures](release-art/captures.md) include 28 Apple images and
seven web images. Two runs at `944a3ad7` passed the repeat-render check.
All 35 PNGs and their records matched across runs. The TV captures use
the browser renderer. Measure TV performance on the device.

### Motion and contact

The [body fuzzer](fuzzing.md) ran at `377785c5`. No subsequent production
change affected motion. Each seed ran twice, with and without `--high-starts`,
for six simulated hours each time.

| Places | Seeds per place | Runs | Simulated hours |
| --- | --- | ---: | ---: |
| Lab bench, Garden table, Windowsill and Café table | 1–48 | 384 | 2,304 |
| Legacy restaurant, kitchen and greenhouse | 1–16 | 96 | 576 |

All 480 runs completed, with 243,596,648 steps, 171,838 starts and
340,858 probes. These test collision and footing under selected commands.

The separate life runs used `--kind life --seeds 1,2,3 --duration 1200`
in each public place. All 12 passed. Over four simulated hours the
in-process brain and body went through 411,575 steps, 1,835 meals and
226 take-offs. The harness applies food, gusts and looming and omits
rendered light. These counts cannot describe spontaneous behaviour.

### Extended use

The Chromium benchmark used the full edition in `instrument-test`
mode, a 1045 × 588 world and high-detail eyes at every update.
`node scripts/webPerf.ts --build --phases frames,memory,brain`
ran three ten-second samples per place and mode. The table reports
the median of the three per-run medians in ms. None of the 14,471
frame intervals exceeded 50 ms. These are browser timings on the
Mac and do not measure presentation on a TV.

| Place | Play JS | Watch JS |
| --- | ---: | ---: |
| Lab bench | 0.7 | 0.5 |
| Garden table | 0.7 | 0.6 |
| Windowsill | 0.6 | 0.4 |
| Café table | 0.5 | 0.4 |

During ten active minutes of Watch in Lab bench, all 60 memory
samples showed 82 DOM nodes, 78 event listeners and 104,464,384
bytes of worker WebAssembly memory. After garbage collection the page
used 14.02 MB of JS heap at five minutes and 13.90 MB at ten minutes.
The benchmark pauses between batches. These heap sizes exclude GPU
memory and other native allocations.

Two real-time Chromium runs used `npm run soak:web -- --built`.
Each ran 200 circuits of the four places and exercised weather, tools,
menus and Eyes for at least half an hour each. Alongside this work,
one Watch session per place ran uninterrupted for an hour. A separate
legacy rooms session tested joining and leaving tables. The packaged
solo app excludes that code.

| Revision | Wall time | Samples | Solo samples | Table releases |
| --- | ---: | ---: | ---: | ---: |
| `26a5603b` | 243.8 min | 9,975 | 8,423 | 416 |
| `944a3ad7` | 243.3 min | 9,996 | 8,444 | 416 |

In both runs, every solo sample used WebAssembly with 104,464,384
bytes of worker linear memory and no room connection. Game time and
eye updates advanced between all consecutive Watch samples. At
`944a3ad7`, the UI upload counter stayed constant in all four Watch
sessions. Watch sometimes dropped to a lower rendering resolution.

During the last 50 circuits in the second run, each place kept the
same geometry, texture, shader program and listener counts at its
checkpoints. Median page heap rose by 0.43–0.49 MB per place between
the first and last 50 checkpoints. In the separate room test we grouped
the 416 departures into four consecutive groups of 104. Median heap
after leaving a table was 21.62, 23.08, 23.19 and 23.34 MB by group.
Longer sessions could show different memory behaviour.

### Apple checks

Both unsigned arm64 archives and both development-signed Release builds
contained the same policy as the website. Separate simulator builds checked
the optional entitlements for iCloud, WeatherKit and legacy app links.
The tests did not access live cloud services or use distribution signing.

On each simulator at `944a3ad7`, all 17 tests in `npm run ios:check`
passed. In this Debug journey the first Tray selection changed 14–29 ms
after touch release. The first Bitter drop cast a shadow at 31–85 ms
and landed at 111–170 ms.

A separate Release test tapped Sugar as soon as XCTest saw Play with
a running brain. Each row below covers three new simulators of the same
model. One ran the Debug journey. Two ran the Release test, one right
after boot and one after OS activity had settled. Times start when
the host begins reporting before loading the page. The final column
starts at touch release in the settled run.

| Simulator | Debug Play | Debug Play on relaunch | Sugar after boot | Sugar after settling | Touch to landing |
| --- | ---: | ---: | ---: | ---: | ---: |
| iPhone 18 Pro, iOS 27.0 | 11.37 s | 3.25 s | 17.64 s | 11.40 s | 131 ms |
| iPhone SE (3rd generation), iOS 26.4 | 11.35 s | 3.88 s | 13.20 s | 8.99 s | 131 ms |
| iPad Pro 11-inch M5, iOS 27.0 | 10.80 s | 3.02 s | 16.83 s | 11.36 s | 134 ms |
| iPad mini A17 Pro, iOS 26.4 | 20.74 s | 2.86 s | 11.89 s | 10.30 s | 131 ms |

The settled runs waited for ten consecutive seconds with total simulator
CPU below half a core, sampled every two seconds. This took 106–184 s
before launch. The app had never run on those simulators. In these runs
Play appeared in 7.19–9.33 s and the first brain reply in 7.75–9.71 s.
The broader XCTest interval, including launching the app and polling
for state, was 13.70–17.39 s after settling and 21.98–25.33 s immediately
after boot. These automated taps cannot establish a person's time to a
noticed response on hardware.

At `26a5603b`, an accessibility check across the same four simulator
models matched 508 reported positions to the artwork within two points. All 449
action targets were present and inside the screen. These checks do not
establish spoken clarity or navigation by touch alone.

At `944a3ad7`, the tvOS 26.0 simulator passed the bridge check in 24 s
(312 frames). The instrument test exercised waking the controls, physical
contact in the scene, Rewind and a round trip to Garden table. The first
fade took 11.03 s. The checked frame used 72 draws. An extra test at
`9f20fa20` checked the four public fields in the bundled policy and
restored focus after scrolling and leaving it.

A separate test at `26a5603b` ran the Play controls and tvOS command
encoder in desktop JavaScriptCore with JIT disabled. It replayed identical
synthetic inputs with the controls faded, visible and switching between
Sugar and Bitter. Each condition used 24 paired two-second windows.
At 30 and 60 Hz respectively, switching cost an extra 0.151 and 0.150 ms
of thread CPU per frame over faded controls, or 0.004 and 0.005 ms over
visible controls. Under heavy contention the difference from faded was
0.227 and 0.221 ms. All 2,160 audited moving frames used one instanced UI
draw and no atlas uploads. This excludes the full simulation, native
execution and GPU work.

The [hot Apple TV run](apple-tv.md#physical-device-soak) still needs
an active display. The device loaded the brain with its output off and
presented no frames. Café table remains outside the TV edition. Real
remote gestures, VoiceOver on hardware, iPhone haptics and
[uncoached first use](testing/first-use.md) remain open.

## Artifact sizes

Measured 16 November 2026 on an Apple M5 Pro, macOS, Node 26.12.0 with
zlib 1.2.12, at source revision `4a7db80` (sleep and grounded/wingbeat merged):

| Artifact | Bytes | Local Node default gzip bytes |
| --- | ---: | ---: |
| Packed connectome | 40,404,208 | 21,081,614 |
| Anatomy sidecar | 1,668,256 | 936,365 |
| Browser WebAssembly module | 290,598 | 114,240 |

The connectome SHA-256 is
`51c97031b39f93c04a683f16683d88f15d291f1e1062694fc0a215e23c3b895c`,
verified by `npm run brain:fetch`. These are local file/compression sizes,
not a fresh measurement of the complete web build or a server's transfer
encoding. The retained 268 KB / 106 KB module measurements predate the sleep
module; download and compilation timings beside them remain historical.

A read-only instantiation during the native-source audit on the same machine
and Node runtime allocated 99,680,256 bytes (95.0625 MiB) of WebAssembly linear
memory after creating the real brain. This is the module's memory capacity,
not total worker or browser resident memory.
