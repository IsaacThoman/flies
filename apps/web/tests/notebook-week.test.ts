import assert from "node:assert/strict";
import { test } from "node:test";
import { Notebook } from "../src/notebook/notebook.ts";
import { notebookWeek } from "../src/ui/screens/notebook-week-model.ts";

test("the week uses local dates, the chosen first weekday and only the recorded day stamps", () => {
  const book = new Notebook(null, "seed");
  book.apply({ ...book.state, stamps: ["day:2026-12-30", "day:2027-01-01", "first"] });
  const now = new Date(2027, 0, 1, 22);
  const week = notebookWeek(book.state, 0, now, 1);
  assert.deepEqual(week.dates.map(({ date }) => date), [
    "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03",
  ]);
  assert.deepEqual(week.dates.filter(({ earned }) => earned).map(({ date }) => date), ["2026-12-30", "2027-01-01"]);
  assert.equal(week.dates.find(({ today }) => today)?.date, "2027-01-01");
  assert.equal(notebookWeek(book.state, 0, now, 0).dates[0].date, "2026-12-27");
});

test("paging stops at the week of the first sighting, and at the current week", () => {
  const book = new Notebook(null, "seed");
  const now = new Date(2026, 10, 30, 9);
  const week = (offset: number) => notebookWeek(book.state, offset, now, 1);
  book.grant("walk", new Date(2026, 10, 1).getTime(), "fly", "picnic");
  assert.deepEqual([week(-10).offset, week(0).previous, week(0).next], [0, false, false]);

  book.grant("meal:sugar", new Date(2026, 10, 17, 23).getTime(), "fly", "picnic");
  assert.deepEqual([week(3).offset, week(0).previous, week(0).next], [0, true, false]);
  assert.deepEqual([week(-1).offset, week(-1).previous, week(-1).next], [-1, true, true]);
  const first = week(-10);
  assert.deepEqual([first.offset, first.previous, first.next], [-2, false, true]);
  assert.equal(first.dates[0].date, "2026-11-16");
  assert.ok(first.dates.every(({ today }) => !today));
});
