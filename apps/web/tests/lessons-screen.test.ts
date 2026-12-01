import assert from "node:assert/strict";
import { test } from "node:test";
import { MenuAccess } from "../src/accessibility/model.ts";
import { frameFor, TV_FRAME } from "../src/display.ts";
import type { Game } from "../src/game.ts";
import { LESSON_SMELLS, LESSONS_UNLOCK } from "../src/lessons/catalog.ts";
import { Notebook, UNLOCKS } from "../src/notebook/notebook.ts";
import type { LessonRun } from "../src/lessons/run.ts";
import type { SmellMemoryReading } from "../src/smell-memory.ts";
import { lessonsLayout, lessonsState } from "../src/ui/screens/lessons-model.ts";
import { LessonResultScreen } from "../src/ui/screens/lesson-result.ts";
import { LessonsScreen } from "../src/ui/screens/lessons.ts";
import type { LessonsHost } from "../src/ui/screens/lessons.ts";
import type { Shell } from "../src/ui/screens/types.ts";
import { SmellRow, smellPercent } from "../src/ui/smell-row.ts";
import { LensBars, LessonStrip } from "../src/ui/shell/lesson-strip.ts";
import { Objective } from "../src/lessons/objective.ts";
import { lensLayout } from "../src/nerves/lens.ts";
import { hudLayout } from "../src/ui/layout.ts";
import { Sprite, Surface } from "@fly/ui";
import { kitRig } from "./shell-rig.ts";

const lessonCount = UNLOCKS.find(({ ids }) => ids.includes(LESSONS_UNLOCK))!.count;

test("smell memory percentages keep small readings visible", () => {
  assert.equal(smellPercent(null), "—");
  assert.equal(smellPercent(0), "0%");
  assert.equal(smellPercent(0.0004), "0.04%");
  assert.equal(smellPercent(0.004), "0.40%");
  assert.equal(smellPercent(0.096), "9.6%");
  assert.equal(smellPercent(0.1), "10%");
  assert.equal(smellPercent(0.309), "31%");
  assert.equal(smellPercent(1), "100%");
});

test("lessons require both the notebook unlock and a ready brain at home", () => {
  const { state } = new Notebook(null, "seed");
  const locked = lessonsState(state, "ready");
  assert.equal(locked.seal?.count, lessonCount);
  assert.equal(locked.seal.moment?.id, "place:kitchen");
  assert.equal(locked.canStart, false);
  const open = { ...state, unlocks: [...state.unlocks, LESSONS_UNLOCK] };
  for (const ready of ["brain", "table", "ready"] as const) {
    assert.deepEqual(lessonsState(open, ready), { seal: undefined, ready, canStart: ready === "ready" });
  }
});

test("the lessons sheet leaves room for the fly on TV, tablet and phone", () => {
  const tv = lessonsLayout(TV_FRAME, true);
  assert.ok(tv.x > (TV_FRAME.design.width - tv.w) / 2);
  assert.ok(Math.abs(tv.y - (TV_FRAME.design.height - tv.h) / 2) < 1e-9);
  const tablet = frameFor(1194, 834, undefined, true);
  const side = lessonsLayout(tablet, false);
  assert.equal(side.side, true);
  assert.ok(side.x > (tablet.design.width - side.w) / 2);
  const phone = frameFor(393, 852, { top: 59, bottom: 34, left: 0, right: 0 }, true);
  for (const locked of [false, true]) {
    const bottom = lessonsLayout(phone, locked);
    assert.equal(bottom.portrait, true);
    assert.ok(locked ? bottom.rows === 0 : bottom.row >= 36);
    assert.ok(bottom.y > phone.safe.top);
    assert.ok(bottom.y + bottom.h < phone.design.height - phone.safe.bottom);
  }
  const landscape = frameFor(852, 393, { top: 0, bottom: 21, left: 59, right: 59 }, true);
  const compact = lessonsLayout(landscape, false);
  assert.equal(compact.columns, 2);
  assert.ok(compact.row >= 36);
  assert.ok(compact.y + compact.h < landscape.design.height - landscape.safe.bottom);
  assert.equal(lessonsLayout(landscape, true).rows, 0);
  assert.equal(lessonsLayout(frameFor(320, 568, undefined, true), false).narrow, true);
});

test("the lessons sheet preserves readings through gates and activates the selected lesson", () => {
  const { kit, step, tap } = kitRig();
  const [first, second] = LESSON_SMELLS;
  const shell = { shape: TV_FRAME, back() {} } as unknown as Shell;
  const notebook = new Notebook(null, "seed");
  notebook.grant("meal:sugar", 1, "fly", "picnic");
  let readiness: ReturnType<LessonsHost["lessonReady"]> = "brain";
  let readings: readonly SmellMemoryReading[] | null = null;
  const met = [second.smell];
  const calls: string[] = [];
  const screen = new LessonsScreen(shell, kit, {
    notebook,
    smellMemory: () => readings,
    metSmells: () => met,
    lessonReady: () => readiness,
    startLesson: (smell, kind) => calls.push(`${smell}:${kind}`),
    showToday: () => calls.push("today"),
  });
  const d: DOMStringMap = {};
  const tick = () => {
    step((dt) => screen.update(dt));
    screen.publish(d);
  };
  screen.show();
  screen.enter();
  tick();
  const access = new MenuAccess({
    nameCard: { isOpen: false }, screen: "lessons", screens: { lessons: screen, online: { view: "" } }, brain: { status: "running" }, accessInput() {}, menuChanged() {},
  } as unknown as Game);
  assert.equal(d.lessonsFocus, "today");
  assert.equal(d.lessonsLocked, String(lessonCount));
  assert.ok(d.lessonsReadings?.startsWith(`${first.smell}:—/—,`));
  assert.equal(access.read().name, "Lessons");
  assert.equal(access.read().body, `Locked. Opens when: At the kitchen counter, or at ${lessonCount} sightings. 1 now`);
  const locked = access.read().items.map(({ id }) => id);
  assert.ok(locked.includes("back"));
  access.send({ id: "today", action: "activate" });
  assert.deepEqual(calls.splice(0), ["today"]);
  const lessonIds = LESSON_SMELLS.flatMap(({ smell }) => [`${smell}:sweet`, `${smell}:fright`]);
  assert.ok(!locked.some((id) => lessonIds.includes(id)), `no lesson can be chosen while locked: ${locked}`);

  readings = [{ smell: first.smell, kcs: 1, edges: { sweet: 1, fright: 1 }, sweet: 0.004, fright: 0.31 }];
  notebook.unlock(LESSONS_UNLOCK);
  tick();
  assert.equal(d.lessonsLocked, "");
  assert.equal(d.lessonsReady, "brain");
  const button = screen.surface.widgets.get(`${first.smell}:sweet`)!;
  assert.equal(button.root.visible, true);
  assert.equal(button.enabled, false);
  assert.ok(d.lessonsReadings?.startsWith(`${first.smell}:0.40%/31%,`));
  assert.match(access.read().body ?? "", /Smell-linked wiring changes\./);
  assert.equal(access.read().items.find(({ id }) => id === `scent-${first.smell}:sugar`)?.valueText, "0.40%");
  assert.equal(access.read().items.find(({ id }) => id === `scent-${first.smell}:fright`)?.valueText, "31%");
  access.send({ id: "lesson-values", action: "activate" });
  assert.equal(access.read().items.find(({ id }) => id === "lesson-values")?.expanded, true);
  assert.equal(access.read().items.find(({ id }) => id === `${first.smell}:sweet`)?.disabled, true);
  button.select();
  assert.deepEqual(calls, []);

  readiness = "ready";
  screen.enter();
  screen.surface.showFocus(true);
  tick();
  assert.equal(d.lessonsFocus, `${first.smell}:sweet`);
  screen.press("right", false);
  screen.press("down", false);
  screen.press("select", false);
  assert.deepEqual(calls, [`${second.smell}:fright`]);

  const { x, y, w, h } = button.bounds({ x: 0, y: 0, w: 0, h: 0 });
  assert.equal(tap("lessons", x + w / 2, y + h / 2, (point) => screen.point(point))?.id, `${first.smell}:sweet`);
  assert.deepEqual(calls, [`${second.smell}:fright`, `${first.smell}:sweet`]);
  access.send({ id: `${first.smell}:fright`, action: "activate" });
  assert.equal(calls.at(-1), `${first.smell}:fright`);
});

test("the lesson strip and the smell rows say what they show to assistive technology", () => {
  const { kit } = kitRig();
  const surface = new Surface(kit, "play");
  const strip = new LessonStrip(surface, null);
  strip.placeAt(400, 20, 800);
  strip.begin("food-banana", "sweet", "Banana");
  const o = new Objective("sweet");
  o.step({ dt: 0.1, smell: 0.5, kc: 0.4, dan: 20, sugar: 1, ball: false });
  strip.sync(o, 0.1, "");
  const items = surface.describe();
  const lesson = items.find(({ id }) => id === "lesson");
  assert.equal(lesson?.name, "Banana + sugar");
  assert.equal(lesson?.description, "Smell at its antennae. Tasting sugar. Dopamine neurons firing");
  assert.equal(items.find(({ id }) => id === "lesson-progress-sweet")?.kind, "meter");
  assert.ok(!items.some(({ id }) => id === "lesson-progress-fright"), "only the lesson's own bar is read");

  const row = new SmellRow(surface, "row", LESSON_SMELLS[0]);
  row.compare({ smell: "banana", kcs: 1, edges: { sweet: 1, fright: 1 }, sweet: 0, fright: 0 }, { smell: "banana", kcs: 1, edges: { sweet: 1, fright: 1 }, sweet: 0.31, fright: 0.004 });
  const sugar = surface.describe().find(({ id }) => id === "row:sugar");
  assert.equal(sugar?.name, "Banana, Sugar");
  assert.equal(sugar?.valueText, "0% to 31%");
});

test("all linked readings fit above the lesson result buttons on a landscape phone", () => {
  const { kit } = kitRig();
  const shape = frameFor(844, 390, { top: 0, bottom: 21, left: 47, right: 47 }, true);
  const shell = { shape, back() {} } as unknown as Shell;
  const before = LESSON_SMELLS.map(({ smell }) => ({ smell, kcs: 1, edges: { sweet: 1, fright: 1 }, sweet: 0.1, fright: 0.1 }));
  const after = before.map((reading) => ({ ...reading, fright: 0.21 }));
  const [smell] = LESSON_SMELLS;
  const lesson = { kind: "fright", smell, before, after, objective: { ended: "time", progress: 0, goal: 5 },
    reading: (which: "before" | "after") => which === "before" ? before[0] : after[0] } as unknown as LessonRun;
  const screen = new LessonResultScreen(shell, kit, { lesson, again() {} });
  screen.show();
  screen.layout(shape);
  screen.enter();
  const done = screen.surface.widgets.get("lesson-done")!.root;
  for (const { smell } of LESSON_SMELLS) {
    const row = screen.surface.widgets.get(`lesson-row:${smell}`)!.root;
    assert.ok(row.visible && row.y + row.h + 20 <= done.y, `${smell} fits above the note and buttons`);
  }
  const check = kit.icon("check");
  assert.ok(!kit.layer.quads.some((quad) => quad instanceof Sprite && quad.image === check && quad.visible),
    "the timeout card shows neither a completion check nor a smell badge");
  assert.match(screen.accessBody ?? "", /^Time’s up · 0\/5 ball pairings/);
  assert.match(screen.accessBody ?? "", /Smell-linked wiring changes\./);
});

test("the lens controls fade with the picture even when their own springs update", () => {
  const { kit, step } = kitRig();
  const lens = new LensBars(kit);
  lens.place(lensLayout(TV_FRAME, hudLayout(TV_FRAME)));
  lens.sync(0.4, 0, 0.65, 0.3, "remote");
  step((dt) => lens.surface.update(dt));
  assert.equal(lens.surface.root.opacity, 0.3);
  assert.equal(lens.surface.describe().find((item) => item.name === "Fright")?.value, 65);
  lens.sync(0.4, 0, 0.65, 0, "remote");
  step((dt) => lens.surface.update(dt));
  assert.equal(lens.surface.root.visible, false);
  assert.deepEqual(lens.surface.describe(), []);
});

test("the lens clears the strip and stays on screen on a short landscape phone", () => {
  const shape = frameFor(568, 320, undefined, true);
  const hud = hudLayout(shape, true);
  const strip = { x: hud.cx - 140, y: hud.topClear, w: 280, h: 52 };
  const lens = lensLayout(shape, hud, strip);
  assert.ok(lens.y >= strip.y + strip.h + 38);
  assert.ok(lens.y + lens.h <= shape.design.height - shape.safe.bottom);
});
