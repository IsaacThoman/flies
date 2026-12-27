# The iPhone and iPad app

<!-- docs-check: base apps/ios -->
<!-- docs-check: generated www/ -->
<!-- docs-check: generated www/brain/ -->
<!-- docs-check: generated apps/ios/www/ -->
<!-- docs-check: generated Flies.xcodeproj -->
<!-- docs-check: generated Library/Caches/report.log -->

The iPhone and iPad app runs the bundled web game in a full-window
`WKWebView`. It opens directly into Play with one fly, Sugar in hand and
the Fader at Fly. On a new installation the fly lives on **Lab bench**.
The game can show the world and controls while the brain is still loading.
The Trace shows download progress when a total is available.

The `fly:` URL scheme selects the full edition in `apps/web/src/main.ts`.
The game, fonts, brain and connectome come from the app bundle. Local play
works offline and uses no room server. See [Architecture](architecture.md)
and [Design](design.md) for the shared game.

## Playing by touch

- **Tray.** Tap Sugar, Bitter, Feather, Air or Ball to select it. Tap in
  the world to drop food or send the ball. For precise aim, hold still
  until the tool rises above your finger, then drag and lift to use it.
  Hold and move to stroke with Feather or blow with Air.
- **Camera.** Drag with one finger to orbit. Two fingers moving together
  also orbit. Pinch or slide the Fader from Place through Fly and Inside to Focus.
  Pinch over a nerve at Inside to magnify it, or tap Focus to centre the
  head. Tap the eye or release the slider there to open Eyes.
  At Inside or Focus, hold a finger on a region to read
  its average firing rate. Tap it to follow it, use the arrows to reach
  hidden structures and tap empty space to restore the previous view. In a wide landscape iPad window the fly stays
  on the left and the nervous system or eye maps appear on the right.
  Smaller windows and portrait layouts use the single view.
- **Focus.** Pause the fly to the left of the Trace or tap **1×** on the
  right for quarter speed. You can still turn and zoom the camera. Hold
  to magnify, slide to a structure and lift to follow it. Lifting without
  moving keeps your selection. Leaving Focus restores normal speed.
- **Trace.** The top lane shows inputs and the lower lane shows actions.
  Tap or pull the strip to open Rewind. Scrub the recording, pause it or
  play it at quarter speed. The fly keeps its own pace. **Back to now**
  returns to the same tool and depth.
- **Shelf.** Tap the bottom stop or release the Fader there. Choose a
  picture to return to Play. Turn the light wheel to set an hour, or
  tap its centre for **Now**. A fixed hour carries over to a relaunch
  within six hours of the choice. The plate also shows modelled needs,
  learned smells when there are readings, Pace, Idle camera, About and
  the available save or transfer controls.

The Shelf follows the full edition's order in `apps/web/src/instrument.ts`.

| Picture | Saved place ID |
| --- | --- |
| Lab bench | `lab` |
| Garden table | `picnic` |
| Windowsill | `windowsill` |
| Café table | `restaurant` |

Controls fade after eight seconds without input. **Idle camera** sets the
longer idle interval before the camera takes over. The first input while
watching returns to the controls. The game is silent.

## How it works

The Swift shell owns the window, page, power policy and haptics. WebKit
runs the game's JavaScript and its worker, and draws WebGL 2 through its
GPU process. Both the world and the visible controls are drawn by the game.

| File | Responsibility |
| --- | --- |
| `src/App.swift` | One scene and the foreground and background notifications |
| `src/GameViewController.swift` | The web view, launch image, safe area, UIKit preferences, script messages and recovery after WebKit process loss |
| `src/BundleSchemeHandler.swift` | Serves `www/` at `fly://app/` in 1 MiB slices, including module scripts and local WOFF2 fonts |
| `src/PageScripts.swift` | Canvas state observer and the optional haptic and save bridges |
| `src/Power.swift` | When the game runs and when to release the idle timer |
| `src/Haptics.swift` and `src/Settings.bundle` | Core Haptics and the app's Haptics switch |
| `src/SaveBridge.swift` | The optional iCloud build's link to the shared Apple save implementation |
| `src/Report.swift` | Opt-in diagnostics for measurement and testing |

The page reports `data-ready` to the host after the first complete draw,
so the launch image can fade as soon as the controls work. It also
reveals a retry screen on `data-boot-failure`, a brain failure or a WebGL
failure. A 30-second timeout covers a page that never starts. After
readiness the host observes only `data-wallpaper` for power management.
The brain can finish loading after that first draw.

The web view fills the window without automatic content insets. UIKit
supplies the safe area in CSS pixels through `window.__flySafeArea` and
dispatches a resize event when it changes. WebKit delivers pointer events,
keyboard input and gamepad input to `apps/web/src/input.ts`. The host
makes the page first responder after loading and on return to the window.

### Loading the brain

The game runs the brain in a module worker. It prefers the WebAssembly
build of `packages/brain-native` when the feature probe passes and the
module is present, with the TypeScript implementation as fallback. The
simulator check requires the WebAssembly path. The deployment target is
iOS 26.0.

The build writes the packed connectome as gzipped parts under `www/brain/`.
The loader checks byte length and checks the recorded SHA-256 digest when
the digest API works. A damaged part can be retried. With `fly:` URLs the
Cache API cannot keep these responses, so each launch fetches them from
the scheme handler. This is why a bundle fetch reports `data-from="network"`.
The cache check covers the game's two named caches. WebKit can keep its
own compiled resources separately. See [Web build](web.md) and
`apps/web/src/brain/download.ts`.

The web renderer scales world resolution and eye detail with sustained
frame cost in `apps/web/src/quality.ts`. Controls have their own pixel
budget. Compare the actual world dimensions, draw counts and quality
level when measuring on hardware.

### Accessibility

UIKit supplies the current VoiceOver state in `window.__flyVoiceOver` at
document start and sends `flyvoiceoverchange` when it changes. JavaScript
connects or removes the WebKit accessibility tree in
`apps/web/src/accessibility/browser.ts`. The visually hidden HTML controls
come from `MenuAccess` in `apps/web/src/accessibility/model.ts`. Their
actions go back through the same game controls. The canvas is hidden from
assistive technology while this tree is active.

For touch exploration, the HTML controls follow the painted controls in
the canvas's coordinate system, including the safe area and the clipped
edges of the Shelf. Actions without a visible key, such as **Drop sugar**,
have separate targets in the open space. Ordinary touches pass through
to the canvas. When Play fades the scale stays available until the
projection changes to a view without a scale.

The tree exposes the selected tool, named actions such as **Stroke its
face** and **Stop blowing**, Depth with spoken stop names, the scale and
available readings, Trace, Rewind controls and the Shelf. A player can use
these actions without aiming at the fly. Announcements of observed actions
following a user's tool input are rate-limited to one every three seconds.

UIKit also supplies Reduce Motion and Dynamic Type via
`window.__flyUiPreferences` and the `flies-ui-preferences` event. The game
limits its text scale to 1–1.2×. With Reduce Motion, depth transitions
use fades and Rewind starts paused. The test-only `fly-report` element
is separate from the game's VoiceOver controls. Run the
[VoiceOver checks](testing/voiceover.md) on a phone and a tablet.

### Haptics

On hardware that supports Core Haptics the host installs
`globalThis.__fliesHaptic(event, value)`. The game sends direct messages
to `fliesHaptics` from `apps/web/src/haptics.ts`, independently of the
canvas's slower diagnostic updates. The host accepts messages from the
bundled main frame while the game is running in the active foreground.
The **Haptics** switch in the app's system Settings defaults to on.

| Event | Feedback |
| --- | --- |
| Tool change, Fader stop or end | A distinct tap for each kind of event |
| Food landing or take-off | A soft tap on landing or a sharper knock on take-off |
| Feather contact | Ticks limited by both this hand's stroke and the fly's sensed touch |
| Air | A continuous vibration that rises with the puff speed |
| Finger on a region at Inside or Focus | Ticks up to 20 Hz, then a stronger hum as the region's mean rate rises |

The region reading represents an average over the region. It cannot
identify individual spikes. Continuous effects receive updates during
contact and a quiet message when it ends. A 250 ms native timeout stops
a stale hum. Leaving active play, a scene deactivation, a page reload or
an engine interruption stops feedback. No haptics play while watching.
The simulator can check the mappings, but only hardware can establish
how they feel.

### When the game runs, and when the screen may sleep

| Condition | Game | Host idle timer policy |
| --- | --- | --- |
| Foreground, playing | Runs | Normal Auto-Lock |
| Watching on a charger | Runs | Keep the screen on |
| Watching on battery | Runs | Keep it on until ten minutes after Watch began |
| Low Power Mode or serious heat | Runs | Normal Auto-Lock |
| Critical heat or scene in background | Pauses | Release the idle timer |

The ten-minute budget starts on entry to Watch and includes any time
spent charging or in the background. A foreground window can be inactive,
as when another iPad window has focus. It keeps running unless critically
hot. Haptics require an active scene.

To pause, the host replaces the web view with a still and removes it
from the window. WebKit hides the page. `apps/web/src/page.ts` stops
game frames and publishes `data-hidden`. The game saves the fly and
releases held input. A worker tick already in flight can finish. On
return, the game accounts for elapsed time in hunger, thirst and sleep
pressure, and resumes frame updates. If iOS ends the web content process,
the host loads the bundled page again from saved state.

### Universal links

The native parser in `src/Links.swift` and its unit tests retain support
for the old table-link format. The full edition disables room connections,
ignores saved visits and does not register the invite listener. Even a
forwarded link cannot join a table. Protocol and server journeys use the
separate rooms test edition. See [Online](online.md).

`IOS_LINKS=1` still includes the Associated Domains entitlement through
`links.yml`. Check the release workflow and the signed entitlement before
distribution. Enabling it does not enable rooms in the bundled game.

## Building and running

Use a Mac with Xcode 27, XcodeGen (`brew install xcodegen`), the repository
dependencies and the packed connectome (`npm run brain:fetch`).

```sh
npm run ios                                  # build and run in the booted simulator
npm run ios -- --sim <udid> --report 2       # choose a simulator and report every two seconds
npm run ios -- build --sim --no-sign         # compile the app without booting a simulator
npm run ios -- build --sim --for-testing     # build the Debug app and test bundles
npm run ios:check                            # build and run the simulator checks
npm run ios:check -- --no-build              # reuse a build made for testing
npm run ios -- build                         # build for a device
npm run ios -- run --device <udid>           # install and launch the device build
npm run tvos:art -- --only ios/              # render the icon and launch image again
```

`scripts/ios.ts` writes the asset catalog from `assets/ios`, builds the web
app into `apps/ios/www/` using the root Vite configuration, checks for the
connectome parts and generates `Flies.xcodeproj` from `apps/ios/project.yml`.
Builds default to Release. Use `--debug` for Web Inspector access.
`--no-sign` requires `--sim` and cannot be combined with `--for-testing`.

The iPhone and iPad app shares `apps/version.yml`, its default team
(`PX72AL9366`) and bundle ID (`com.isaacthoman.flies`) with the Apple TV
app. `IOS_TEAM_ID` and `IOS_BUNDLE_ID` override the corresponding tvOS
defaults. The Apple TV has a separate native runtime and project. See
[Apple TV](apple-tv.md).

### Reports

With a positive `-FlyReport <seconds>` interval, the app writes samples
to the console and `Library/Caches/report.log` and sets the accessibility
value of `fly-report` to the same JSON. The log starts over on each launch.
The app forwards page warnings and errors as they happen. Reports are
off in an ordinary launch. Only one sample can be outstanding. The timer
skips ticks while WebKit is busy, including during shader compilation.
Splash, controls and brain milestones are reported independently of these
samples. With reporting enabled, `-FlySettings <json>` can apply settings at
startup for diagnostics.

- `host` includes elapsed time, app footprint, thermal and power state,
  idle timer and safe area. The app footprint excludes WebKit's processes.
- `page.dataset` is the game's published canvas state. Use `drawn` and
  `drawnAt` for actual frame rate, `brainSpeed` for simulated time per
  real second, `frameMs` for frame cost and `quality` for the adaptive
  level. `brainWallMs` and `brainSimMs` on `page` accumulate the costs and
  simulated time of observed worker states.
- `page.targets` contains normalized web-view coordinates for the current
  controls. `places` lists the Shelf's place IDs and labels, including
  pictures beyond the visible clip. `inputs` contains positive tool codes
  from the Trace's event pool. A brief use can finish between samples.
- `page.lastHidden` records the count of completed hidden intervals and
  the last interval's elapsed milliseconds, life time and draws. The page
  watches changes to `data-hidden` so it can report the interval after
  the host's timer resumes.

## Checking it

`npm run ios:check` runs `apps/ios/tests/simulator.ios.ts`. By default it
builds the test targets, creates a fresh iPhone 18 Pro simulator on iOS
27.0, runs the native tests, then shuts down and deletes that simulator.
Use `--device` for a different simulator type or `--runtime` for a
different installed runtime.

```sh
npm run ios:check -- --device iPad-Pro-11-inch-M5-12GB --runtime iOS-27-0
node --test apps/ios/tests/build-workflow.test.ts
```

The Node tests run without a simulator. They check the Apple build
workflow, exercise the report scripts against the game's real control
layouts and check pause accounting. The native unit tests in `tests/unit`
cover the power policy, scheme handler, haptic mappings and link parser.

`tests/ui/AliveTests.swift` uses a fresh installation, the bundled game
and XCUITest touches. It checks the following journey.

1. Launch into Play on Lab bench with one fly. Check the WebAssembly
   brain, bundle fetch and cache, and wait for both game draws and
   simulated brain time to advance. Let the controls fade and wake
   them with a drag that ends over the returning Tray. Check that this
   leaves Sugar selected and the Trace free of tool events.
2. Select and use all five tools. Check each use on the Trace without
   requiring any particular response from the fly.
3. Drag between Fly and Inside and check that the lens stays there after
   release. Tap Place, Fly, Focus, Eyes and Inside. Open Rewind, scrub back,
   check that the brain advances while playback is paused, scrub forward,
   play and return to the same tool and view.
4. Open the Shelf from the Fader, verify its four pictures, set noon,
   reset to Now, drag back to noon and choose Lab bench.
5. Go to the Home Screen and reactivate the app. Check the page observed
   the hidden interval with no game draws or life steps, then verify that
   draws and brain time advance again.
6. Terminate and relaunch. Check the same fly and chosen light, the
   initial Sugar and Fly controls and the bundle and cache again.

The runner prints launch and frame measurements, worker load, the hidden
interval, keyboard detection and sampled peak memory for the app and
WebKit processes. Hardware keyboard delivery is optional. The runner
keeps screenshots of Rewind, the Shelf and the relaunched app, the
XCTest results and both launches' reports outside the repository.
`report-first.log` and `report-relaunch.log` distinguish the first frame
with controls, the running brain and its first state. The Tray diagnostic
times the first touch release through the frame that changes the selection.
Separately, the page times the first successful Sugar or Bitter placement
from touch release. It records the first rendered frame with the falling
drop's shadow, when present, and the frame in which the same food reaches
the pantry. A drop can land in its first frame. If two releases precede
one draw, the probe skips that ambiguous sample. These are page observations
after rendering, without measuring display scanout or a response from the fly.
The XCTest wait also includes app launch and polling.

### Historical measurements

The earlier interface was measured on 16 November 2026 using an iPhone
18 Pro simulator on iOS 27.0 and an M5 Pro shared with other work.
Reported peak footprints were 29–65 MB for the app, 190–335 MB for
WebContent, 38–47 MB for the GPU process and 9–11 MB for networking.
The original captures and exact revisions are unavailable. These figures
predate the current controls and pixel budget. Simulator speeds reflect
the Mac's CPU and GPU.

## On a device, and in TestFlight

Enable Developer Mode on the device, connect it and use the device
build and run commands above. Check the team, App ID, provisioning
profile and enabled capabilities before signing. A device build uses
automatic signing. The [release workflow](release.md) describes TestFlight
uploads and App Store Connect setup. A manual upload uses
`npm run ios -- archive --version <x.y.z> --upload`.

Review the signed build's entitlements, `src/PrivacyInfo.xcprivacy` and
[App Store answers](app-store-answers.md) together. The retained link
code and earlier online disclosures need review against the solo edition
and any optional services included in the release.

## Enable iCloud saves

The iCloud build is opt-in. Both device builds and TestFlight use local
saves unless the environment or repository variable `FLIES_ICLOUD` is `1`. Both Apple targets use the shipping App ID
`com.isaacthoman.flies` and the same private CloudKit container.

1. In the existing Apple Developer team, open **Certificates, Identifiers &
   Profiles → Identifiers → App IDs → com.isaacthoman.flies**. Enable **iCloud**
   with **CloudKit** and enable **Push Notifications**. Under iCloud's container
   selection, create or select `iCloud.com.isaacthoman.flies`, associate it with
   the App ID, and save. An authorized Account Holder or Admin can do this in
   the portal or through the same app target's Xcode capabilities.
   [Enable app capabilities](https://developer.apple.com/help/account/identifiers/enable-app-capabilities/)
   · [Create an iCloud container](https://developer.apple.com/help/account/identifiers/create-an-icloud-container).
2. Refresh the existing provisioning profiles. Build the phone and tablet app
   with `FLIES_ICLOUD=1 npm run ios -- build`. For an unsigned compile, use
   `FLIES_ICLOUD=1 npm run ios -- build --sim --no-sign`.
   Inspect the signed app's entitlements and embedded provisioning profile.
   The two Apple targets must have the same resolved KVS identifier and
   CloudKit container. Check the APS environment against the profile.
3. Use development builds on an iPhone, iPad and Apple TV with one test Apple
   Account. On the Shelf, open **iCloud & transfer** (**iCloud** on Apple TV) and select **Use iCloud**.
   Confirm launch from older saves, a live handoff with the first screen
   showing where the fly went, and handoff after loss of connectivity.
   Test sign-out and a different account before enabling distribution.
4. In **CloudKit Console → CloudKit Database → iCloud.com.isaacthoman.flies →
   Development**, verify the record types exercised by the signed builds
   (`Roster` and `Fly`).
   Choose **Deploy Schema Changes** to promote them to
   Production. TestFlight uses Production. Use separate test data for the
   distribution check because KVS is shared by identifier.
   [Deploying a CloudKit schema](https://developer.apple.com/documentation/cloudkit/deploying-an-icloud-container-s-schema).
5. Archive both platforms with `FLIES_ICLOUD=1` in the same authorized
   signing environment, and verify the exported entitlements before upload.
   Publish the matching privacy policy and review answers before release.
   Provide the cross-device testing instructions in App Review and TestFlight.

App Review can use the same Apple Account on both devices and choose **Use
iCloud**. To check handoff, open the same fly on the second device, then
choose **Bring it back** on the first. **Play locally** returns to
device-only saves. Web transfer codes carry the fly record and omit room data.

## What isn't verified

The simulator journey checks the bundled app's behaviour. Keep device
verification separate from compile checks, Node fixtures and historical
measurements.

- Run the current native journey on both phone and tablet. Check portrait,
  landscape, a narrow iPad window and rotation during gestures. Exercise
  two-finger camera moves, touch cancellation, region readings at Inside and Focus,
  all four worlds, Watch and the return to Play.
- Complete a session with VoiceOver on each device, including named tool
  actions, Depth, Trace and Rewind, the light wheel, off-screen postcards,
  announcements and focus after returning to Play. Toggle VoiceOver and
  Reduce Motion while running and check the largest supported text.
- On a haptic-capable iPhone, check timing, strength and the Settings
  switch. Test lift, cancellation, region changes, interruptions,
  backgrounding and a return to play. Repeat without haptics on iPad.
- Measure frame pacing, eye updates, brain speed, memory, battery drain
  and heat on real hardware, including the oldest supported devices.
  Check Low Power Mode, the ten-minute battery limit, charging and
  critical thermal transitions. Check covered and inactive iPad windows.
- Verify a hardware keyboard and game controller, WebKit process loss,
  launch artwork and any signed iCloud configuration independently.
