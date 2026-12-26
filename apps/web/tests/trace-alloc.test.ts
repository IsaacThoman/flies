// Keep this probe in its own process. Changes to the property layouts of
// partially mocked senses in other tests can force V8 to start boxing them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { Kit, Surface, UiLayer } from "@fly/ui";
import { Trace } from "../src/ui/trace.ts";
import { Recorder } from "../src/why/recorder.ts";
import { TOOL } from "../src/why/signals.ts";
import { blankCanvas } from "./canvas.ts";
import { DT, fly } from "./recording.ts";

test("the moving live Trace allocates nothing, including when marks recycle", () => {
  const make = (width: number, height: number) => ({ width, height, getContext: blankCanvas });
  const layer = new UiLayer(make);
  const trace = new Trace(new Surface(new Kit(layer, make), "play"));
  trace.layout({ x: 0, y: 0, w: 312, h: 34 });
  const r = new Recorder(), f = fly();
  const lap = () => {
    for (let i = 0; i < 36_000; i++) {
      const phase = i % 48;
      const brushing = phase >= 22 && phase < 30;
      f.intent.feeding = phase < 6;
      f.intent.walking = phase >= 12 && phase < 20;
      f.intent.groom = brushing ? 0.8 : 0;
      f.sensed.touchFrontLeft = brushing ? 0.75 : 0;
      f.sensed.touchAbdomen = brushing ? 0.45 : 0;
      f.onFeet = phase < 36;
      f.intent.wings = f.intent.reflex = f.onFeet ? 0 : 0.62;
      f.intent.wingDrive = f.onFeet ? 0 : 0.27;
      f.jumped = phase === 36;
      r.record(DT, f, phase < 10 ? TOOL.sugar : brushing ? TOOL.feather : 0);
      trace.sync(r, i % 600 < 300);
    }
  };
  setFlagsFromString("--expose-gc");
  const gc = runInNewContext("gc") as () => void;
  lap();
  const recycled = trace.recycledEvents;
  gc();
  const before = process.memoryUsage().heapUsed;
  lap();
  const grew = process.memoryUsage().heapUsed - before;
  assert.ok(trace.recycledEvents - recycled > 100);
  assert.ok(grew < 64 * 1024, `ten minutes of frames allocated ${(grew / 1024).toFixed(0)} kB`);
});
