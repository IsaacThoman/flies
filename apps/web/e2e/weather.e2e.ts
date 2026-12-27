// Weather comes from the forecast or the host. The plate offers a switch
// only on hosts that can provide conditions.
import assert from "node:assert/strict";
import { parseArgs } from "node:util";
import type { NativeWeatherBridge } from "@fly/contracts";
import { openGame, readState, startServer, stopServer, waitFor, waitForGameTime } from "../../../scripts/play.ts";
import { STALE, SUN_STALE } from "../src/scene/outside.ts";
import { shelfOrder } from "./places.ts";
import { feedWeather, focusPlate, weatherKinds } from "./settings.ts";
import { openShelf, shelfItems } from "./shell.ts";

const { values } = parseArgs({ options: { url: { type: "string" } } });
const served = values.url ? null : await startServer();
const url = values.url ?? served!.url;
let opened: Awaited<ReturnType<typeof openGame>> | undefined;
try {
  opened = await openGame({ url, steady: true });
  const { page, errors } = opened;
  await waitFor(page, "brain=running,screen=play,outside=none,weatherFrom=forecast,sunFrom=clock", 120_000);
  await openShelf(page);
  assert.ok(!(await shelfItems(page)).some((item) => item.id === "weather"), "no real weather switch without a host");
  await page.keyboard.press("Space");
  await waitFor(page, "screen=play");

  for (const kind of weatherKinds) {
    await feedWeather(page, kind);
    await waitFor(page, `weather=${kind},weatherFrom=outside,sunFrom=outside`);
    await waitForGameTime(page, 5);
    const settled = await readState(page);
    assert.deepEqual([settled.weather, settled.gl], [kind, "ok"]);
  }

  // The weather report expires long before the sunrise and sunset do.
  await feedWeather(page, "clear", STALE + 1);
  await waitFor(page, "weatherFrom=forecast,sunFrom=outside");
  await feedWeather(page, "clear", SUN_STALE + 1);
  await waitFor(page, "weatherFrom=forecast,sunFrom=clock");

  // Give this browser the weather interface a TV host supplies, before boot.
  await page.addInitScript(() => {
    let active = false;
    let requests = 0;
    const weather: NativeWeatherBridge = {
      start() { active = true; requests++; },
      stop() { active = false; },
      status: () => active ? "ok" : "idle",
      error: () => "",
      version: () => 1,
      conditions: () => ({
        source: "stand-in", observedAt: Date.now(), condition: "rain", cloudCover: 1,
        precipitation: 1, visibility: 10_000, wind: 8, sunrise: 7, sunset: 17, noon: 12, daylight: true,
      }),
      attribution: () => null,
    };
    Object.assign(globalThis, { __native: { weather }, weatherRequests: () => requests });
  });
  await page.reload();
  await waitFor(page, "edition=tv,place=lab,brain=running,screen=play,outside=off,weatherFrom=forecast,sunFrom=clock", 120_000);
  await openShelf(page);
  const worlds = (await shelfItems(page)).filter((item) => item.id.startsWith("place:"));
  assert.deepEqual(worlds.map((item) => item.id), shelfOrder.slice(0, 3).map((id) => `place:${id}`));
  await focusPlate(page, "weather");
  const requests = () => page.evaluate(() => (globalThis as unknown as { weatherRequests(): number }).weatherRequests());
  assert.equal(await requests(), 0, "opening Play or the Shelf must not prompt for location");
  await page.keyboard.press("Enter");
  await waitFor(page, "screen=shelf,outside=ok,weather=rain,weatherFrom=outside,sunFrom=outside");
  assert.equal(await requests(), 1);
  await page.keyboard.press("Enter");
  await waitFor(page, "screen=shelf,outside=off,weatherFrom=forecast,sunFrom=clock");
  assert.deepEqual(errors, []);
  console.log("Weather e2e passed");
} finally {
  await opened?.browser.close();
  if (served) await stopServer(served.server);
}
