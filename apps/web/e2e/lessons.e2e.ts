// A sweet lesson end to end with the real brain: the Lessons screen locked,
// then open; the banana's sweet lesson chosen with the keys; sugar dropped on
// the mark with the mouse, as the strip asks, until the lesson ends; its card
// read from the brain's memory, before and after; and the fly book's banana
// card showing the same change. Then Back ending a fright lesson early, which
// is read all the same.

import assert from "node:assert/strict";
import type { Page } from "playwright";
import { canvasPoint, openGame, readState, startServer, stopServer, waitFor, waitForGameTime } from "../../../scripts/play.ts";
import type { Game } from "../src/game.ts";
import type { SmellMemoryReading } from "../src/smell-memory.ts";
import { homeTile } from "./shell.ts";

const banana = (json: string | undefined) => (JSON.parse(json || "null") as SmellMemoryReading[] | null)?.find((r) => r.smell === "banana") ?? null;

/** Clicks the mark whenever the fly tastes no sugar, as the strip asks, until the lesson stops running. */
async function feedOnTheMark(page: Page) {
  let since = Infinity;
  for (let looks = 0; looks < 600; looks++) {
    const s = await readState(page);
    if (!s.lesson.endsWith(":running")) return;
    if (/stimulus 0/.test(s.lessonState) && since >= 2.5 && s.lessonMark) {
      const [x, y] = s.lessonMark.split(",").map(Number) as [number, number];
      const p = await canvasPoint(page, [x, y]);
      await page.mouse.click(p.x, p.y);
      since = 0;
    }
    await waitForGameTime(page, 0.25);
    since += 0.25;
  }
  throw new Error("The lesson never ended");
}

const supplied = process.argv.indexOf("--url");
const launched = supplied === -1 ? await startServer() : null;
const url = new URL(launched?.url ?? process.argv[supplied + 1]);
url.searchParams.set("alone", "");
let run: Awaited<ReturnType<typeof openGame>> | undefined;
try {
  run = await openGame({ url: url.href, steady: true });
  const { page } = run;
  await waitFor(page, "screen=play,brain=running", 180_000);
  await homeTile(page, "lessons", "lessons");
  await waitFor(page, "lessonsLocked=8");
  console.log("✓ Lessons wait for the scent drops, at 8 sightings or the kitchen");

  await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.notebook.unlock("scent-drops"));
  await waitFor(page, "lessonsLocked=");
  const cardBefore = banana((await readState(page)).smellMemory);
  // From Back, where focus was while they were locked, down to the first lesson: the banana's sweet one.
  for (let i = 0; i < 4 && (await readState(page)).lessonsFocus !== "banana:sweet"; i++) {
    await page.keyboard.press("ArrowDown");
    await waitForGameTime(page, 0.2);
  }
  await waitFor(page, "lessonsFocus=banana:sweet");
  await page.keyboard.press("Enter");
  await waitFor(page, "screen=play,lesson=banana:sweet:running,variant=sugar");
  console.log("✓ The banana's sweet lesson starts in Play with sugar in hand");

  await feedOnTheMark(page);
  const shown = await waitFor(page, "screen=lesson,lessonResult=after", 60_000);
  const [beforeSweet] = shown.lessonBefore.split("/").map(Number);
  const [afterSweet] = shown.lessonAfter.split("/").map(Number);
  assert.ok(afterSweet > beforeSweet, `the lesson moved banana's sugar-linked reading: ${shown.lessonBefore} → ${shown.lessonAfter}`);
  assert.equal(shown.lessonFocus, "lesson-done");
  console.log(`✓ Its card reads the brain: sugar-linked ${(beforeSweet * 100).toFixed(1)}% → ${(afterSweet * 100).toFixed(1)}%`);

  await page.keyboard.press("Enter");
  await waitFor(page, "screen=play,lesson~:result$");
  // The fly book's card reads the last saved memory, which the lesson's end saved: it has moved as the card said.
  const card = banana((await readState(page)).smellMemory);
  assert.ok(card?.sweet != null && card.sweet > (cardBefore?.sweet ?? 0), `the fly book's banana card has the change: ${JSON.stringify(cardBefore)} → ${JSON.stringify(card)}`);
  console.log("✓ The banana's memory card shows the change");

  await homeTile(page, "lessons", "lessons");
  await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.lessons.start("banana", "fright"));
  await waitFor(page, "screen=play,lesson=banana:fright:running,variant=ball");
  await page.keyboard.press("Escape");
  await waitFor(page, "screen=lesson,lesson~^banana:fright:(settling|reading|result)$");
  await waitFor(page, "lessonResult=after", 60_000);
  assert.equal((await readState(page)).lessonEnd, "stopped");
  console.log("✓ Back ends a lesson early, and what it did is read all the same");
} finally {
  await run?.browser.close();
  if (launched) await stopServer(launched.server);
}
