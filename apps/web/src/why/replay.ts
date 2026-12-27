import * as THREE from "three";
import { createNervesPanelMaterial } from "@fly/fly";
import type { FlyNervesModel, NervesPanelUniforms } from "@fly/fly";
import { Group, Scrim, instrumentFont, instrumentTheme, uiPreferences } from "@fly/ui";
import type { AtlasImage, Card, SemanticCommand, Sprite, UiLayer, WidgetSemantics } from "@fly/ui";
import { TV_FRAME, pixelsPerUnit } from "../display.ts";
import type { Frame } from "../display.ts";
import type { StructureBounds } from "../nerves/bounds.ts";
import { NERVES_VIEW } from "../nerves/panel.ts";
import type { Rect } from "../ui/layout.ts";
import { TraceGroup } from "../ui/trace.ts";
import { chartBox, drawChart, fromOnset } from "./chart.ts";
import { rgb, tint } from "./ink.ts";
import { cardLayout, contains, replaySeek, sampleX } from "./layout.ts";
import { explain, moments, openingEvent } from "./pick.ts";
import type { Moment } from "./pick.ts";
import { readings } from "./readings.ts";
import { CAPACITY, Clip, SAMPLE_HZ } from "./recorder.ts";
import type { Recorder } from "./recorder.ts";
import { glowSeries } from "./series.ts";

export { cardLayout, fromOnset, glowSeries, replaySeek };
export const SLOW = 0.25;
const PRE_ROLL = Math.round(0.3 * SAMPLE_HZ);
const END_HOLD = 1.2;
const FADE_IN = 0.18;
const DIGITS = 4;
const DIGIT_SIZE = 22;

function playbackIcon(ui: UiLayer, pause: boolean) {
  return ui.icon(pause ? "rewind:pause" : "rewind:play", 18, 18, (g) => {
    g.fillStyle = "#fff";
    g.beginPath();
    if (pause) {
      g.roundRect(3, 2, 4, 14, 1);
      g.roundRect(11, 2, 4, 14, 1);
    } else {
      g.moveTo(4, 1);
      g.lineTo(16, 9);
      g.lineTo(4, 17);
      g.closePath();
    }
    g.fill();
  });
}

function digit(ui: UiLayer, i: number) {
  const symbol = i === 10 ? "–" : i === 11 ? "." : String(i);
  return ui.icon("rewind:digit:" + symbol, 16, 30, (g, w, h) => {
    // Type scaling is applied when placing the sprites.
    g.font = instrumentFont(DIGIT_SIZE / uiPreferences.textScale, 500, true);
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = "#fff";
    g.fillText(symbol, w / 2, h / 2);
  });
}

/** Adjacent soft-edged scrims leave the underlying world visible along
 * their join. The layer clips squarely, so extend the ink past the clip. */
class Shade extends Group {
  readonly #fill: Scrim;

  constructor(ui: UiLayer, card: Group) {
    super();
    this.clipChildren = true;
    ui.add(this, card);
    this.#fill = ui.add(new Scrim(0.07, 0.06, 0.05, 0.32), this);
  }

  override place(x: number, y: number, w: number, h: number) {
    this.#fill.place(-2, -2, w + 4, h + 4);
    return super.place(x, y, w, h);
  }
}

/** A clip of the nervous system. Nothing here changes the living fly, the
 * world's clock, the camera or the recorder that keeps running behind it. */
export class ReplayView {
  readonly mesh: THREE.Mesh;
  readonly card: TraceGroup;
  onExit: (() => void) | null = null;
  readonly #ui: UiLayer;
  readonly #uniforms: NervesPanelUniforms;
  readonly #glow: { value: Float32Array };
  readonly #clip = new Clip();
  readonly #series: Float32Array;
  readonly #shade: Shade[];
  readonly #still: Card;
  readonly #cursor: Scrim;
  readonly #thumb: Scrim;
  readonly #play: AtlasImage;
  readonly #pause: AtlasImage;
  readonly #button: Sprite;
  readonly #digits: AtlasImage[];
  readonly #figures: Sprite[];
  #frame = TV_FRAME;
  #structure: StructureBounds | null = null;
  #layout = cardLayout(TV_FRAME);
  #events: Moment[] = [];
  #index = -1;
  #why = explain(this.#clip);
  #readings = readings(this.#clip, this.#why);
  #box = chartBox(this.#layout, this.#readings);
  #night = false;
  #opened = false;
  #playing = false;
  #at = 0;
  #hold = 0;
  #shownSample = -1;

  constructor(nerves: FlyNervesModel, ui: UiLayer) {
    this.#ui = ui;
    this.#play = playbackIcon(ui, false);
    this.#pause = playbackIcon(ui, true);
    this.#digits = Array.from({ length: 12 }, (_, i) => digit(ui, i));
    this.card = ui.add(new TraceGroup(ui));
    this.card.masks.push(this.#play, this.#pause, ...this.#digits);
    this.card.visible = false;
    this.card.opacity = 0;
    this.#glow = { value: new Float32Array(nerves.glow.length) };
    this.#series = new Float32Array(CAPACITY * nerves.glow.length);
    const charcoal = Number.parseInt(instrumentTheme(true).housing.slice(1), 16);
    const matte = new THREE.DataTexture(new Uint8Array([charcoal >> 16, charcoal >> 8, charcoal, 255]), 1, 1);
    matte.needsUpdate = true;
    this.#uniforms = {
      uFrame: { value: new THREE.Vector2() }, uPanel: { value: new THREE.Vector4() },
      uView: { value: new THREE.Vector4() }, uPicture: { value: new THREE.Vector4() },
      uBackdrop: { value: matte }, uPart: { value: -1 }, uAlpha: { value: 0 },
    };
    this.mesh = new THREE.Mesh(nerves.geometry, createNervesPanelMaterial(this.#glow, nerves.rest, this.#uniforms));
    this.mesh.frustumCulled = this.mesh.visible = false;
    this.mesh.renderOrder = -1;

    // The nerve mesh is under the retained layer. Shade around its window
    // so the world dims without tinting the recorded glow or adding a draw.
    this.#shade = Array.from({ length: 4 }, () => new Shade(ui, this.card));
    this.#still = ui.card("rewind:chart", 1, 1, (g) => {
      if (this.#opened) drawChart(g, this.#layout, this.#box, this.#clip, this.#why, this.#readings, this.#night, this.#index, this.eventCount);
    }, this.card);
    this.#still.hittable = false;
    this.#cursor = ui.add(new Scrim(0, 0, 0, 0.8), this.card);
    this.#thumb = ui.add(new Scrim(0, 0, 0, 1), this.card);
    this.#thumb.radius = 6;
    this.#button = ui.sprite(this.#play, this.card);
    this.#button.silhouette = true;
    // At most two readouts for a command (escape plus wing drive).
    this.#figures = Array.from({ length: DIGITS * 2 }, () => {
      const sprite = ui.sprite(this.#digits[0], this.card);
      sprite.silhouette = true;
      return sprite;
    });
    this.layout(TV_FRAME);
  }

  get rect() { return this.#layout.rect; }
  get bounds() { return this.#layout.bounds; }
  get why() { return this.#why; }
  get playing() { return this.#playing; }
  get eventIndex() { return this.#index; }
  get eventCount() { return this.#events.length; }
  get summary() { return this.#readings.summary; }
  get hatched() { return this.#readings.hatched; }
  get #offset() { return this.#why.onset >= 0 ? this.#why.onset : this.#why.from; }
  get #playable() { return this.#why.to > this.#why.from + 1; }
  /** Seconds from the action, or the beginning of an unmarked recording. */
  get at() { return (this.#at - this.#offset) / SAMPLE_HZ; }

  layout(frame: Frame) {
    this.#frame = frame;
    const layout = this.#layout = cardLayout(frame);
    const { bounds: b, picture: p, scale, play } = layout, { width, height } = frame.design;
    this.card.place(b.x, b.y, b.w, b.h);
    this.#button.place(play.x + play.w / 2 - 9, play.y + play.h / 2 - 9, 18, 18);
    // Two extra units under the opaque rim absorb any pixel rounding.
    const bleed = 2;
    const pixels = { width: this.#ui.pixelWidth, height: this.#ui.pixelHeight };
    const { x: sx, y: sy } = pixelsPerUnit(frame, pixels);
    const u = this.#uniforms;
    u.uFrame.value.set(pixels.width, pixels.height);
    u.uPanel.value.set((b.x + p.x - bleed) * sx, (b.y + p.y - bleed) * sy, (p.w + 2 * bleed) * sx, (p.h + 2 * bleed) * sy);
    u.uPart!.value = this.#structure?.part ?? -1;
    if (this.#structure) {
      const { min, max } = this.#structure.rest;
      const zoom = 0.72 * Math.min(p.w / Math.max(0.006, max.x - min.x), p.h / Math.max(0.006, max.z - min.z));
      u.uView.value.set((bleed + (p.w + (min.x + max.x) * zoom) / 2) * sx,
        (bleed + (p.h + (min.z + max.z) * zoom) / 2) * sy, zoom * sx, zoom * sy);
    } else u.uView.value.set((p.w / 2 + bleed) * sx, (NERVES_VIEW.top * scale + bleed) * sy, scale * sx, scale * sy);
    u.uPicture.value.set(bleed * sx, bleed * sy, (p.w + bleed) * sx, (p.h + bleed) * sy);
    // UiLayer snaps both axes to atlas pixels, including the parent card.
    // Share the same two edges so its rounding never opens a one-pixel gap.
    const snap = this.#ui.atlas.scale;
    const x = Math.round(b.x * snap) / snap, y = Math.round(b.y * snap) / snap;
    const top = Math.floor(p.y * snap) / snap, bottom = Math.ceil((p.y + p.h) * snap) / snap;
    this.#shade[0].place(-x, -y, width, y + top);
    this.#shade[1].place(-x, bottom, width, height - y - bottom);
    this.#shade[2].place(-x, top, x + p.x, bottom - top);
    this.#shade[3].place(p.x + p.w, top, width - x - p.x - p.w, bottom - top);
    if (this.#opened) this.#place();
  }

  open(recorder: Recorder, night = false, structure: StructureBounds | null = null) {
    if (this.#structure !== structure) {
      this.#structure = structure;
      this.layout(this.#frame);
    }
    this.#night = night;
    this.#opened = true;
    recorder.copyTo(this.#clip);
    this.#events = moments(this.#clip);
    glowSeries(this.#clip, this.#series, this.#glow.value.length);
    this.#playing = !uiPreferences.reduceMotion;
    this.#select(openingEvent(this.#events));
    this.card.visible = this.mesh.visible = true;
  }

  #select(index: number) {
    this.#index = index;
    this.#why = explain(this.#clip, this.#events[index]);
    this.#readings = readings(this.#clip, this.#why, this.#structure?.part);
    // Only the first pass starts near the stimulus. Scrubbing, restarting
    // and looping still reach the entire recorded lead-in.
    this.#at = Math.max(this.#why.from, this.#readings.cue - PRE_ROLL);
    this.#hold = 0;
    this.#playing &&= this.#playable;
    this.#place();
  }

  #place() {
    const { bounds: b, track } = this.#layout;
    this.card.needsMasks = this.#playable;
    this.#ui.resizeCard(this.#still, b.w, b.h);
    this.#still.invalidate();
    const box = this.#box = chartBox(this.#layout, this.#readings);
    const t = instrumentTheme(this.#night);
    const color = rgb(t.ink);
    tint(this.#cursor, color);
    tint(this.#thumb, color);
    tint(this.#button, rgb(t.cap));
    this.#cursor.visible = this.#playable && this.#readings.rows.length > 0;
    this.#cursor.place(0, box.top, 1.4, box.bottom - box.top);
    this.#thumb.visible = this.#button.visible = this.#playable;
    this.#thumb.place(0, track.y - 5, 12, 12);
    for (const digit of this.#figures) digit.visible = false;
    let at = 0;
    for (const row of this.#readings.rows) if (row.kind === "rate") {
      const ink = rgb(t[row.ink]);
      for (let i = 0; i < DIGITS; i++) tint(this.#figures[at++], ink);
    }
    this.#shownSample = -1;
    this.#present();
  }

  stepEvent(direction: number) {
    const next = this.#index + Math.sign(direction);
    if (!(next >= 0 && next < this.eventCount) || next === this.#index) return false;
    this.#select(next);
    return true;
  }

  togglePlayback() {
    if (!this.#playable) return;
    this.#playing = !this.#playing;
    if (this.#playing && this.#at >= this.#why.to - 1) {
      this.#at = this.#why.from;
      this.#hold = 0;
    }
    this.#present();
  }

  /** A relative share of the selected recording, positive toward later. */
  scrub(share: number) {
    if (share && Number.isFinite(share)) this.#seek(this.#at + share * (this.#why.to - 1 - this.#why.from));
  }

  #seek(sample: number) {
    if (!this.#playable) return;
    this.#at = Math.max(this.#why.from, Math.min(this.#why.to - 1, sample));
    this.#hold = 0;
    this.#playing = false;
    this.#present();
  }

  seek(x: number, y: number) {
    const sample = replaySeek(this.#layout, this.#why, x, y);
    if (sample === null) return false;
    this.#seek(sample);
    return true;
  }

  tap(x: number, y: number) {
    const { bounds, close, prev, next, play } = this.#layout;
    const lx = x - bounds.x, ly = y - bounds.y;
    if (contains(close, lx, ly)) this.onExit?.();
    else if (contains(play, lx, ly)) this.togglePlayback();
    else if (this.eventCount > 1 && contains(prev, lx, ly)) this.stepEvent(-1);
    else if (this.eventCount > 1 && contains(next, lx, ly)) this.stepEvent(1);
    else return this.seek(x, y);
    return true;
  }

  update(dt: number, shown: boolean) {
    this.card.visible = this.mesh.visible = shown && this.#opened;
    if (!this.card.visible) {
      this.card.opacity = this.#uniforms.uAlpha.value = 0;
      return;
    }
    this.card.opacity = this.#uniforms.uAlpha.value = uiPreferences.reduceMotion ? 1 : Math.min(1, this.card.opacity + dt / FADE_IN);
    if (!this.#playing) return;
    if (this.#hold > 0) {
      this.#hold -= dt;
      if (this.#hold > 0) return;
      this.#at = this.#why.from;
      this.#present();
      return;
    }
    const last = this.#why.to - 1;
    this.#at = Math.min(last, this.#at + dt * SAMPLE_HZ * SLOW);
    if (this.#at >= last) this.#hold = END_HOLD;
    this.#present();
  }

  #present() {
    this.#button.image = this.#playing ? this.#pause : this.#play;
    const x = sampleX(this.#layout.track, this.#why, this.#at);
    this.#cursor.x = x - 0.7;
    this.#thumb.x = x - 6;
    const out = this.#glow.value, n = this.#clip.length;
    if (!n) {
      out.fill(0);
      return;
    }
    // The cursor moves continuously. Keep the glow, digits and accessible
    // value in the same sample cell so a burst can't light up early.
    const sample = Math.round(this.#at);
    if (sample === this.#shownSample) return;
    this.#shownSample = sample;
    const start = sample * out.length;
    for (let p = 0; p < out.length; p++) out[p] = this.#series[start + p];
    this.#showRates(sample);
  }

  /** Numeric changes only re-point existing masks. Missing rates are a dash, never a measured zero. */
  #showRates(sample: number) {
    const { field } = this.#layout, { lines, rateLeft, rateSize } = this.#box;
    const right = field.x + field.w - 14 * 1.2 * uiPreferences.textScale - 4;
    const rows = this.#readings.rows;
    let at = 0;
    for (let j = 0; j < rows.length; j++) {
      const row = rows[j];
      if (row.kind !== "rate") continue;
      const value = this.#clip.at(sample, row.field);
      const decimal = this.#structure && value >= 0 && Math.round(value * 10) < 1000;
      let n = value < 0 ? -1 : Math.round(value * (decimal ? 10 : 1));
      const places = decimal ? (n >= 100 ? 4 : 3) : n > 999 ? 4 : n > 99 ? 3 : n > 9 ? 2 : 1;
      const px = Math.min(rateSize * uiPreferences.textScale, (right - rateLeft - 4) / (0.6 * places));
      const advance = 0.6 * px, scale = px / DIGIT_SIZE;
      const y = lines[j].rateY;
      for (let k = 0; k < DIGITS; k++) {
        const slot = this.#figures[at++];
        slot.visible = k < places;
        if (!slot.visible) continue;
        slot.image = this.#digits[decimal && k === 1 ? 11 : n < 0 ? 10 : n % 10];
        slot.place(right - (k + 0.5) * advance - 8 * scale, y - 15 * scale, 16 * scale, 30 * scale);
        if (!decimal || k !== 1) n = Math.floor(n / 10);
      }
    }
  }

  /** VoiceOver can read the exact stopped sample without chasing live digits. */
  #describeSample(sample: number) {
    const dt = sample - this.#offset;
    const seconds = (Math.abs(dt) / SAMPLE_HZ).toFixed(2);
    let description = this.#why.onset < 0 ? seconds + " seconds from the start."
      : dt === 0 ? "At the event." : seconds + (dt < 0 ? " seconds before the event." : " seconds after the event.");
    if (!this.#playing) for (const row of this.#readings.rows) {
      if (row.kind !== "rate") continue;
      const value = this.#clip.at(sample, row.field);
      description += " " + row.name + (value >= 0 ? ", " + (this.#structure ? value.toFixed(1) : Math.round(value)) + " hertz." : ", rate unavailable.");
    }
    return description;
  }

  #onScreen(r: Rect) {
    const b = this.#layout.bounds;
    return { x: b.x + r.x, y: b.y + r.y, w: r.w, h: r.h };
  }

  accessItems(): WidgetSemantics[] {
    if (!this.card.visible) return [];
    const { picture, close, play, seek, next, bounds } = this.#layout;
    const items: WidgetSemantics[] = [{
      id: "why-summary", kind: "text", name: "Recorded nervous system", description: this.summary + " The world is still live.",
      bounds: this.#onScreen(picture),
    }];
    if (this.eventCount > 1) items.push({
      id: "why-event", kind: "slider", name: "Event", min: 1, max: this.eventCount, step: 1,
      value: this.#index + 1, valueText: `${this.#index + 1} of ${this.eventCount}. ${this.summary}`,
      bounds: this.#onScreen({ x: next.x + next.w, y: next.y, w: bounds.w - next.x - next.w, h: next.h }),
    });
    if (this.#playable) {
      const why = this.#why, offset = this.#offset, sample = Math.round(this.#at);
      items.push(
        { id: "why-playback", kind: "action", name: this.#playing ? "Pause replay" : "Play at quarter speed", bounds: this.#onScreen(play) },
        { id: "why-timeline", kind: "slider", name: "Replay timeline",
          min: why.from - offset, max: why.to - 1 - offset, step: 1, value: sample - offset,
          valueText: this.#describeSample(sample), bounds: this.#onScreen(seek) },
      );
    }
    items.push({ id: "why-exit", kind: "action", name: "Back to now", bounds: this.#onScreen(close) });
    return items;
  }

  access(command: SemanticCommand) {
    if (!this.card.visible) return;
    if (command.action === "activate") {
      if (command.id === "why-exit") this.onExit?.();
      if (command.id === "why-playback") this.togglePlayback();
    } else if (command.action === "value" && Number.isFinite(Number(command.value))) {
      const value = Number(command.value);
      if (command.id === "why-event" && this.eventCount > 1) {
        const index = Math.max(0, Math.min(this.eventCount - 1, Math.round(value) - 1));
        if (index !== this.#index) this.#select(index);
      }
      if (command.id === "why-timeline") this.#seek(this.#offset + Math.round(value));
    }
  }
}
