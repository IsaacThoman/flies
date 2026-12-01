// Today's two saved sightings, then a real feather touch through Home's Try.
// Optional screenshots include the reward's press and the two calendar views.
//
// node apps/web/e2e/day-stamp.e2e.ts [--shots dir] [--device "iPhone 15"] [--landscape] [--size 1920x1080]

import assert from "node:assert/strict";
import type { ChildProcess } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { SAFE_AREA_PROPERTY } from "@fly/contracts";
import { gameUp, openGame, readState, startServer, stopServer, swipe, waitFor, waitForGameTime } from "../../../scripts/play.ts";
import type { Game } from "../src/game.ts";
import { clickKit } from "./shell.ts";

const { values } = parseArgs({ options: {
  url: { type: "string" }, shots: { type: "string" }, size: { type: "string", default: "1280x720" },
  device: { type: "string" }, landscape: { type: "boolean" },
} });

let server: ChildProcess | undefined;
let opened: Awaited<ReturnType<typeof openGame>> | undefined;
try {
  const url = new URL(values.url ?? (await startServer((child) => { server = child; })).url);
  url.searchParams.set("alone", "");
  const [width, height] = values.size.split("x").map(Number);
  const tv = !values.device && width === 1920 && height === 1080;
  opened = await openGame({ url: url.href, width, height, device: values.device, landscape: values.landscape, steady: true });
  const { page, errors } = opened;
  if (values.shots) await mkdir(values.shots, { recursive: true });
  const shot = async (name: string) => {
    if (values.shots) await page.screenshot({ path: join(values.shots, `${name}.png`) });
  };

  await waitFor(page, "screen=play,brain=running", 120_000);
  const { date, saved } = await page.evaluate(() => {
    const game = (globalThis as unknown as { __fly: Game }).__fly;
    const { date } = game.tally.day;
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(start.getDate() + 1);
    const fly = game.remembered.get(0)?.id ?? "fly";
    const entries = ["meal:sugar", "kit:dish", "feather:face"];
    const done = [start.getTime() + 1, fly, "picnic"] as const;
    const saved = {
      ...game.notebook.state,
      grants: { "meal:raspberry": [done[0] - 14 * 86_400_000, fly, "picnic"], "meal:sugar": done, "kit:dish": done },
      stamps: ["first"],
      today: { date, at: start.getTime(), endsAt: end.getTime(), entries },
      dailyProgress: { [`${date}/${[...entries].sort().join("/")}`]: 6 },
    };
    return { date, saved };
  });
  await page.addInitScript(({ saved, safeArea }) => {
    localStorage.setItem("flies.notebook", JSON.stringify(saved));
    if (safeArea) Object.defineProperty(window, safeArea, { value: { top: 60, right: 80, bottom: 60, left: 80 } });
  }, { saved, safeArea: tv ? SAFE_AREA_PROPERTY : null });
  await page.reload();
  await gameUp(page);
  await waitFor(page, "screen=play,brain=running", 120_000);
  assert.equal((await readState(page)).notebookToday, "meal:sugar,kit:dish,feather:face");
  if (tv) await swipe(page, [0, 0], [0.03, 0]);
  await page.keyboard.press("Escape");
  await waitFor(page, "screen=home");
  await waitForGameTime(page, 0.45);
  await shot("home-two-done");
  await clickKit(page, "try-2");
  await waitFor(page, "screen=play,tool=feather,pointer=following");
  await waitForGameTime(page, 0.6);
  const feather = async (down: boolean) => {
    if (!tv) return down ? page.keyboard.down("Enter") : page.keyboard.up("Enter");
    await page.evaluate((down) => {
      const game = (globalThis as unknown as { __fly: Game }).__fly;
      game.remote.button("select", down, false, "remote");
    }, down);
  };
  await feather(true);
  try {
    await waitFor(page, "touch>0.9");
  } finally {
    await feather(false);
  }

  await waitFor(page, "notebookReward=sighting");
  await shot("press-01-approach");
  if (values.shots) {
    await waitForGameTime(page, 0.18);
    await shot("press-02-on-paper");
    await waitForGameTime(page, 0.18);
    await shot("press-03-third-tick");
  }
  await waitFor(page, `notebookDayStamp=day:${date}`);
  await shot("press-04-stamp");
  if (values.shots) {
    await waitForGameTime(page, 0.18);
    await shot("press-05-impact");
    await waitForGameTime(page, 0.6);
    await shot("press-06-settled");
    await waitFor(page, "notebookReward=");
  }

  await page.keyboard.press("Escape");
  await waitFor(page, "screen=home");
  await waitForGameTime(page, 0.65);
  const tomorrow = await page.evaluate(() => {
    const game = (globalThis as unknown as { __fly: Game }).__fly;
    const home = game.screens.home.surface.describe();
    const viewed = JSON.parse(localStorage.getItem(`flies.home.viewed.${game.notebookAlbum}`) ?? "{}");
    return {
      upcoming: game.notebook.upcoming?.entries.length,
      tryButtons: home.filter(({ id }) => id.startsWith("try-")).map(({ id }) => id),
      shown: viewed[`day:${game.tally.day.date}`],
    };
  });
  // The day's own Try buttons give way to one for the next envelope's moment, under tomorrow's silhouettes.
  assert.deepEqual(tomorrow, { upcoming: 3, tryButtons: ["try-1"], shown: true });
  await shot("home-tomorrow");
  await clickKit(page, "notebook");
  await waitFor(page, "screen=notebook,notebookChapter=today");
  await waitForGameTime(page, 0.5);
  await shot("notebook-today");
  // A phone browser's short page gives the week's strip to the road: the day's stamp in the list opens the same week.
  const drawn = (id: string, index?: number) => page.evaluate(([id, index]) => {
    const { ui } = (globalThis as unknown as { __fly: Game }).__fly;
    return ui.quads.some((quad) => {
      const q = quad as import("@fly/ui").Card;
      if (!("hits" in q) || q.culled || q.wOpacity < 0.05) return false;
      for (let n = 0; n < q.hits.count; n++) {
        const hit = q.hits.get(n);
        if (hit?.kind === "kit" && hit.id === id && (index === null || hit.index === index)) return true;
      }
      return false;
    });
  }, [id, index ?? null] as const);
  if (await drawn("notebook:week")) await clickKit(page, "notebook:week");
  else {
    assert.ok(!tv, "the TV's notebook shows the week's strip");
    // The day's stamp is the list's last: page on while there is a next page.
    for (let i = 0; i < 25 && await drawn("stamps", 1); i++) {
      await clickKit(page, "stamps", 1);
      await waitForGameTime(page, 0.4);
    }
    await clickKit(page, "stamp:day");
  }
  await waitFor(page, "notebookDetail=week");
  await waitForGameTime(page, 0.45);
  await shot("notebook-week");
  const current = (await readState(page)).notebookWeek;
  await page.keyboard.press("ArrowRight");
  await waitForGameTime(page, 0.05);
  assert.equal((await readState(page)).notebookWeek, current);
  await page.keyboard.press("ArrowLeft");
  await waitFor(page, `notebookWeek~^(?!${current}$).+`);
  await clickKit(page, "week:next");
  await waitFor(page, `notebookWeek=${current}`);

  assert.deepEqual(errors, []);
  console.log("day stamp e2e passed");
} finally {
  await opened?.browser.close();
  if (server) await stopServer(server);
}
