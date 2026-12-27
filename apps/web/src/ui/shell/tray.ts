// The hand's five keys and the seat for the Trace. Only the faces move.
// The same cut-outs stamp a tool on the keys and on events in the Trace.
import { Group, Scrim, Spring, instrumentFont, instrumentTheme, paintKeycap, uiPreferences } from "@fly/ui";
import type { AtlasImage, Kit, Rgb, Sprite, Surface } from "@fly/ui";
import { SCALE_WIDTH, depthLayout } from "../../depth.ts";
import { TV_FRAME } from "../../display.ts";
import type { Frame } from "../../display.ts";
import { BENCH_SPLIT } from "../../nerves/panel.ts";
import { TRAY_TOOLS } from "../../tools/hands.ts";
import { rgb, tint } from "../../why/ink.ts";
import { safeRect } from "../layout.ts";
import type { Rect } from "../layout.ts";

type Context = CanvasRenderingContext2D;
const GLYPH = 28;
const COUNT = TRAY_TOOLS.length;
const INSET = 8;
const TRACE_HEIGHT = 34;
const TRACE_GAP = 7;
const KEY_TOP = TRACE_HEIGHT + 2 * TRACE_GAP;
const NAME_TIME = 1.2;
const NAME_WIDTH = 112;
const glyphs = new WeakMap<Kit, AtlasImage[]>();

/** One white mask per tool on this kit's atlas. */
export function trayGlyph(kit: Kit, index: number): AtlasImage {
  let images = glyphs.get(kit);
  if (!images) {
    images = [];
    glyphs.set(kit, images);
  }
  const id = TRAY_TOOLS[index].id;
  return images[index] ??= kit.layer.icon("tray:glyph:" + id, GLYPH, GLYPH, (g) => {
    g.fillStyle = g.strokeStyle = "#fff";
    g.lineJoin = g.lineCap = "round";
    switch (id) {
      case "sugar": cube(g); break;
      case "bitter": bitter(g); break;
      case "feather": feather(g); break;
      case "air": air(g); break;
      case "ball": ball(g); break;
    }
  });
}

function cube(g: Context, seam = 1.9) {
  g.beginPath();
  g.moveTo(2, 8.6);
  g.quadraticCurveTo(2, 7.2, 3.4, 6.5);
  g.lineTo(13.9, 1.7);
  g.quadraticCurveTo(15.3, 1, 16.6, 1.7);
  g.lineTo(24.7, 6.1);
  g.quadraticCurveTo(26, 6.8, 26, 8.3);
  g.lineTo(26, 19);
  g.quadraticCurveTo(26, 20.6, 24.5, 21.3);
  g.lineTo(14, 26.3);
  g.quadraticCurveTo(12.7, 27, 11.4, 26.3);
  g.lineTo(3.3, 21.6);
  g.quadraticCurveTo(2, 20.9, 2, 19.4);
  g.closePath();
  g.fill();

  g.globalCompositeOperation = "destination-out";
  g.lineWidth = seam;
  g.beginPath();
  g.moveTo(0, 6.8);
  g.lineTo(12.6, 13.5);
  g.lineTo(28, 6.3);
  g.moveTo(12.6, 13.5);
  g.lineTo(12.6, 28);
  g.stroke();
}

// Let the drop clear all three faces of the smaller cube, even at Trace size.
function bitter(g: Context) {
  g.save();
  g.translate(-0.6, 8.8);
  g.scale(0.68, 0.68);
  cube(g, 2.5);
  g.restore();
  g.beginPath();
  g.moveTo(21.4, 1.4);
  g.quadraticCurveTo(22, 0.3, 22.6, 1.4);
  g.bezierCurveTo(24.2, 3.8, 27, 5.2, 27, 8);
  g.arc(22, 8, 5, 0, Math.PI);
  g.bezierCurveTo(17, 5.2, 19.8, 3.8, 21.4, 1.4);
  g.closePath();
  g.fill();
}

function feather(g: Context) {
  g.beginPath();
  g.moveTo(5, 21.2);
  g.quadraticCurveTo(4.1, 16.5, 7, 12.1);
  g.lineTo(8.1, 15);
  g.lineTo(8.9, 9.7);
  g.bezierCurveTo(13.4, 4.3, 20.6, 1.8, 25.5, 1.4);
  g.quadraticCurveTo(27, 1.3, 26.7, 2.8);
  g.quadraticCurveTo(26, 8.9, 22.9, 13.4);
  g.lineTo(18.1, 14.7);
  g.lineTo(21.1, 15.4);
  g.quadraticCurveTo(19.6, 17.6, 17, 19.1);
  g.lineTo(12.4, 19.3);
  g.lineTo(14.5, 20.7);
  g.quadraticCurveTo(10.2, 23.2, 5, 21.2);
  g.fill();

  g.globalCompositeOperation = "destination-out";
  g.beginPath();
  g.moveTo(4.4, 21.8);
  g.quadraticCurveTo(11, 13, 21.6, 6);
  g.quadraticCurveTo(13.5, 13.5, 6.7, 23.2);
  g.fill();
  g.globalCompositeOperation = "source-over";
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(2, 26);
  g.quadraticCurveTo(3.7, 23.1, 6.4, 19.9);
  g.stroke();
}

function air(g: Context) {
  g.lineWidth = 2.9;
  g.beginPath();
  g.moveTo(4, 9);
  g.lineTo(12, 9);
  g.bezierCurveTo(17.5, 9, 17, 2, 12.8, 2);
  g.quadraticCurveTo(10.5, 2, 9.8, 4);
  g.moveTo(1.7, 14);
  g.lineTo(21.8, 14);
  g.bezierCurveTo(28.1, 14, 27.6, 6, 23, 6);
  g.quadraticCurveTo(20.7, 6, 20, 8.1);
  g.moveTo(6, 19);
  g.lineTo(16.5, 19);
  g.bezierCurveTo(22, 19, 21.5, 26, 17.3, 26);
  g.quadraticCurveTo(15, 26, 14.3, 24);
  g.stroke();
}

function ball(g: Context) {
  g.beginPath();
  g.arc(14, 14, 12.5, 0, Math.PI * 2);
  g.fill();
  // The near pole sits off centre, so the seams wrap around the ball.
  g.globalCompositeOperation = "destination-out";
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(10, 9);
  g.quadraticCurveTo(12, 3, 17, 0);
  g.moveTo(10, 9);
  g.quadraticCurveTo(21, 9, 28, 18.5);
  g.moveTo(10, 9);
  g.quadraticCurveTo(5.8, 17, 9.6, 28);
  g.moveTo(10, 9);
  g.quadraticCurveTo(4.2, 8.8, 0, 13.8);
  g.stroke();
  g.beginPath();
  g.arc(10, 9, 2.8, 0, Math.PI * 2);
  g.fill();
}

function rounded(g: Context, x: number, y: number, w: number, h: number, radius: number, fill: string | CanvasGradient) {
  g.beginPath();
  g.roundRect(x, y, w, h, radius);
  g.fillStyle = fill;
  g.fill();
}

function keyWidth(w: number, gap: number) {
  return (w - 2 * INSET - (COUNT - 1) * gap) / COUNT;
}

function housing(g: Context, w: number, h: number, night: boolean, gap: number) {
  const theme = instrumentTheme(night);
  rounded(g, 0, 0, w, h, 16, night ? "#17181B" : "#BEB9AF");
  rounded(g, 0, 0, w, h - 1.5, 16, night ? "#43454A" : "#FFFDF7");
  rounded(g, 0, 1, w, h - 2.5, 16, theme.housing);

  // A cut into the casting, darkest just under its upper lip.
  const y = KEY_TOP - 1;
  const well = g.createLinearGradient(0, y, 0, h - 4);
  well.addColorStop(0, night ? "#08090A" : "#908A7E");
  well.addColorStop(0.13, night ? "#131417" : "#BCB6AB");
  well.addColorStop(1, night ? "#1C1D20" : "#D6D0C5");
  const width = keyWidth(w, gap);
  for (let i = 0; i < COUNT; i++) {
    const x = INSET + i * (width + gap) - 1;
    rounded(g, x, y, width + 2, h - y - 3.5, 9, night ? "#3A3C41" : "#F8F5EE");
    rounded(g, x, y, width + 2, h - y - 4.5, 9, well);
  }
}

type Finish = { housing: AtlasImage; up: AtlasImage; down: AtlasImage; ink: Rgb; reverse: Rgb; names: AtlasImage[] };
type Key = { rect: Rect; face: Sprite; glyph: Sprite; shadow: Scrim; seat: Spring; press: Spring };

export class Tray {
  readonly root: Group;
  readonly bounds: Rect = { x: 0, y: 0, w: 0, h: 0 };
  readonly traceRect: Rect = { x: 0, y: 0, w: 0, h: TRACE_HEIGHT };
  readonly #kit: Kit;
  readonly #day: Finish;
  readonly #night: Finish;
  readonly #shadow: Scrim;
  readonly #housing: Sprite;
  readonly #keys: Key[];
  readonly #name: Sprite;
  #gap = 8;
  #coarse = false;
  #selected = -1;
  #nameTime = -1; // The initial key has yet to be named.
  #textScale = uiPreferences.textScale;

  constructor(surface: Surface) {
    const { kit } = surface;
    const { layer } = kit;
    const content = this.root = layer.add(new Group(), surface.content);
    this.#kit = kit;
    this.#day = this.#finish(false);
    this.#night = this.#finish(true);
    this.#shadow = layer.add(new Scrim(0.07, 0.06, 0.04, 0.26), content);
    this.#shadow.radius = 16;
    this.#shadow.feather = 12;
    this.#housing = layer.sprite(this.#day.housing, content);
    this.#keys = TRAY_TOOLS.map((_, i) => {
      const shadow = layer.add(new Scrim(0.055, 0.045, 0.03), content);
      shadow.radius = 8;
      const face = layer.sprite(this.#day.up, content);
      const glyph = layer.sprite(trayGlyph(kit, i), face);
      glyph.silhouette = true;
      return {
        rect: { x: 0, y: 0, w: 0, h: 0 }, face, glyph, shadow,
        seat: new Spring(0, 0.16, 0.85), press: new Spring(0, 0.18, 0.7),
      };
    });
    this.#name = layer.sprite(this.#day.names[0], content);
    this.#name.visible = false;
  }

  // Five keys share two faces. Even dusk can swap them without an upload.
  #finish(night: boolean): Finish {
    const { layer } = this.#kit;
    const theme = instrumentTheme(night);
    const prefix = night ? "tray:night:" : "tray:day:";
    const face = (selected: boolean) => layer.icon(prefix + (selected ? "down" : "up"), 56, 44,
      (g, w, h) => paintKeycap(g, 0, 0, w, h, night, selected));
    return {
      housing: layer.icon(prefix + "housing", 328, 100, (g, w, h) => housing(g, w, h, night, this.#gap)),
      up: face(false),
      down: face(true),
      ink: rgb(theme.ink),
      reverse: rgb(theme.cap),
      names: TRAY_TOOLS.map((key) => layer.icon(prefix + key.id, NAME_WIDTH, 36, (g, w, h) => {
        let size = 22;
        g.font = instrumentFont(size, 600);
        while (size > 14 && g.measureText(key.name).width > w - 4) g.font = instrumentFont(--size, 600);
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.lineJoin = "round";
        g.lineWidth = 2.5;
        g.strokeStyle = theme.cap;
        g.strokeText(key.name, w / 2, h / 2);
        g.fillStyle = theme.ink;
        g.fillText(key.name, w / 2, h / 2);
      })),
    };
  }

  layout(frame: Frame, bench: boolean) {
    const safe = safeRect(frame);
    const right = bench ? Math.min(safe.x + safe.w, frame.design.width * BENCH_SPLIT) : safe.x + safe.w;
    const w = Math.min(328, right - safe.x - 2 * INSET);
    const height = frame.coarse ? 48 : 44;
    const h = KEY_TOP + height + INSET;
    const x = (safe.x + right - w) / 2;
    const y = safe.y + safe.h - h - (frame === TV_FRAME ? 0 : INSET);
    // On a narrow phone spend the gaps first, preserving a 45 pt target.
    const gap = Math.min(frame.coarse && !bench ? 6 : 8, Math.max(3, (w - 2 * INSET - COUNT * 36) / (COUNT - 1)));
    const width = keyWidth(w, gap);
    const size = Math.min(GLYPH, width - 6);
    // In short landscape the fly's legs reach down to the Tray. On a narrow
    // phone the ruler can share this row. Keep the name at the clear end.
    const rail = depthLayout(frame, y, bench);
    const nameRight = rail.x + (rail.below ? rail.w : 0) - SCALE_WIDTH - INSET;
    const centered = x + (w - NAME_WIDTH) / 2;
    const nameX = safe.h < 400 || centered + NAME_WIDTH > nameRight ? x : centered;
    const nameWidth = Math.max(1, Math.min(NAME_WIDTH, nameRight - nameX));
    Object.assign(this.bounds, { x, y, w, h });
    Object.assign(this.traceRect, { x: x + INSET, y: y + TRACE_GAP, w: w - 2 * INSET });
    this.#coarse = frame.coarse;
    const { atlas } = this.#kit.layer;
    for (const finish of [this.#day, this.#night]) {
      atlas.resize(finish.housing, w, h);
      atlas.resize(finish.up, width, height);
      atlas.resize(finish.down, width, height);
      if (gap !== this.#gap) finish.housing.dirty = true;
      for (const name of finish.names) {
        atlas.resize(name, nameWidth, name.h);
        if (uiPreferences.textScale !== this.#textScale) name.dirty = true;
      }
    }
    this.#gap = gap;
    this.#textScale = uiPreferences.textScale;
    this.#shadow.place(x + 1, y + 4, w - 2, h - 4);
    this.#housing.place(x, y, w, h);
    const name = this.#name;
    name.place(nameX, y - name.h - 2, nameWidth, name.h);
    for (let i = 0; i < COUNT; i++) {
      const key = this.#keys[i];
      const left = x + INSET + i * (width + gap);
      const top = y + KEY_TOP;
      Object.assign(key.rect, { x: left, y: top, w: width, h: height });
      key.face.place(left, top, width, height);
      key.glyph.place((width - size) / 2, (height - size) / 2, size, size);
      key.shadow.place(left, top, width, height);
    }
  }

  keyRect(i: number): Rect {
    return this.#keys[i].rect;
  }

  hit(x: number, y: number): number {
    // Keep a target still as its cap sinks. Fingers can share the gap between keys.
    const slop = this.#coarse ? this.#gap / 2 : 0;
    for (let i = 0; i < COUNT; i++) {
      const r = this.#keys[i].rect;
      if (x >= r.x - slop && x < r.x + r.w + slop && y >= r.y - slop && y < r.y + r.h + 3) return i;
    }
    return -1;
  }

  /** An explicit re-selection can start and end between two frames. */
  identifyInitial() {
    if (this.#nameTime < 0) this.#nameTime = NAME_TIME;
  }

  update(dt: number, night: boolean, selected: number, pressed: number) {
    const finish = night ? this.#night : this.#day;
    const first = this.#selected === -1;
    const changed = selected !== this.#selected;
    const restyle = changed || this.#housing.image !== finish.housing;
    this.#housing.image = finish.housing;
    this.#selected = selected;
    if (changed && !first) this.#nameTime = NAME_TIME;
    else if (this.#nameTime > 0) this.#nameTime = Math.max(0, this.#nameTime - dt);
    else if (pressed === selected) this.identifyInitial();
    this.#name.visible = this.#nameTime > 0;
    if (this.#name.visible) {
      this.#name.image = finish.names[selected];
      this.#name.opacity = Math.min(1, this.#nameTime / 0.18);
    }
    for (let i = 0; i < COUNT; i++) {
      const { face, glyph, shadow, seat, press } = this.#keys[i];
      const down = i === selected;
      if (restyle) {
        face.image = down ? finish.down : finish.up;
        tint(glyph, down ? finish.reverse : finish.ink);
        if (first) seat.snap(+down);
        else seat.to(+down);
      }
      if (!restyle && press.target === +(i === pressed) && seat.settled && press.settled) continue;
      if (i === pressed) press.snap(1);
      else press.to(0);
      press.step(dt);
      seat.step(dt);
      face.dy = 1.5 * seat.value + 2 * press.value;
      face.scale = 1 - 0.03 * press.value;
      const lift = (1 - press.value) * (1 - 0.55 * seat.value);
      shadow.feather = 1.5 + 4.5 * lift;
      shadow.opacity = (night ? 0.52 : 0.26) * (0.72 + 0.28 * lift);
      shadow.dy = face.dy + 0.5 + 1.8 * lift;
      shadow.scale = face.scale;
    }
  }
}
