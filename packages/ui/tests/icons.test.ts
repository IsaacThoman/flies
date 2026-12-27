import assert from "node:assert/strict";
import { test } from "node:test";
import { drawIcon, ICON_GROUPS, ICON_IDS, isIconId } from "../src/icons/index.ts";

type Transform = readonly [number, number, number, number, number, number];

class RecordingContext {
  state = {
    transform: [1, 0, 0, 1, 13, -7] as Transform,
    lineCap: "square",
    lineJoin: "bevel",
    lineWidth: 7,
    fillStyle: "#bfccd9" as string | CanvasGradient,
    strokeStyle: "#435367",
    textAlign: "right",
    textBaseline: "top",
    font: "12px serif",
  };

  stack: (typeof this.state)[] = [];
  painted = 0;
  left = Infinity;
  right = -Infinity;
  top = Infinity;
  bottom = -Infinity;

  save() { this.stack.push({ ...this.state }); }

  restore() {
    const state = this.stack.pop();
    assert.ok(state, "restore without save");
    this.state = state;
  }

  set lineCap(value: string) { this.state.lineCap = value; }
  set lineJoin(value: string) { this.state.lineJoin = value; }
  set lineWidth(value: number) { this.state.lineWidth = value; }
  set fillStyle(value: string | CanvasGradient) { this.state.fillStyle = value; }
  set strokeStyle(value: string) { this.state.strokeStyle = value; }
  set textAlign(value: string) { this.state.textAlign = value; }
  set textBaseline(value: string) { this.state.textBaseline = value; }
  set font(value: string) { this.state.font = value; }

  translate(x: number, y: number) {
    const [a, b, c, d, e, f] = this.state.transform;
    this.state.transform = [a, b, c, d, a * x + c * y + e, b * x + d * y + f];
  }

  scale(x: number, y: number) {
    const [a, b, c, d, e, f] = this.state.transform;
    this.state.transform = [a * x, b * x, c * y, d * y, e, f];
  }

  rotate(angle: number) {
    const [a, b, c, d, e, f] = this.state.transform;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    this.state.transform = [
      a * cos + c * sin, b * cos + d * sin, c * cos - a * sin, d * cos - b * sin, e, f,
    ];
  }

  beginPath() {
    this.left = Infinity;
    this.right = -Infinity;
    this.top = Infinity;
    this.bottom = -Infinity;
  }

  closePath() {}

  point(x: number, y: number) {
    const [a, b, c, d, e, f] = this.state.transform;
    this.bound(a * x + c * y + e, b * x + d * y + f);
  }

  bound(x: number, y: number) {
    this.left = Math.min(this.left, x);
    this.right = Math.max(this.right, x);
    this.top = Math.min(this.top, y);
    this.bottom = Math.max(this.bottom, y);
  }

  moveTo(x: number, y: number) { this.point(x, y); }
  lineTo(x: number, y: number) { this.point(x, y); }

  arcTo(x1: number, y1: number, x2: number, y2: number) {
    this.point(x1, y1);
    this.point(x2, y2);
  }

  // Control points bound each curve, giving a conservative check without a renderer.
  quadraticCurveTo(cx: number, cy: number, x: number, y: number) {
    this.point(cx, cy);
    this.point(x, y);
  }

  bezierCurveTo(cx: number, cy: number, dx: number, dy: number, x: number, y: number) {
    this.point(cx, cy);
    this.point(dx, dy);
    this.point(x, y);
  }

  ellipse(x: number, y: number, rx: number, ry: number, tilt: number) {
    const [a, b, c, d, e, f] = this.state.transform;
    const cos = Math.cos(tilt);
    const sin = Math.sin(tilt);
    const wx = Math.hypot(rx * (a * cos + c * sin), ry * (c * cos - a * sin));
    const wy = Math.hypot(rx * (b * cos + d * sin), ry * (d * cos - b * sin));
    const cx = a * x + c * y + e;
    const cy = b * x + d * y + f;
    this.bound(cx - wx, cy - wy);
    this.bound(cx + wx, cy + wy);
  }

  arc(x: number, y: number, r: number) { this.ellipse(x, y, r, r, 0); }

  createLinearGradient(): Pick<CanvasGradient, "addColorStop"> {
    return { addColorStop() {} };
  }

  createRadialGradient(): Pick<CanvasGradient, "addColorStop"> {
    return { addColorStop() {} };
  }

  checkBounds(radius: number) {
    const bleed = this.size * 0.06;
    assert.ok(this.left - radius >= 13 - bleed && this.right + radius <= 13 + this.size + bleed,
      `x bounds ${this.left - radius} to ${this.right + radius}`);
    assert.ok(this.top - radius >= -7 - bleed && this.bottom + radius <= -7 + this.size + bleed,
      `y bounds ${this.top - radius} to ${this.bottom + radius}`);
    this.painted++;
  }

  fill() { this.checkBounds(0); }

  stroke() {
    const [a, b, c, d] = this.state.transform;
    this.checkBounds(Math.max(Math.hypot(a, c), Math.hypot(b, d)) * this.state.lineWidth / 2);
  }

  fillText(value: string, x: number, y: number) {
    const px = Number(this.state.font.match(/(\d+)px/)?.[1]);
    const halfWidth = value.length * px * 0.34;
    this.beginPath();
    this.point(x - halfWidth, y - px / 2);
    this.point(x + halfWidth, y + px / 2);
    this.fill();
  }

  constructor(size: number) { this.size = size; }

  readonly size: number;
}

test("every registered icon belongs to exactly one group in gallery order", () => {
  const grouped = Object.values(ICON_GROUPS).flat();
  assert.equal(new Set(ICON_IDS).size, ICON_IDS.length);
  assert.deepEqual(grouped, ICON_IDS);
  assert.ok(ICON_IDS.every(isIconId));
  assert.ok(!isIconId("constructor"));
  assert.ok(!isIconId("missing-icon"));
});

for (const id of ICON_IDS) {
  test(`${id} paints within its square and preserves the canvas drawing state`, () => {
    for (const size of [28, 64]) {
      const g = new RecordingContext(size);
      const before = { ...g.state };
      drawIcon(g as unknown as CanvasRenderingContext2D, id, size);
      assert.ok(g.painted > 0, "icon did not paint");
      assert.equal(g.stack.length, 0, "unbalanced save and restore");
      assert.deepEqual(g.state, before);
    }
  });
}

test("drawIcon restores its state when the context cannot draw", () => {
  for (const id of ["slot-food", "entry-shadow"] as const) {
    const g = new RecordingContext(64);
    const before = { ...g.state };
    g.fill = () => { throw new Error("canvas unavailable"); };
    assert.throws(() => drawIcon(g as unknown as CanvasRenderingContext2D, id, 64), /canvas unavailable/);
    assert.equal(g.stack.length, 0);
    assert.deepEqual(g.state, before);
  }
});
