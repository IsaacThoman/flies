# Flies — App Store questionnaire draft

For the planned US $0.99 iPhone, iPad and Apple TV release. Each app runs one fly. The free website offers Lab bench alone. Audit website hosting separately, including any traffic that originates in the apps.

## App Privacy

**Draft for local play, pending verification.** Both public app manifests declare no tracking and no collected data. Select **Data Not Collected** only after confirming that neither the developer nor a partner collects data from the submitted apps, including optional features.

Apple counts off-device access by the developer or partners beyond the time needed to handle a request. On-device processing and Apple’s own collection are separate. Review any data the developer receives through Apple services or in-app web views. Apple specifically calls out Gameplay Content for game saves. See [App Privacy details](https://developer.apple.com/app-store/app-privacy-details/).

| Flow | Draft answer and evidence to check |
| --- | --- |
| Simulation and controls | Both apps bundle the simulation and brain data. The fly’s eyes sample a rendered scene. The Trace and Rewind hold tool use, sensations, neural activity, commands and actions in memory. Check that no camera, microphone, analytics or diagnostic upload is active. |
| Local storage | The fly record includes an ID, name, timestamps, body state, simulated position, scent history and learned memory. Settings, daily totals and graphics adjustments stay local in the default builds. Old room keys, room codes and additional saves can remain on disk. Verify no directory, join or reconnect request leaves the app. |
| Transfer where available | A code or file carries a copy of the fly record. The user chooses where to put it. Check copy, export and import for a direct transfer with no developer relay. The website can offer this without iCloud. On iOS it also needs the save bridge. |
| Optional iCloud saves | Both [TestFlight archives](../.github/workflows/testflight.yml) include sync only when the Actions variable `FLIES_ICLOUD` is `1`. Check Apple notification registration even before opt-in. After **Use iCloud**, check the user’s [private CloudKit database](https://developer.apple.com/icloud/cloudkit/designing/) for the roster, fly records including older slots, session identifiers and device class. Review account and installation identifiers and the place, pace and hint preferences in the user’s [iCloud key-value store](https://developer.apple.com/documentation/foundation/nsubiquitouskeyvaluestore). Verify who can access these records and reassess Gameplay Content and identifiers. |
| Optional Apple TV weather | In a WeatherKit build, **Real weather** on the Shelf defaults to off. An older saved value can leave it on after an upgrade. When enabled it requests attribution separately. With permission, the native service rounds coordinates to two decimal places for [Apple’s WeatherKit](https://developer.apple.com/weatherkit/). The device caches conditions, solar times and fetch time without coordinates. Verify that no developer or partner receives location, weather or identifying request logs. |
| Website and support | iPhone and iPad load bundled resources through `fly:`. Check the archive for any remote requests, including web views and links. Review any retained IP addresses by actual use. Check the operator’s website, proxy, support and backup practices for the public policy. |

For iCloud builds, review [CloudKit Logs](https://developer.apple.com/icloud/logs/) separately from the private saves. The console can show a week of operations by anonymous, container-specific user ID, with times, platform and OS version. It excludes the changed record contents. Check what the team can access, uses or exports, including [CloudKit Telemetry](https://developer.apple.com/icloud/telemetry/). Reassess User ID, usage data, diagnostics and linkage before enabling sync for distribution.

The [private rooms harness](online.md) and compatible older clients can still use a separate service. Its identifiers, gameplay, room names, logs and time-zone data are covered in the [room service disclosure](privacy.md#separate-room-service-for-older-clients-and-developer-tests). The current editions have no Visit screen or room traffic. If a version still on the store uses rooms, keep its disclosures accurate until it is replaced. Reassess collection and public posting if rooms return.

### Before publishing

1. Check the signed archives on fresh installs, upgrades with saved data, old invitation links and returns from the background. Inspect traffic with each available service both on and off, including denied location permission and opting out of sync.
2. Reconcile both privacy reports with the [iOS manifest](../apps/ios/src/PrivacyInfo.xcprivacy), [tvOS manifest](../apps/tvos/src/PrivacyInfo.xcprivacy) and [privacy policy](privacy.md). Check the [required API reasons](https://developer.apple.com/documentation/bundleresources/app-privacy-configuration/nsprivacyaccessedapitypes/nsprivacyaccessedapitypereasons) for app-specific user defaults (`CA92.1` on both platforms) and elapsed time (`35F9.1` on Apple TV). With [tracking off](https://developer.apple.com/documentation/technotes/tn3181-debugging-invalid-privacy-manifest), omit the tracking domains key.
3. If the developer or a partner collects data, answer **Yes** and document the types, purposes, linkage and tracking across both platforms. Apple uses one set of answers for the app. Supply the public policy URL for iOS and the policy text for Apple TV. See [Manage App Privacy](https://developer.apple.com/help/app-store-connect/manage-app-information/manage-app-privacy/).
4. Complete `<operator name>`, `<contact email>`, `<privacy policy URL>` and the [hosting details](release.md#owner-details-and-release-paperwork). Check that the policy is accessible from each app. With the four public values configured, open **Shelf → About → Privacy** and check that the full policy works offline. See [App Review Guideline 5.1.1](https://developer.apple.com/app-store/review/guidelines/#privacy).

## Age rating

Use [Apple’s age-rating definitions](https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions/) with the content visible in the submitted builds. Leave the Kids Category unselected. Review the calculated regional ratings before publication.

| Question | Draft selection | Reason |
| --- | --- | --- |
| Parental controls and age assurance | No | No in-app age gate or parental control system. |
| Unrestricted web access | No | The app has no general browser. |
| User-generated content, messaging and chat, social media | No | No public posting, room names, social feed or direct communication. A user can move a save privately using a code or file where supported. |
| Social media disabled for under 13 | Not applicable | No social media feature. |
| Shared location | No | Optional weather requests do not share a person’s location with other people. |
| Advertising | No | No paid promotions. |
| Profanity, crude humour, horror or fear, dating and relationships | None | A ball can startle the fly. There is no threatening story or romantic interaction. |
| Alcohol, tobacco or drugs | None | Check the drinks, labels and scenery in the final builds, especially Café table on iPhone and iPad. |
| Medical or treatment information, health or wellness | None | The simulation illustrates a simplified fruit fly model and offers no health advice. |
| Mature or suggestive themes, sexual content or nudity | None | Inside shows the fly’s simulated nervous system. |
| Cartoon, fantasy, realistic or graphic violence, weapons | None | Tools give the fly sensory stimuli. There is no combat or injury. |
| Contests, gambling, simulated gambling or loot boxes | No or none | No competitive prizes, wagering or random paid rewards. |

## Review handoff

Use the [review notes](store-listing.md#app-review-notes). If the submitted build includes iCloud, test **Shelf → iCloud → Use iCloud** (**iCloud & transfer** where file transfer is supported) on two devices with the same Apple Account, handoff, and **Play locally**. For WeatherKit, test **Shelf → Real weather**, the location prompt, the simulated fallback and Apple Weather attribution under **About**. Include only the features and accessibility paths verified on each submitted platform.

Check the [edition selection](../apps/web/src/main.ts), [room and transfer gates](../apps/web/src/game.ts), [local storage](../apps/web/src/settings.ts), [fly handoff](../apps/web/src/fly-handoff.ts), [Apple save service](../apps/apple-sync/CloudSave.swift), [bundled iOS resources](../apps/ios/src/BundleSchemeHandler.swift) and [TV weather service](../apps/tvos/weather/WeatherKit/Service.swift) against the release configuration.
