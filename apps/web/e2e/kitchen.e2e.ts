import assert from "node:assert/strict";
import { parseArgs } from "node:util";
import type { Browser } from "playwright";
import {
  openGame,
  readState,
  startServer,
  stopServer,
  waitFor,
  waitForGameTime,
} from "../../../scripts/play.ts";
import type { Game } from "../src/game.ts";
import { goToDepth } from "./shell.ts";
import { travelToPlace } from "./places.ts";
import { feedWeather, weatherKinds } from "./settings.ts";

const { values } = parseArgs({ options: { url: { type: "string" } } });
const served = values.url ? null : await startServer();
const url = values.url ?? served!.url;
let browser: Browser | undefined;
try {
  const opened = await openGame({ url, steady: true, edition: "rooms" });
  browser = opened.browser;
  const { page, errors } = opened;
  await waitFor(page, "screen=play,brain=running", 120_000);
  await page.evaluate(() => {
    const game = (globalThis as unknown as { __fly: Game }).__fly;
    // World pixel size doesn't affect the draw or triangle counts.
    game.settings.pixels = "chunkier";
    game.applySettings();
  });
  const arrived = await travelToPlace(page, "kitchen");
  assert.equal(arrived.prints, "0");
  assert.equal(arrived.gl, "ok");
  const food = await page.evaluate(() => {
    const { life } = (globalThis as unknown as { __fly: Game }).__fly;
    return life.world.place.patches.map((p) => ({
      name: p.name,
      pool: !!p.pool,
      tasted: life.pantry.touching(
        p.x,
        life.world.heightAt(p.x, p.z, p.y),
        p.z,
        0,
      )?.name,
    }));
  });
  assert.ok(food.every((p) => p.name === p.tasted));
  assert.deepEqual(
    food
      .filter((p) => p.pool)
      .map((p) => p.name)
      .sort(),
    ["honey", "orange juice", "orange juice", "peach juice"],
  );
  await goToDepth(page, 1);
  const calls: number[] = [];
  const lights = [[7, "morning"], [12, "noon"], [18, "golden"], [20, "dusk"], [0, "night"]] as const;
  for (const weather of weatherKinds) {
    await feedWeather(page, weather);
    await waitFor(page, `weather=${weather},weatherFrom=outside`);
    for (const [hour, time] of lights) {
      await page.evaluate((hour) => (globalThis as unknown as { __fly: Game }).__fly.setLight(hour), hour);
      await waitFor(page, `time=${time},hours=${hour.toFixed(2)}`);
      await waitForGameTime(page, 4);
      const s = await readState(page);
      assert.deepEqual([s.place, s.view, s.time, s.weather, s.gl], ["kitchen", "table", time, weather, "ok"]);
      assert.ok(Number(s.triangles) < 180_000, s.triangles);
      calls.push(Number(s.calls));
    }
  }
  calls.sort((a, b) => a - b);
  assert.ok(calls[Math.floor(calls.length / 2)] <= 35, JSON.stringify(calls));
  await travelToPlace(page, "greenhouse");
  await travelToPlace(page, "lab");
  assert.deepEqual(errors, []);
  console.log(
    `kitchen: chosen on the shelf, all food tastable, ${calls.length} light/weather combinations, median ${calls[Math.floor(calls.length / 2)]} draws`,
  );
} finally {
  await browser?.close();
  if (served) await stopServer(served.server);
}
