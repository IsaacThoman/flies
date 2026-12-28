# Development and checks

[Documentation index](../README.md#documentation).

## Running and checking

From the repository root:

```sh
npm install
npm run brain:fetch
npm run dev
```

Run checks separately from the foreground dev server:

```sh
npm run typecheck
npm run lint
npm test
npm run e2e
```

The first block starts the browser game. Typecheck and lint check the
source; npm test runs the Node suites, including the documentation checker
and serial CPU budgets. E2E runs browser suites with the real brain; these
commands describe checks, not a claim that this revision passes all of them.
Browser E2E also needs the real connectome and an installed Playwright Chromium;
see [browser prerequisites](web-soak.md).

The checks are next to their implementation or under each package's tests
folder. See `package.json` for the current entry points. The browser drive is
`scripts/play.ts`; the canvas publishes `data-*` state because the visible
menus are drawn in engine. [Web soak](web-soak.md) covers retained
resources and long browser runs; [fuzzing](fuzzing.md) covers seeded body
and neural runs and their replay limits.

Native brain changes and comparison limits belong in
[the native brain reference](../packages/brain-native/README.md#when-the-model-changes).
The committed Wasm parity comparisons target Apple-silicon Node math;
x86-64 or Linux ARM can differ. Preserve the build's floating-point
contraction settings (off outside fdlibm) when changing the implementation;
see `.github/workflows/ci.yml` and `packages/brain-native/wasm.sh`.
Apple host checks belong in [iOS](ios.md#checking-it) and
[Apple TV](apple-tv.md#simulator-correctness-check). Release automation and account setup
belong in [the release guide](release.md).

## Coverage and limits

| Question | Source home and limit |
| --- | --- |
| Is the fly framed in a jump? | `apps/web/tests/camera.test.ts` samples trajectories, requires more than 60% of airborne frames in view and allows 1.5 seconds for landing recovery. |
| Does the nervous display allocate? | `apps/web/tests/nerves.test.ts` and its probe check selected operations; sampled allocation checks allow boxed-number-sized samples. |
| Do browser/platform adapters work? | Driver and host unit tests use fakes; `npm run e2e` uses the real brain across play, pointer, built-web and room scenarios. |
| Are resources bounded in long runs? | [Web soak](web-soak.md) defines checkpoints and tolerances; those do not prove unlimited-time or total GPU/native-memory bounds. |

## Driving the app

`scripts/play.ts` launches Chromium. It also starts Vite unless you supply
an existing server with `--url`. Wait on the canvas's `data-*` state.
These runs open Inside, rewind and select Garden table on the full Shelf.

```sh
node scripts/play.ts wait:screen=play,brain=running key:ArrowUp wait:depth=3.00 key:Space wait:rewind=true state
node scripts/play.ts --edition full wait:screen=play,brain=running key:Escape wait:screen=shelf clickon:kit:place:picnic wait:place=picnic,moving= state
```

Use `--device "iPhone 15"` for touch. `tapon:tray:0` through
`tapon:tray:4` choose Sugar through Ball, `tapon:depth:0` through
`tapon:depth:5` go from Shelf to Eyes. Use `tapon:depth:4` for Brain and
`tapon:trace` for Rewind.
The default browser edition has Lab bench only. Vite development and
`npm run build -- --mode instrument-test` also accept `--edition full`
or [`--edition rooms`](online.md#running-it-locally) through the driver.
The production web build ignores the override.

| Canvas state | Meaning |
| --- | --- |
| `data-edition`, `data-place`, `data-moving` | Edition, place ID and destination while changing places |
| `data-screen`, `data-focus`, `data-at-root` | Current screen, focused widget and whether Back belongs to tvOS |
| `data-controls`, `data-wallpaper`, `data-slot` | Play controls, Watch and selected Tray key |
| `data-depth`, `data-scale`, `data-eyes-view`, `data-bench` | Continuous depth in play, scale label, eye view and split layout |
| `data-trace`, `data-rewind`, `data-why`, `data-why-playing` | Latest summary, Rewind visibility, recorded action and playback. Rewind keeps `data-screen=play`. |
| `data-brain`, `data-brain-download` | Driver status and download percentage when available. Play can start during download. |

## Remote and host

The host sends the keys and touch events in `packages/contracts/src/remote.ts`.
An arrow with `code` of `Swipe` steps menu focus. In play or Rewind the
continuous thumb movement already aims or scrubs, so that arrow is ignored.
Physical arrow presses still change tools, depth or events. The game sets
`window.__flyAtRoot` only on the Shelf after launch. Back there leaves
the Apple TV app.

On iPhone and iPad, `window.__flySafeArea` and a `resize` event tell
the game what the notch and home indicator cover. The browser fallback
uses CSS `env(safe-area-inset-*)`. The [accessible controls](web.md#accessibility)
mirror the drawn interface. Use `npm run e2e:accessibility` for the browser
checks and [Apple TV](apple-tv.md#accessibility) for native verification limits.

In a browser the brain runs in a Web Worker: `packages/brain-native` as
WebAssembly by default where supported, with `packages/brain` TypeScript as
fallback (`?brain=wasm` or `?brain=typescript` selects explicitly)
(`apps/web/src/brain/create.ts`; worker transport in
`apps/web/src/brain/worker-driver.ts`), fed the connectome in its wire form
(`apps/web/src/brain/wire.ts`: historical reported sizes were 14 MB gzipped
versus 21 MB for plain gzip; capture date and exact machine unknown),
which `apps/web/src/brain/download.ts` fetches with its bytes counted, keeps
in the browser's cache where available (storage can fail or be evicted),
checks each part's length and, when WebCrypto is
available and succeeds, checks its recorded SHA-256
(`scripts/webBuild.ts`; the dev server serves the same file). The page sleeps
while hidden, requests a screen wake lock while Watch is visible
where supported (requests can be refused), and recovers
from a lost graphics context (`apps/web/src/page.ts`); `docs/web.md` has the
rest. On the Apple TV it is `globalThis.__native.brain`
(`apps/web/src/brain/native-driver.ts`), which reuses its buffers and decoded state during steady-state ticks;
initialization and error handling can allocate.
The [saved fly](simulation.md#from-launch-to-launch), settings and light
wheel use device storage (`apps/web/src/settings.ts`,
`apps/web/src/save-store.ts`). Launch resets the tool to Sugar and the
Fader to Fly. The light wheel's choice lasts for six hours across launches.
Older saves can contain retired display, roster and room settings. Their
presence in storage does not make them available in the app.

<!-- docs-check: base apps/web/src -->

<!-- docs-check: base packages/body/src -->

<!-- docs-check: generated packages/brain/data/anatomy.bin -->
