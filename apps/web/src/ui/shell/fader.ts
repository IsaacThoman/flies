// The thumb can preview an end stop while the lens stays on the fly.
// One name at a time, and the scale in the plane under the lens.
import { Glass, KIT_HIT, Scrim, Spring, Target, Widget, instrumentFont, instrumentTheme, uiPreferences } from "@fly/ui";
import type { AtlasImage, Quad, Sprite, Surface } from "@fly/ui";
import { FADER_END, SCALE_HEIGHT, SCALE_WIDTH, depthLayout } from "../../depth.ts";
import type { Frame } from "../../display.ts";
import { BRAIN, EYES, STOPS } from "../../instrument.ts";
import { rgb, tint } from "../../why/ink.ts";

const GIVE = 4;
const CATCH = 5;
const NAME_WIDTH = 116;
const CUE_WIDTH = 16;
const CUE_RADIUS = 22;
const NAME_HEIGHT = 36;
const STEPS = [
  { mm: 10, label: "10 mm", spoken: "10 millimetres" },
  { mm: 5, label: "5 mm", spoken: "5 millimetres" },
  { mm: 1, label: "1 mm", spoken: "1 millimetre" },
  { mm: 0.5, label: "500 µm", spoken: "500 micrometres" },
  { mm: 0.1, label: "100 µm", spoken: "100 micrometres" },
  { mm: 0.05, label: "50 µm", spoken: "50 micrometres" },
  { mm: 0.02, label: "20 µm", spoken: "20 micrometres" },
  { mm: 0.01, label: "10 µm", spoken: "10 micrometres" },
  { mm: 0.005, label: "5 µm", spoken: "5 micrometres" },
  { mm: 0.002, label: "2 µm", spoken: "2 micrometres" },
] as const;

function onRail(value: number) {
  return Math.max(0, Math.min(EYES, value));
}

// Two sets of small prints keep even the first step across a scale boundary
// or into dusk free of atlas work. The name extends the edge of the housing
// so it reads the same against a white window and a dark wall.
function finish(surface: Surface, night: boolean) {
  const theme = instrumentTheme(night);
  const layer = surface.kit.layer;
  const print = (label: string, size: number, scale = false) => layer.icon(
    "fader:" + (night ? "night:" : "day:") + size + label, scale ? SCALE_WIDTH : NAME_WIDTH, scale ? 24 : NAME_HEIGHT,
    (g, w, h) => {
      const px = size === 22 && Math.min(layer.width, layer.height) < 400 ? 18 : size;
      g.font = instrumentFont(px, size === 22 ? 600 : 500, scale);
      g.textAlign = "right";
      g.textBaseline = "middle";
      const x = w - (scale ? 2 : 11);
      if (scale) {
        g.lineJoin = "round";
        // Leave a full pixel of contrast outside the stem even over dark scenery at dusk.
        g.lineWidth = 2.75;
        g.strokeStyle = theme.cap;
        g.strokeText(label, x, h / 2);
      } else {
        const cue = size === 16;
        const left = x - Math.ceil(g.measureText(label).width) - 8 - (cue ? CUE_WIDTH : 0);
        const top = Math.floor((h - px * uiPreferences.textScale - 6) / 2);
        g.beginPath();
        g.moveTo(w, top);
        g.lineTo(left + 6, top);
        g.quadraticCurveTo(left, top, left, top + 6);
        g.lineTo(left, h - top - 6);
        g.quadraticCurveTo(left, h - top, left + 6, h - top);
        g.lineTo(w, h - top);
        g.fillStyle = theme.housing;
        g.fill();
        if (cue) {
          const cx = left + 12, cy = h / 2;
          g.strokeStyle = theme.ink;
          g.lineWidth = 1.8;
          g.lineJoin = g.lineCap = "round";
          g.beginPath();
          g.moveTo(cx, cy + 5);
          g.lineTo(cx, cy - 5);
          g.moveTo(cx - 4, cy - 1);
          g.lineTo(cx, cy - 5);
          g.lineTo(cx + 4, cy - 1);
          g.stroke();
        }
      }
      g.fillStyle = theme.ink;
      g.fillText(label, x, h / 2);
    },
  );
  return {
    ink: rgb(theme.ink), cap: rgb(theme.cap), soft: rgb(theme.soft), housing: rgb(theme.housing),
    invitation: print(STOPS[3], 16),
    names: STOPS.map((name) => print(name, 22)),
    units: STEPS.map((step) => print(step.label, 14, true)),
  };
}

type Finish = ReturnType<typeof finish>;

function eye(g: CanvasRenderingContext2D) {
  g.strokeStyle = g.fillStyle = "#fff";
  g.lineWidth = 1.6;
  g.lineJoin = "round";
  g.beginPath();
  g.moveTo(1.5, 7);
  g.bezierCurveTo(6.5, 0.5, 13.5, 0.5, 18.5, 7);
  g.bezierCurveTo(13.5, 13.5, 6.5, 13.5, 1.5, 7);
  g.closePath();
  g.stroke();
  g.beginPath();
  g.arc(10, 7, 2.6, 0, Math.PI * 2);
  g.fill();
}

function shelf(g: CanvasRenderingContext2D) {
  g.strokeStyle = g.fillStyle = "#fff";
  g.lineWidth = 1.5;
  g.lineJoin = g.lineCap = "round";
  g.beginPath();
  g.moveTo(5, 1);
  g.lineTo(15, 1);
  g.stroke();
  g.strokeRect(2, 4, 16, 9);
  g.beginPath();
  g.moveTo(4, 12.5);
  g.lineTo(9, 7);
  g.lineTo(12.5, 10.5);
  g.lineTo(14, 9);
  g.lineTo(17, 12.5);
  g.fill();
}

class DepthSlider extends Widget {
  readonly ticks: Quad[] = [];
  readonly targets: Target[] = [];
  readonly housing = new Glass();
  readonly slot = new Scrim(0, 0, 0, 0.32);
  readonly thumb = new Glass();
  readonly grip = new Scrim(0, 0, 0, 1);
  readonly eyeGrip: Sprite;
  stop = 2;
  interval = 44;

  constructor(surface: Surface, choose: (value: number) => void) {
    super(surface, "fader", null, false);
    this.onActivate = choose;
    const layer = this.layer;
    layer.add(this.housing, this.root).solid = true;
    layer.add(this.slot, this.root).radius = 3;
    const eyeMark = layer.icon("fader:eye", 20, 14, eye);
    for (let i = 0; i < STOPS.length; i++) {
      const tick = i === 0 || i === EYES
        ? layer.sprite(i === EYES ? eyeMark : layer.icon("fader:shelf", 20, 14, shelf), this.root)
        : layer.add(new Scrim(0, 0, 0, 0.85), this.root);
      if (tick instanceof Scrim) tick.radius = 1;
      this.ticks.push(tick);
      const target = layer.add(new Target(), this.root);
      target.owner = surface.owner;
      this.targets.push(target.is(KIT_HIT, i, 0, this.id));
    }
    layer.add(this.thumb, this.root).radius = 5;
    layer.add(this.grip, this.thumb).place(8, 7, 12, 2).radius = 1;
    this.eyeGrip = layer.sprite(eyeMark, this.thumb);
    this.eyeGrip.place(6, 2.5, 16, 11);
  }

  override get drawsFocus() { return true; }
  protected override lift() {}
  // A generic activation has no stop index. Widget.select would pick Shelf.
  override select() {}

  protected override describeContents() {
    return { kind: "slider" as const, name: "Depth", min: 0, max: EYES, step: 1, value: this.stop, valueText: STOPS[this.stop] };
  }

  override accessValue(value: number) {
    if (Number.isFinite(value) && value >= 0 && value <= EYES) this.onActivate?.(Math.round(value));
  }

  protected layout(w: number, h: number) {
    this.interval = (h - 2 * FADER_END) / EYES;
    this.housing.place(0, 0, w, h);
    this.slot.place(w / 2 - 3, FADER_END + 10, 6, EYES * this.interval - 20);
    for (let i = 0; i < STOPS.length; i++) {
      const y = this.y(i);
      if (i === 0 || i === EYES) this.ticks[i].place(w / 2 - 10, y - 7, 20, 14);
      else this.ticks[i].place(w / 2 - 8, y - 1, 16, 2);
      this.targets[i].place(-4, y - this.interval / 2, w + 8, this.interval);
    }
    this.thumb.place(w / 2 - 14, this.y(this.stop) - 8, 28, 16);
  }

  y(depth: number) {
    return FADER_END + (EYES - depth) * this.interval;
  }

  style(f: Finish, night: boolean) {
    tint(this.housing, f.housing);
    tint(this.slot, f.soft);
    tint(this.thumb, f.ink);
    this.thumb.jelly = !night;
    tint(this.grip, f.cap);
    tint(this.eyeGrip, f.cap);
    for (let i = 0; i < this.ticks.length; i++) tint(this.ticks[i], f.soft);
  }
}

class Scale extends Widget {
  readonly #label: Sprite;
  readonly #border = new Scrim(0, 0, 0, 1);
  readonly #bar = new Scrim(0, 0, 0, 1);
  #step = 0;

  constructor(surface: Surface, parent: Quad, image: AtlasImage) {
    super(surface, "scale", parent, false);
    this.#label = this.layer.sprite(image, this.root);
    this.layer.add(this.#border, this.root);
    this.layer.add(this.#bar, this.root);
    this.root.visible = false;
  }

  get label() { return this.root.visible ? STEPS[this.#step].label : ""; }
  get length() { return this.root.visible ? this.#bar.w : 0; }

  reading(i: number) {
    return i < 0 ? null : { id: this.id, ...this.describeContents(i) };
  }

  protected override describeContents(i = this.#step) {
    return { kind: "text" as const, name: "Scale", value: STEPS[i].spoken };
  }

  protected layout() {}

  style(f: Finish) {
    tint(this.#border, f.cap);
    tint(this.#bar, f.ink);
    this.#label.image = f.units[this.#step];
  }

  sync(units: number, f: Finish, i: number) {
    this.root.visible = i >= 0;
    if (!this.root.visible) return;
    if (i !== this.#step) {
      this.#step = i;
      this.#label.image = f.units[i];
    }
    // A single stretched quad: rounding two endpoints separately would make
    // a short bar visibly wrong, particularly on the whole-place shot.
    const w = STEPS[i].mm * units;
    const left = SCALE_WIDTH - w - 2;
    this.#border.place(left - 1, 23, w + 2, 4);
    this.#bar.place(left, 24, w, 2);
  }
}

export class Fader {
  /** A drag is already moving the lens. Taps and catches ask for an ease. */
  onDepth: ((depth: number, immediate: boolean) => void) | null = null;
  readonly #slider: DepthSlider;
  readonly #scale: Scale;
  readonly #name: Sprite;
  readonly #day: Finish;
  readonly #night: Finish;
  readonly #press = new Spring(0, 0.18, 0.7);
  readonly #give = new Spring(0, 0.22, 0.8);
  readonly #pulse = new Spring(0, 0.22, 0.8);
  #pulsing = 2;
  #style: Finish | null = null;
  #depth = 2;
  #dragging = false;
  #moved = false;
  #start = 0;
  #offset = 0;
  #preview = 2;
  #parkedOnEye = false;
  #inviteTime = 6;
  #nameTime = 0;
  #nameTop = 0;
  #nameBottom = 0;
  #inviteWidth = 0;
  #inviting = false;
  #textScale = uiPreferences.textScale;
  #compact = false;

  constructor(surface: Surface) {
    this.#slider = new DepthSlider(surface, (value) => this.onDepth?.(value, false));
    this.#day = finish(surface, false);
    this.#night = finish(surface, true);
    this.#scale = new Scale(surface, this.root, this.#day.units[0]);
    this.#name = surface.kit.layer.sprite(this.#day.names[3], this.root);
    this.#name.visible = false;
  }

  get root() { return this.#slider.root; }
  get dragging() { return this.#dragging; }
  get scaleBarLabel() { return this.#scale.label; }
  get scaleBarWidthDu() { return this.#scale.length; }
  // The name and scale both clear the map before the first facet moves.
  get leftEdge() { return this.root.x; }
  get topEdge() { return this.root.y; }

  #scaleStep(depth: number, units: number) {
    if (this.#dragging && this.#preview < 0.5) return -1;
    if (!(depth > 0.5 && depth <= BRAIN && units > 0)) return -1;
    let i = 0;
    while (i < STEPS.length - 1 && STEPS[i].mm * units > SCALE_WIDTH - 4) i++;
    return i;
  }

  // Play can fade while the camera is moving. Sample the same projection
  // as the ruler without having to run the hidden panel's animations.
  scaleReading(depth: number, units: number) {
    return this.#scale.reading(this.#scaleStep(depth, units));
  }

  stopY(depth: number) {
    return this.root.y + this.#slider.y(depth);
  }

  layout(frame: Frame, trayTop: number, bench: boolean) {
    this.cancel();
    const { x, y, w, h, below, above, scaleY } = depthLayout(frame, trayTop, bench);
    this.#slider.place(x, y, w, h);
    // Only the name and its invitation reach into the ruler or Trace row.
    const alongside = !above && !below;
    const top = alongside && scaleY < 0 ? scaleY + SCALE_HEIGHT : 0;
    const bottom = alongside && scaleY >= 0 ? scaleY : h;
    this.#nameTop = top + NAME_HEIGHT / 2 + 2;
    this.#nameBottom = Math.min(trayTop - y - CUE_RADIUS, bottom - NAME_HEIGHT / 2) - 2;
    this.#scale.place((alongside ? -6 : w) - SCALE_WIDTH, scaleY, SCALE_WIDTH, SCALE_HEIGHT);
    const compact = Math.min(frame.design.width, frame.design.height) < 400;
    if (this.#textScale !== uiPreferences.textScale || this.#compact !== compact) {
      this.#compact = compact;
      this.#textScale = uiPreferences.textScale;
      for (const f of [this.#day, this.#night]) {
        f.invitation.dirty = true;
        for (const image of f.names) image.dirty = true;
        for (const image of f.units) image.dirty = true;
      }
    }
    const g = this.#slider.kit.g;
    g.font = instrumentFont(16, 500);
    this.#inviteWidth = Math.ceil(g.measureText(STOPS[3]).width) + 16 + CUE_WIDTH;
  }

  hit(x: number, y: number) {
    if (!this.#slider.focusable) return false;
    const dx = x - this.root.x;
    if (dx >= -4 && dx <= this.root.w + 4) {
      const half = this.#slider.interval / 2;
      return y >= this.stopY(EYES) - half && y <= this.stopY(0) + half;
    }
    return this.#inviting && dx < -4 && dx >= -this.#inviteWidth &&
      Math.abs(y - (this.root.y + this.#name.y + NAME_HEIGHT / 2)) <= CUE_RADIUS;
  }

  press(x: number, y: number) {
    if (!this.hit(x, y)) return false;
    this.#dragging = true;
    this.#moved = false;
    this.#start = y;
    const offset = y - this.stopY(this.#depth);
    this.#offset = Math.abs(offset) <= 10 ? offset : 0;
    this.#preview = x < this.root.x - 4 ? 3 : onRail((this.stopY(0) - y) / this.#slider.interval);
    this.#press.snap(1);
    return true;
  }

  drag(y: number) {
    if (!this.#dragging || (!this.#moved && Math.abs(y - this.#start) < 2)) return;
    const raw = (this.stopY(0) + this.#offset - y) / this.#slider.interval;
    const depth = onRail(raw);
    this.#give.snap(uiPreferences.reduceMotion ? 0 : GIVE * Math.tanh((depth - raw) * 2));
    if (this.#moved && depth === this.#preview) return;
    this.#moved = true;
    this.#preview = depth;
    // A small slip while already on the eye should leave the maps open.
    if (this.#slider.stop === EYES && this.#depth >= EYES - 0.5 && depth >= EYES - 0.5) return;
    // The thumb previews Shelf and Eyes, but the lens stays on the world
    // until the finger lets go on one of those destinations.
    this.onDepth?.(Math.max(1, Math.min(BRAIN, depth)), true);
  }

  release(y: number) {
    if (!this.#dragging) return;
    this.drag(y);
    const interval = this.#slider.interval;
    const raw = this.#preview;
    const stop = Math.round(raw);
    const target = !this.#moved || raw <= 1 || raw >= BRAIN || Math.abs(raw - stop) * interval <= CATCH ? stop : raw;
    // A released thumb has already travelled to Eyes. Let the camera
    // catch up without sending the thumb down to Focus and back.
    this.#parkedOnEye = this.#moved && target === EYES;
    this.cancel();
    this.onDepth?.(target, false);
  }

  cancel() {
    this.#dragging = this.#moved = false;
    this.#press.to(0);
    this.#give.to(0);
  }

  bump(direction: -1 | 1) {
    if (!uiPreferences.reduceMotion) this.#give.snap(-direction * GIVE).to(0);
  }

  update(dt: number, value: number, units: number, night: boolean, target = value) {
    const f = night ? this.#night : this.#day;
    const slider = this.#slider;
    if (this.#style !== f) {
      slider.style(f, night);
      this.#scale.style(f);
      this.#style = f;
    }
    this.#scale.sync(units, f, this.#scaleStep(value, units));
    this.#parkedOnEye &&= target === EYES && value < EYES;
    const depth = this.#moved ? this.#preview : this.#parkedOnEye ? EYES : value;
    const stop = Math.round(depth);
    slider.stop = Math.round(target);
    this.#inviteTime = depth === 2 && !this.#dragging ? Math.max(0, this.#inviteTime - dt) : 0;
    if (depth !== this.#depth) {
      this.#nameTime = 1.2;
      if (stop > 0 && stop < EYES && Math.abs(depth - stop) < 0.04 && Math.abs(this.#depth - stop) >= 0.04 && !uiPreferences.reduceMotion) {
        slider.ticks[this.#pulsing].scale = 1;
        this.#pulsing = stop;
        this.#pulse.snap(1).to(0);
      }
      this.#depth = depth;
    }
    this.#pulse.step(dt);
    slider.ticks[this.#pulsing].scale = 1 + this.#pulse.value;
    slider.ticks[0].opacity = Math.min(1, depth * 3);
    slider.ticks[EYES].opacity = Math.min(1, (EYES - depth) * 3);
    this.#press.step(dt);
    this.#give.step(dt);
    // The maps claim the label space here, so carry the eye onto the cap.
    slider.grip.visible = depth < EYES - 0.08;
    slider.eyeGrip.visible = !slider.grip.visible;
    slider.thumb.scale = 1 - 0.03 * this.#press.value;
    slider.thumb.shadow = 1 - 0.75 * this.#press.value;
    slider.thumb.y = slider.y(depth) - 8 + this.#give.value + this.#press.value;

    // The first invitation sits on the actual Inside detent and takes a tap.
    // It yields to the selected stop on first use and to the fly after 6 s.
    this.#inviting = this.#inviteTime > 0;
    this.#nameTime = Math.max(0, this.#nameTime - dt);
    const clear = value <= BRAIN || (value < BRAIN + 0.35 && !uiPreferences.reduceMotion);
    this.#name.visible = clear && (this.#inviting || this.#dragging || this.#nameTime > 0);
    if (this.#name.visible) {
      const selected = this.#dragging ? Math.round(this.#preview) : depth > BRAIN ? EYES : stop;
      const label = this.#inviting ? 3 : selected;
      this.#name.image = this.#inviting ? f.invitation : f.names[label];
      const y = Math.max(this.#nameTop, Math.min(this.#nameBottom, slider.y(label)));
      this.#name.place(3 - NAME_WIDTH, y - NAME_HEIGHT / 2, NAME_WIDTH, NAME_HEIGHT);
      this.#name.opacity = this.#inviting ? Math.min(1, this.#inviteTime / 0.3)
        : this.#dragging ? 1 : Math.min(1, this.#nameTime / 0.18);
    }
  }
}
