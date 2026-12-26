import type { Page } from "playwright";
import { waitFor, waitWithin } from "../../../scripts/play.ts";
import type { PlaceId } from "../src/places/catalog.ts";
import { openShelf, shelfItems } from "./shell.ts";

/** The full edition's published order. The rooms harness also carries older worlds. */
export const shelfOrder: readonly PlaceId[] = ["lab", "picnic", "windowsill", "restaurant"];

export async function focusPlace(page: Page, place: PlaceId) {
  let { focus } = await waitFor(page, "screen=shelf");
  for (let i = 0; i < 8 && !focus.startsWith("place:"); i++) {
    await page.keyboard.press("ArrowUp");
    ({ focus } = await waitWithin(page, `screen=shelf,focus~^(?!${focus}$).+`, 8));
  }
  const cards = (await shelfItems(page)).map((item) => item.id).filter((id) => id.startsWith("place:"));
  const from = cards.indexOf(focus);
  if (from < 0) throw new Error(`Unexpected shelf focus ${focus}`);
  const to = cards.indexOf(`place:${place}`);
  if (to < 0) throw new Error(`No ${place} on this shelf (${cards.join(", ")})`);
  const direction = Math.sign(to - from);
  for (let i = from; i !== to;) {
    i += direction;
    await page.keyboard.press(direction > 0 ? "ArrowRight" : "ArrowLeft");
    await waitWithin(page, `screen=shelf,focus=${cards[i]}`, 8);
  }
}

/** Choose a world with one press, then wait for it to finish building. */
export async function travelToPlace(page: Page, place: PlaceId) {
  const state = await waitFor(page, "screen~^(?:play|shelf)$,moving=", 120_000);
  if (state.screen === "play" && state.place === place) return state;
  await openShelf(page);
  await focusPlace(page, place);
  await page.keyboard.press("Enter");
  return waitFor(page, `screen=play,place=${place},moving=`, 240_000);
}
