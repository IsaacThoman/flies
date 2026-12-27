import assert from "node:assert/strict";
import type { Page } from "playwright";
import type { Food } from "@fly/world";
import { waitForGameTime } from "../../../scripts/play.ts";
import type { Game } from "../src/game.ts";

/** Also count food in the air when checking that a cancelled gesture didn't use the tool. */
export function offerings(page: Page) {
  return page.evaluate(() => {
    const { hands, life } = (globalThis as unknown as { __fly: Game }).__fly;
    const landed = life.pantry.foods.filter((f) => f.kind !== "patch" && f.kind !== "found");
    return { ids: landed.map((f) => f.id), falling: hands.falling.length };
  });
}

/** A new identity still tells us a drop landed when an old one was eaten or replaced. */
export async function dropFood(page: Page, drop: () => Promise<void>) {
  const before = await offerings(page);
  await drop();
  const landed = await page.waitForFunction((last) => {
    const { pantry } = (globalThis as unknown as { __fly: Game }).__fly.life;
    const food = pantry.foods.find((f) => f.id > last && f.kind !== "patch" && f.kind !== "found");
    return food && { id: food.id, kind: food.kind, x: food.x, y: food.y, z: food.z };
  }, Math.max(0, ...before.ids), { timeout: 60_000 });
  try {
    return (await landed.jsonValue())!;
  } finally {
    await landed.dispose();
  }
}

type Tasted = { sweet: number; bitter: number; feed: number; eaten: number };

/** On a ledge, the sugar can land a whole storey below the fly. Start each trial on open table. */
async function dropAtMouth(page: Page, kind: "sugar" | "laced", drop: () => Promise<void>) {
  await page.evaluate(() => {
    const { hands, life } = (globalThis as unknown as { __fly: Game }).__fly;
    // Two equally sweet foods in reach would let the first mask the second.
    life.pantry.clearDropped();
    hands.release();
    const start = life.world.place.start;
    life.setDown(start.x, start.z, start.yaw, start.y);
  });
  await waitForGameTime(page, 1.5);
  // Sample every frame. The fly can step off a small lump between canvas publications.
  const observation = page.evaluate((kind) => new Promise<Tasted>((resolve, reject) => {
    const game = (globalThis as unknown as { __fly: Game }).__fly;
    const { life } = game;
    let offered: Food | undefined;
    let until = Infinity, tastedAt = Infinity;
    let sweet = 0, bitter = 0, feed = 0, frame = 0;
    const timer = setTimeout(() => {
      cancelAnimationFrame(frame);
      reject(new Error("feeding: the drop and four seconds of game time took over 120 s"));
    }, 120_000);
    const sample = () => {
      if (!offered) {
        offered = life.pantry.foods.find((f) => f.kind !== "patch" && f.kind !== "found");
        if (offered && offered.kind !== kind) {
          clearTimeout(timer);
          reject(new Error(`expected ${kind} at the mouth, got ${offered.kind}`));
          return;
        }
        if (offered) until = game.time + 4;
      }
      if (offered && life.senses.tasting.food === offered) {
        sweet = Math.max(sweet, life.sensed.sweet);
        bitter = Math.max(bitter, life.sensed.bitter ?? 0);
        tastedAt = Math.min(tastedAt, life.brain.stateAt);
      }
      if (life.brain.stateAt > tastedAt) feed = Math.max(feed, life.brain.state?.command.feed ?? 0);
      if (offered && game.time >= until) {
        clearTimeout(timer);
        // A bite from a nearby patch doesn't count. All new offerings start whole.
        resolve({ sweet, bitter, feed, eaten: 1 - offered.amount });
      } else frame = requestAnimationFrame(sample);
    };
    sample();
  }), kind);
  const [landed, result] = await Promise.all([dropFood(page, drop), observation]);
  assert.equal(landed.kind, kind);
  return result;
}

/** How far away the sugar landed, for separating missed drops from choices the brain made. */
const whereIs = (page: Page, kind: string) =>
  page.evaluate((kind) => {
    const { life } = (globalThis as unknown as { __fly: Game }).__fly;
    const p = life.body.position;
    return life.pantry.foods.filter((f) => f.kind === kind).map((f) => `${Math.hypot(f.x - p.x, f.z - p.z).toFixed(1)} mm off, ${(f.y - p.y).toFixed(1)} up, r ${f.r.toFixed(1)}`).join("; ");
  }, kind);

/** A fly may walk away before the sugar lands, or after commanding a feed. */
export async function feedSugar(page: Page, drop: () => Promise<void>) {
  let sweet = 0, feed = 0, eaten = 0;
  for (let attempt = 1; attempt <= 5; attempt++) {
    const result = await dropAtMouth(page, "sugar", drop);
    sweet = Math.max(sweet, result.sweet);
    feed = Math.max(feed, result.feed);
    eaten += result.eaten;
    console.log(`  drop ${attempt}: sweet ${result.sweet.toFixed(3)}, feed ${result.feed.toFixed(3)}, eaten ${result.eaten.toFixed(3)}`);
    assert.equal(result.bitter, 0, "plain sugar has no bitter taste");
    if (sweet > 0 && feed > 0.05 && eaten > 0.05) break;
  }
  if (sweet <= 0) assert.fail(`five drops: sugar never reached the taste senses (from the fly: ${await whereIs(page, "sugar")})`);
  assert.ok(feed > 0.05, "five drops: the brain never produced a feed command after tasting sugar");
  if (eaten <= 0.05) console.log("  tasted and commanded feeding, but left the sugar within five drops (consumption is covered by life.test.ts)");
}

/** The same lump soaked in coffee sends both tastes. The brain decides whether to eat it. */
export async function refuseBitterSugar(page: Page, drop: () => Promise<void>) {
  let tasted: Tasted | null = null;
  for (let attempt = 1; attempt <= 5 && !tasted; attempt++) {
    const result = await dropAtMouth(page, "laced", drop);
    console.log(`  drop ${attempt}: sweet ${result.sweet.toFixed(3)}, bitter ${result.bitter.toFixed(3)}, feed ${result.feed.toFixed(3)}, eaten ${result.eaten.toFixed(3)}`);
    if (result.bitter > 0 && result.sweet > 0) tasted = result;
  }
  if (!tasted) assert.fail(`five drops: the bitter sugar never reached the taste senses (from the fly: ${await whereIs(page, "laced")})`);
  assert.ok(tasted.eaten < 0.05, `it ate ${tasted.eaten.toFixed(3)} of sugar this bitter, which its brain's measurements say it leaves`);
}
