import { Group, IconBubble, ListRow, MOTION, Panel, SIZE, SPACE, Stepper, Tabs, Toggle, TYPE, indexOf, paragraph } from "@fly/ui";
import type { Card, Kit, Option, SemanticCommand, TabItem, Widget } from "@fly/ui";
import type { RemoteButton } from "@fly/contracts";
import type { Frame } from "../../display.ts";
import { PLACES } from "../../places/catalog.ts";
import { WALLPAPER_DELAYS } from "../../settings.ts";
import type { Settings } from "../../settings.ts";
import type { Point, SettingsPage, Shell } from "../screens/types.ts";
import { STRINGS } from "../strings.ts";
import { sheetHeight, sheetWidth } from "../layout.ts";
import { KitScreen } from "./screen.ts";

const PACE_HELP = {
  lively: "A longer day with less daytime rest.",
  natural: "Active around dawn and dusk, with a midday rest.",
} as const;

const { settings: groups, settingLabels: labels, settingValues: values, framing } = STRINGS;
const TABS = [
  { id: "screensaver", icon: "settings-screensaver", label: groups.screensaver },
  { id: "display", icon: "settings-display", label: groups.display },
  { id: "controls", icon: "settings-controls", label: groups.controls },
  { id: "about", icon: "settings-about", label: groups.about },
] as const satisfies readonly (TabItem & { id: SettingsPage })[];
const SHOWN: readonly Option<Settings["eyesInset"]>[] = [
  { value: "off", label: values.off },
  { value: "wallpaper", label: groups.screensaver },
  { value: "always", label: values.always },
];
const ROW_GAP = SPACE.sm;
const ROW_TOP = SPACE.md;
const NOTE_HEIGHT = 39;

type Row = {
  /** A kit row: one line, or its label over its control where the panel is narrow (a phone held upright). */
  widget: Widget & { heightFor(width: number): number };
  reload?: () => void;
  note?: Card;
};
type BooleanSetting = { [K in keyof Settings]-?: Settings[K] extends boolean ? K : never }[keyof Settings];

export class SettingsScreen extends KitScreen {
  readonly id = "settings" as const;
  readonly #panel: Panel;
  readonly #tabs: Tabs;
  readonly #back: IconBubble;
  readonly #clip: Group;
  readonly #column: Group;
  readonly #edge: Card;
  readonly #ringClip: Group;
  readonly #pages: Record<SettingsPage, Row[]>;
  #scrollFrom: number | null = null;

  constructor(shell: Shell, kit: Kit) {
    super(shell, kit, "settings", "row");
    this.#panel = new Panel(this.surface, "panel", { title: STRINGS.home.settings });
    this.#tabs = new Tabs(this.surface, "page", { tabs: TABS, selected: 0, followFocus: true }, this.#panel.root);
    this.#back = new IconBubble(this.surface, "back", { icon: "back" }, this.#panel.root);
    this.surface.focus.remove(this.#back);
    this.#back.onActivate = () => shell.back();

    this.#clip = kit.layer.add(new Group(), this.#panel.root);
    this.#clip.clipChildren = true;
    this.#column = kit.layer.add(new Group(), this.#clip);
    this.#column.motion().dy.tune(MOTION.settle.response);

    this.#edge = kit.layer.card("settings:scroll-edge", 1, 20, (g, w, h) => {
      const fade = g.createLinearGradient(0, 0, 0, h);
      fade.addColorStop(0, "rgba(231, 248, 251, 0)");
      fade.addColorStop(1, "rgba(231, 248, 251, 0.95)");
      g.fillStyle = fade;
      g.fillRect(0, 0, w, h);
    }, this.#panel.root);
    this.#edge.hittable = false;

    // The surface's ring uses screen coordinates. Clip it with the rows only while it follows one.
    kit.layer.remove(this.surface.ring);
    this.#ringClip = kit.layer.add(new Group(), this.surface.root);
    kit.layer.add(this.surface.ring, this.#ringClip);

    const about = new ListRow(this.surface, "about", { label: labels.about, chevron: true }, this.#column);
    about.onActivate = () => shell.open("about");
    // Where the fly's record lives, where there's a choice (iCloud on Apple devices) or a transfer.
    const sync = shell.syncLabel ? new ListRow(this.surface, "sync", { label: shell.syncLabel, chevron: true }, this.#column) : null;
    if (sync) sync.onActivate = () => shell.open("sync");
    this.#pages = {
      screensaver: [
        this.#choice("wallpaperAfter", WALLPAPER_DELAYS),
        this.#choice("wallpaperCamera", [
          { value: "follow", label: framing.follow },
          { value: "calm", label: values.calm },
          { value: "lively", label: values.lively },
          { value: "whole", label: framing.whole },
        ]),
        ...(PLACES.length > 1 ? [this.#choice("wallpaperPlaces", [
          { value: "home", label: values.home }, { value: "turns", label: values.turns },
        ])] : []),
        ...(shell.maxFlies > 1 ? [this.#choice("flies", Array.from({ length: shell.maxFlies }, (_, i) => ({ value: i + 1, label: String(i + 1) })))] : []),
        ...(shell.weatherOutside ? [this.#toggle("realWeather")] : []),
        this.#choice("pace", [
          { value: "lively", label: values.lively }, { value: "natural", label: values.natural },
        ]),
      ],
      display: [
        this.#choice("eyesInset", SHOWN),
        this.#choice("nerves", SHOWN),
        this.#choice("statsPanel", SHOWN),
        this.#choice("statsKind", [
          { value: "brain", label: values.brain }, { value: "day", label: values.day },
          { value: "both", label: values.both }, { value: "signals", label: values.signals },
        ]),
        this.#choice("overlaySize", [
          { value: "small", label: values.small }, { value: "medium", label: values.medium }, { value: "large", label: values.large },
        ]),
        this.#choice("overlayOpacity", [
          { value: "full", label: values.full }, { value: "soft", label: values.soft }, { value: "faint", label: values.faint },
        ]),
        this.#choice("xray", SHOWN),
        this.#choice("pixels", [
          { value: "classic", label: values.classic }, { value: "chunky", label: values.chunky }, { value: "chunkier", label: values.chunkier },
        ]),
        this.#choice("eyes", [
          { value: "off", label: values.off }, { value: "low", label: values.low }, { value: "high", label: values.high },
        ]),
        this.#toggle("stats"),
      ],
      controls: [this.#toggle("hints"), this.#toggle("rumble")],
      about: [
        { widget: about },
        ...(sync ? [{ widget: sync }] : []),
      ],
    };
    this.#showGroup();
    this.#tabs.onChange = () => {
      this.#showGroup();
      this.layout(this.shell.shape);
    };
    this.surface.focusOn(this.#tabs.widgets[0]);
  }

  get tab(): SettingsPage {
    return TABS[this.#tabs.selected].id;
  }

  override enter() {
    for (const { id } of TABS) for (const row of this.#pages[id]) row.reload?.();
    this.#scrollFrom = null;
    this.#scrollTo(0, true);
    this.surface.focusOn(this.#tabs.widgets[this.#tabs.selected]);
  }

  layout(frame: Frame) {
    const { design, safe } = frame;
    const width = design.width - safe.left - safe.right;
    const height = design.height - safe.top - safe.bottom;
    const portrait = width < height * 0.9;
    const margin = portrait ? SPACE.sm : SPACE.lg;
    const w = portrait ? Math.min(556, Math.max(1, width - 2 * margin)) : sheetWidth(width, margin, 556);
    const h = portrait ? sheetHeight(height, margin, 620) : Math.max(1, Math.min(620, height - 2 * margin));
    const x = safe.left + (portrait ? (width - w) / 2 : width - w - margin);
    const y = safe.top + (portrait ? height - h - margin : (height - h) / 2);
    this.#panel.place(x, y, w, h);
    this.#back.place(w - SPACE.xl - SIZE.target, SPACE.lg + SPACE.xs, SIZE.target, SIZE.target);

    const pad = portrait ? SPACE.sm : SPACE.xl;
    const tabsY = this.#panel.top;
    const tabsH = SIZE.pill;
    // Leave room for the focus labels on the two end tabs in portrait.
    const tabInset = Math.min(portrait ? 48 : SPACE.xl + SPACE.sm, Math.max(0, (w - 4 * SIZE.target - 3 * SPACE.sm) / 2));
    this.#tabs.place(tabInset, tabsY, Math.max(1, w - 2 * tabInset), tabsH);
    const rowsY = tabsY + tabsH + SIZE.labelPill + SPACE.md;
    const rowW = Math.max(1, w - 2 * (pad + SPACE.sm));
    const available = Math.max(1, h - rowsY - SPACE.md);
    let next = ROW_TOP;
    let clipH = available;
    for (const { widget } of this.#pages[this.tab]) {
      const end = next + widget.heightFor(rowW);
      if (end > available) {
        // Leave enough of the next row showing to suggest a swipe or Down.
        if (available - next < 20 && next > ROW_TOP) clipH = Math.min(available + SPACE.sm, next + 20);
        break;
      }
      next = end + ROW_GAP;
    }
    this.#clip.place(0, rowsY, w, clipH);
    this.kit.layer.resizeCard(this.#edge, rowW + SPACE.sm, 20);
    this.#edge.place(pad + SPACE.sm / 2, rowsY + clipH - 20, rowW + SPACE.sm, 20);
    // The ring keeps the same origin as the surface, while the clip starts at the panel's rows.
    this.#ringClip.place(x, y + rowsY, w, clipH);
    const ring = this.surface.ring;
    // Surface.update positions the ring in surface space.
    ring.motion().dx.snap(-x);
    ring.motion().dy.snap(-(y + rowsY));

    for (const { id } of TABS) {
      const rows = this.#pages[id];
      let top = ROW_TOP;
      for (const { widget, note } of rows) {
        const h = widget.heightFor(rowW);
        widget.place(pad + SPACE.sm, top, rowW, h);
        top += h;
        if (note) {
          this.kit.layer.resizeCard(note, rowW, NOTE_HEIGHT);
          note.place(pad + SPACE.sm, top, rowW, NOTE_HEIGHT);
          top += NOTE_HEIGHT;
        }
        top += ROW_GAP;
      }
    }
    this.#scrollTo(-this.#column.dy, true);
    this.#keepInView();
  }

  override press(button: RemoteButton, repeat: boolean) {
    const current = this.surface.focus.current;
    if (this.surface.showingFocus && (button === "up" || button === "down")) {
      const rows = this.#pages[this.tab];
      const index = rows.findIndex((row) => row.widget === current);
      if (index >= 0 || current?.group === "page") {
        if (index === 0 && button === "up") this.surface.focusOn(this.#tabs.widgets[this.#tabs.selected]);
        else {
          const next = index + (button === "up" ? -1 : 1);
          if (rows[next]) this.surface.focusOn(rows[next].widget);
        }
        this.#keepInView();
        this.shell.menuChanged?.();
        return;
      }
    }
    super.press(button, repeat);
    this.#keepInView();
    if (this.surface.focus.current !== current) this.shell.menuChanged?.();
  }

  override point(p: Point) {
    const tab = this.tab;
    super.point(p);
    if (this.tab !== tab) this.shell.menuChanged?.();
    const { root } = this.#panel;
    const top = root.y + this.#clip.y;
    const inside = p.x >= root.x && p.x <= root.x + root.w && p.y >= top && p.y <= top + this.#clip.h;
    if (p.type === "down") this.#scrollFrom = inside ? -this.#column.dy : null;
    else if (p.type === "drag" && this.#scrollFrom !== null) this.#scrollTo(this.#scrollFrom - p.dy, true);
    else if (p.type === "wheel" && inside) {
      this.surface.showFocus(false);
      this.#scrollTo(-this.#column.motion().dy.target + p.dy);
    } else if (p.type === "up" || p.type === "cancel") this.#scrollFrom = null;
  }

  override update(dt: number) {
    this.#ringClip.clipChildren = this.surface.focus.current?.group === this.tab;
    const item = this.#pages[this.tab].at(-1);
    const last = item?.note ?? item?.widget.root;
    const remaining = last ? last.y + last.h + this.#column.dy - this.#clip.h : 0;
    this.#edge.visible = remaining > 0;
    this.#edge.opacity = Math.min(1, Math.max(0, remaining / 20));
    return super.update(dt);
  }

  publish(d: DOMStringMap) {
    d.tab = this.tab;
  }

  access(command: SemanticCommand) {
    this.surface.access(command);
    this.#keepInView();
  }

  #set<K extends keyof Settings>(key: K, value: Settings[K]) {
    if (this.shell.settings[key] === value) return;
    this.shell.settings[key] = value;
    this.shell.applySettings();
    this.shell.menuChanged?.();
  }

  #choice<K extends keyof Settings & keyof typeof labels>(id: K, options: readonly Option<Settings[K]>[]): Row {
    const choices = options.map((option) => option.label);
    const widget = new Stepper(this.surface, id, { label: labels[id], choices, index: indexOf(options, this.shell.settings[id]) }, this.#column);
    const note = id === "pace" ? this.kit.layer.card("settings:pace-note", 1, 1, (g, w, h) => {
      paragraph(g, PACE_HELP[this.shell.settings.pace], SPACE.xs, h / 2, w - 2 * SPACE.xs, {
        size: TYPE.min, ink: "soft", weight: 400, leading: 1.1, lines: 2,
      });
    }, this.#column) : undefined;
    if (note) note.hittable = false;
    const explain = () => {
      if (note) {
        note.invalidate();
        widget.semantic = { description: PACE_HELP[this.shell.settings.pace] };
      }
    };
    explain();
    const save = (index: number) => {
      this.#set(id, options[index].value);
      explain();
    };
    widget.onChange = save;
    const show = (index: number) => {
      widget.onChange = null;
      widget.accessValue(index);
      widget.onChange = save;
      explain();
    };
    return {
      widget,
      reload: () => show(indexOf(options, this.shell.settings[id])),
      note,
    };
  }

  #toggle(id: BooleanSetting): Row {
    const widget = new Toggle(this.surface, id, { label: labels[id], value: this.shell.settings[id] }, this.#column);
    widget.onChange = (value) => this.#set(id, value);
    return {
      widget,
      reload: () => { widget.value = this.shell.settings[id]; },
    };
  }

  #showGroup() {
    for (const { id } of TABS) {
      for (const { widget, note } of this.#pages[id]) {
        widget.group = id;
        widget.root.visible = id === this.tab;
        if (note) note.visible = widget.root.visible;
      }
    }
    const tab = this.#tabs.widgets[this.#tabs.selected];
    if (this.surface.focus.current?.group !== "page") this.surface.focusOn(tab);
    this.#scrollTo(0, true);
  }

  #keepInView() {
    const focus = this.surface.focus.current;
    if (!focus || focus.group !== this.tab) return;
    const height = this.#clip.h;
    const offset = -this.#column.motion().dy.target;
    const note = this.#pages[this.tab].find(({ widget }) => widget === focus)?.note;
    const bottom = note && height >= focus.root.h + note.h ? note.y + note.h : focus.root.y + focus.root.h;
    this.#scrollTo(Math.max(bottom + ROW_TOP - height, Math.min(offset, focus.root.y - ROW_TOP)));
  }

  #scrollTo(offset: number, snap = false) {
    const rows = this.#pages[this.tab];
    const item = rows.at(-1);
    const last = item?.note ?? item?.widget.root;
    const content = (last ? last.y + last.h : 0) + ROW_TOP;
    const dy = -Math.max(0, Math.min(offset, content - this.#clip.h));
    const spring = this.#column.motion().dy;
    if (snap) this.#column.dy = spring.snap(dy).value;
    else spring.to(dy);
  }
}
