import { Group, KIT_HIT, Scrim, Target, instrumentFont, paintKeycap, uiPreferences } from "@fly/ui";
import type { Card, Direction, Kit, SemanticCommand, Widget, WidgetSemantics } from "@fly/ui";
import type { RemoteButton } from "@fly/contracts";
import { TV_FRAME } from "../../display.ts";
import type { Frame } from "../../display.ts";
import type { PlaceId } from "../../places/catalog.ts";
import { WALLPAPER_DELAYS } from "../../settings.ts";
import type { SmellMemoryReading } from "../../smell-memory.ts";
import { safeRect } from "../layout.ts";
import type { Point, Shell } from "../screens/types.ts";
import { STRINGS } from "../strings.ts";
import { PlateKey, PlateScreen, chevron, lettering, tint, wrapLines } from "./plate.ts";
import { LightWheel, learnedSmells, memoryHeight, meter, needsLayout, paintNeeds, paintSmells, READING_STRIP, smellItems, stripSpan } from "./shelf-dials.ts";
import { MIN_PRINT_HEIGHT, Postcards } from "./shelf-postcards.ts";

export type ShelfOptions = {
  readonly places: readonly PlaceId[];
  getNight(): boolean;
  getLight(): number | null;
  setLight(hours: number | null): void;
  choose(place: PlaceId): void;
  loadPostcard?(place: PlaceId): Promise<HTMLImageElement>;
  metSmells?(): readonly string[];
};

/** The printed value, the remote and the host's chooser all use the same index. */
class Setting extends PlateKey {
  readonly #label: Card;
  readonly #choices: readonly string[];
  readonly #arrows: Target[] = [];
  readonly #read: () => number;
  readonly #save: (index: number) => void;
  #index = -1;

  constructor(screen: PlateScreen, parent: Group, id: string, name: string, choices: readonly string[],
    read: () => number, save: (index: number) => void) {
    super(screen, id, name, parent);
    this.#choices = choices;
    this.#read = read;
    this.#save = save;
    this.#label = this.card("label", 1, 1, (g, w, h) => {
      const size = w < 92 * uiPreferences.textScale ? 14 : 18;
      lettering(g, name, 0, h / 2, w, screen.theme.ink, size, 500, "left");
    }, parent);
    this.#label.hittable = false;
    if (id !== "weather") for (const step of [-1, 1]) {
      const target = this.layer.add(new Target(), this.root).is(KIT_HIT, step, 0, id);
      target.owner = screen.id;
      this.#arrows.push(target);
    }
    this.onActivate = (step) => this.accessValue(step ? this.#index + step : (this.#index + 1) % choices.length);
    this.reload();
  }

  reload() {
    const index = this.#read();
    if (this.#index === index) return;
    this.#index = index;
    this.selected = this.id === "weather" && index === 1;
    this.invalidate();
  }

  protected override describeContents() {
    return this.id === "weather" ? { kind: "switch" as const, checked: !!this.#index } :
      { kind: "choice" as const, value: this.#index, options: this.#choices };
  }

  override accessValue(index: number) {
    if (!Number.isInteger(index) || index < 0 || index >= this.#choices.length || index === this.#index) return;
    this.#save(index);
    this.reload();
  }

  override arrow(direction: Direction) {
    if (direction !== "left" && direction !== "right") return false;
    this.accessValue(this.#index + (direction === "right" ? 1 : -1));
    return true;
  }

  row(x: number, y: number, w: number, h: number) {
    const width = Math.min(162, Math.round(w * 0.52));
    this.resize(this.#label, w - width - 10, h);
    this.#label.place(x, y, w - width - 10, h);
    this.place(x + w - width, y, width, h);
    const across = Math.min(h, Math.max(36, width / 3));
    this.#arrows.forEach((target, i) => target.place(i * (width - across), 0, across, h));
  }

  protected override paint(g: CanvasRenderingContext2D, w: number, h: number) {
    const { theme, night } = this.screen;
    paintKeycap(g, 0, 0, w, h, night, this.selected);
    if (this.#arrows.length) {
      g.globalAlpha = this.#index ? 1 : 0.25;
      chevron(g, 14, h / 2, -1, theme.soft);
      g.globalAlpha = this.#index + 1 < this.#choices.length ? 1 : 0.25;
      chevron(g, w - 14, h / 2, 1, theme.soft);
      g.globalAlpha = 1;
    }
    const label = this.#choices[this.#index];
    lettering(g, label, w / 2, h / 2, w - 44, this.selected ? theme.cap : theme.ink, 18, 600, "center",
      this.id === "delay" && label !== "Never");
  }
}

/** The same exit as Rewind when a phone has room only for a square key. */
class ShelfLink extends PlateKey {
  relabel(name: string) {
    this.label = name;
    this.semantic = { name };
    this.invalidate();
  }

  labelWidth(g: CanvasRenderingContext2D, size: number) {
    g.font = instrumentFont(size, 600);
    return Math.ceil(g.measureText(this.label).width) + 12;
  }

  protected override paint(g: CanvasRenderingContext2D, w: number, h: number) {
    const { night, theme } = this.screen;
    paintKeycap(g, 0, 0, w, h, night, false);
    if (this.id === "back" && w === h) {
      const x = w / 2, y = h / 2;
      g.beginPath();
      g.moveTo(x - 6, y - 6);
      g.lineTo(x + 6, y + 6);
      g.moveTo(x + 6, y - 6);
      g.lineTo(x - 6, y + 6);
      g.lineCap = "round";
      g.strokeStyle = theme.ink;
      g.lineWidth = 2.3;
      g.stroke();
      return;
    }
    const lines = wrapLines(g, this.label, w - 12, 14, 600);
    const step = 17 * uiPreferences.textScale;
    lines.forEach((line, i) => lettering(g, line, w / 2, h / 2 + (i - (lines.length - 1) / 2) * step,
      w - 12, theme.ink, lines.length > 1 ? 14 : 18, 600));
  }
}

export class ShelfScreen extends PlateScreen {
  readonly id = "shelf" as const;
  readonly #options: ShelfOptions;
  readonly #clip = new Group();
  readonly #content = new Group();
  readonly #thumb = new Scrim(0, 0, 0, 0.7);
  readonly #rule = new Scrim(0, 0, 0, 0.18);
  readonly #postcards: Postcards;
  readonly #light: LightWheel;
  readonly #settings: Setting[];
  readonly #links: ShelfLink[];
  readonly #save: ShelfLink;
  #saveLabel?: string;
  readonly #back?: ShelfLink;
  readonly #rows: PlateKey[];
  readonly #needs: Card;
  readonly #memory: Card;
  #lastMemory: readonly SmellMemoryReading[] | null = null;
  #met?: readonly string[];
  #readings: readonly SmellMemoryReading[] = [];
  #hunger = 0;
  #pressure: number | null = null;
  #sinceRead = 0;
  #returnTo: PlateKey | null = null;
  #gesture: "pending" | "posts" | "scroll" | "light" | "outside" | null = null;
  #fromX = 0;
  #fromY = 0;
  #postcardBottom = 0;

  constructor(shell: Shell, kit: Kit, options: ShelfOptions) {
    super(shell, kit, "shelf", options.getNight);
    this.#options = options;
    const { layer } = kit;
    layer.add(this.#clip, this.panel.root).clipChildren = true;
    layer.add(this.#content, this.#clip).motion().dy.tune(0.22);
    layer.add(this.#rule, this.#content);
    layer.add(this.#thumb, this.panel.root).motion().dy.tune(0.22);
    this.#postcards = new Postcards(this, this.#content, options);
    this.#light = new LightWheel(this, this.#content, (hours) => {
      options.setLight(hours);
      shell.menuChanged?.();
    });
    const saved = shell.settings;
    const save = () => {
      shell.applySettings();
      shell.menuChanged?.();
    };
    this.#settings = [
      new Setting(this, this.#content, "pace", "Pace", [STRINGS.settingValues.lively, STRINGS.settingValues.natural],
        () => saved.pace === "natural" ? 1 : 0,
        (i) => { saved.pace = i ? "natural" : "lively"; save(); }),
      new Setting(this, this.#content, "delay", "Idle camera", WALLPAPER_DELAYS.map((delay) => delay.label),
        () => WALLPAPER_DELAYS.findIndex((delay) => delay.value === saved.wallpaperAfter),
        (i) => { saved.wallpaperAfter = WALLPAPER_DELAYS[i].value; save(); }),
    ];
    if (shell.weatherOutside) this.#settings.push(new Setting(this, this.#content, "weather", STRINGS.settingLabels.realWeather,
      [STRINGS.settingValues.off, STRINGS.settingValues.on], () => Number(saved.realWeather),
      (i) => { saved.realWeather = !!i; save(); }));
    const link = (id: "about" | "sync", name: string) => {
      const key = new ShelfLink(this, id, name, shell.shape === TV_FRAME ? this.#content : this.panel.root);
      key.onActivate = () => {
        this.#returnTo = key;
        shell.open(id);
      };
      return key;
    };
    this.#links = [link("about", STRINGS.settings.about)];
    this.#save = link("sync", "");
    this.#save.root.visible = false;
    this.#rows = [this.#light, ...this.#settings, ...this.#links];
    if (shell.shape !== TV_FRAME) {
      this.#back = new ShelfLink(this, "back", "Return to fly");
      this.#back.onActivate = () => shell.back();
    }
    this.#needs = this.art("needs", (g, w, h) => paintNeeds(this, g, w, h, this.#hunger, this.#pressure), this.#content);
    this.#memory = this.art("smells", (g, w) => paintSmells(this, g, w, this.#readings), this.#content);
  }

  override enter() {
    this.#gesture = null;
    this.#postcards.enter(this.shell.here, this.#options.loadPostcard);
    for (const row of this.#settings) row.reload();
    this.#saveLink();
    this.#sample();
    this.surface.focusOn(this.#returnTo ?? this.#postcards.current);
    this.#returnTo = null;
    this.surface.showFocus(!!this.shell.glyphs);
    this.layout(this.shell.shape);
  }

  layout(frame: Frame) {
    const safe = safeRect(frame);
    const lone = this.#postcards.cards.length === 1;
    const w = Math.min(lone ? 692 : 756, Math.max(1, safe.w - 16));
    const room = Math.max(1, safe.h - 16);
    const wide = w >= 500;
    const pad = wide ? Math.round(w * 0.03) : w < 260 ? 12 : 16;
    const usable = w - pad * 2;
    const gap = w < 560 ? 16 : w < 644 ? 22 : 34;
    const right = wide ? Math.min(Math.round(usable * 0.4), usable - gap - 316) : usable;
    const left = wide ? usable - right - gap : usable;
    const memories = this.#readings.length ? memoryHeight(this.kit.g, right, this.#readings.length) : 0;
    const short = room < 355 || (wide && memories > 0);
    const key = frame.coarse ? short ? 36 : 40 : 44;
    // In a short split window the two settings fit beside the wheel.
    // Put the readings beneath all three without losing a whole row to the dials.
    const strip = !wide && w >= 294 && frame.coarse && this.#settings.length === 2 && room >= 240 && room < 320;
    const shallow = strip || (wide && room < 226);
    const save = this.#links[1];
    const wrap = save && usable < 252 &&
      this.#links[0].labelWidth(this.kit.g, 14) + save.labelWidth(this.kit.g, 14) > usable - key - 16;
    const footer = wrap ? 44 : key;
    const rowGap = shallow ? 8 : !frame.coarse ? 14 : short && wrap ? 10 : 12;
    const controls = this.#settings.length * (key + rowGap) - rowGap;
    const wheel = shallow ? 80 : Math.round(Math.max(88, Math.min(116, left * 0.31)));
    // A tight shelf borrows space from the margins and places the
    // caption beside the print. Preserve thumb room and the focus ring.
    const tight = !!this.#back && (lone || frame.coarse || w >= 300) && room < (wide ? 330 : 420);
    // At full lift a print grows 3% on each edge beyond its five-unit outline.
    const printY = (wide || strip) && room < 260 ? 12 : tight ? 15 : short ? 16 : 20;
    const headRoom = printY + (tight ? 8 : short ? 10 : 16);
    const footRoom = shallow ? 6 : tight ? 9 : short ? 12 : 18;
    // TV has no pointer exit. Keep its two links under the settings, leaving
    // the full right column for readings and their explanation.
    const dock = this.#back ? footer + (short || tight ? footRoom : 16) : 0;
    const underSettings = this.#back ? 0 : footer + 16;
    const available = room - headRoom - footRoom - dock;
    const minimum = tight ? MIN_PRINT_HEIGHT : this.#back ? 96 : 80;
    // Leave enough height to show a full row of places above the dials
    // before resorting to fewer, horizontal cards.
    const preferred = memories ? Math.ceil(needsLayout(right).text) + 24 : short ? 116 : 128;
    const gaugeRoom = Math.max(shallow ? 80 : 98, available - (lone || memories ? minimum : 96));
    // In portrait, give up the arcs before pushing a setting below the fold.
    const settingsHeight = controls + Math.min(12, rowGap);
    const gauges = wide ? Math.min(preferred, gaugeRoom) :
      Math.min(w < 260 ? 104 : 118, Math.max(88, Math.floor(available) - minimum - settingsHeight));
    const dial = wide ? wheel : Math.min(wheel, gauges);
    const readingsTop = Math.max(controls, dial) + 2;
    const rows = strip ? readingsTop + READING_STRIP : gauges + settingsHeight;
    const bottom = wide ? Math.max(Math.max(controls, dial) + underSettings, gauges + (memories ? memories + 8 : 0)) :
      rows + (memories ? 14 + memories : 0);
    // On a scrolling phone, size the photo to end the first view after a
    // complete row. An even shorter window can start with the photo alone.
    let limit = available - bottom;
    if (!wide && !strip && limit < minimum) {
      limit = available - gauges;
      if (limit < minimum) limit = available + 6;
      else limit -= Math.min(this.#settings.length, Math.floor((limit - minimum) / (rowGap + key))) * (rowGap + key);
    }
    const prints = this.#postcards.measure(w, Math.max(minimum, Math.floor(limit)), frame.coarse, pad);
    const top = prints.h + headRoom;
    // Only the prints and readings scroll. The exit stays in thumb reach
    // when a new smell appears or the phone turns on its side.
    const full = top + bottom + (this.#back ? 6 : footRoom);
    const h = Math.min(room, top + bottom + dock + footRoom);
    const foot = this.#back ? h - footRoom - footer : top + bottom - footer;
    const clip = this.#back ? h - footRoom - dock + 6 : h;
    this.placePlate(frame, w, h);
    this.#clip.place(0, 0, w, clip);
    this.#content.place(0, 0, w, full);
    this.#postcards.layout(w, prints, printY);
    this.#postcardBottom = top - 5;

    this.#rule.visible = wide;
    this.#rule.place(pad + left + gap / 2, top, 1, bottom);
    tint(this.#rule, this.theme.soft);
    // Tall lists of learned smells should not push the controls below
    // the fold while the postcard at the top still has focus.
    const visible = Math.max(controls, dial, clip - top - 6);
    const desk = strip ? Math.max(controls, dial) : wide ? Math.min(bottom - underSettings, visible) : gauges;
    this.#light.place(pad, top + (desk - dial) / 2, dial, dial);
    this.#light.read(this.#options.getLight());
    const inset = strip ? dial + 8 : wide ? dial + (w < 644 ? 14 : 22) : 0;
    const first = wide || strip ? top + (desk - controls) / 2 : top + rows - controls;
    // A lifted key and its outline need more room than the label above it.
    const gutter = full > clip && !wide ? Math.max(0, 16 - pad) : 0;
    this.#settings.forEach((row, i) => row.row(pad + inset, first + i * (key + rowGap), left - inset - gutter, key));

    const readX = strip ? pad : wide ? pad + left + gap : pad + dial + 10;
    const needsH = strip ? READING_STRIP : wide ? bottom - (memories ? memories + 8 : 0) : gauges;
    this.placeArt(this.#needs, readX, strip ? top + readingsTop : top, w - readX - pad, needsH);
    this.#memory.visible = !!memories;
    if (memories) this.placeArt(this.#memory, wide ? readX : pad, top + bottom - memories, right, memories);
    this.#footer(pad, foot, this.#back ? usable : left, footer);

    tint(this.#thumb, this.theme.soft);
    this.#thumb.visible = full > clip;
    this.#thumb.place(w - 5, 10, 2, (clip - 20) * clip / full).radius = 1;
    this.#keepInView(true);
  }

  #footer(x: number, y: number, width: number, h: number) {
    const [about, sync] = this.#links;
    const gap = width < 240 ? 8 : width < 320 ? 10 : 16;
    const count = this.#links.length + (this.#back ? 1 : 0);
    const across = width - (count - 1) * gap;
    const equal = across / count;
    const g = this.kit.g;
    const min = about.labelWidth(g, 14);
    let exit = 0;
    if (this.#back) {
      const needed = this.#back.labelWidth(g, sync ? 18 : 14);
      const limit = sync ? equal : across - min;
      exit = needed <= limit ? Math.max(equal, needed) : h;
    }
    const space = across - exit;
    // Give equal keys to equal actions. Only borrow space from About if the
    // longer save label needs it, leaving enough for both at the type floor.
    const a = sync ? Math.min(space / 2, Math.max(min, space - sync.labelWidth(g, 16))) : space;
    about.place(x, y, a, h);
    sync?.place(x + a + gap, y, space - a, h);
    this.#back?.place(x + width - exit, y, exit, h);
  }

  accessItems(): WidgetSemantics[] {
    const items = this.surface.describe();
    const start = items.findIndex((item) => item.id === "pace");
    if (start < 0) return items;
    // The two gauges share one painting, as do all the smell bars. Give the
    // native cursor a separate rectangle for each reading on that painting.
    const x = this.panel.root.x;
    const y = this.panel.root.y + this.#content.motion().dy.target;
    const dials = [meter("hunger", "Hunger", this.#hunger), meter("pressure", "Sleep pressure", this.#pressure)];
    const w = this.#needs.w / 2;
    const strip = this.#needs.h === READING_STRIP;
    dials.forEach((item, i) => {
      const col = strip ? stripSpan(this.#needs.w, i) : { x: i * w, w };
      item.bounds = { x: x + this.#needs.x + col.x, y: y + this.#needs.y, w: col.w, h: this.#needs.h };
    });
    const smells = smellItems(this.#readings);
    const line = 18 * uiPreferences.textScale;
    smells.forEach((item, i) => {
      item.bounds = { x: x + this.#memory.x, y: y + this.#memory.y + (i ? (i + 1) * line + 2 : 0),
        w: this.#memory.w, h: i ? line : line * 2 };
    });
    items.splice(strip ? items.findIndex((it) => it.id === "about") : start, 0, ...dials);
    // On a narrow plate memory follows the settings. Read in that order so
    // a swipe through the controls never scrolls down and immediately back.
    if (smells.length) items.splice(this.#rule.visible ? start + dials.length : items.findIndex((it) => it.id === "about"), 0, ...smells);
    return items;
  }

  access(command: SemanticCommand) {
    if (!this.surface.access(command)) {
      if (!this.surface.semanticEnabled || command.action !== "focus") return false;
      const id = command.id;
      if (id === "hunger" || id === "pressure") this.#reveal(this.#needs, false);
      else if (this.#readings.length && (id === "smells" || this.#readings.some((row) => id === "smell:" + row.smell))) {
        this.#reveal(this.#memory, false);
      } else return false;
      this.surface.showFocus(false);
      this.shell.menuChanged?.();
      return true;
    }
    this.#followFocus();
    return true;
  }

  override press(button: RemoteButton, repeat: boolean) {
    if (button === "back" || button === "playPause") return;
    this.surface.showFocus(true);
    const current = this.surface.focus.current;
    const row = current === this.#back ? this.#rows.length - 1 : this.#rows.findIndex((item) => item === current);
    if (button === "select") {
      if (!repeat) current?.select();
      return;
    }
    if (button === "up" || button === "down") {
      const next = Math.min(this.#rows.length - 1, row + (button === "down" ? 1 : -1));
      this.surface.focusOn(next < 0 ? this.#postcards.current : this.#rows[next]);
    } else if (row === -1) {
      this.#postcards.step(button === "right" ? 1 : -1);
      this.surface.focusOn(this.#postcards.current);
    } else if (!current?.arrow(button, repeat)) {
      this.surface.focusOn(button === "right" ? this.#links.at(-1)! : this.#links[0]);
    }
    this.#followFocus();
  }

  #followFocus() {
    const current = this.surface.focus.current;
    const index = this.#postcards.cards.findIndex((card) => card === current);
    if (index >= 0) this.#postcards.focus(index);
    this.#keepInView(false);
    this.shell.menuChanged?.();
  }

  override point(p: Point) {
    const within = this.contains(p);
    const overPosts = within && p.y - this.panel.root.y - this.#content.dy < this.#postcardBottom;
    if (p.type === "wheel") {
      if (!within) return;
      this.surface.showFocus(false);
      if (p.hit?.id === "light") this.#light.wheel(p);
      else if (overPosts && this.#postcards.scrolls && (p.dx || !this.#thumb.visible)) {
        this.#postcards.turn((p.dx || p.dy) > 0 ? 1 : -1);
        this.surface.focusOn(this.#postcards.current);
      } else this.#scrollTo(-this.#content.motion().dy.target + p.dy, false);
      return;
    }
    if (p.type === "down") {
      this.#gesture = !within && !p.hit ? "outside" : p.hit?.id === "light" ? "light" : overPosts ? "pending" : "scroll";
      this.#fromX = this.#postcards.offset;
      this.#fromY = -this.#content.dy;
    } else if (p.type === "drag" && this.#gesture !== "light") {
      if (this.#gesture === "pending" && Math.max(Math.abs(p.dx), Math.abs(p.dy)) > 4) {
        this.#gesture = Math.abs(p.dx) > Math.abs(p.dy) && this.#postcards.scrolls ? "posts" : "scroll";
      }
      if (this.#gesture === "posts") this.#postcards.drag(p.dx, this.#fromX);
      else if (this.#gesture === "scroll") this.#scrollTo(this.#fromY - p.dy, true);
    } else if (p.type === "up" || p.type === "cancel") {
      if (this.#gesture === "outside" && p.type === "up" && p.tap && !within && !p.hit) {
        this.#gesture = null;
        super.point(p);
        this.shell.back();
        return;
      }
      if (this.#gesture === "posts" || (p.tap && p.hit?.id === "turn")) {
        if (this.#gesture === "posts") this.#postcards.release(p.type === "cancel" ? 0 : p.dx);
        else this.#postcards.turn(p.hit!.index);
        this.surface.focusOn(this.#postcards.current);
        this.#gesture = null;
        super.point({ ...p, type: "cancel" });
        return;
      }
      this.#gesture = null;
    }
    super.point(p);
  }

  #keepInView(snap: boolean) {
    const focus: Widget | null = this.surface.focus.current;
    if (!focus || focus.group === "Places") return this.#scrollTo(0, snap);
    if (focus.root.parent === this.panel.root) {
      // Arrowing past the last setting must also reveal the read-only rows.
      this.#scrollTo(snap ? -this.#content.motion().dy.target : this.#content.h, snap);
      return;
    }
    this.#reveal(focus.root, snap);
  }

  #reveal({ y, h }: { y: number; h: number }, snap: boolean) {
    const offset = -this.#content.motion().dy.target;
    this.#scrollTo(Math.max(y + h + 14 - this.#clip.h, Math.min(offset, y - 14)), snap);
  }

  #scrollTo(y: number, snap: boolean) {
    const max = this.#content.h - this.#clip.h;
    const offset = Math.max(0, Math.min(max, y));
    const dy = this.#content.motion().dy;
    const thumb = this.#thumb.motion().dy;
    const at = max > 0 ? offset / max * (this.#clip.h - 20 - this.#thumb.h) : 0;
    if (snap) {
      this.#content.dy = dy.snap(-offset).value;
      this.#thumb.dy = thumb.snap(at).value;
    } else {
      dy.to(-offset);
      thumb.to(at);
    }
  }

  // A failed checkpoint belongs on the Shelf, where it can be acted on.
  // Hosts without transfer or iCloud normally need no save control at all.
  #saveLink() {
    const name = this.shell.syncLabel;
    if (name === this.#saveLabel) return false;
    if (name && !this.#saveLabel) {
      this.#links.push(this.#save);
      this.#rows.push(this.#save);
    } else if (!name) {
      this.#links.pop();
      this.#rows.pop();
      if (this.#returnTo === this.#save) this.#returnTo = this.#links[0];
      if (this.#save.focused) this.surface.focusOn(this.#links[0]);
    }
    this.#saveLabel = name;
    this.#save.root.visible = !!name;
    if (name) this.#save.relabel(name);
    return true;
  }

  #sample() {
    const life = this.shell.life;
    const hunger = Math.round(100 * life.hunger.level);
    const pressure = life.rhythm ? Math.round(100 * life.rhythm.pressure) : null;
    const changed = hunger !== this.#hunger || pressure !== this.#pressure;
    if (changed) {
      this.#hunger = hunger;
      this.#pressure = pressure;
      this.#needs.invalidate();
    }
    const memory = this.shell.smellMemory();
    const met = this.#options.metSmells?.();
    if (memory !== this.#lastMemory || met !== this.#met) {
      this.#lastMemory = memory;
      this.#met = met;
      const next = learnedSmells(memory, met);
      if (next.length === this.#readings.length && next.every((row, i) => {
        const last = this.#readings[i];
        return row.smell === last.smell && row.sweet === last.sweet && row.fright === last.fright;
      })) return changed;
      this.#readings = next;
      this.#memory.invalidate();
      return true;
    }
    return changed;
  }

  override update(dt: number) {
    if (this.shown && (this.#sinceRead += dt) >= 0.25) {
      this.#sinceRead = 0;
      const count = this.#readings.length;
      const saveChanged = this.#saveLink();
      if (this.#sample() || saveChanged) {
        if (saveChanged || count !== this.#readings.length) this.layout(this.shell.shape);
        this.shell.menuChanged?.();
      }
    }
    return super.update(dt);
  }
}
