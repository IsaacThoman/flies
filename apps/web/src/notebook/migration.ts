import { MAX_OWN } from "@fly/net";
import { WORLDS, World, keptPieces } from "@fly/world";
import { readFly } from "../fly-record.ts";
import type { Entry } from "../journal/store.ts";
import { PLACES, isPlaceId } from "../places/catalog.ts";
import { loadBuilds } from "../settings.ts";
import type { Storage } from "../settings.ts";
import { entryForMoment } from "./catalog.ts";
import type { Notebook } from "./notebook.ts";

export function migrateNotebook(notebook: Notebook, journal: readonly Entry[], album: string, store: Storage | null, now: number) {
  if (notebook.state.migrated) return;
  for (const row of journal) {
    const entry = entryForMoment(row.key);
    if (!entry || !isPlaceId(row.place)) continue;
    notebook.importGrant(entry.id, row.at, album, row.place, row.size ? [album, row.id] : undefined);
    if (row.kind === "place") notebook.unlock(row.place);
  }
  for (let slot = 0; slot < MAX_OWN; slot++) {
    const record = readFly(slot, now, store);
    if (!record?.where) continue;
    const { place } = record.where;
    notebook.importGrant(`place:${place}`, record.at, record.id, place);
    notebook.unlock(place);
  }
  const builds = loadBuilds(store);
  for (const { id } of PLACES) {
    if (!Array.isArray(builds[id]) || !builds[id].length) continue;
    const pieces = keptPieces(builds[id], new World(WORLDS[id]));
    if (pieces.length) notebook.unlock(id);
    for (const piece of pieces) notebook.unlock(piece.kind);
  }
  notebook.finishMigration();
}
