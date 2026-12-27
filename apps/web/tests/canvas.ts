// A 2D canvas that draws nothing, for drawing the menus and the HUD in Node
// to see where their targets land, and what it was asked to write where.
// Text is measured as about half its size a letter, as the rounded font
// measures.

export type Written = { text: string; x: number; y: number; size: number; width: number; align: string };
const WRITTEN = Symbol("written");

export function blankCanvas(): CanvasRenderingContext2D {
  return measuredCanvas((text, size) => text.length * size * 0.55);
}

export function measuredCanvas(measure: (text: string, size: number, weight: number) => number): CanvasRenderingContext2D {
  let size = 16;
  let weight = 700;
  let x0 = 0, y0 = 0, sx = 1, sy = 1;
  const stack: { x: number; y: number; sx: number; sy: number; align: unknown; size: number; weight: number }[] = [];
  const gradient = { addColorStop() {} };
  const written: Written[] = [];
  const state: Record<string | symbol, unknown> = { [WRITTEN]: written, textAlign: "left" };
  return new Proxy(state, {
    get(target, key) {
      if (key === "measureText") return (text: string) => ({ width: measure(text, size, weight) });
      if (key === "fillText") return (text: string, x: number, y: number) => written.push({
        text, x: x0 + x * sx, y: y0 + y * sy, size: size * sy,
        width: measure(text, size, weight) * sx, align: String(target.textAlign),
      });
      if (key === "save") return () => stack.push({ x: x0, y: y0, sx, sy, align: target.textAlign, size, weight });
      if (key === "restore") return () => {
        const prev = stack.pop();
        if (!prev) return;
        ({ x: x0, y: y0, sx, sy, size, weight } = prev);
        target.textAlign = prev.align;
      };
      if (key === "translate") return (x: number, y: number) => { x0 += x * sx; y0 += y * sy; };
      if (key === "scale") return (x: number, y: number) => { sx *= x; sy *= y; };
      if (key === "createLinearGradient" || key === "createRadialGradient") return () => gradient;
      if (key in target) return target[key];
      return () => {};
    },
    set(target, key, value) {
      if (key === "font") {
        size = Number(/(\d+(?:\.\d+)?)px/.exec(String(value))?.[1] ?? size);
        weight = Number(/^([1-9]00) /.exec(String(value))?.[1] ?? 400);
      }
      target[key] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

/** What was written on a blank canvas, in order. */
export const writtenOn = (g: CanvasRenderingContext2D) => (g as unknown as Record<symbol, Written[]>)[WRITTEN];
