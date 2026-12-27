// Weather evidence, driven through the same Outside feed as WeatherKit.
// Run in a /tmp/flies-heavy slot: node scripts/weatherEvidence.ts /tmp/weather-evidence
// WEATHER_PLACES=lab,windowsill splits a render sweep into smaller batches.
// Requires ffmpeg and CHROMIUM_PATH; writes no artifacts into the repository.
import { mkdir, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { startServer, openGame, stopServer, waitFor, waitForGameTime, readState } from "./play.ts";
import type { Game } from "../apps/web/src/game.ts";
import { disableScreensaver } from "../apps/web/e2e/settings.ts";
import { travelToPlace } from "../apps/web/e2e/places.ts";
import { goToDepth } from "../apps/web/e2e/shell.ts";
import { LIGHT_HOURS } from "./webPerfControls.ts";
import { availablePlaces } from "../apps/web/src/instrument.ts";

const dest = path.resolve(process.argv[2] ?? "/tmp/weather-evidence");
const places = availablePlaces("full");
const selected = process.env.WEATHER_PLACES?.split(",");
if (selected?.some((id) => !places.some((place) => place === id))) {
  throw new Error(`WEATHER_PLACES must select from ${places.join(", ")}`);
}
const { url, server } = await startServer();
let browser: Awaited<ReturnType<typeof openGame>>["browser"] | undefined;
try {
  const opened = await openGame({ url, width: 960, height: 540, edition: "full" });
  browser = opened.browser;
  const { page, errors } = opened;
  await disableScreensaver(page);
  await waitFor(page, "brain=running,screen=play", 120_000);
  const stats = [];
  for (const place of places) {
    if (selected && !selected.includes(place)) continue;
    await travelToPlace(page, place);
    await goToDepth(page, 1);
    for (const time of ["noon", "night"] as const) for (const condition of ["heavyRain", "thunderstorms", "snow", "sleet"]) {
      const name = `${place}-${time}-${condition}`;
      await page.evaluate(({ hours, condition }) => {
        const g = (globalThis as unknown as { __fly: Game }).__fly;
        if (g.stage.current.id !== "picnic") {
          const p = g.life.body.position;
          const focus = g.stage.current.camera.focus;
          const x = focus ? focus.x + p.x * focus.follow : p.x * 0.35;
          const z = focus ? focus.z + p.z * focus.follow : p.z * 0.35;
          const camera = g.director.camera.position;
          g.director.turnBy(0.04 - Math.atan2(camera.x - x, camera.z - z), 0);
        }
        g.outside.feed({ condition, observedAt: Date.now(), cloudCover: 1, visibility: 12000,
          precipitation: condition === "snow" ? 2 : 12, wind: 9,
          sunrise: 7, sunset: 17, noon: 12, daylight: hours === 12 });
        g.setLight(hours);
        if (condition === "snow" || condition === "sleet") for (let i = 0; i < 900; i++) g.stage.weather.update(0.1);
      }, { hours: LIGHT_HOURS[time], condition });
      const weather = condition === "thunderstorms" ? "storm" : condition;
      await waitFor(page, `time=${time},weather=${weather},weatherFrom=outside,depth=1.00,controls=false,wallpaper=false`);
      await waitForGameTime(page, 4);
      await mkdir(`${dest}/${name}`, { recursive: true });
      await page.locator("#game").screenshot({ path: `${dest}/${name}.png` });
      stats.push({ name, ...await readState(page) });
      for (let f = 0; f < 8; f++) {
        await waitForGameTime(page, 0.12);
        await page.locator("#game").screenshot({ path: `${dest}/${name}/${f}.png` });
      }
      execFileSync("ffmpeg", ["-v", "error", "-framerate", "7", "-i", `${dest}/${name}/%d.png`, "-vf", "scale=640:-1", "-y", `${dest}/${name}.gif`]);
      console.log(name);
    }
  }
  await writeFile(`${dest}/metrics.json`, JSON.stringify({ stats, errors }, null, 2));
  if (errors.length) throw new Error(errors.join("\n"));
} finally {
  try { await browser?.close(); }
  finally { await stopServer(server); }
}
