import assert from "node:assert/strict";
import test from "node:test";
import { LESSON, Objective } from "../src/lessons/objective.ts";
import type { LessonSample } from "../src/lessons/objective.ts";
import { LESSON_SMELLS, LESSONS_UNLOCK } from "../src/lessons/catalog.ts";
import { UNLOCKS } from "../src/notebook/notebook.ts";

const quiet: LessonSample = { dt: 0.05, smell: 0, kc: 0, dan: 0, sugar: 0, ball: false };
const run = (o: Objective, seconds: number, s: Partial<LessonSample>) => {
  for (let t = 0; t < seconds - 1e-9; t += quiet.dt) o.step({ ...quiet, ...s });
};

test("every scent drop is a lesson, opened with the scent drops", () => {
  assert.deepEqual(LESSON_SMELLS.map((s) => s.smell).sort(), ["banana", "fly food", "fruit", "ketchup", "soda"]);
  const rule = UNLOCKS.find(({ ids }) => ids.includes(LESSONS_UNLOCK))!;
  assert.deepEqual(rule.after, ["place:kitchen"]);
});

test("sweet: dopamine counts only while the smell's cells are eligible", () => {
  const o = new Objective("sweet");
  // Sugar and PAM without the smell's cells having fired teach this smell nothing.
  run(o, 1, { sugar: 1, dan: 20 });
  assert.equal(o.progress, 0);
  assert.equal(o.eligible, false);
  run(o, 1, { smell: 0.5, kc: 0.4, sugar: 1, dan: 20 });
  assert.ok(Math.abs(o.progress - 1) < 1e-6, `${o.progress}`);
  assert.equal(o.eligibility, 1);
});

test("sweet: the window closes about τ after the cells stop firing", () => {
  const o = new Objective("sweet");
  run(o, 0.5, { smell: 0.5, kc: 0.4 });
  run(o, LESSON.tau - 0.1, { sugar: 1, dan: 20 });
  assert.ok(o.eligible);
  assert.ok(Math.abs(o.eligibility - Math.exp(-(LESSON.tau - 0.1) / LESSON.tau)) < 0.03);
  const before = o.progress;
  run(o, 1, { sugar: 1, dan: 20 });
  assert.ok(o.progress - before < 0.2, "past τ, dopamine no longer pairs");
  assert.ok(o.eligibility < Math.exp(-1));
});

test("sweet: sugar's dopamine below the threshold is not a pairing, and the goal ends it", () => {
  const o = new Objective("sweet");
  run(o, 1, { smell: 0.5, kc: 0.4, sugar: 1, dan: LESSON.danOn / 2 });
  assert.equal(o.progress, 0);
  run(o, LESSON.sweet.goal + 1, { smell: 0.5, kc: 0.4, sugar: 1, dan: 20 });
  assert.equal(o.ended, "done");
  assert.equal(o.progress, LESSON.sweet.goal);
});

test("fright: one pairing per swoop, its PPL1 answer counted during or just after it", () => {
  const o = new Objective("fright");
  run(o, 0.5, { smell: 0.5, kc: 0.4 });
  run(o, 1.6, { smell: 0.5, kc: 0.4, ball: true });
  // The burst comes as the ball leaves.
  run(o, 0.5, { smell: 0.5, kc: 0.2, dan: 10 });
  assert.equal(o.progress, 1);
  assert.equal(o.swoops, 1);
  run(o, 1, { smell: 0.5, kc: 0.2, dan: 10 });
  assert.equal(o.progress, 1, "one swoop is one pairing");
  // PPL1 firing with no ball (the smell going away) is not this lesson's pairing.
  run(o, 3, { smell: 0.5, kc: 0.2, dan: 10 });
  assert.equal(o.progress, 1);
});

test("Kenyon cells firing without the lesson's smell at the antennae open no window", () => {
  const o = new Objective("sweet");
  run(o, 2, { kc: 0.9, sugar: 1, dan: 20 });
  assert.equal(o.progress, 0);
  assert.equal(o.eligible, false);
});

test("fright: a swoop while the smell's cells are quiet pairs nothing", () => {
  const o = new Objective("fright");
  run(o, 1.6, { ball: true, dan: 12 });
  run(o, 1, { dan: 12 });
  assert.equal(o.progress, 0);
  assert.equal(o.swoops, 1);
});

test("a lesson ends when time runs out, or when stopped", () => {
  const o = new Objective("fright");
  run(o, LESSON.fright.most + 1, {});
  assert.equal(o.ended, "time");
  const p = new Objective("sweet");
  p.stop();
  assert.equal(p.ended, "stopped");
  p.step({ ...quiet, smell: 1, kc: 1, sugar: 1, dan: 20 });
  assert.equal(p.progress, 0, "a stopped lesson counts nothing more");
});
