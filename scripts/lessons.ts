// Runs the game's lessons with the real brain, as a player would, and records
// what each did to the fly's smell readings (docs/playing.md, Lessons): a fresh
// fly in the browser build (the brain as WebAssembly), each smell's sweet and
// fright lesson in turn, the same lesson `--repeat` times on the same fly.
// The scripted player keeps the hand where the lesson puts it (following the
// fly) and does what the strip asks: drops sugar on the mark whenever the fly
// isn't tasting any, or throws the ball while the smell's Kenyon cells are
// eligible. It never touches the brain or the readings.
//
//   node scripts/lessons.ts [--url <game>] [--smells banana,fruit,...] [--kinds sweet,fright] [--repeat 2] [--out <file.json>]
//
// Prints one line per lesson and, at the end, the Markdown table docs/playing.md has.

import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import type { Page } from "playwright";
import { openGame, readState, startServer, stopServer, waitFor, waitForGameTime } from "./play.ts";
import { LESSON_SMELLS } from "../apps/web/src/lessons/catalog.ts";
import type { LessonKind } from "../apps/web/src/lessons/catalog.ts";
import type { Game } from "../apps/web/src/game.ts";
import type { SmellMemoryReading } from "../apps/web/src/smell-memory.ts";
import { STRINGS } from "../apps/web/src/ui/strings.ts";

const { values } = parseArgs({ options: {
  url: { type: "string" },
  smells: { type: "string", default: LESSON_SMELLS.map((s) => s.smell).join(",") },
  kinds: { type: "string", default: "sweet,fright" },
  repeat: { type: "string", default: "2" },
  out: { type: "string" },
} });

/** How often the player looks, and the least it waits between drops or throws (game seconds). */
const LOOK = 0.25;
const DROP_EVERY = 2.5;
const THROW_EVERY = 3.5;

type Readings = readonly SmellMemoryReading[] | null;
type Lesson = { smell: string; kind: LessonKind; round: number; end: string; seconds: number; progress: number; goal: number; placed: number; uses: number; before: Readings; after: Readings };

const game = (page: Page) => page.evaluate.bind(page);

async function lesson(page: Page, smell: string, kind: LessonKind, round: number): Promise<Lesson> {
  await game(page)(([smell, kind]) => (globalThis as unknown as { __fly: Game }).__fly.lessons.start(smell, kind as LessonKind), [smell, kind] as const);
  await waitFor(page, "screen=play,lesson~:running$");
  let since = Infinity, uses = 0;
  for (;;) {
    const s = await readState(page);
    if (!s.lesson.endsWith(":running")) break;
    const state = Object.fromEntries(s.lessonState.split(" ").reduce<string[][]>((pairs, word, i, all) => (i % 2 ? pairs : [...pairs, [word, all[i + 1]]]), []));
    const ball = await game(page)(() => (globalThis as unknown as { __fly: Game }).__fly.hands.ball.active);
    const wanted = kind === "sweet" ? state.stimulus === "0" && since >= DROP_EVERY : !ball && Number(state.eligibility) > 0.6 && since >= THROW_EVERY;
    if (wanted) {
      // The hand follows the fly to the mark, as the remote leaves it.
      await game(page)(() => (globalThis as unknown as { __fly: Game }).__fly.hands.release());
      await page.keyboard.press("Enter");
      since = 0;
      uses++;
    }
    await waitForGameTime(page, LOOK);
    since += LOOK;
  }
  await waitFor(page, "screen=lesson,lessonResult=after", 60_000);
  const result = await game(page)(() => {
    const run = (globalThis as unknown as { __fly: Game }).__fly.lessons.run!;
    const o = run.objective;
    return { end: o.ended ?? "", seconds: o.elapsed, progress: o.progress, goal: o.goal, placed: run.placed, before: run.before ?? null, after: run.after ?? null };
  });
  await page.keyboard.press("Escape");
  await waitFor(page, "screen=play");
  return { smell, kind, round, uses, ...result };
}

const named = (smell: string) => STRINGS.flyBook.smells[smell as keyof typeof STRINGS.flyBook.smells] ?? smell;
const pct = (x: number | null | undefined) => (x == null ? "—" : `${(x * 100).toFixed(1)}%`);
const reading = (all: Readings, smell: string) => all?.find((r) => r.smell === smell) ?? null;

const launched = values.url ? null : await startServer();
const url = new URL(values.url ?? launched!.url);
url.searchParams.set("alone", "");
const results: Lesson[] = [];
try {
  for (const smell of values.smells.split(",")) {
    for (const kind of values.kinds.split(",") as LessonKind[]) {
      // A fresh fly each: its own browser, its own storage.
      const run = await openGame({ url: url.href, steady: true });
      try {
        const { page } = run;
        await waitFor(page, "screen=play,brain=running", 180_000);
        await game(page)(() => (globalThis as unknown as { __fly: Game }).__fly.notebook.unlock("scent-drops"));
        for (let round = 1; round <= Number(values.repeat); round++) {
          const r = await lesson(page, smell, kind, round);
          results.push(r);
          const key = kind === "sweet" ? "sweet" : "fright";
          console.log(`${smell} ${kind} #${round}: ${r.end} after ${r.seconds.toFixed(1)} s, ${r.progress.toFixed(1)}/${r.goal}, ${r.uses} ${kind === "sweet" ? "drops" : "throws"}, drop set ${r.placed}×; ${key}-linked ${pct(reading(r.before, smell)?.[key])} → ${pct(reading(r.after, smell)?.[key])}`);
        }
      } finally {
        await run.browser.close();
      }
    }
  }
} finally {
  if (launched) await stopServer(launched.server);
}
if (values.out) writeFileSync(values.out, JSON.stringify(results, null, 1));

console.log("\n| Lesson | Round | Ended | Seconds | Sugar-linked | Fright-linked | Others that moved |\n| --- | ---: | --- | ---: | --- | --- | --- |");
for (const r of results) {
  const b = reading(r.before, r.smell), a = reading(r.after, r.smell);
  const others = (r.after ?? []).filter((x) => x.smell !== r.smell).map((x) => {
    const y = reading(r.before, x.smell);
    const by = Math.max(Math.abs((x.sweet ?? 0) - (y?.sweet ?? 0)), Math.abs((x.fright ?? 0) - (y?.fright ?? 0)));
    return by >= 0.005 ? `${named(x.smell)} ${pct(y?.sweet)}→${pct(x.sweet)} / ${pct(y?.fright)}→${pct(x.fright)}` : "";
  }).filter(Boolean).join("; ");
  console.log(`| ${named(r.smell)}, ${r.kind} | ${r.round} | ${r.end} | ${r.seconds.toFixed(0)} | ${pct(b?.sweet)} → ${pct(a?.sweet)} | ${pct(b?.fright)} → ${pct(a?.fright)} | ${others || "—"} |`);
}
