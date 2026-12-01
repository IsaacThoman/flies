import type { FramingScore } from "../../journal/framing.ts";
import type { Entry } from "../../journal/store.ts";
import type { NotebookDocument } from "../../notebook/notebook.ts";
import { attachChoices } from "./album-model.ts";

export const FRAMING_INTERVAL = 0.25;

export function framingHint(score: FramingScore): "hidden" | "searching" | "close" | "ready" {
  if (score.visibility < 0.3) return "hidden";
  if (!score.inFrame || score.size < 0.3 || score.visibility < 0.6) return "searching";
  if (score.size >= 0.65 && score.facing >= 0.65 && score.visibility >= 0.99) return "ready";
  return "close";
}

/** Suggest improvements first, then allow the player to prefer this print. */
export function photoOffer(print: Entry, notebook: NotebookDocument) {
  const entry = attachChoices(print, notebook)[0] ?? attachChoices(print, notebook, true)[0];
  return entry ? { entry, fresh: !notebook.grants[entry.id]?.[4] } : null;
}
