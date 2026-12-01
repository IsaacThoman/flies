// node scripts/week-replay.ts <grants.json> [unlock-table.json]
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { STARTER_UNLOCKS, UNLOCKS } from "../apps/web/src/notebook/notebook.ts";
import type { UnlockRule } from "../apps/web/src/notebook/notebook.ts";
import type { WeekGrant, WeekMoment } from "./week.ts";

export type UnlockReplay = {
  id: string;
  opens: WeekMoment | null;
  countAt: WeekMoment | null;
  after: (WeekMoment & { id: string }) | null;
};

const moment = ({ day, minute, at }: WeekMoment): WeekMoment => ({ day, minute, at });

/** Replays fixed observations. An earlier unlock cannot add new play or sightings to this log. */
export function replay(grants: readonly WeekGrant[], table: readonly UnlockRule[], includeRare: boolean, start?: WeekMoment): UnlockReplay[] {
  const items = new Map<string, UnlockReplay>();
  const seen = new Set<string>();
  const counted: WeekGrant[] = [];
  for (const grant of grants) {
    if (seen.has(grant.id)) continue;
    seen.add(grant.id);
    if (!grant.quiet && (includeRare || grant.rarity !== "rare")) counted.push(grant);
  }

  for (const rule of table) {
    const countAt = rule.count === 0 ? start : counted[rule.count - 1];
    const after = grants.find(({ id }) => rule.after?.includes(id) || rule.watching?.includes(id));
    for (const id of rule.ids) {
      if ((STARTER_UNLOCKS as readonly string[]).includes(id)) continue;
      const item = items.get(id) ?? { id, opens: null, countAt: null, after: null };
      if (countAt && (!item.countAt || countAt.at < item.countAt.at)) item.countAt = moment(countAt);
      if (after && (!item.after || after.at < item.after.at)) item.after = { id: after.id, ...moment(after) };
      if (item.countAt && (!item.after || item.countAt.at <= item.after.at)) item.opens = item.countAt;
      else if (item.after) item.opens = moment(item.after);
      items.set(id, item);
    }
  }
  return [...items.values()];
}

export const showMoment = (event: WeekMoment | null) => event ? `day ${event.day}, ${event.minute.toFixed(2)} min` : "—";

async function main() {
  const [, , logPath, tablePath] = process.argv;
  assert.ok(logPath, "Use node scripts/week-replay.ts <grants.json> [unlock-table.json]");
  const log = JSON.parse(await readFile(logPath, "utf8")) as { grants: WeekGrant[]; days?: { day: number; startsAt: number }[] };
  assert.ok(Array.isArray(log.grants), "Expected a log with a grants array");
  const table: unknown = tablePath ? JSON.parse(await readFile(tablePath, "utf8")) : UNLOCKS;
  assert.ok(Array.isArray(table) && table.every((rule) =>
    rule && Number.isInteger(rule.count) && rule.count >= 0 &&
    Array.isArray(rule.ids) && rule.ids.every((id: unknown) => typeof id === "string") &&
    (rule.after === undefined || (Array.isArray(rule.after) && rule.after.every((id: unknown) => typeof id === "string")))),
  "Expected an array of rules with a nonnegative integer count, an ids array, and optionally an after array");

  const first = log.days?.[0];
  const start = first && { day: first.day, minute: 0, at: first.startsAt };
  const alternate = replay(log.grants, table, true, start);
  const current = replay(log.grants, table, false, start);
  console.table(current.map((entry, i) => ({
    unlock: entry.id,
    "current opens": showMoment(entry.opens),
    "including rare opens": showMoment(alternate[i].opens),
    "count reached (current)": showMoment(entry.countAt),
    "count reached (incl. rare)": showMoment(alternate[i].countAt),
    after: entry.after ? `${entry.after.id} (${showMoment(entry.after)})` : "—",
  })));
}

if (import.meta.main) await main();
