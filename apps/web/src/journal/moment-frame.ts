import { framingQuality } from "./framing.ts";
import type { FramingScore } from "./framing.ts";

const RANK_SECONDS = 2.5;
export const MAX_MOMENT_HOLDS = 4;
const IMPROVEMENT = 0.05;

export function momentFrame(time: number, due: number, until: number, holds: number) {
  if (time < due) return "wait";
  if (time < due + RANK_SECONDS && time <= until) return holds < MAX_MOMENT_HOLDS ? "rank" : "wait";
  if (holds) return "develop";
  return time <= until ? "fallback" : "expire";
}

export function rankMomentFrame(score: FramingScore, best: number, elapsed: number, holds: number) {
  if (!score.inFrame || score.visibility < 2 / 3 || score.size <= 0 || framingQuality(score) < best + IMPROVEMENT) return null;
  if (score.stars === 3) return "develop";
  // Small improvements early on can otherwise use every copy before the camera settles.
  if (holds === MAX_MOMENT_HOLDS - 1 && elapsed < RANK_SECONDS - 1) return null;
  return "hold";
}
