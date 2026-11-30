import type { IconId } from "@fly/ui";
import { TV_FRAME } from "../../display.ts";
import type { Frame } from "../../display.ts";
import type { Entry } from "../../journal/store.ts";
import { ENTRY_BY_ID, entryForMoment } from "../../notebook/catalog.ts";
import type { NotebookEntry } from "../../notebook/catalog.ts";
import type { NotebookDocument } from "../../notebook/notebook.ts";
import { safeRect, sheetHeight, sheetWidth } from "../layout.ts";
import { STRINGS } from "../strings.ts";
import { entryIcon } from "./notebook-model.ts";

const WORDS = STRINGS.album;
export const ALBUM_TABS = [
  { id: "all", icon: "home-album", label: WORDS.all, shortLabel: WORDS.all },
  { id: "photos", icon: "slot-camera", label: WORDS.photos, shortLabel: WORDS.photos, compactLabel: WORDS.compactPhotos },
  { id: "firsts", icon: "stamp-first", label: WORDS.firsts, shortLabel: WORDS.firsts },
] as const;
export type AlbumFilter = typeof ALBUM_TABS[number]["id"];

export function albumEntries(entries: readonly Entry[], filter: AlbumFilter): Entry[] {
  // The store orders equal timestamps by insertion, too.
  return entries.filter((entry) => filter === "all" || (entry.kind === "photo") === (filter === "photos")).reverse();
}

export function adjacentPrint(entries: readonly Entry[], id: string, delta: number) {
  const index = entries.findIndex((entry) => entry.id === id);
  return index < 0 ? undefined : entries[index + delta];
}

export function attachChoices(entry: Entry, doc: NotebookDocument, choose = false): NotebookEntry[] {
  if (entry.kind !== "photo" || !entry.size || !entry.assessment) return [];
  const { matches, score } = entry.assessment;
  return matches.flatMap((id) => {
    const sighting = ENTRY_BY_ID[id];
    const grant = doc.grants[id];
    const canKeep = choose ? grant?.[4]?.[0] !== entry.id : score.stars > (grant?.[4]?.[1] ?? 0);
    return sighting && grant && canKeep ? [sighting] : [];
  });
}

export function printLinks(entry: Entry, album: string, doc: NotebookDocument): NotebookEntry[] {
  const first = printSighting(entry);
  return Object.entries(doc.grants).flatMap(([id, grant]) => {
    const witness = grant[3];
    const matches = entry.kind === "photo" ? grant[4]?.[0] === entry.id
      : witness ? witness[0] === album && witness[1] === entry.id
        : first?.id === id && grant[0] === entry.at && grant[2] === entry.place;
    return matches && ENTRY_BY_ID[id] ? [ENTRY_BY_ID[id]] : [];
  });
}

const oldIcon: Record<Exclude<Entry["kind"], "photo">, IconId> = {
  flight: "entry-wings", escape: "entry-takeoff", groom: "entry-groom", meal: "chapter-meals",
  climb: "entry-climb", sleep: "act-sleeping", place: "chapter-places", notebook: "home-notebook",
};

export function printSighting(entry: Entry) {
  return ENTRY_BY_ID[entry.key.replace(/^notebook:/, "")] ?? entryForMoment(entry.key);
}

export function printTitle(entry: Entry) {
  return entry.kind === "photo" ? WORDS.photo : printSighting(entry)?.name ?? entry.label ?? WORDS.firsts;
}

export function printCriteria(score: NonNullable<Entry["assessment"]>["score"]) {
  return [Number(score.inFrame), score.size, score.facing, score.visibility, score.sharpness];
}

export function printIcon(entry: Entry): IconId {
  if (entry.kind === "photo") return "slot-camera";
  const item = printSighting(entry);
  return item ? entryIcon(item) : oldIcon[entry.kind];
}

const dates = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
export function printDate(at: number) {
  return Number.isFinite(new Date(at).getTime()) ? dates.format(at) : "";
}

export function albumLayout(frame: Frame) {
  const safe = safeRect(frame);
  const portrait = safe.w < safe.h * 0.9;
  const tv = frame === TV_FRAME;
  // The TV's safe area is its title-safe area, already well in from the edge.
  const margin = tv ? 8 : frame.coarse ? 10 : 24;
  const side = !portrait;
  const w = side ? sheetWidth(safe.w, margin, 648) : Math.max(1, Math.min(750, safe.w - 2 * margin));
  const h = portrait ? sheetHeight(safe.h, margin, 500) : Math.max(1, Math.min(398, safe.h - 2 * margin));
  const x = side ? safe.x + safe.w - w - margin : safe.x + (safe.w - w) / 2;
  const y = portrait ? safe.y + safe.h - h - margin : safe.y + (safe.h - h) / 2;
  const columns = portrait ? 2 : w >= 545 ? 4 : 3;
  const rows = h < 320 ? 1 : portrait ? 3 : 2;
  return { x, y, w, h, portrait, side, tv, columns, rows };
}
