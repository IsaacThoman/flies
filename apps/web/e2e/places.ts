import type { Page } from "playwright";
import { readState, waitFor, waitForGameTime } from "../../../scripts/play.ts";
import type { Game } from "../src/game.ts";
import type { PlaceId } from "../src/places/catalog.ts";
import { POSTCARD_ORDER, placesLayout } from "../src/ui/screens/places-model.ts";
import { clickKit, homeTile } from "./shell.ts";

/** Set up a destination for scene tests. Places e2e covers earning the unlock. */
export async function travelToPlace(page: Page, place: PlaceId) {
  const state = await waitFor(page, "screen=play,moving=", 120_000);
  if (state.place === place) return;
  await page.evaluate((id) => {
    (globalThis as unknown as { __fly: Game }).__fly.notebook.unlock(id);
  }, place);
  await page.keyboard.press("Escape");
  await waitFor(page, "screen=home");
  // Let the returning board settle before aiming at its Places tile.
  await waitForGameTime(page, 0.6);
  await homeTile(page, "places", "places");
  const frame = await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.shape);
  const { columns, rows } = placesLayout(frame);
  const destination = Math.floor(POSTCARD_ORDER.findIndex(({ id }) => id === place) / (columns * rows));
  let current = Number((await readState(page)).placesPage);
  while (current !== destination) {
    const step = Math.sign(destination - current);
    await clickKit(page, "places:grid", step);
    current += step;
    await waitFor(page, `placesPage=${current}`);
  }
  await clickKit(page, `places:${place}`);
  await waitFor(page, `placesDetail=${place}`);
  await clickKit(page, "places:travel");
  await waitFor(page, `screen=play,place=${place},moving=`, 240_000);
}
