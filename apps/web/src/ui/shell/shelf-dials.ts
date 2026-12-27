import { Group, Scrim, uiPreferences } from "@fly/ui";
import type { Card, Direction, Hit, KitPoint, Quad, WidgetSemantics } from "@fly/ui";
import type { SmellMemoryReading } from "../../smell-memory.ts";
import { PlateKey, lettering, tint, wrapLines } from "./plate.ts";
import type { PlateScreen } from "./plate.ts";

const TURN = Math.PI * 2;
const NOW = -1;
const hours = (hour: number) => hour === NOW ? "Now" : String(hour).padStart(2, "0") + ":00";

/** Midnight at the top. The hub is a separate, oversized detent for the device clock. */
export class LightWheel extends PlateKey {
  readonly #pointer = new Scrim(0, 0, 0, 1);
  readonly #window = new Group();
  readonly #times: Card;
  readonly #set: (hours: number | null) => void;
  #hour = NOW;

  constructor(screen: PlateScreen, parent: Quad, set: (hours: number | null) => void) {
    super(screen, "light", "Light", parent);
    this.#set = set;
    this.layer.add(this.#pointer, this.root);
    this.layer.add(this.#window, this.root).clipChildren = true;
    // A 5 × 5 strip of stops slides behind the aperture. A drag never sends
    // fresh type to the GPU, even if it passes a tick on every frame.
    this.#times = this.card("hours", 1, 1, (g, w, h) => {
      for (let i = 0; i < 25; i++) {
        lettering(g, hours(i - 1), ((i % 5) + 0.5) * w / 5, (Math.floor(i / 5) + 0.5) * h / 5, w / 5 - 2,
          screen.theme.ink, i ? 16 : 19, 600, "center", i > 0);
      }
    }, this.#window);
    this.#times.hittable = false;
    this.onActivate = () => this.accessValue(NOW);
  }

  protected override describeContents() {
    return {
      kind: "slider" as const, min: NOW, max: 23, step: 1, value: this.#hour, valueText: hours(this.#hour),
      description: "Turn to set the light. Press the centre to return to Now.",
    };
  }

  override accessValue(value: number) {
    if (!Number.isInteger(value) || value < NOW || value > 23 || value === this.#hour) return;
    const next = value === NOW ? null : value;
    this.read(next);
    this.#set(next);
  }

  read(value: number | null) {
    this.#hour = value === null ? NOW : Math.round(value) % 24;
    const index = this.#hour + 1;
    this.#times.x = -(index % 5) * this.#window.w;
    this.#times.y = -Math.floor(index / 5) * this.#window.h;
    const spin = this.#pointer.motion().rotation;
    const angle = this.#hour * TURN / 24;
    if (this.#pointer.visible && value !== null) {
      const delta = angle - spin.value;
      spin.tune(0.16, 0.9).to(spin.value + Math.atan2(Math.sin(delta), Math.cos(delta)));
    } else spin.snap(angle);
    this.#pointer.visible = value !== null;
  }

  override arrow(direction: Direction, repeat: boolean) {
    if (direction !== "left" && direction !== "right") return false;
    // Holding the remote stops firmly at Now. A fresh press keeps turning.
    if (!repeat || this.#hour !== NOW) {
      this.accessValue((this.#hour + 1 + (direction === "left" ? 24 : 1)) % 25 - 1);
    }
    return true;
  }

  override wheel(p: KitPoint) {
    if (p.dy) this.arrow(p.dy < 0 ? "left" : "right", false);
    return true;
  }

  #turn(p: KitPoint) {
    const r = this.root.w / 2;
    const x = (p.x - this.root.wx) / this.root.wa - r;
    const y = (p.y - this.root.wy) / this.root.wd - r;
    this.accessValue(Math.hypot(x, y) < r * 0.54 ? NOW : (Math.round(Math.atan2(x, -y) * 24 / TURN) + 24) % 24);
  }

  override pointDrag(_hit: Hit, p: KitPoint) { this.#turn(p); }
  override pointUp(hit: Hit, p: KitPoint, use: boolean) {
    super.pointUp(hit, p, false);
    if (use) this.#turn(p);
  }

  protected override layout(w: number, h: number) {
    const r = w / 2;
    this.ringRadius = r;
    super.layout(w, h);
    this.#pointer.place(r - 2, 1, 4, 13).radius = 2;
    this.#pointer.originY = (r - 1) / 13;
    tint(this.#pointer, this.screen.theme.between);
    const width = w - 30;
    const height = Math.ceil(24 * uiPreferences.textScale);
    this.#window.place(15, r + 10 - height / 2, width, height);
    this.resize(this.#times, width * 5, height * 5);
    this.read(this.#hour === NOW ? null : this.#hour);
  }

  protected override paint(g: CanvasRenderingContext2D, w: number) {
    const { theme } = this.screen;
    const r = w / 2;
    g.fillStyle = theme.cap;
    g.beginPath();
    g.arc(r, r, r, 0, TURN);
    g.fill();
    for (let i = 0; i < 24; i++) {
      const x = Math.sin(i * TURN / 24), y = -Math.cos(i * TURN / 24);
      const length = i % 6 ? 4 : 8;
      g.beginPath();
      g.moveTo(r + x * (r - 4), r + y * (r - 4));
      g.lineTo(r + x * (r - 4 - length), r + y * (r - 4 - length));
      g.strokeStyle = i % 6 ? theme.soft : theme.ink;
      g.lineWidth = i % 6 ? 1 : 2;
      g.stroke();
    }
    lettering(g, "Light", r, r - 11, w - 30, theme.soft, 14);
  }
}

export function meter(id: string, name: string, value: number | null): WidgetSemantics {
  if (value === null) return { id, kind: "text", name, value: "Unavailable" };
  return { id, kind: "meter", name, min: 0, max: 100, value, valueText: `${value} percent, modelled` };
}

/** Reserve whole lines before sizing the arcs. Sleep pressure may wrap. */
export function needsLayout(w: number) {
  const small = w < 216 * uiPreferences.textScale;
  const step = (small ? 17 : 19) * uiPreferences.textScale;
  return { small, step, text: (small ? 4 : 3) * step };
}

/** A short, wide strip can show the numbers under the settings without shrinking the dials. */
export const READING_STRIP = 36;
export function stripSpan(w: number, i: number) {
  const split = 84 + (w - 84) * 0.4;
  return i === 0 ? { x: 84, w: split - 84 } : { x: split, w: w - split };
}

export function paintNeeds(
  screen: PlateScreen, g: CanvasRenderingContext2D, w: number, h: number, hunger: number, pressure: number | null,
) {
  const { theme } = screen;
  const { small, step, text } = needsLayout(w);
  const percent = (value: number | null) => value === null ? "—" : value + "%";
  if (h === READING_STRIP) {
    lettering(g, "Modelled", 42, h / 2, 80, theme.soft, 14, 600);
    for (const [i, name] of ["Hunger", "Sleep pressure"].entries()) {
      const col = stripSpan(w, i);
      const x = col.x + col.w / 2;
      lettering(g, percent(i ? pressure : hunger), x, 10, col.w, theme.ink, 14, 500, "center", true);
      lettering(g, name, x, h - 7, col.w - 4, theme.soft, 14);
    }
    return;
  }
  const radius = Math.min(w * 0.21, h - text - 8, 48);
  // Below this radius the needle and tick marks start touching. Keep the reading.
  const r = radius >= 18 ? radius : 0;
  const y = (h - text + r) / 2 + step;
  const first = y + 4 + step / 2;
  lettering(g, "Modelled", w / 2, y - r - 4 - step / 2, w, theme.soft, small ? 14 : 16, 600);
  const dial = (x: number, name: string, value: number | null) => {
    if (r) {
      g.lineCap = "round";
      g.strokeStyle = theme.soft;
      for (let i = 0; i <= 10; i++) {
        const a = Math.PI * (1 + i / 10);
        const dx = Math.cos(a), dy = Math.sin(a);
        const length = i % 5 ? 2.5 : 5;
        g.beginPath();
        g.moveTo(x + dx * r, y + dy * r);
        g.lineTo(x + dx * (r - length), y + dy * (r - length));
        g.lineWidth = i % 5 ? 1 : 2;
        g.stroke();
      }
      if (value !== null) {
        const angle = Math.PI * (1 + value / 100);
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(angle) * (r - 4), y + Math.sin(angle) * (r - 4));
        g.lineWidth = 2.5;
        g.strokeStyle = theme.ink;
        g.stroke();
        g.beginPath();
        g.arc(x, y, 3, 0, TURN);
        g.fillStyle = theme.ink;
        g.fill();
      }
    }
    lettering(g, percent(value), x, first, w / 2 - 3, theme.ink, small ? 14 : 18, 500, "center", true);
    const words = small ? name.split(" ") : [name];
    words.forEach((word, i) => lettering(g, word, x, first + (i + 1) * step, w / 2 - 3, theme.soft, small ? 14 : 16));
  };
  dial(w / 4, "Hunger", hunger);
  dial(w * 0.75, "Sleep pressure", pressure);
}

export const CAVEAT = "Changed connections. They don't change what this model does.";
const MEMORY = "Smells it has learned";
const strength = (row: SmellMemoryReading) => (row.sweet ?? 0) + (row.fright ?? 0);

/** The probe groups share synapses. Never infer an encounter from a changed weight. */
export function learnedSmells(rows: readonly SmellMemoryReading[] | null, met?: readonly string[]) {
  return (rows ?? []).filter((row) => (!met || met.includes(row.smell)) && strength(row) > 0)
    .sort((a, b) => strength(b) - strength(a)).slice(0, 3);
}

export function smellItems(rows: readonly SmellMemoryReading[]): WidgetSemantics[] {
  if (!rows.length) return [];
  const loss = (level: number | null) => level === null ? "unavailable" :
    level > 0 && level < 0.01 ? "less than 1 percent" : Math.round(level * 100) + " percent";
  const items: WidgetSemantics[] = [{ id: "smells", kind: "text", name: MEMORY, description: CAVEAT }];
  for (const { smell, sweet, fright } of rows) items.push({
    id: "smell:" + smell, kind: "text", name: smell,
    value: `Met with food, ${loss(sweet)}. Met with a fright, ${loss(fright)}.`,
  });
  return items;
}

export function memoryHeight(g: CanvasRenderingContext2D, w: number, rows: number) {
  const lines = wrapLines(g, CAVEAT, w, 14).length;
  return Math.ceil((2 + rows + lines) * 18 * uiPreferences.textScale) + 10;
}

export function paintSmells(screen: PlateScreen, g: CanvasRenderingContext2D, w: number, rows: readonly SmellMemoryReading[]) {
  const { theme } = screen;
  const line = 18 * uiPreferences.textScale;
  const label = Math.min(w * 0.34, 74 * uiPreferences.textScale);
  const lane = (w - label) / 2;
  const full = lane >= 97 * uiPreferences.textScale;
  lettering(g, MEMORY, 0, line / 2, w, theme.ink, 16, 600, "left");
  lettering(g, full ? "Met with food" : "Food", label + lane / 2, line * 1.5 + 2, lane - 4, theme.soft, 14);
  lettering(g, full ? "Met with a fright" : "Fright", label + lane * 1.5, line * 1.5 + 2, lane - 4, theme.soft, 14);
  const bar = (x: number, y: number, amount: number | null) => {
    if (amount === null) {
      lettering(g, "—", x + lane / 2, y, lane, theme.soft, 14);
      return;
    }
    g.fillStyle = theme.ink;
    g.globalAlpha = 0.15;
    g.fillRect(x + 6, y - 3, lane - 12, 6);
    g.globalAlpha = 1;
    if (amount > 0) {
      // Even a single changed synapse needs a visible mark at the origin.
      g.fillStyle = theme.between;
      g.fillRect(x + 6, y - 3, Math.max(1, (lane - 12) * amount), 6);
    }
  };
  rows.forEach(({ smell, sweet, fright }, i) => {
    const y = (2.5 + i) * line + 2;
    lettering(g, smell[0].toUpperCase() + smell.slice(1), 0, y, label, theme.ink, 14, 500, "left");
    bar(label, y, sweet);
    bar(label + lane, y, fright);
  });
  wrapLines(g, CAVEAT, w, 14).forEach((text, i) =>
    lettering(g, text, 0, (2.5 + rows.length + i) * line + 8, w, theme.soft, 14, 500, "left"));
}
