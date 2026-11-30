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
[Apple TV](apple-tv.md#checking-it-1). Release automation and account setup
belong in [the release guide](release.md).

## Coverage and limits

| Question | Source home and limit |
| --- | --- |
| Is the fly framed in a jump? | `apps/web/tests/camera.test.ts` samples trajectories, requires more than 60% of airborne frames in view and allows 1.5 seconds for landing recovery. |
| Does the nervous display allocate? | `apps/web/tests/nerves.test.ts` and its probe check selected operations; sampled allocation checks allow boxed-number-sized samples. |
| Do browser/platform adapters work? | Driver and host unit tests use fakes; `npm run e2e` uses the real brain across play, pointer, built-web and room scenarios. |
| Are resources bounded in long runs? | [Web soak](web-soak.md) defines checkpoints and tolerances; those do not prove unlimited-time or total GPU/native-memory bounds. |

## Remote and host

The game reads the remote only as `packages/contracts/src/remote.ts` describes,
and sets `window.__flyAtRoot` on Home and while loading. The Apple TV host
handles Back at the root by leaving the app. The canvas reports
`data-at-root` and `data-screen`. Once the brain wakes, the stack starts
at Home → Play. In Play, `data-ring-open`, `data-slot` and `data-kinds`
report the Ring and what's available in hand. A host that wraps the web build (the iPhone and iPad app)
shows it edge to edge and says what its notch and home indicator cover by
assigning `window.__flySafeArea` (`packages/contracts/src/screen.ts`) and
dispatching a `resize`; otherwise CSS `env(safe-area-inset-*)` says. Arrow presses that arrive during a fast swipe are taken as the
swipe's and ignored. In a browser the brain runs in a Web Worker: `packages/brain-native` as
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
while hidden, requests a screen wake lock while visible in screensaver mode
where supported (requests can be refused), and recovers
from a lost graphics context (`apps/web/src/page.ts`); `docs/web.md` has the
rest. On the Apple TV it is `globalThis.__native.brain`
(`apps/web/src/brain/native-driver.ts`), which reuses its buffers and decoded state during steady-state ticks;
initialization and error handling can allocate.
The settings, the saved framing, light and weather, what the hints have taught and what has been built in each place are in
`localStorage` (`apps/web/src/settings.ts`), and so is each fly's record
(`apps/web/src/fly-record.ts`, [From launch to launch](simulation.md#from-launch-to-launch));
from a save made by another build, or a broken one, only what this build can use is kept.
The followed fly's journal is in IndexedDB, or `localStorage` where there is none, under
its record's id (`apps/web/src/journal/store.ts`), never in the record itself; the canvas
says what it holds (`data-journal`, each entry's first, or `photo`, with `+` for a picture),
whether a picture is being taken (`data-photos`), and how many frames have been
copied for one (`data-photos-shots`): the only frames the journal draws anything in.

<!-- docs-check: base apps/web/src -->

<!-- docs-check: base packages/body/src -->

<!-- docs-check: generated packages/brain/data/anatomy.bin -->
