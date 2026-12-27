import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { icloudOptedIn } from "../apps/web/src/save-store.ts";
import { loadSettings, SHARED_SETTINGS } from "../apps/web/src/settings.ts";
import { KEPT_SECONDS } from "../apps/web/src/why/recorder.ts";
import { PUBLIC_OWNER } from "../apps/web/tests/privacy-fixture.ts";
import { privacyDocument, privacyHtml } from "./notices.ts";

for (const platform of ["ios", "tvos"]) {
  test(`${platform} declares no room collection or tracking and keeps its required API reasons`, {
    skip: process.platform !== "darwin" && "requires Apple's plutil",
  }, () => {
    const file = path.join(import.meta.dirname, "../apps", platform, "src/PrivacyInfo.xcprivacy");
    const manifest = JSON.parse(execFileSync("plutil", ["-convert", "json", "-o", "-", file], { encoding: "utf8" }));
    const reasons = [
      { NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryUserDefaults", NSPrivacyAccessedAPITypeReasons: ["CA92.1"] },
    ];
    if (platform === "tvos") {
      reasons.push({ NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategorySystemBootTime", NSPrivacyAccessedAPITypeReasons: ["35F9.1"] });
    }
    assert.deepEqual(manifest, {
      NSPrivacyTracking: false,
      NSPrivacyCollectedDataTypes: [],
      NSPrivacyAccessedAPITypes: reasons,
    });
  });
}

test("both TestFlight archives take the public policy inputs and leave iCloud opt-in", () => {
  const workflow = readFileSync(new URL("../.github/workflows/testflight.yml", import.meta.url), "utf8");
  assert.match(workflow, /platform: \[ios, tvos\]/);
  const archive = workflow.split("      - name: Archive\n")[1]?.split("\n      - ")[0];
  assert.ok(archive?.includes("node scripts/${{ matrix.platform }}.ts archive"));
  const env = archive.split("        run:")[0];
  for (const key of [...Object.keys(PUBLIC_OWNER), "FLIES_ICLOUD"]) {
    assert.ok(env.includes(`\n          ${key}: \${{ vars.${key} }}\n`), key);
  }
});

test("the published policy separates the single fly from records kept by the older room service", () => {
  const html = privacyHtml(PUBLIC_OWNER)!;
  assert.doesNotMatch(html, /<!--|Owner draft|&lt;[^<]*?&gt;|\*\*/);
  const [current, rooms] = html.split(/<h2>Separate room service[^<]*<\/h2>/);
  assert.match(current, /one fruit fly on your device/);
  assert.match(current, /free website offers Lab bench/);
  assert.match(current, /website and apps do not contact the room server/);
  assert.doesNotMatch(current, /Opening Online|Joining a room|Go home|listed rooms/i);
  assert.ok(rooms, "keep the separate disclosure for clients still using the service");
  assert.match(rooms, /older clients.*developer test/);
  assert.match(rooms, /hashed device keys/);
  assert.match(rooms, /one hour/);
  assert.match(rooms, /one day if listed or 30 days if unlisted/);
  assert.match(rooms, /Built-in rooms have no inactivity expiry/);
});

test("the published policy describes local recording, transfer and optional Apple services", () => {
  const html = privacyHtml(PUBLIC_OWNER)!;
  assert.ok(html.includes(`${KEPT_SECONDS} seconds of simulation time in memory`));
  assert.match(html, /Transfer fly.*fly record.*no transfer server/);
  assert.equal(icloudOptedIn(null), false);
  assert.match(html, /iCloud.*Use iCloud.*private CloudKit database/);
  assert.match(html, /CloudKit logs.*past week.*user ID.*do not show the contents of your saves/);
  assert.match(html, /Play locally/);
  assert.deepEqual(SHARED_SETTINGS, ["pace", "hints", "place"]);
  assert.match(html, /place, pace and hint settings/);
  assert.equal(loadSettings(null).realWeather, false);
  const saved = { getItem: (key: string) => key === "flies.settings" ? '{"realWeather":true}' : null, setItem() {} };
  assert.equal(loadSettings(saved).realWeather, true);
  assert.match(html, /Real weather is off by default.*Shelf.*saved setting/);
  assert.match(html, /two decimal places.*WeatherKit/);
});

test("the app reader carries the same approved policy and destinations when configured", () => {
  assert.equal(privacyDocument({}), null);
  const { pages, html } = privacyDocument(PUBLIC_OWNER)!;
  const copy = pages.map(page => [page.heading, page.body].join(" ")).join("\n");
  assert.match(copy, /Example Operator & Co\./);
  assert.match(copy, /privacy@example\.test/);
  assert.match(copy, /https:\/\/example\.test\/support/);
  assert.match(copy, /https:\/\/developer.apple.com\/icloud\/logs\//);
  assert.doesNotMatch(copy, /Owner draft|<[^>]+>|operator name|contact email|##/);
  for (const [, heading] of html.matchAll(/<h[23]>([^<]+)<\/h[23]>/g)) {
    assert.ok(pages.some(page => page.heading === heading.replaceAll("&amp;", "&")), heading);
  }
});
