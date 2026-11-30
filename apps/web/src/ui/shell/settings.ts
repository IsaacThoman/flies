import { Group, IconBubble, ListRow, MOTION, Panel, SIZE, SPACE, Stepper, Tabs, Toggle, indexOf } from "@fly/ui";
import type { Kit, Option, TabItem, Widget } from "@fly/ui";
import type { RemoteButton } from "@fly/contracts";
import type { AccessibleItem } from "../../accessibility/model.ts";
import type { Frame } from "../../display.ts";
import { PLACES } from "../../places/catalog.ts";
import { WALLPAPER_DELAYS } from "../../settings.ts";
import type { Settings } from "../../settings.ts";
import type { Point, SettingsPage, Shell } from "../screens/types.ts";
import { STRINGS } from "../strings.ts";
import { KitScreen } from "./screen.ts";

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

type Row = {
  /** A kit row: one line, or its label over its control where the panel is narrow (a phone held upright). */
  widget: Widget & { heightFor(width: number): number };
  read: () => AccessibleItem;
  set: (index?: number) => void;
  reload?: () => void;
};
type BooleanSetting = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings];

export class SettingsScreen extends KitScreen {
  readonly id = "settings" as const;
  readonly #panel: Panel;
  readonly #tabs: Tabs;
  readonly #back: IconBubble;
  readonly #clip: Group;
  readonly #column: Group;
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

    // The surface's ring uses screen coordinates. Clip it with the rows only while it follows one.
    kit.layer.remove(this.surface.ring);
    this.#ringClip = kit.layer.add(new Group(), this.surface.root);
    kit.layer.add(this.surface.ring, this.#ringClip);

    const about = new ListRow(this.surface, "about", { label: labels.about, chevron: true }, this.#column);
    about.onActivate = () => shell.open("about");
    // Where the fly's record lives, where there's a choice (iCloud on Apple devices) or a transfer.
    const sync = (shell.syncActions?.().length ?? 0) > 0 ? new ListRow(this.surface, "sync", { label: STRINGS.sync.row, chevron: true }, this.#column) : null;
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
        ...(shell.weatherOutside ? [this.#toggle("realWeather")] : []),
        this.#choice("pace", [
          { value: "lively", label: values.lively }, { value: "natural", label: values.natural },
        ]),
        ...(PLACES.length > 1 ? [this.#choice("place", PLACES.map((place) => ({ value: place.id, label: place.name })))] : []),
        ...(shell.maxFlies > 1 ? [this.#choice("flies", Array.from({ length: shell.maxFlies }, (_, i) => ({ value: i + 1, label: String(i + 1) })))] : []),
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
        { widget: about, read: () => ({ id: about.id, name: about.label, kind: "action" }), set: () => about.select() },
        ...(sync ? [{ widget: sync, read: () => ({ id: sync.id, name: sync.label, kind: "action" as const }), set: () => sync.select() }] : []),
      ],
    };
    this.#showGroup();
    this.#tabs.onChange = () => this.#showGroup();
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
    const portrait = width < height;
    const margin = portrait ? SPACE.sm : SPACE.lg;
    const w = Math.min(556, Math.max(1, width - 2 * margin));
    const h = Math.min(620, Math.max(1, height - 2 * margin));
    const x = safe.left + (width >= 960 ? width - w - margin : (width - w) / 2);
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
    const clipH = Math.max(1, h - rowsY - SPACE.md);
    this.#clip.place(0, rowsY, w, clipH);
    // The ring keeps the same origin as the surface, while the clip starts at the panel's rows.
    this.#ringClip.place(x, y + rowsY, w, clipH);
    const ring = this.surface.ring;
    // Surface.update positions the ring in surface space.
    ring.motion().dx.snap(-x);
    ring.motion().dy.snap(-(y + rowsY));

    for (const { id } of TABS) {
      const rows = this.#pages[id];
      const rowW = Math.max(1, w - 2 * (pad + SPACE.sm));
      let top = ROW_TOP;
      for (const { widget } of rows) {
        const h = widget.heightFor(rowW);
        widget.place(pad + SPACE.sm, top, rowW, h);
        top += h + ROW_GAP;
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
    return super.update(dt);
  }

  publish(d: DOMStringMap) {
    d.tab = this.tab;
  }

  accessItems(): AccessibleItem[] {
    return [
      { id: "page", name: labels.page, kind: "choice", value: this.#tabs.selected, options: TABS.map((tab) => tab.label) },
      ...this.#pages[this.tab].map((row) => row.read()),
    ];
  }

  access(id: string, value?: number) {
    if (value !== undefined && !Number.isInteger(value)) return;
    if (id === "page") {
      const index = value ?? (this.#tabs.selected + 1) % TABS.length;
      if (!TABS[index]) return;
      const wasOnTabs = this.surface.focus.current?.group === "page";
      this.#tabs.selected = index;
      if (wasOnTabs) this.surface.focusOn(this.#tabs.widgets[index]);
      this.shell.menuChanged?.();
      return;
    }
    this.#pages[this.tab].find(({ widget }) => widget.id === id)?.set(value);
  }

  focusItem(id: string) {
    const target = id === "page" ? this.#tabs.widgets[this.#tabs.selected] : this.#pages[this.tab].find(({ widget }) => widget.id === id)?.widget;
    if (!target) return;
    this.surface.focusOn(target);
    this.surface.showFocus(true);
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
    const save = (index: number) => this.#set(id, options[index].value);
    widget.onChange = save;
    // The kit's stepper exposes its index through steps. Keep intermediate indices out of the settings.
    const show = (index: number) => {
      widget.onChange = null;
      const delta = index - widget.index;
      for (let i = 0; i < Math.abs(delta); i++) widget.arrow(delta > 0 ? "right" : "left", false);
      widget.onChange = save;
    };
    return {
      widget,
      read: () => ({ id, name: widget.label, kind: "choice", value: widget.index, options: [...choices] }),
      set: (index) => {
        if (index === undefined) widget.select();
        else if (options[index]) {
          show(index);
          save(index);
        }
      },
      reload: () => show(indexOf(options, this.shell.settings[id])),
    };
  }

  #toggle(id: BooleanSetting): Row {
    const widget = new Toggle(this.surface, id, { label: labels[id], value: this.shell.settings[id] }, this.#column);
    widget.onChange = (value) => this.#set(id, value);
    return {
      widget,
      read: () => ({ id, name: widget.label, kind: "choice", value: Number(widget.value), options: [values.off, values.on] }),
      set: (index) => {
        if (index === undefined) widget.select();
        else if (index === 0 || index === 1) widget.value = index === 1;
      },
      reload: () => { widget.value = this.shell.settings[id]; },
    };
  }

  #showGroup() {
    for (const { id } of TABS) {
      for (const { widget } of this.#pages[id]) {
        widget.group = id;
        widget.root.visible = id === this.tab;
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
    this.#scrollTo(Math.max(focus.root.y + focus.root.h + ROW_TOP - height, Math.min(offset, focus.root.y - ROW_TOP)));
  }

  #scrollTo(offset: number, snap = false) {
    const rows = this.#pages[this.tab];
    const last = rows[rows.length - 1]?.widget.root;
    const content = (last ? last.y + last.h : 0) + ROW_TOP;
    const dy = -Math.max(0, Math.min(offset, content - this.#clip.h));
    const spring = this.#column.motion().dy;
    if (snap) this.#column.dy = spring.snap(dy).value;
    else spring.to(dy);
  }
}
