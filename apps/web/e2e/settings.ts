import type { Page } from "playwright";
import { PLACES } from "../src/places/catalog.ts";
import type { Game } from "../src/game.ts";
import { homeTile } from "./shell.ts";
import { gameUp, readState, waitFor } from "../../../scripts/play.ts";

/**
 * Idle time on a slow runner must not hide the controls between steps. A tab
 * opened beside others already living several brains can take longer than 30 s
 * to draw its first frame on a CI runner, so this waits as long as a brain may.
 */
export async function disableScreensaver(page: Page) {
  await gameUp(page, 120_000);
  await page.evaluate(() => {
    (globalThis as unknown as { __fly: Game }).__fly.settings.wallpaperAfter = 0;
  });
}

/** Focus a Settings group and row through the remote's buttons. */
export async function settingsRow(page: Page, tab: "screensaver" | "display" | "controls" | "about", row: string) {
  const groups = ["screensaver", "display", "controls", "about"];
  let { focus, tab: current } = await readState(page);
  if (current === tab && focus === row) return;
  if (!focus) {
    await page.keyboard.press("ArrowUp");
    ({ focus, tab: current } = await waitFor(page, "ring=true"));
  }
  // Leave a row at its group's tab, then move horizontally between groups.
  for (let i = 0; i < 12 && !focus.startsWith("page:"); i++) {
    await page.keyboard.press("ArrowUp");
    ({ focus } = await waitFor(page, `focus~^(?!${focus}$)`));
  }
  for (let i = groups.indexOf(current); groups[i] !== tab;) {
    const dir = Math.sign(groups.indexOf(tab) - i);
    i += dir;
    await page.keyboard.press(dir > 0 ? "ArrowRight" : "ArrowLeft");
    ({ focus } = await waitFor(page, `tab=${groups[i]},focus=page:${groups[i]}`));
  }
  for (let i = 0; i < 12 && focus !== row; i++) {
    await page.keyboard.press("ArrowDown");
    ({ focus } = await waitFor(page, `focus~^(?!${focus}$)`));
  }
  await waitFor(page, `focus=${row}`);
}

export async function choosePlace(page: Page, place: Game["settings"]["place"]) {
  await homeTile(page, "settings", "settings");
  await settingsRow(page, "screensaver", "place");
  const start = await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.settings.place);
  const index = PLACES.findIndex(({ id }) => id === place) - PLACES.findIndex(({ id }) => id === start);
  for (let i = 0; i < Math.abs(index); i++) {
    const before = await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.settings.place);
    await page.keyboard.press(index < 0 ? "ArrowLeft" : "ArrowRight");
    await page.waitForFunction((at) => (globalThis as unknown as { __fly: Game }).__fly.settings.place !== at, before);
  }
  await page.keyboard.press("Escape");
  await waitFor(page, "screen=home");
  await page.keyboard.press("Escape");
  await waitFor(page, `screen=play,place=${place},moving=`, 240_000);
}

/** Choose a count through the settings' remote controls, keeping the persisted request even at a full table. */
export async function chooseFlies(page: Page, count: number) {
  await homeTile(page, "settings", "settings");
  await settingsRow(page, "screensaver", "flies");
  let chosen = await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.settings.flies);
  while (chosen !== count) {
    const next = chosen + Math.sign(count - chosen);
    await page.keyboard.press(next > chosen ? "ArrowRight" : "ArrowLeft");
    await page.waitForFunction((n) => JSON.parse(localStorage.getItem("flies.settings") ?? "{}").flies === n, next);
    chosen = next;
  }
  await page.keyboard.press("Escape");
  await waitFor(page, "screen=home");
  await page.keyboard.press("Escape");
  await waitFor(page, "screen=play");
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
