// When the fly's brain can't wake: why, in a few words, and Try again. While
// it is still on its way nothing here is drawn: the world and the fly are the
// screen, with the download measured along the Trace.

import type { BrainDriver } from "@fly/contracts";
import { RADIUS, TYPE, glassPanel, measure, paragraph, pill } from "@fly/ui";
import type { HitMap } from "@fly/ui";
import { unmirrored } from "../brain/mirror.ts";
import type { BrainFailure, BrainSource } from "../brain/worker-driver.ts";
import type { LoadingLayout } from "./layout.ts";

/** A brain that arrives over the network (worker-driver.ts): what the loading screen follows. */
export type Arriving = BrainDriver & { phase: "download" | "build" | "done"; progress: number; failure: BrainFailure | null; source: BrainSource; retry(): void };

/** The brain that arrives over the network, behind the mirror or not (brain/mirror.ts), or null for one that doesn't. */
export function arrival(brain: BrainDriver): Arriving | null {
  const inner = unmirrored(brain);
  return "source" in inner && "phase" in inner ? (inner as Arriving) : null;
}

/** Why it can't run when the page can't even draw the world: the browser lacks WebGL 2. */
export type PageFailure = "webgl";

/** What "Try again" is, as recorded in the hit map. */
export const LOADING_HITS = { retry: "retry" } as const;

const megabytes = (bytes: number) => (bytes / 1e6).toFixed(1);

/** The world remains visible while the brain arrives. Only a failure needs this panel. */
export function drawBrainFailure(g: CanvasRenderingContext2D, brain: BrainDriver, layout: LoadingLayout, hits: HitMap) {
  const loading = arrival(brain);
  drawFailure(g, loading?.failure ?? "brain", brain.error ?? "", loading?.source ?? null, layout, hits);
}

/** What to say for each way it can fail: a heading, and a line on what happens next. */
function explain(failure: BrainFailure | PageFailure, error: string, source: BrainSource | null): [string, string] {
  switch (failure) {
    case "offline":
      return ["You’re offline", source?.total
        ? "Connect once to download the fly’s brain (" + megabytes(source.total) + " MB)."
        : "Connect to download the fly’s brain."];
    case "download":
      return ["Download paused", source && source.received > 0
        ? megabytes(source.received) + " of " + megabytes(source.total) + " MB saved. Try again to continue."
        : "Check your connection and try again."];
    case "missing":
      return ["Brain unavailable", "The brain data is missing from this server."];
    case "damaged":
      return ["Incomplete download", "Try again to get a fresh copy of the brain."];
    case "memory":
      return ["Low on memory", "Close other tabs or apps, then try again."];
    case "unsupported":
      return ["Browser unsupported", /DecompressionStream/.test(error)
        ? "Use a newer browser to unpack the brain data."
        : "Try an up-to-date browser with WebAssembly."];
    case "webgl":
      return ["Graphics unavailable", "Enable graphics acceleration or try a browser with WebGL 2."];
    default:
      return ["Brain unavailable", "The simulation stopped. Try again to restart it."];
  }
}

/** The failure panel, over the world or (without WebGL) over nothing at all. */
export function drawFailure(g: CanvasRenderingContext2D, failure: BrainFailure | PageFailure, error: string, source: BrainSource | null, layout: LoadingLayout, hits: HitMap) {
  const { x, y, w } = layout.failure;
  const cx = x + w / 2;
  const [heading, line] = explain(failure, error, source);
  glassPanel(g, x, y, w, layout.failure.h, RADIUS.panel);
  // A long phone heading can take two lines without shrinking the user's type.
  const width = w - 32;
  const size = measure(g, heading, TYPE.emphasis, 600) <= width ? TYPE.emphasis : TYPE.min;
  paragraph(g, heading, cx, y + 27, width, { size, weight: 600, align: "center", lines: 2 });
  paragraph(g, line, cx, y + 71, width, { size: TYPE.min, ink: "soft", align: "center", lines: 3 });
  const b = layout.retry;
  pill(g, b.x, b.y, b.w, b.h, "Try again", { focused: true, size: TYPE.label });
  hits.add(LOADING_HITS.retry, b.x, b.y, b.w, b.h);
}
