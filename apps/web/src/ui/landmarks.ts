import { Vector3 } from "three";
import type { Camera } from "three";
import type { FlyModelWithRig } from "@fly/fly";
import { Scrim, instrumentFont, instrumentTheme } from "@fly/ui";
import type { AtlasImage, Surface } from "@fly/ui";
import type { Frame } from "../display.ts";
import { StructureBounds } from "../nerves/bounds.ts";
import { benchLayout, benchMode } from "../nerves/panel.ts";
import { STRUCTURES } from "../nerves/structures.ts";

const ink = instrumentTheme(true).ink;

// Give one way into each of three overlapping depths. The words stay
// still under a finger while the ends of the lines follow the living fly.
function landmark(surface: Surface, pin: AtlasImage, stem: string, width: number) {
  const { layer } = surface.kit;
  const parts = ["left", "right"].map(side => STRUCTURES.findIndex(s => s.id === stem + "-" + side));
  const name = STRUCTURES[parts[0]].name;
  const line = layer.add(new Scrim(0.84, 0.88, 0.9, 0.72), surface.content);
  line.originX = 0;
  const dot = layer.sprite(pin, surface.content);
  const label = layer.sprite(layer.icon("focus:" + stem, width, 44, (g, w, h) => {
    // A moving axon sometimes passes directly behind a word.
    g.font = instrumentFont(15, 500);
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineJoin = "round";
    g.lineWidth = 3;
    g.strokeStyle = "#10151b";
    g.strokeText(name, w / 2, h / 2, w - 6);
    g.fillStyle = ink;
    g.fillText(name, w / 2, h / 2, w - 6);
  }), surface.content);
  dot.visible = label.visible = line.visible = false;
  const centres = [new Vector3(), new Vector3()];
  return { stem, label, line, dot, parts, centres, side: 0, bounds: [] as StructureBounds[] };
}

export class Landmarks {
  readonly items: ReturnType<typeof landmark>[];
  #bench: ReturnType<typeof benchLayout> | null = null;
  #top = 0;
  #bottom = 0;
  #right = 0;
  #left = 0;
  #width = 0;
  #height = 0;
  #shown = false;

  constructor(surface: Surface) {
    const pin = surface.kit.layer.icon("focus:dot", 10, 10, g => {
      g.beginPath();
      g.arc(5, 5, 3, 0, Math.PI * 2);
      g.lineWidth = 2;
      g.strokeStyle = "#172229";
      g.stroke();
      g.fillStyle = ink;
      g.fill();
    });
    this.items = [landmark(surface, pin, "medulla", 72), landmark(surface, pin, "mushroom-body", 128), landmark(surface, pin, "cord-t2", 112)];
  }

  layout(frame: Frame, trayTop: number, faderLeft: number) {
    const { design, safe } = frame;
    const bench = this.#bench = benchMode(frame) ? benchLayout(frame) : null;
    this.#width = design.width;
    this.#height = design.height;
    this.#top = safe.top;
    this.#bottom = bench ? design.height - safe.bottom : trayTop;
    this.#left = bench ? bench.split : safe.left;
    this.#right = bench ? design.width - safe.right : faderLeft;
    const room = this.#right - this.#left;
    const gap = Math.min(25, room * 0.035);
    const y = bench ? safe.top + 12 : safe.top + 49;
    for (let i = 0; i < this.items.length; i++) {
      const { label } = this.items[i], w = label.image.w;
      label.place(i === 1 ? this.#right - w - gap : this.#left + gap, i === 2 ? this.#bottom - 54 : y, w, 44);
    }
  }

  update(show: boolean, model: FlyModelWithRig, camera: Camera, preview: number) {
    const bench = this.#bench;
    show &&= this.#right - this.#left >= 224 && this.#bottom - this.#top >= 220;
    if (!show && !this.#shown) return;
    this.#shown = show;
    for (let i = 0; i < this.items.length; i++) {
      const item = this.items[i];
      const { bounds, parts, centres, label, line, dot } = item;
      line.visible = dot.visible = label.visible = false;
      if (!show) continue;
      for (let k = 0; k < 2; k++) {
        const b = bounds[k] ??= new StructureBounds(model.nerves, parts[k]);
        const p = centres[k];
        if (bench) {
          b.rest.getCenter(p);
          p.x = bench.x + bench.w / 2 - p.x * bench.scale;
          p.y = bench.y + (0.60 - p.z) * bench.scale;
        } else {
          b.centre(model.rig.joints, p).applyMatrix4(model.object.matrixWorld).project(camera);
          p.x = (1 + p.x) * this.#width / 2;
          p.y = (1 - p.y) * this.#height / 2;
        }
      }
      // Side-on, slightly different projections should never toggle the
      // identity of a label back and forth under a resting pointer.
      if (preview < 0 && Math.abs(centres[0].x - centres[1].x) > 6) {
        const leftmost = centres[0].x < centres[1].x ? 0 : 1;
        item.side = i === 1 ? 1 - leftmost : leftmost;
      }
      const point = centres[item.side], x = point.x, y = point.y;
      if (x < this.#left + 6 || x > this.#right - 6 || y < this.#top + 8 || y > this.#bottom - 10) continue;
      const compact = this.#right - this.#left < 480;
      const start = label.x + label.w * (compact ? 0.5 : i === 1 ? 0 : 1);
      const base = label.y + (compact ? i === 2 ? 9 : 35 : 22);
      if (compact && (i === 2 ? y > base - 24 : y < base + 24)) continue;
      if (!compact && (i === 1 ? x > start - 14 : x < start + 14)) continue;
      if (i === 2 && (y < this.#top + 104 || (!bench && x > this.#width * 0.65))) continue;
      line.visible = dot.visible = label.visible = true;
      dot.place(x - 5, y - 5, 10, 10);
      line.place(start, base - 0.5, Math.hypot(x - start, y - base), 1);
      line.rotation = Math.atan2(y - base, x - start);
      const selected = preview === parts[item.side];
      label.opacity = selected ? 1 : preview >= 0 ? 0.46 : 0.88;
      line.opacity = dot.opacity = selected ? 1 : preview >= 0 ? 0.24 : 0.76;
    }
  }

  hit(x: number, y: number) {
    for (let i = 0; i < this.items.length; i++) {
      const { label, dot, parts, side } = this.items[i];
      if (!label.visible) continue;
      if ((x >= label.x && x < label.x + label.w && y >= label.y && y < label.y + label.h) ||
          Math.hypot(x - dot.x - 5, y - dot.y - 5) < 6) return parts[side];
    }
    return -1;
  }
}
