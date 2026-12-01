import { ENTRY_BY_ID } from "../../notebook/catalog.ts";
import type { NotebookDocument } from "../../notebook/notebook.ts";
import { STRINGS } from "../strings.ts";

const DAY = 86_400_000;
const WEEK = 7 * DAY;
const dateFormat = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
const weekday = new Intl.DateTimeFormat(undefined, { weekday: "narrow", timeZone: "UTC" });
const fullDate = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });

export function firstWeekday(locale = dateFormat.resolvedOptions().locale) {
  type WeekLocale = Intl.Locale & {
    getWeekInfo?: () => { firstDay: number };
    weekInfo?: { firstDay: number };
  };
  const regional = typeof Intl.Locale === "function" ? new Intl.Locale(locale) as WeekLocale : undefined;
  return (regional?.getWeekInfo?.().firstDay ?? regional?.weekInfo?.firstDay ?? 1) % 7;
}

const DEFAULT_FIRST = firstWeekday();

// Convert local calendar dates to UTC days so crossing a clock change still advances by one day.
function civilTime(at: Date) {
  return Date.UTC(at.getFullYear(), at.getMonth(), at.getDate());
}

function weekStart(day: number, first: number) {
  return day - ((new Date(day).getUTCDay() - first + 7) % 7) * DAY;
}

export function notebookWeek(doc: NotebookDocument, requested = 0, at = new Date(), first = DEFAULT_FIRST) {
  const today = civilTime(at);
  const current = weekStart(today, first);
  let earliest = today;
  for (const [id, grant] of Object.entries(doc.grants)) {
    if (ENTRY_BY_ID[id]?.quiet) continue;
    const day = civilTime(new Date(grant[0]));
    if (day < earliest) earliest = day;
  }
  const oldest = (weekStart(earliest, first) - current) / WEEK;
  const offset = Math.max(oldest, Math.min(0, requested));
  const start = current + offset * WEEK;
  const dates = Array.from({ length: 7 }, (_, i) => {
    const day = start + i * DAY;
    const date = new Date(day).toISOString().slice(0, 10);
    return {
      date, initial: weekday.format(day), fullDate: fullDate.format(day),
      number: new Date(day).getUTCDate(), today: day === today, earned: doc.stamps.includes(`day:${date}`),
    };
  });
  return {
    offset, dates, previous: offset > oldest, next: offset < 0,
    title: STRINGS.notebook.weekDates(dateFormat.format(start), dateFormat.format(start + 6 * DAY)),
  };
}

export type NotebookWeek = ReturnType<typeof notebookWeek>;
