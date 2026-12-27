// The public browser starts with one fly on the lab bench. Exercise the shelf,
// its plate and the transition from play to watching with a real brain.
//
//   node apps/web/e2e/home.e2e.ts [--url http://localhost:5173/]

import assert from "node:assert/strict";
import { parseArgs } from "node:util";
import {
  canvasPoint, mouseDrag, openGame, startServer, stopServer, targetOf, waitFor, waitForGameTime, waitWithin,
} from "../../../scripts/play.ts";
import type { Game } from "../src/game.ts";
import { focusPlate } from "./settings.ts";
import { clickKit, goToDepth, openShelf, pickTool, shelfItems } from "./shell.ts";

const { values } = parseArgs({ options: { url: { type: "string" } } });
const served = values.url ? null : await startServer();
const url = values.url ?? served!.url;
let opened: Awaited<ReturnType<typeof openGame>> | undefined;
try {
  opened = await openGame({ url, width: 1280, height: 720, steady: true });
  const { page, errors } = opened;
  const press = async (key: string, expected: string) => {
    await page.keyboard.press(key);
    return waitWithin(page, expected, 8);
  };
  const solo = "edition=web,screen=play,place=lab,flies=1,followedFly=0,company=,table=,visit=-1,slot=sugar,view=follow,depth=2.00,atRoot=false";
  const first = await waitFor(page, `brain=running,${solo}`, 120_000);
  assert.match(first.kept, /^0:[a-f0-9]{32}:\d+$/);

  console.log("Holding Up stops at Brain. A fresh press opens Eyes.");
  await pickTool(page, "feather");
  await goToDepth(page, 3);
  await page.keyboard.down("ArrowUp");
  try {
    await waitWithin(page, "view=brain,depth=4.00,reach=5.0,eyesView=hidden,xray=1.00", 8);
    for (let i = 0; i < 4; i++) await page.keyboard.down("ArrowUp");
    await waitForGameTime(page, 0.25);
    assert.equal(await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.depth.target), 4);
  } finally {
    await page.keyboard.up("ArrowUp");
  }
  await press("ArrowUp", "view=eyes,depth=5.00,eyesView=eyes");
  await press("ArrowDown", "view=brain,depth=4.00,eyesView=hidden");
  await press("ArrowUp", "view=eyes,depth=5.00,eyesView=eyes");
  console.log("Back leaves Eyes for Fly, then opens the single-world shelf");
  await press("Escape", "screen=play,view=follow,depth=2.00,slot=feather,atRoot=false");
  const shelf = await openShelf(page);
  assert.deepEqual([shelf.focus, shelf.atRoot], ["place:lab", "true"]);
  const items = await shelfItems(page);
  const controls = items.filter((item) => item.kind !== "meter" && item.kind !== "text");
  const canTransfer = await page.evaluate(() => typeof CompressionStream !== "undefined");
  const expected = ["place:lab", "light", "pace", "delay", "about"];
  if (canTransfer) expected.push("sync");
  expected.push("back");
  assert.equal(controls.at(-1)?.name, "Return to fly");
  assert.deepEqual(controls.map((item) => item.id), expected);
  assert.equal(controls[0].name, "Lab bench");
  assert.ok(controls[0].selected);
  for (const [id, value] of [["hunger", Number(shelf.hunger)], ["pressure", Number(/pressure ([\d.]+)/.exec(shelf.rhythm)?.[1])]] as const) {
    const dial = items.find((item) => item.id === id);
    assert.equal(dial?.kind, "meter");
    assert.match(dial.valueText ?? "", /modelled/);
    assert.ok(Math.abs(Number(dial.value) - 100 * value) <= 1, `${id} tracks the fly`);
  }
  await press("Space", "screen=play,view=follow,slot=feather,atRoot=false");
  await goToDepth(page, 1);
  await press("Escape", "screen=shelf,focus=place:lab,atRoot=true");
  await press("Enter", "screen=play,view=follow,depth=2.00,slot=feather");

  console.log("The remote turns the light wheel through every hour and resets it to Now");
  await openShelf(page);
  await focusPlate(page, "light");
  const atHour = (hour: number) => `screen=shelf,hours=${hour.toFixed(2)},sunFrom=chosen`;
  for (let hour = 0; hour < 24; hour++) await press("ArrowRight", atHour(hour));
  await press("ArrowRight", "screen=shelf,sunFrom=clock");
  await press("ArrowLeft", atHour(23));
  await press("Enter", "screen=shelf,sunFrom=clock");

  console.log("A mouse can roll or drag the wheel and click the hub to return to Now");
  const centre = await canvasPoint(page, await targetOf(page, "kit:light"));
  await page.mouse.move(centre.x, centre.y);
  await page.mouse.wheel(0, 100);
  await waitWithin(page, atHour(0), 8);
  await page.mouse.wheel(0, -100);
  await waitWithin(page, "screen=shelf,sunFrom=clock", 8);
  // The focused wheel drops back into the plate when the mouse takes over.
  const hub = await targetOf(page, "kit:light");
  const radius = await page.evaluate(() => {
    const game = (globalThis as unknown as { __fly: Game }).__fly;
    return game.screens.shelf.surface.widgets.get("light")!.root.w / (2 * game.shape.design.width);
  });
  await mouseDrag(page, hub, [hub[0] + radius * 0.9, hub[1]]);
  await waitWithin(page, atHour(6), 8);
  await clickKit(page, "light");
  await waitWithin(page, "screen=shelf,sunFrom=clock", 8);

  console.log("Pace reaches the fly's clock, About returns focus, and the idle delay is saved");
  await focusPlate(page, "pace");
  await press("ArrowRight", "screen=shelf,rhythm~pace natural");
  await focusPlate(page, "delay");
  // The steady test context starts at Never. Select cycles back to the first delay.
  await page.keyboard.press("Enter");
  await focusPlate(page, "about");
  const settings = await page.evaluate(() => JSON.parse(localStorage.getItem("flies.settings")!));
  assert.equal(settings.pace, "natural");
  assert.equal(settings.wallpaperAfter, 15);
  await press("Enter", "screen=about,atRoot=false");
  await press("Escape", "screen=shelf,focus=about,atRoot=true");
  if (canTransfer) {
    assert.equal(controls.find((item) => item.id === "sync")?.name, "Transfer fly");
    await focusPlate(page, "sync");
    await press("Enter", "screen=sync,focus=transfer-make,atRoot=false");
    await press("Escape", "screen=shelf,focus=sync,atRoot=true");
  }
  await press("Space", "screen=play,controls=true,wallpaper=false");

  console.log("Controls fade before the cameraman takes over, and a press wakes the fly");
  // A meal postpones watching. Start the idle interval on a clear part of the bench.
  await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.life.setDown(-120, 200, 0));
  await waitFor(page, "screen=play,controls=false,wallpaper=false");
  await waitFor(page, "screen=play,controls=false,wallpaper=true");
  await press("Escape", "screen=play,controls=true,wallpaper=false");

  console.log("An older roster, room and world cannot move a web launch away from its one fly");
  await page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem("flies.settings")!);
    localStorage.setItem("flies.settings", JSON.stringify({
      ...saved, place: "kitchen", wallpaperPlaces: "turns", visit: 0,
      flies: 3, restingFlies: 1, followedFly: 1,
    }));
  });
  // An older browser without compression must still have a usable shelf.
  await page.addInitScript(() => { Reflect.deleteProperty(globalThis, "CompressionStream"); });
  await page.reload();
  const reloaded = await waitFor(page, `brain=running,${solo},rhythm~pace natural`, 120_000);
  assert.equal(reloaded.kept, first.kept);
  await openShelf(page);
  assert.ok(!(await shelfItems(page)).some((item) => item.id === "sync"));
  await press("Space", "screen=play,view=follow");
  assert.deepEqual(errors, []);
  console.log("Shelf and plate e2e passed");
} finally {
  await opened?.browser.close();
  if (served) await stopServer(served.server);
}
