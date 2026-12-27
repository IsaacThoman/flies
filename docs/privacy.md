# Privacy policy — Flies

<!-- Owner draft. Confirm the date, features in the signed apps and actual hosting arrangements before setting the four public build values. Replace the hosting notes below with verified public wording. -->

Updated 26 December 2026. <operator name> operates Flies. For privacy questions or deletion requests, contact <contact email>.

Flies simulates one fruit fly on your device. The free website offers Lab bench alone. The iPhone, iPad and Apple TV apps include the simulation and its brain data so you can use them offline. The website and apps do not contact the room server or browse its directory, even if you open an old invitation or have a saved visit.

You do not need a Flies account. Flies has no advertising, tracking, analytics SDKs or automatic diagnostic uploads to us. It does not sell personal data. The fly’s eyes sample the simulated scene. Flies does not use your camera, microphone, photos or contacts.

## What Flies saves locally

Flies saves a random fly identifier, the fly’s name, arrival and save times, simulated position and heading, hunger, thirst, fullness, sleep pressure, scents encountered and learned connections. This lets the same fly resume after time away. It also keeps daily activity totals, settings such as the Idle camera delay, light choices and their times, and graphics adjustments. Apple TV remembers how each scene affects performance as the device warms up. iPhone and iPad also store a haptics preference.

The Trace keeps the last 12 seconds of simulation time in memory, including tool use, sensations, neural activity, commands and actions. Rewind takes a temporary copy. Neither recording is part of the saved fly, an export or an upload.

Older saves can include a random key for the room service, a room code, visit preferences and additional fly records. The current editions leave the key and room details on the device.

## Website requests and offline storage

Your browser requests the page, scripts, artwork, fonts, wiring data and simulation code from the website. The host and its network providers can see your IP address, request time, request headers such as browser information, and the requested URL, including any query string. An old invitation code in a URL can therefore reach access logs even though the website ignores it.

The standard site configuration records requests in access logs. It rotates each service’s logs at 10 MB per file and keeps up to three files. How long these last depends on traffic. Hosting providers and proxies may keep separate logs and backups.

<!-- Owner draft. Confirm <hosting and proxy providers>, <log purposes and retention>, <backup retention>, <support correspondence retention> and <deletion process>, including the separate room service where operated. -->

A service worker and browser caches can keep site files and brain data for offline use. The browser checks for updates and may download missing or changed files again. Clear the site’s data to remove local saves, settings and offline copies. Files may also be replaced or evicted by the browser.

## Moving a fly

Where Transfer fly is available, you can copy a code, save a file or choose a sharing destination. The code or file contains the fly record itself, including its learned memory. Anyone with a copy can read or import it. Flies uses no transfer server. The clipboard and services you choose may keep their own copies. Confirming an import replaces the local fly.

## Optional iCloud saves

In Apple apps that offer iCloud, choosing Use iCloud lets you resume a fly on another device signed in to the same Apple Account. Flies sends saved fly records and their list to your private CloudKit database. This can include additional flies saved in earlier versions. Your iCloud key-value store holds the shared place, pace and hint settings. Account and installation identifiers, session information and device type help keep saves separate and coordinate handoff. Flies keeps local copies for sync and recovery.

[Apple’s CloudKit logs](https://developer.apple.com/icloud/logs/) can show the Flies team the past week of sync activity, including request times, operations, platform, system version and a user ID specific to the app’s iCloud container. These logs do not show the contents of your saves.

<!-- Owner draft. Confirm who accesses CloudKit logs and how any exports are used, retained and deleted. -->

Apps with this feature register with Apple for background notifications about changes, which can happen before you choose to sync. Fly saves sync only after you opt in. Play locally ends sync on this device after a final handoff attempt and returns to the separate local save. Opting out or removing the app does not erase existing iCloud copies. Manage them in your Apple Account’s iCloud storage settings.

## Optional Apple TV weather

Only the Apple TV app with WeatherKit can ask for your location. Real weather is off by default on a fresh install. Turn it on or off on the Shelf. Updates keep the saved setting, which may be on from an earlier version. You can deny permission when prompted or revoke it in tvOS Settings. Flies can use a simulated forecast and daylight cycle. When Real weather starts, it requests Apple Weather attribution separately, even if location access is denied.

With Real weather on and your permission, Flies asks Core Location for a fix at roughly kilometre accuracy. It rounds the coordinates to two decimal places before sending them to Apple’s WeatherKit for conditions and solar times. The app keeps the rounded location in native memory and can reuse it for up to six hours. It never writes coordinates to storage or gives them to the simulation or our servers.

Flies normally refreshes conditions about every 20 minutes while active, with retries after errors. It saves the last conditions, solar times and fetch time locally until replaced or cleared. Turning off Real weather stops new requests. A request in progress can still finish. A recent saved result can remain in use after location permission changes.

## Your choices and questions

Deleting the app removes local app data, subject to your device’s backup and restore settings. Delete exported files separately. Apple handles App Store purchases, system diagnostics you choose to share, iCloud and WeatherKit under [Apple’s privacy policy](https://www.apple.com/legal/privacy/).

Contact <contact email> to ask about access to or deletion of server records. We receive your email address and the details you send. If you used the separate service below, give the room code privately when relevant. Do not send a password, device key or fly transfer code.

## Separate room service for older clients and developer tests

This section applies only to compatible older clients and the private developer test version. The current website and Apple apps do not use this service.

### What the service receives and shares

Browsing connects to the directory. Joining, creating or resuming a room sends a random device key, room code and fly count. A remembered room can reconnect on later launches. The creator also sends a room name, listing choice, place, light and weather settings, time zone and UTC offset for a shared clock. The time zone can suggest a region. No location fix or Apple Weather result is sent. Creating or unlocking a protected room can send a password. An unencrypted test connection exposes these messages. A device password manager may offer to save the password.

The server relays simulated fly movements, poses, activities, timing, tool actions, shared events, departures and removals to other participants. A visible hand includes the virtual pointer, camera position and tool choice. Other participants do not receive your IP address, device key or password. The service receives no neural recording. There is no text, voice or video chat.

The directory can show a listed room’s name, code, place, fly count and lock status. Anyone with a code can try to join. An unfamiliar device needs the password for a locked room. Avoid personal details in room names.

### Room records and retention

The server uses IP addresses in memory to limit connections, new rooms and password attempts. It normally removes them about one hour after the last connection closes, or sooner if the server restarts or needs space. These addresses are separate from the room file and from web access logs.

With persistence enabled, the server writes changed room snapshots every 30 seconds and on orderly shutdown. They include the code, name, listing, creation time, world seed and settings, time zone and offset, food and consumption totals, player slots, last-seen times and the last position, heading and flight state of each fly. The file stores hashed device keys, including those of creators and removed players, and salted password verifiers. It excludes raw keys, plaintext passwords and the live motion, pointer and camera streams.

Leaving does not erase the record. While the server runs, inactive player-created rooms expire after one day if listed or 30 days if unlisted. They can be removed earlier for space. Built-in rooms have no inactivity expiry and their records can persist until replaced or removed. Changes reach disk on the next successful save. A stopped server can retain its file. Without persistent storage, room records last only in memory.

Operational logs can contain times, room names, shortened hashes of room codes, player numbers, joins, departures, removals and errors. The same size-based log rotation described above applies to the supplied room server container. Backups and copies set aside after a failed read can outlast the active records.
