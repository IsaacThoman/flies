// Static render fixtures from a site built with --mode instrument-test.
// Freeze life and the automatic clock, then draw fixed steps.
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import type { Browser } from "playwright";
import { serveSite } from "./serve.ts";
import { checkEdition, chromiumPath, contextFor, gpuFlags, waitFor } from "./play.ts";
import { setClimate } from "./webPerfControls.ts";
import { useEdition } from "../apps/web/e2e/shell.ts";
import { withHeavySlot } from "./heavySlot.ts";
import { availablePlaces } from "../apps/web/src/instrument.ts";
import type { Game } from "../apps/web/src/game.ts";
declare global { var __fixture: { game: Game; frame(dt: number, now: number): void; reseed(): void }; }

const places = availablePlaces("full");
const pairs = process.argv.slice(2);
if (!pairs.length || pairs.length % 2) throw Error("Pass built-site/output-folder pairs");

await withHeavySlot(async () => {
  for (let pair = 0; pair < pairs.length; pair += 2) {
    const dir = pairs[pair], out = pairs[pair + 1];
    mkdirSync(out, { recursive: true });
    const site = await serveSite({ dir, base: "/fly/" });
    let browser: Browser | undefined;
    try {
      browser = await chromium.launch({ executablePath: chromiumPath(), args: gpuFlags() });
      const context = await browser.newContext(contextFor({ url: site.url }));
      await useEdition(context, "full");
      const page = await context.newPage();
      await page.addInitScript(() => {
        let seed = 42;
        Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
        const RealDate = Date;
        // A fixed civil clock keeps the forecast and sunlight identical.
        const fixed = new RealDate("2026-11-16T12:00:00-05:00").getTime();
        globalThis.Date = class extends RealDate {
          constructor() { super(fixed); }
          static now() { return fixed; }
        } as DateConstructor;
        const raf = requestAnimationFrame.bind(window);
        window.requestAnimationFrame = (cb) => raf((now) => {
          const game = (globalThis as unknown as { __fly?: Game }).__fly;
          if (game && !globalThis.__fixture) {
            // The controls' idle timer uses the monotonic clock, even when life is held.
            Object.defineProperty(performance, "now", { value: () => game.time * 1000 });
            globalThis.__fixture = { game, frame: game.frame.bind(game), reseed() { seed = 42; } };
            game.life.step = () => {};
            game.frame = () => {};
            game.quality!.frame = () => {};
          }
          cb(now);
        });
      });
      await page.goto(site.url);
      // Frame stats are only published by a frame, so inspect the asynchronous driver directly.
      await page.waitForFunction(() => globalThis.__fixture?.game.brain.status === "running", null, { timeout: 120_000 });
      await checkEdition(page, "full");
      await page.evaluate(() => {
        const { frame } = globalThis.__fixture;
        for (let i = 0; i < 180; i++) frame(1 / 60, (i + 1) * 1000 / 60);
      });
      await waitFor(page, `screen=play,place=${places[0]},depth=2.00,controls=true`);
      await page.locator("#game").screenshot({ path: `${out}/play.png` });
      await setClimate(page, "noon", "clear");
      for (const place of places) {
        await page.evaluate((id) => {
          const { game, frame, reseed } = globalThis.__fixture;
          reseed();
          game.settings.wallpaperAfter = 0;
          game.choosePlace(id);
          game.setDepth(1, true);
          for (let i = 0; i < 300; i++) frame(1 / 60, (game.time + 1 / 60) * 1000);
        }, place);
        await waitFor(page, `place=${place},moving=,view=table,depth=1.00,controls=true,time=noon,weather=clear,weatherFrom=outside`);
        await page.locator("#game").screenshot({ path: `${out}/${place}.png` });
      }
      writeFileSync(`${out}/fixture.txt`, "1280x720. Seeded page randomness, fixed civil clock and manual frame steps with life.step held. These fixtures compare render output from the built site.\n");
    } finally {
      try { await browser?.close(); }
      finally { await site.close(); }
    }
  }
});
