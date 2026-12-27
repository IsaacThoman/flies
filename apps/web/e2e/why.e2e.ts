// Rewind a real take-off in a GPU-rendered Chromium. A ball presents the
// stimulus. Only the brain can choose whether the fly answers.
//
//   node apps/web/e2e/why.e2e.ts [--url http://localhost:5173/] [--shot why.png]
//
// Needs the connectome (npm run brain:fetch) and a Playwright Chromium.

import assert from "node:assert/strict";
import type { ChildProcess } from "node:child_process";
import type { Page } from "playwright";
import { mouseDrag, openGame, readState, startServer, stopServer, swipe, waitFor, waitForGameTime, waitWithin } from "../../../scripts/play.ts";
import type { Game } from "../src/game.ts";
import { SAMPLE_HZ } from "../src/why/recorder.ts";
import { cardLayout } from "../src/why/replay.ts";
import { pickTool } from "./shell.ts";
import { watchSwoop } from "./swoop.ts";

const args = process.argv.slice(2);
const shot = args.includes("--shot") ? args[args.indexOf("--shot") + 1] : "";
const vision = /loom|retina|lamina|medulla|lobula|visual-projection|optic/;

async function ask(page: Page) {
  let jumps = 0;
  for (let tries = 1; tries <= 16; tries++) {
    // Bring the aim back to the fly between throws. It can walk away.
    await pickTool(page, "ball");
    await waitWithin(page, "slot=ball,ball=false,brain=running", 8);
    const result = await watchSwoop(page);
    console.log(`  throw ${tries}, ${result.pictures} pictures, ${result.tookOff ? "took off" : "stayed"}`);
    if (!result.tookOff) {
      await waitForGameTime(page, 1);
      continue;
    }
    // Capture enough of the flight to scrub either side of the jump.
    await waitForGameTime(page, 0.75);
    const live = await readState(page);
    assert.ok(Number(live.traceIn) > 0 && Number(live.traceOut) > 0, "the live strip shows both tool and response");
    await page.keyboard.press("Space");
    let why = await waitWithin(page, "screen=play,rewind=true,view=why,whyPlaying=true", 8);
    // A landing and a later action may have intervened.
    while (why.why !== "takeoff" && Number(why.whyIndex) > 0) {
      await page.keyboard.press("ArrowLeft");
      why = await waitWithin(page, `whyIndex=${Number(why.whyIndex) - 1}`, 4);
    }
    assert.equal(why.why, "takeoff");
    assert.equal(why.whyNeurons, "DNp01,flight");
    assert.equal(why.whyCommands, "escape,wings");
    jumps++;
    if (vision.test(why.whySenses + " " + why.whyRegions)) return why;
    // A real jump can precede a detectable eye rise. The ball must then
    // keep its own stop. Keep such jumps inside the same throw budget.
    const summary = await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.why.summary);
    assert.doesNotMatch(summary, /Tool, Ball\./);
    await page.keyboard.press("Escape");
    await waitWithin(page, "rewind=false,view=follow", 4);
  }
  assert.fail(jumps ? `none of ${jumps} jumps had a measured eye rise beforehand` : "the fly never took off");
}

async function check(page: Page) {
  await waitFor(page, "brain=running,screen=play", 120_000);
  await page.evaluate(() => {
    const game = (globalThis as unknown as { __fly: Game }).__fly;
    // A software GPU can deliver the urgent eye pictures faster at this resolution.
    game.settings.pixels = "chunkier";
    game.applySettings();
    game.setLight(12);
  });
  await waitForGameTime(page, 4);

  const why = await ask(page);
  const at = async () => Number((await readState(page)).whyAt);
  const first = Number(why.whyAt);
  assert.ok(first >= -1 && first < 0, "playback starts in the recorded run-up");
  const timeline = page.getByRole("slider", { name: "Replay timeline" });
  assert.equal(Number(await timeline.getAttribute("min")), -SAMPLE_HZ);
  await waitForGameTime(page, 1);
  assert.ok((await at()) > first, "it plays on");
  await page.keyboard.press("Enter");
  const paused = await waitWithin(page, "whyPlaying=false", 4);
  const fly = () => page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.life.time);
  const lived = await fly();
  await waitForGameTime(page, 0.5);
  assert.equal(await at(), Number(paused.whyAt));
  assert.ok((await fly()) > lived + 0.4, "pausing the recording leaves the world live");
  const sample = await page.evaluate(() => {
    const { why } = (globalThis as unknown as { __fly: Game }).__fly;
    return { at: why.at, max: why.why.to - 1 - why.why.onset };
  });
  assert.equal(Number(await timeline.getAttribute("max")), sample.max);
  assert.equal(Number(await timeline.inputValue()), Math.round(sample.at * SAMPLE_HZ));
  assert.match(await timeline.getAttribute("aria-valuetext") ?? "", /DNp01 neurons, \d+ hertz/);

  const index = Number(why.whyIndex);
  if (Number(why.whyCount) > 1) {
    const next = index > 0 ? index - 1 : 1;
    await page.keyboard.press(next < index ? "ArrowLeft" : "ArrowRight");
    await waitWithin(page, `whyIndex=${next},whyPlaying=false`, 4);
    await page.keyboard.press(next < index ? "ArrowRight" : "ArrowLeft");
    await waitWithin(page, `whyIndex=${index},why=takeoff,whyPlaying=false`, 4);
  }

  console.log("· timeline, keys, drag and remote swipe");
  const frame = await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.shape);
  const { bounds, track } = cardLayout(frame);
  const tap = (share: number) => page.mouse.click((bounds.x + track.x + track.w * share) * frame.unit, (bounds.y + track.y) * frame.unit);
  await tap(0);
  await waitWithin(page, "whyAt=-1.00,whyPlaying=false", 4);
  assert.equal(Number(await timeline.inputValue()), -SAMPLE_HZ);
  await tap(0.9);
  await waitWithin(page, "whyAt>0,whyPlaying=false", 4);
  await tap(0.15);
  await waitWithin(page, "whyAt<-0.35", 4);
  const hold = async (key: string) => {
    await page.keyboard.down(key);
    await waitForGameTime(page, 0.6);
    await page.keyboard.up(key);
  };
  let before = await at();
  await hold("e");
  assert.ok((await at()) > before + 0.1, "E goes on");
  before = await at();
  await hold("q");
  assert.ok((await at()) < before - 0.1, "Q goes back");
  before = await at();
  await mouseDrag(page, [0.2, 0.08], [0.72, 0.08]);
  await waitWithin(page, `whyAt>${before + 0.2}`, 4);
  before = await at();
  await swipe(page, [0.6, 0], [-0.6, 0]);
  await waitWithin(page, `whyAt<${before - 0.05}`, 4);
  if (shot) {
    await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.why.access({ id: "why-timeline", action: "value", value: 0 }));
    await waitWithin(page, "whyAt=0.00", 4);
    await page.locator("#game").screenshot({ path: shot });
  }

  await page.keyboard.press("Enter");
  await waitWithin(page, "whyPlaying=true", 4);
  await page.keyboard.press("Escape");
  const live = await waitWithin(page, "view=follow,rewind=false,slot=ball", 4);
  assert.equal(live.why, "");
  assert.equal(await page.evaluate(() => {
    const { why } = (globalThis as unknown as { __fly: Game }).__fly;
    return why.mesh.visible || why.card.visible;
  }), false);
  const strip = await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.tray.traceRect);
  await page.mouse.click((strip.x + 7) * frame.unit, (strip.y + strip.h / 2) * frame.unit);
  await waitWithin(page, "rewind=true,whyPlaying=true", 4);
  await page.keyboard.press("Space");
  await waitWithin(page, "rewind=false,slot=ball", 4);
}

let server: ChildProcess | undefined;
try {
  const url = args.includes("--url") ? args[args.indexOf("--url") + 1] : (await startServer((owned) => { server = owned; })).url;
  const { browser, page, errors } = await openGame({ url, steady: true });
  try {
    await check(page);
    assert.deepEqual(errors, [], "page errors");
    console.log("passed");
  } finally {
    await browser.close();
  }
} finally {
  if (server) await stopServer(server);
}
