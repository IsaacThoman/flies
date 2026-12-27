// Common setup for browser measurements, including fixtures that step frames by hand.
import type { Page } from "playwright";
import { feedWeather } from "../apps/web/e2e/settings.ts";
import type { Game } from "../apps/web/src/game.ts";
import type { TimeOfDay } from "../apps/web/src/scene/light.ts";
import type { WeatherKind } from "../apps/web/src/scene/weather.ts";
import { waitFor } from "./play.ts";

/** The shelf's clock wheel has whole-hour stops. Keep the original scenario names in reports. */
export const LIGHT_HOURS = { morning: 8, noon: 12, golden: 18, dusk: 20, night: 0, clock: null } satisfies Record<TimeOfDay | "clock", number | null>;

export async function setClimate(page: Page, time: keyof typeof LIGHT_HOURS, weather: WeatherKind | "now") {
  if (weather !== "now") await feedWeather(page, weather);
  await page.evaluate(({ hours, forecast }) => {
    const game = (globalThis as unknown as { __fly: Game }).__fly;
    if (forecast) game.outside.feed(null);
    // Setting the wheel also samples the latest observation and settles the scene.
    game.setLight(hours);
  }, { hours: LIGHT_HOURS[time], forecast: weather === "now" });
}

/** Start the cameraman without counting the idle delay in a measurement. */
export async function watch(page: Page) {
  await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.watch());
  return waitFor(page, "screen=play,wallpaper=true,controls=false");
}
