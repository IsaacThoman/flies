import type { Page } from "playwright";
import type { Game } from "../src/game.ts";
import type { WeatherKind } from "../src/scene/weather.ts";
import { gameUp, readState, waitFor, waitWithin } from "../../../scripts/play.ts";

/**
 * Idle time on a slow runner must not start the cameraman between steps. A tab
 * opened beside others already living several brains can take longer than 30 s
 * to draw its first frame on a CI runner, so this waits as long as a brain may.
 */
export async function disableScreensaver(page: Page) {
  await gameUp(page, 120_000);
  await page.evaluate(() => {
    (globalThis as unknown as { __fly: Game }).__fly.settings.wallpaperAfter = 0;
  });
}

const rows = ["light", "pace", "delay", "weather", "about", "sync"] as const;

/** Move between the controls on the plate below the shelf's worlds. */
export async function focusPlate(page: Page, row: (typeof rows)[number]) {
  let { focus } = await waitFor(page, "screen=shelf");
  for (let step = 0; step <= rows.length && focus !== row; step++) {
    const up = rows.findIndex((id) => id === focus) > rows.indexOf(row);
    await page.keyboard.press(up ? "ArrowUp" : "ArrowDown");
    ({ focus } = await waitWithin(page, `screen=shelf,focus~^(?!${focus}$).+`, 8));
  }
  return waitWithin(page, `screen=shelf,focus=${row}`, 8);
}

// WeatherKit observations for each condition the renderer can show.
const observations: Record<WeatherKind, [condition: string, cloudCover: number, precipitation: number]> = {
  clear: ["clear", 0, 0],
  overcast: ["cloudy", 1, 0],
  mist: ["foggy", 0.7, 0],
  rain: ["rain", 1, 1],
  heavyRain: ["heavyRain", 1, 8],
  storm: ["thunderstorms", 1, 8],
  snow: ["snow", 1, 1],
  sleet: ["sleet", 1, 1],
};
export const weatherKinds = Object.keys(observations) as WeatherKind[];

export async function feedWeather(page: Page, kind: WeatherKind, ageMs = 0) {
  const [condition, cloudCover, precipitation] = observations[kind];
  await page.evaluate(({ condition, cloudCover, precipitation, ageMs }) => {
    const { outside } = (globalThis as unknown as { __fly: Game }).__fly;
    outside.feed({
      observedAt: Date.now() - ageMs, condition, cloudCover, precipitation,
      visibility: 10_000, wind: 8, sunrise: 7, sunset: 17, noon: 12, daylight: true,
    });
  }, { condition, cloudCover, precipitation, ageMs });
}

/** Set up the desired local fly count in the rooms harness, even with fewer seats. */
export async function chooseFlies(page: Page, count: number) {
  await page.evaluate((flies) => {
    const game = (globalThis as unknown as { __fly: Game }).__fly;
    if (game.edition !== "rooms") throw new Error("Selecting a roster requires the rooms harness");
    game.settings.flies = flies;
    game.settings.restingFlies = 0;
    game.applySettings();
  }, count);
}

export const companyOf = (s: Record<string, string>) => (s.company ?? "").split(";").filter(Boolean).map((entry) => {
  const [id, brain, activity, at, eyes, crowd, colour] = entry.split(":");
  const [x, z] = at.split(",").map(Number);
  return { id: Number(id), brain, activity, x, z, eyes: Number(eyes), crowd: Number(crowd), colour };
});

/** Every companion has woken and completed a picture of its own. */
export async function companyAwake(page: Page, count: number) {
  await waitFor(page, `flies=${count}`, 120_000);
  await page.waitForFunction((count) => {
    const s = (document.getElementById("game") as HTMLCanvasElement).dataset;
    const company = (s.company ?? "").split(";").filter(Boolean).map((e) => e.split(":"));
    return company.length === count - 1 && company.every((c) => c[1] === "running" && Number(c[4]) > 0);
  }, count, { timeout: 120_000 });
  return readState(page);
}
