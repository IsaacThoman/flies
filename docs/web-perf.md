# Web performance experiment

Install dependencies, fetch the connectome and install Playwright Chromium
as for the [browser soak](web-soak.md). Set `CHROMIUM_PATH` to override
browser discovery. Keep raw reports and renders outside git.

```
node scripts/webPerf.ts --build --out /tmp/fly-perf-A
```

Each build and measurement acquires an atomic `/tmp/flies-heavy/slot-1` through
`slot-8`, writing the branch into `owner` and removing the slot when complete.
Batches stop at 9m30s; the worktree waits two minutes between batches, even across branch changes.
Each repetition has its own lease; frame samples are bounded to 2–12 seconds
to retain the same complete sequence of places in each browser session.
A dead owner produces a diagnostic; automatic reclamation could race another claimant.
No slot is held during reviews.
`--phases loads,frames,memory,brain` selects work; `--dir` reuses a built site.
Loads and frame scenarios run three times by default (`--runs`, minimum 3).
By default, memory runs once for 600 active seconds in two five-minute batches,
with frames held during the two-minute cooldown, plus ten place changes.
Both active and total wall time are recorded.
It is a duration check, not a bound on future memory growth.

The desktop is 1280×720. The phone is 390×844 with touch, 4× page CPU
throttling and 1.6 Mbit/s, 150 ms network latency. Chromium does not apply
that CPU throttle to the worker; it is not a real phone measurement.
Each cold visit has a fresh browser context and its paired warm visit uses
the completed page/brain caches. The static server sends uncompressed files,
so transfer numbers describe that host; bundle.json also gives gzip sizes.
Load probes always launch the one-place web edition. For a production
artifact use `--build --phases loads` or `--build --phases bundle`.
Including frames or memory makes `--build` select `instrument-test` so
the driver can request the full four-place edition. For those phases and
the render fixtures, prebuilt sites must also use that mode. Record the
mode and artifact hash with each result.

CDP encoded bytes through the Play checkpoint include page requests and cache hits as CDP
reports them. The server also counts completed response body bytes, including
service-worker installation traffic in its own target; those counts exclude
HTTP headers and bytes of incomplete responses.

The `firstFrame` metric marks completion of the first game frame.
`play` marks the first instrumented frame with Play published on the
canvas and a running brain. Play can appear while the Trace still shows
the download. `playBytes` and `playServerBodyBytes` sample transfers
when the driver observes readiness. The `settled` byte counts wait for
service-worker readiness and the brain cache writes. Timing starts
at navigation, using the page's performance clock. modules.json reports
rendered module bytes before final chunk minification; they are not additive
gzip contributions. bundle.json reports actual emitted sizes.

Frames are recorded individually by wrapping the game's frame function.
This adds equal instrumentation overhead to both versions. Reports include
CPU submission cost, inter-frame gaps (including >50 ms), CDP task duration
per rendered frame, canvas stats, quality levels, calls and triangles. The full
roster runs at noon with injected clear weather in Play (Ball every two
game seconds) and Watch. Place order reverses each repetition. Adaptation remains active and is recorded,
so a cheaper picture must never be counted as a speed win.

Memory checkpoints briefly hold frames while forcing GC in the page and brain worker, and record their
heaps, backing stores and the worker's Wasm separately, plus renderer object
counts. These exclude GPU/native allocations and perturb frames; compare
frame scenarios separately. Brain step costs use the deterministic seed,
senses, warmup, lap calibration and CPU timer from `packages/brain/src/cost.budget.ts`.

Review rubric (0–10 each):

- Benchmark soundness: 10 means reproducible paired measurements, variance,
  quality and cache controls, and sensitivity to regressions.
- Measured wins: 10 means substantial repeatable reductions in a player
  facing cost, beyond measurement variance.
- Unchanged output: 10 means matching screenshots, behavior, and brain
  fingerprints, with no quality reduction.
- Simplicity/safety: 10 means small comprehensible changes with tested failure
  paths and unchanged supported environments.

`node scripts/webPerfFixtures.ts /absolute/built/site /tmp/fly-fixtures`
uses the same Playwright driver helpers to capture the Play startup frame
and a static Place view for each full-edition place at noon in clear weather.
The civil clock and page randomness are fixed, automatic frames and life
updates are held, and fixed frame steps draw the real scenes. These compare
rendering only; the real brain and behavioral tests remain separate evidence.
`node scripts/workerCost.ts --baseline <revision> --out /tmp/worker-cost.json`
isolates sending senses with synchronous structured cloning, alternating
versions over nine CPU-time repetitions after two warmups. It is a Node
microbenchmark, not a substitute for measured browser frames.

Independent reviewers assign absolute scores to each neutral evidence set
and rank them. The experiment log records keys, scores and rejected attempts.

`node scripts/workerCost.ts --allocations --out /tmp/worker-cost.json`
also records a separate Node sampling-heap profile for each transport version.
It includes collected JS objects, excludes external ArrayBuffer backing, and
is kept separate from the CPU timings.
`node scripts/brainCost.ts --out /tmp/brain-cost.json` measures both the
TypeScript and Wasm engines with five repetitions and the budget tests' CPU
calibration, and compares their float32 command/rate and exact spike fingerprints.

For a bundle-only pass, use `--build --phases bundle`. For frame comparisons,
retain the whole distributions and long-frame counts: a low median does not
exclude a visible first-use or readback stall. Match actual pixels, eye detail,
eye cadence and frame rate as well as the adaptive-level label.

For paired measurements of existing builds:

```
node scripts/webPerf.ts --dir /tmp/site-A --compare-dir /tmp/site-B --phases loads,frames --out /tmp/fly-pair
```

Each repetition runs both variants, reversing their order on alternate
repetitions. Every repetition is a bounded batch. The report retains each
variant separately, including full draw/triangle distributions so workload
changes remain visible. Memory is measured separately with a single live page.
The fixture script accepts multiple built-site/output-folder pairs in one batch.
