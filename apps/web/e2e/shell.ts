import type { Page } from "playwright";
import { canvasPoint, readState, targetOf, waitFor, waitWithin } from "../../../scripts/play.ts";
import type { Pt } from "../../../scripts/play.ts";
import type { Game } from "../src/game.ts";
import { TOOLS } from "../src/tools/hands.ts";
import type { HomeTileId } from "../src/ui/shell/home.ts";
import type { CameraKind } from "../src/ui/shell/ring.ts";
import { FRAMINGS, SLOTS } from "../src/ui/shell/slots.ts";
import type { SlotId } from "../src/ui/shell/slots.ts";

type Tap = (point: Pt) => Promise<void>;
const homeOrder: readonly HomeTileId[] = ["fly", "notebook", "album", "places", "lessons", "visit", "watch", "settings"];

export async function focusHome(page: Page, id: HomeTileId | "play") {
  const wait = (spec: string) => waitWithin(page, `screen=home,${spec}`, 8);
  let { focus } = await wait("ring=true");
  const wanted = homeOrder.indexOf(id as HomeTileId);
  for (let step = 0; step < homeOrder.length && focus !== id; step++) {
    const from = homeOrder.indexOf(focus as HomeTileId);
    const key = id === "play" ? "ArrowDown" : from < 0 ? "ArrowUp"
      : from < 4 && wanted >= 4 ? "ArrowDown" : from >= 4 && wanted < 4 ? "ArrowUp"
        : from < wanted ? "ArrowRight" : "ArrowLeft";
    await page.keyboard.press(key);
    ({ focus } = await wait(`focus~^(?!${focus}$).+`));
  }
  if (focus !== id) throw new Error(`Home focus is ${focus}, expected ${id}`);
}

export async function seedHomeSightings(page: Page) {
  await waitFor(page, "notebookToday~.+", 8_000);
  await page.evaluate(() => {
    const { notebook } = (globalThis as unknown as { __fly: Game }).__fly;
    // Use a destination and two tools, regardless of the day's natural selection.
    notebook.unlock("kitchen");
    const old = notebook.state;
    if (!old.today) throw new Error("No daily sightings to set up the Home tour");
    notebook.apply({ ...old, today: { ...old.today, entries: ["spot:kitchen", "feather:face", "meal:honey"] } });
  });
}

export async function focusRingSlot(page: Page, slot: SlotId) {
  const { focus } = await waitWithin(page, "screen=play,ringOpen=true,ring=true", 8);
  const from = SLOTS.findIndex(({ id }) => id === focus);
  const to = SLOTS.findIndex(({ id }) => id === slot);
  if (from < 0) throw new Error(`Tool ring focus ${focus}`);
  const right = (to - from + SLOTS.length) % SLOTS.length;
  const dir = right <= SLOTS.length / 2 ? 1 : -1;
  for (let i = from; i !== to;) {
    i = (i + dir + SLOTS.length) % SLOTS.length;
    await page.keyboard.press(dir === 1 ? "ArrowRight" : "ArrowLeft");
    await waitWithin(page, `ringOpen=true,focus=${SLOTS[i].id}`, 8);
  }
}

export async function revealFlyBookFocus(page: Page) {
  const showing = () => (globalThis as unknown as { __fly: Game }).__fly.flyBook?.accessSurface?.showingFocus;
  if (await page.evaluate(showing)) return;
  await page.keyboard.press("ArrowRight");
  await (await page.waitForFunction(showing, undefined, { timeout: 8_000 })).dispose();
}

export async function waitForCameraFocus(page: Page, kind: CameraKind) {
  const focused = await page.waitForFunction((id) => {
    const { ring } = (globalThis as unknown as { __fly: Game }).__fly;
    return ring.isOpen && ring.surface.focus.current?.id === id;
  }, `camera-${kind}`, { timeout: 8_000 });
  await focused.dispose();
}

export async function clickKit(page: Page, id: string, index?: number) {
  const p = await canvasPoint(page, await targetOf(page, `kit:${id}`, index));
  await page.mouse.click(p.x, p.y);
}

/** Home is the root. Opening a tile waits for its grow animation. */
export async function homeTile(page: Page, tile: HomeTileId, screen: string, tap?: Tap) {
  const at = await waitFor(page, "screen~^(?:play|home)$", 120_000);
  if (at.screen === "play") {
    if (tap) await tap(await targetOf(page, "kit:home"));
    else await page.keyboard.press("Escape");
    await waitFor(page, "screen=home");
  }
  if (tap) await tap(await targetOf(page, `kit:${tile}`));
  else await clickKit(page, tile);
  return waitFor(page, `screen=${screen}`);
}

export async function pickSlot(page: Page, slot: SlotId) {
  if ((await readState(page)).slot !== slot) {
    await page.keyboard.press(`Digit${SLOTS.findIndex(({ id }) => id === slot) + 1}`);
  }
  return waitFor(page, `slot=${slot},ringOpen=false`);
}

export async function pickKind(page: Page, kind: string) {
  const state = await readState(page);
  const kinds = state.kinds.split(" ");
  const to = kinds.indexOf(kind);
  if (to < 0) throw new Error(`${kind} isn't offered in ${state.slot}: ${state.kinds}`);
  const from = kinds.indexOf(state.variant);
  const forward = (to - from + kinds.length) % kinds.length;
  const back = kinds.length - forward;
  const dir = forward <= back ? 1 : -1;
  for (let i = 1; i <= Math.min(forward, back); i++) {
    await page.keyboard.press(dir > 0 ? "ArrowRight" : "ArrowLeft");
    await waitFor(page, `variant=${kinds[(from + i * dir + kinds.length) % kinds.length]}`);
  }
  return waitFor(page, `variant=${kind}`);
}

/** Camera opens its viewfinder on first use. Its remaining kinds are in Play. */
export async function pickCameraKind(page: Page, kind: "eyes" | "inside" | "why") {
  let state = await pickSlot(page, "camera");
  if (state.screen === "photo") {
    await page.keyboard.press("Escape");
    state = await waitFor(page, "screen=play");
  }
  const lenses = ["eyes", "inside", "why"];
  let from = lenses.indexOf(state.view);
  const to = lenses.indexOf(kind);
  if (from < 0) {
    from = kind === "why" ? 2 : 0;
    await page.keyboard.press(from === 2 ? "ArrowLeft" : "ArrowRight");
    await waitFor(page, `view=${lenses[from]}`);
  }
  while (from !== to) {
    const dir = from < to ? 1 : -1;
    await page.keyboard.press(dir > 0 ? "ArrowRight" : "ArrowLeft");
    from += dir;
    await waitFor(page, `view=${lenses[from]}`);
  }
}

export async function pickWeather(page: Page, wanted: string) {
  const weather = TOOLS.find(({ id }) => id === "sky")!.second!.map(({ id }) => id);
  if (!weather.includes(wanted)) throw new Error(`No Sky weather ${wanted}`);
  let state = await waitFor(page, "tool=sky");
  for (let i = 0; i < weather.length; i++) {
    const [time, current] = state.sky.split("/");
    if (current === wanted) return state;
    const next = weather[(weather.indexOf(current) + 1) % weather.length];
    await page.keyboard.press("Enter");
    state = await waitFor(page, `sky=${time}/${next}`);
  }
  throw new Error(`Sky did not reach ${wanted}: ${state.sky}`);
}

export async function tapSlot(page: Page, slot: SlotId, tap: Tap) {
  await tap(await targetOf(page, "kit:in-hand"));
  await waitFor(page, "ringOpen=true");
  await tap(await targetOf(page, `kit:slot-${slot}`));
  return waitFor(page, `slot=${slot},ringOpen=false`);
}

/** Steps to the next kind in hand. An unlock can add a kind while it does: the kind aimed at is found again by name, where it is now. */
export async function tapNextKind(page: Page, tap: Tap, dir: -1 | 1 = 1) {
  const state = await readState(page);
  const kinds = state.kinds.split(" ");
  const wanted = kinds[(kinds.indexOf(state.variant) + dir + kinds.length) % kinds.length];
  for (let attempt = 0; attempt < 3; attempt++) {
    const now = (await readState(page)).kinds.split(" ");
    await tap(await targetOf(page, "kit:in-hand", now.indexOf(wanted)));
    const after = await waitFor(page, `variant~^(?!${state.variant}$)`).catch(() => readState(page));
    if (after.variant === wanted) return after;
  }
  return waitFor(page, `variant=${wanted}`);
}

export async function framing(page: Page, wanted: (typeof FRAMINGS)[number]) {
  for (let i = 0; i < FRAMINGS.length; i++) {
    const before = (await readState(page)).view;
    if (before === wanted) return;
    await page.keyboard.press("ArrowDown");
    await waitFor(page, `view~^(?!${before}$)`);
  }
  await waitFor(page, `view=${wanted}`);
}
