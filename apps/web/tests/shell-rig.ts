import { Kit, UiLayer } from "@fly/ui";
import type { KitPoint } from "@fly/ui";
import { TV_FRAME } from "../src/display.ts";
import type { Frame } from "../src/display.ts";
import { blankCanvas } from "./canvas.ts";

export function kitRig(frame: Frame = TV_FRAME) {
  const make = (width: number, height: number) => ({ width, height, getContext: blankCanvas });
  const layer = new UiLayer(make);
  const kit = new Kit(layer, make);
  const { width, height } = frame.design;
  layer.resize(width, height, width, height);
  const step = (update: (dt: number) => unknown, count = 60) => {
    for (let i = 0; i < count; i++) {
      update(1 / 60);
      layer.update(1 / 60);
    }
  };
  function tap(owner: string, x: number, y: number, point: (p: KitPoint & { type: "down" | "up" }) => unknown) {
    const hit = layer.hitAt(x, y, 0, owner)?.screen ?? null;
    const p = { x, y, hit, dx: 0, dy: 0 };
    point({ ...p, type: "down", tap: false });
    point({ ...p, type: "up", tap: true });
    return hit;
  }
  return { kit, layer, step, tap };
}

