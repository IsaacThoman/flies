import assert from "node:assert/strict";
import test from "node:test";
import { font, instrumentFont, instrumentTheme, measure, paintKeycap, typeface, uiPreferences, write } from "@fly/ui";
import { blankCanvas, writtenOn } from "../../../apps/web/tests/canvas.ts";

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return r * 0.2126 + g * 0.7152 + b * 0.0722;
}

test("the instrument has two cached palettes with readable ink and all three signal colours", () => {
  assert.notEqual(instrumentTheme(false), instrumentTheme(true));
  for (const night of [false, true]) {
    const t = instrumentTheme(night);
    assert.equal(t, instrumentTheme(night));
    assert.ok(Object.isFrozen(t));
    assert.deepEqual([t.input, t.between, t.output], night
      ? ["#77B4FF", "#FFC05C", "#FF7583"] : ["#1A5FC4", "#8F5300", "#C2243B"]);
    for (const fg of [t.ink, t.soft, t.input, t.between, t.output]) {
      for (const bg of [t.housing, t.cap]) {
        const a = luminance(fg) + 0.05, b = luminance(bg) + 0.05;
        assert.ok(Math.max(a / b, b / a) >= 4.5, `${fg} on ${bg}`);
      }
    }
  }
});

test("measuring and drawing use the same available Plex weights and apply the text scale once", (t) => {
  const scale = uiPreferences.textScale;
  t.after(() => { uiPreferences.textScale = scale; });
  uiPreferences.textScale = 1;
  assert.equal(instrumentFont(18), '500 18px "IBM Plex Sans", sans-serif');
  assert.equal(instrumentFont(22, 600), '600 22px "IBM Plex Sans", sans-serif');
  assert.equal(instrumentFont(20, 600, true), '500 20px "IBM Plex Mono", monospace');
  uiPreferences.textScale = 1.2;
  assert.equal(instrumentFont(14, 500, true), '500 16.8px "IBM Plex Mono", monospace');
  assert.equal(font(18, 400), instrumentFont(18));
  assert.equal(typeface(22, 700), instrumentFont(22, 600));
  const g = blankCanvas();
  const width = measure(g, "Feather", 22);
  assert.equal(g.font, instrumentFont(22, 600));
  write(g, "Feather", 0, 0, { size: 22, width });
  const [word] = writtenOn(g);
  assert.equal(word.text, "Feather");
  assert.equal(word.size, 26.4);
  assert.equal(word.width, width);
});

test("a matte cap paints only its top, independently of selection and focus", () => {
  for (const night of [false, true]) for (const selected of [false, true]) for (const focused of [false, true]) {
    const theme = instrumentTheme(night);
    let depth = 0;
    const g = {
      save() { depth++; }, restore() { depth--; },
      beginPath() {}, moveTo() {}, lineTo() {},
    } as unknown as CanvasRenderingContext2D;
    const rects: number[][] = [];
    const strokes: unknown[][] = [];
    const stops: [number, string][] = [];
    let fills = 0;
    g.roundRect = (x, y, w, h, r) => { rects.push([x, y, w, h, Number(r)]); };
    g.stroke = () => { strokes.push([g.lineWidth, g.strokeStyle]); };
    g.fill = () => { fills++; };
    g.createLinearGradient = (...axis) => {
      assert.deepEqual(axis, [10, 20, 10, 64]);
      return { addColorStop: (at, color) => { stops.push([at, color]); } };
    };
    paintKeycap(g, 10, 20, 56, 44, night, selected, focused);
    assert.equal(depth, 0);
    assert.equal(fills, 1);
    assert.deepEqual(rects.pop(), [10, 20, 56, 44, 8]);
    assert.deepEqual(rects, focused ? [[6.5, 16.5, 63, 51, 11.5]] : []);
    assert.equal(strokes.pop()?.[0], 1);
    assert.deepEqual(strokes, focused ? [[3, theme.ink]] : []);
    assert.equal(stops.length, 2);
    assert.deepEqual(stops[0], [0, selected ? theme.ink : theme.cap]);
    assert.equal(stops[1][0], 1);
    assert.ok(luminance(stops[1][1]) < luminance(stops[0][1]));
  }
});
