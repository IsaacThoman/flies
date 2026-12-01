import assert from "node:assert/strict";
import type { Browser } from "playwright";
import {
  openGame,
  readState,
  startServer,
  waitFor,
  waitForGameTime,
} from "../../../scripts/play.ts";
import type { Game } from "../src/game.ts";
import { framing, pickKind, pickSlot } from "./shell.ts";
import { travelToPlace } from "./places.ts";
import { TOOLS } from "../src/tools/hands.ts";

const { url, server } = await startServer();
let browser: Browser | undefined;
try {
  const opened = await openGame({ url, steady: true });
  browser = opened.browser;
  const { page, errors } = opened;
  await waitFor(page, "screen=play");
  await page.evaluate(() => {
    const { __fly: game } = globalThis as unknown as { __fly: Game };
    // The draw and triangle counts don't depend on world pixel size.
    game.settings.pixels = "chunkier";
    game.applySettings();
  });
  const press = async (key: string, count = 1) => {
    for (let i = 0; i < count; i++) {
      await page.keyboard.press(key);
      await waitForGameTime(page, 0.12);
    }
  };
  await travelToPlace(page, "kitchen");
  const arrived = await waitFor(page, "place=kitchen,moving=");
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
  await framing(page, "table");
  await waitFor(page, "view=table");
  const calls: number[] = [];
  const weathers = TOOLS.find(({ id }) => id === "sky")!.second!.slice(1).map(({ id }) => id);
  await pickSlot(page, "sky");
  for (const time of ["morning", "noon", "golden", "dusk", "night"]) {
    await pickKind(page, time);
    await waitFor(page, `time=${time}`);
    await waitFor(page, `sky=${time}/now`);
    for (const weather of weathers) {
      await press("Enter");
      await waitFor(page, `sky=${time}/${weather},weather=${weather}`);
      await waitForGameTime(page, 4);
      const s = await readState(page);
      assert.equal(s.place, "kitchen");
      assert.equal(s.gl, "ok");
      assert.ok(Number(s.triangles) < 180_000, s.triangles);
      calls.push(Number(s.calls));
    }
    await press("Enter");
    await waitFor(page, `sky=${time}/now`);
  }
  calls.sort((a, b) => a - b);
  assert.ok(calls[Math.floor(calls.length / 2)] <= 35, JSON.stringify(calls));
  assert.deepEqual(errors, []);
  console.log(
    `kitchen: traveled through Places, all food tastable, ${calls.length} light/weather combinations, median ${calls[Math.floor(calls.length / 2)]} draws`,
  );
  await travelToPlace(page, "picnic");
  await waitFor(page, "place=picnic,moving=");
} finally {
  await browser?.close();
  server.kill();
}
