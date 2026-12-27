# Releasing

Merging `dev` into `main` starts the release pipeline for the Apple apps.
The workflow uploads archives to App Store Connect for TestFlight. Apple processes them
before testers can use them. The Apple TV app (`apps/tvos`) and the iPhone and iPad app
(`apps/ios`) share the default app identity, "Flies", and marketing version. They archive
and upload in separate jobs, so one can succeed while the other fails.

Each [release edition](../apps/web/src/instrument.ts) runs one fly locally.
The free site offers Lab bench alone. Apple TV adds Garden table and Windowsill.
iPhone and iPad also include Café table. Check the [store listing](store-listing.md)
against the shipping build. The TV soak can exercise Café table separately.
The [private rooms harness](online.md) is for development and tests. No public
edition offers Visit, opens the directory or connects to a room, even with a
saved seat, an old invitation or a room URL in the query string.

## Before submission

- Verify the [physical Apple TV soak](apple-tv.md#physical-device-soak) and
  [test VoiceOver](testing/voiceover.md) with touch and the remote.
  Keep Café table out of the TV listing
  and default set until the device meets the full budget.
- Run the [uncoached first minute](testing/first-use.md) with five new
  people on each platform. Keep launch time and discovery time separate.
- Review the [capture set](release-art/captures.md) against the exact build.
  Configure the operator and support details, open the policy from About
  offline and confirm the store price is US$0.99.

## How a release happens

1. Merge pull requests into `dev`, with plain-English titles. Squash merging is disabled
   in the repository settings checked on 16 November 2026; recheck them if the workflow changes.
2. To release, open a pull request from `dev` into `main` and merge it with a **merge commit**,
   not a squash, so `main` keeps `dev`'s history and the two don't drift apart.
3. CI (`.github/workflows/ci.yml`) runs the checks on `main`, as it does on every push to `dev`
   (not on pull requests: a full run takes about a quarter of an hour):
   - the Compose configuration check, lint, both typechecks and the web build, on Linux;
   - `npm test`, including CPU budgets, on `macos-latest` (the brain parity tests need Apple silicon);
   - the E2E jobs selected by the matrix in `scripts/e2e.ts`.

   The release job waits for `checks` and `test`, not E2E.

   The `checks`, `test` and individual E2E suite jobs restore cached brain data or fetch it
   on a cache miss (`.github/actions/brain`).

   When the checks pass, the `release` job runs
   [semantic-release](https://semantic-release.org) (`release.config.mjs`). It works out the next
   version from eligible commits since the last release tag, tags the release `v<version>`, and creates a
   GitHub Release whose notes list non-merge commit titles from that range.
4. The `testflight` job then calls `.github/workflows/testflight.yml` with that version. On the
   `xcode-27` runner, it archives both apps from the tag with `npm run ios -- archive` and
   `npm run tvos -- archive` (`scripts/apple.ts`) and uploads them to App Store Connect. They
   appear in TestFlight once Apple has processed them.

tvOS archives reject `TVOS_ENTRY`. Both archive commands reject a nonempty
`ROOMS_URL`. Use the normal production web build for the public site. Only
development and `instrument-test` web builds accept the test edition override.

The version is set at build time: `MARKETING_VERSION` is the release (`1.2.3`) and
`CURRENT_PROJECT_VERSION` defaults to Unix time in whole seconds; a later rerun normally gets
a later number, but strict increase is not enforced. Local archives can override it with
`--build-number`. These release values are passed to Xcode, not committed;
`apps/version.yml` supplies the defaults for local builds.

### Owner details and release paperwork

Complete the [policy draft](privacy.md) before setting the four public
[build variables](deploy.md#privacy-publication). Confirm the operator and
privacy mailbox, support and marketing URLs, and who can access hosting and
proxy logs. Document how logs, backups and support email are used, protected,
retained and deleted. Container logs rotate by size. This gives no time limit
for provider logs or backups.

The supplied stack also proxies a [separate room service](deploy.md#the-room-server)
for compatible clients. Confirm its records, backups and deletion arrangements
where it runs. Keep its disclosures separate from the public editions. The
apps need no production room endpoint.

`FLIES_OPERATOR_NAME`, `FLIES_CONTACT_EMAIL`, `FLIES_SUPPORT_URL` and
`FLIES_MARKETING_URL` are build inputs. Any missing or blank field means the
site omits both `/privacy/` and `/support/`. The supplied servers then return
404 for both. With all four valid, [the build](../scripts/notices.ts) strips
owner comments, fills in the name and email, and adds the two links to the
policy. The help page uses the same mailbox. The build cannot verify the
hosting facts.
Direct web and Apple builds read these values from the environment. For both
[TestFlight archives](../.github/workflows/testflight.yml), set the same four
names under **Settings → Secrets and variables → Actions → Variables**.
Configure the website build separately. Check that both apps and the site
carry the same approved policy.

Before submission, check that the public support URL opens help and that
the email link addresses the right inbox. Supply the policy URL and Apple TV
policy text, then verify **Shelf → About → Privacy** in each app. The same
four build inputs enable the offline reader. Compare its full text and
contact details with the published policy and check it with VoiceOver.
[Apple’s privacy fields](https://developer.apple.com/help/app-store-connect/manage-app-information/manage-app-privacy/)
and [App Review Guideline 5.1.1](https://developer.apple.com/app-store/review/guidelines/#privacy)
cover both steps.

Confirm the planned US $0.99 price, territories, platforms and review contact’s
name, email and phone. Use the [questionnaire draft](app-store-answers.md)
to reconcile the signed privacy reports and manifests with actual traffic,
including optional services. Both source manifests declare no tracking or
collected data for the public editions. Verify that no developer or partner
receives or retains data that needs disclosure before selecting a label.
Rate the content available in the submitted apps and check the resulting
regional ratings.

The large notice files are committed generated output. `npm run notices`
regenerates `THIRD_PARTY_NOTICES` and `apps/web/src/ui/notices.json`; tests
and builds fail on stale contents, and builds emit the checked notices into
the web and app bundles. No owner details are needed to ship these credits.

### What decides the version

Ordinary nonempty commit messages count as patches; `feat` and breaking changes can ask
for more. This is a default rule for commits the analyzer retains, not a guarantee
that every push releases. Publication also requires passing `checks` and `test` and an eligible
`main` head. The dev-to-main pull request's title can ask for more, because GitHub puts it in the merge commit
under "Merge pull request #n from ...":

| Pull request title | Release |
| --- | --- |
| `dev to main`, or anything plain | patch: 0.1.0 → 0.1.1 |
| `feat: rewind the Trace` | minor: 0.1.1 → 0.2.0 |
| `feat!: a new kind of save` | major: 0.2.0 → 1.0.0 |

A commit on `dev` with a conventional title (`feat: ...`, `fix(tvos): ...`) is read the same
way. The repository's merge-commit message must stay at GitHub's default, the pull request's
title (Settings → General → Pull Requests).

The table illustrates version increments, not the next release number. Consult release tags
for the published versions; `apps/version.yml` is not the release history.

### By hand

**Actions → TestFlight → Run workflow**, with a version, from `main` or a `v*` tag (the only
refs the `testflight` environment should allow; verify its protection rules in repository settings):

- **Upload off** only archives and signs both apps, to check the setup.
- **Upload on** builds the selected `main` commit or the matching tag `v<version>` and uploads it.
  On `main`, the supplied version need not match an existing tag; use the tag to rebuild a release.

Locally, set `APP_STORE_CONNECT_API_KEY_PATH` to the `.p8` file and set
`APP_STORE_CONNECT_API_KEY_ID` and `APP_STORE_CONNECT_API_ISSUER_ID`, or use the account
signed in to Xcode:

```sh
npm run tvos -- archive --version 0.1.1             # signs into apps/tvos/build/export/
npm run ios -- archive --version 0.1.1 --upload     # and uploads to TestFlight
```

Ready pull requests that change Apple host inputs also run `.github/workflows/apple-compile.yml`: both
hosts compile for a generic simulator on macOS, without signing credentials or a running device.
The job caches npm downloads, the connectome and Xcode build data. Draft pull requests skip
it, as do edits confined to `docs/` or the root README. Comments or documentation under
matching paths, such as `scripts/` or `packages/`, can still trigger it. Marking a matching
draft ready starts the job.

Ready pull requests and pushes to `dev` or `main` that change `packages/brain-native/**`
(the build script and its pinned SDK version and digests included) or
`.github/workflows/wasm-repro.yml` run that workflow on macOS. Draft pull requests skip it.
It caches the pinned, digest-verified wasi-sdk and runs `wasm.sh --check` unconditionally,
rebuilding both WebAssembly modules and their manifest and comparing them byte for byte
with the committed files. This check cannot skip when the SDK is missing.

## Saves and transfers

Both Apple apps default to local saves. To include iCloud in TestFlight,
complete the [shared setup and handoff checks](ios.md#enable-icloud-saves)
and [review access to CloudKit logs](app-store-answers.md#app-privacy).
Update the privacy disclosures if needed. Then set the Actions variable
`FLIES_ICLOUD` to exactly `1`. Both archive jobs pass it through. Direct
builds read `FLIES_ICLOUD=1` from the environment.
Verify the signed entitlements and production container on both platforms.
Test **Use iCloud** and **Play locally** from **iCloud** on Apple TV and **iCloud & transfer** on iPhone and iPad.
Check older saves too. Sync can import extra saved fly records even though only
one fly runs. Transfer by code or file is separate and depends on host support.

## The weather outside

The Apple TV app builds in WeatherKit with `TVOS_WEATHERKIT=1`
([apple-tv.md](apple-tv.md#turning-it-on-for-the-owner)). Its entitlement needs the WeatherKit
capability on the App ID, without which signing fails. Releases build it in when the repository
variable `TVOS_WEATHERKIT` is `1`, `true`, `yes` or `on` (case-insensitive)
(Settings → Secrets and variables → Actions → Variables), and leave it out otherwise.

In a build with WeatherKit, **Real weather** on the Shelf is off on a fresh
install. An upgrade can retain the earlier default of **On** if it was
saved. Check both paths and the simulated fallback. Turning on Real weather
starts the attribution request. Local conditions and solar times need location
permission. Check the live credit
and modification notice under **About** in a signed build against
[Apple’s attribution guidance](https://developer.apple.com/weatherkit/).
The website, iPhone and iPad use simulated weather.

## Legacy app links

App links for old rooms and shared web credentials are off by default,
including in TestFlight. The solo edition ignores invitations.
Only a legacy host that still serves those clients needs the
[site association](deploy.md#the-iphone-and-ipad-apps-links).
It takes an explicit ten-character `APPLE_TEAM_ID` in the **web build**.
Native signing is independent. To include the [entitlement](../apps/ios/links.yml)
in an archive, enable Associated Domains on the App ID and set `IOS_LINKS=1`
in the build environment or repository variables.

## One-time setup

The account holder should confirm this setup before releasing. The source defines the
requested configuration, not the account's current state; verify current Apple requirements,
capabilities, credentials and store settings in the account:

1. **App ID and capabilities** ([Certificates, Identifiers & Profiles](https://developer.apple.com/account/resources/identifiers/list)):
   - Register an explicit App ID for `com.isaacthoman.flies` if needed.
   - For Apple TV weather, [enable WeatherKit](https://developer.apple.com/help/account/services/weatherkit/)
     under both **Capabilities** and **App Services** before enabling the build switch.
   - For iCloud, check the container, key-value store and push entitlements
     against the [save configuration](ios.md#enable-icloud-saves).
   - Check **Associated Domains** on the App ID if retaining legacy app links.

   Both apps default to the same bundle ID; local builds can override it.
2. **App Store Connect record**: create one app, **Flies**, with bundle ID
   `com.isaacthoman.flies`, and give it both **iOS** and **tvOS** as platforms (Add Platform;
   if an Apple TV record already exists, add iOS to it).
   Configure [universal purchase](https://developer.apple.com/help/app-store-connect/create-an-app-record/add-platforms)
   for one listing across iPhone, iPad and Apple TV, using
   that shared bundle ID. Configure TestFlight groups and platform availability in App Store Connect
   and add testers. Complete the [privacy and age-rating answers](app-store-answers.md).
   Complete the [privacy policy](privacy.md), [store listing](store-listing.md) and
   [licence audit](licenses.md), replace their placeholders and obtain legal review before submission.
3. **The `testflight` environment** in this repository (Settings → Environments → New
   environment, `testflight`):
   - under **Deployment branches and tags**, choose "Selected branches and tags" and add the
     branch `main` and the tag pattern `v*`;
   - add the following environment secrets for this team. Verify their validity and permissions
     in the Apple account:

   | Secret | What it is |
   | --- | --- |
   | `APP_STORE_CONNECT_API_ISSUER_ID` | the API key's issuer ID (App Store Connect → Users and Access → Integrations) |
   | `APP_STORE_CONNECT_API_KEY_ID` | the key's ID |
   | `APP_STORE_CONNECT_API_PRIVATE_KEY` | the `.p8` file's contents. Use an **Admin** key; confirm its access to the team's cloud-managed distribution certificate |
   | `IOS_DEVELOPMENT_CERTIFICATE_P12_BASE64` | an Apple Development certificate and its private key, exported as `.p12`, base64 encoded (`base64 -i cert.p12`) |
   | `IOS_DEVELOPMENT_CERTIFICATE_PASSWORD` | the `.p12`'s password |
4. **The `xcode-27` runner**: the TestFlight jobs request `runs-on: xcode-27`.
   The workflow alone does not establish the account's access to that runner label or
   whether its runners are hosted or self-hosted. Run the workflow with upload off to
   check runner availability and signing.

   The workflow selects `/Applications/Xcode_27.1.app`. Change that line if the runner image
   moves on.
5. The Apple builds use team `PX72AL9366` from `scripts/appleConfig.ts`.
   Signing in CI is automatic. A different team goes in the repository
   variable `APPLE_TEAM_ID`. Only legacy hosts using app links need that
   ID as a web build variable too.
6. **Merge commits** stay allowed for the dev-to-main pull request, with GitHub's default
   message (above).
