import type { Page } from "playwright";
import { canvasPoint, readState, targetOf, waitFor } from "../../../scripts/play.ts";
import type { Pt } from "../../../scripts/play.ts";
import { TOOLS } from "../src/tools/hands.ts";
import type { HomeTileId } from "../src/ui/shell/home.ts";
import { FRAMINGS, SLOTS } from "../src/ui/shell/slots.ts";
import type { SlotId } from "../src/ui/shell/slots.ts";

type Tap = (point: Pt) => Promise<void>;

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

export async function tapNextKind(page: Page, tap: Tap, dir: -1 | 1 = 1) {
  const state = await readState(page);
  const kinds = state.kinds.split(" ");
  const i = (kinds.indexOf(state.variant) + dir + kinds.length) % kinds.length;
  await tap(await targetOf(page, "kit:in-hand", i));
  return waitFor(page, `variant=${kinds[i]}`);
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
