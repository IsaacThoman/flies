import type { BrowserContext, Page } from "playwright";
import { canvasPoint, targetOf, waitFor, waitWithin } from "../../../scripts/play.ts";
import type { Game } from "../src/game.ts";
import { TOOLS, TRAY_TOOLS } from "../src/tools/hands.ts";

/** Install before navigation. Shipping builds ignore test edition overrides. */
export async function useEdition(target: BrowserContext | Page, edition: "full" | "rooms") {
  await target.addInitScript((edition) => {
    Object.assign(globalThis, { __flyEdition: edition });
  }, edition);
}

export async function clickKit(page: Page, id: string, index?: number) {
  const p = await canvasPoint(page, await targetOf(page, `kit:${id}`, index));
  await page.mouse.click(p.x, p.y);
}

async function awake(page: Page) {
  let state = await waitFor(page, "screen~^(?:play|shelf)$", 120_000);
  // Watching consumes the first input everywhere. The TV also consumes
  // it after the controls have faded, before watching begins.
  if (state.wallpaper === "true" || (state.edition === "tv" && state.screen === "play" &&
    state.controls === "false" && state.rewind === "false")) {
    await page.keyboard.press("Escape");
    state = await waitWithin(page, "screen=play,wallpaper=false,controls=true", 8);
  }
  return state;
}

/** Back leaves rewind and the closer views before it opens the shelf. */
export async function openShelf(page: Page) {
  let state = await awake(page);
  if (state.screen === "shelf") return state;
  if (state.rewind === "true") {
    await page.keyboard.press("Escape");
    state = await waitWithin(page, "screen=play,rewind=false", 8);
  }
  if (Number(state.depth) > 2 || state.view === "inside" || state.view === "brain" || state.view === "eyes") {
    await page.keyboard.press("Escape");
    await waitWithin(page, "screen=play,view=follow,depth=2.00", 8);
  }
  await page.keyboard.press("Escape");
  return waitWithin(page, "screen=shelf", 8);
}

/** The controls and readings the shelf presents to the host. */
export const shelfItems = (page: Page) => page.evaluate(() =>
  (globalThis as unknown as { __fly: Game }).__fly.screens.shelf.accessItems());

/** Number keys pick a tray tool without using it. */
export async function pickTool(page: Page, slot: (typeof TRAY_TOOLS)[number]["id"]) {
  const index = TRAY_TOOLS.findIndex((key) => key.id === slot);
  const { tool, variant } = TRAY_TOOLS[index];
  await page.keyboard.press(`Digit${index + 1}`);
  return waitWithin(page, `screen=play,slot=${slot},tool=${TOOLS[tool].id},variant=${TOOLS[tool].variants[variant].id}`, 8);
}

const views = ["table", "follow", "inside", "brain", "eyes"] as const;

/** Step the fader with the remote, waiting for each stop before the next press. */
export async function goToDepth(page: Page, wanted: 1 | 2 | 3 | 4 | 5) {
  let state = await awake(page);
  if (state.screen === "shelf" || state.rewind === "true") {
    await page.keyboard.press("Space");
    state = await waitWithin(page, "screen=play,rewind=false", 8);
  }
  let depth = Number(state.depth);
  for (let step = 0; step < views.length && depth !== wanted; step++) {
    const deeper = depth < wanted;
    const next = deeper ? Math.floor(depth) + 1 : Math.ceil(depth) - 1;
    await page.keyboard.press(deeper ? "ArrowUp" : "ArrowDown");
    state = await waitWithin(page, `screen=play,depth=${next.toFixed(2)},view=${views[next - 1]}`, 8);
    depth = Number(state.depth);
  }
  return waitWithin(page, `screen=play,depth=${wanted.toFixed(2)},view=${views[wanted - 1]}`, 8);
}
