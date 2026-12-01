import { Button, Carousel, CounterChip, Dialog, Glass, Group, IconBubble, LabelPill, MOTION, SIZE, SPACE, Sprite, Surface, Target, TYPE, popIn, uiPreferences } from "@fly/ui";
import type { GlyphSet, IconId, Kit } from "@fly/ui";
import { MAX_PIECES, PIECE_KINDS, PlacementReason } from "@fly/world";
import { sealOf, UNLOCKS } from "../../notebook/notebook.ts";
import type { Notebook, Seal } from "../../notebook/notebook.ts";
import type { BuildLesson } from "../../settings.ts";
import type { Frame } from "../../display.ts";
import type { Aim, Builder, BuildItem } from "../../tools/build.ts";
import { BLUEPRINT_IDS } from "../../tools/blueprints.ts";
import { sealCount, sealDescription, sealMomentIcon } from "../seals.ts";
import { STRINGS } from "../strings.ts";

const WORDS = STRINGS.build;
const PIECES = STRINGS.notebook.kit;

const REASONS: Record<Exclude<PlacementReason, "ok">, IconId> = {
  fly: "blocked-fly", food: "blocked-food", slope: "blocked-slope", edge: "blocked-edge",
  overlap: "blocked-overlap", full: "blocked-full", "away-from-home": "place-house", locked: "lock",
};

const REASON_TEXT: Record<PlacementReason, string> = {
  ok: "Ready", fly: "A fly is in the way", food: "Food is in the way", slope: "The surface is too steep",
  edge: "Off the building surface", overlap: "Another piece is in the way", full: "The table is full",
  "away-from-home": "Build at home", locked: "This piece is locked",
};

// The same glyph for the same button wherever the game teaches it (game.ts #teach, ui/shell/hud.ts selectGlyph): Select is the
// remote's clickpad lit, A, Enter; Up and Down are the remote's, the pad's d-pad and the keyboard's arrows.
const HINT_GLYPHS = {
  "build-choose": ["remote-right", "pad-dpad", "key-arrows"],
  "build-place": ["remote-press", "pad-a", "key-enter"],
  "build-turn": ["remote-up", "pad-dpad", "key-arrows"],
  "build-pick-up": ["remote-press", "pad-a", "key-enter"],
  "build-remove": ["remote-down", "pad-dpad", "key-arrows"],
  "build-undo": ["remote-play-pause", "pad-y", "key-space"],
  "build-exit": ["remote-back", "pad-b", "key-escape"],
} as const satisfies Record<BuildLesson, readonly IconId[]>;
const HINT_ICON = 34;
const HINT_HEIGHT = 42;
const LOCK_ICON = 12;

const GROUPS = [
  { id: "dishes", short: "Dishes" },
  { id: "nature", short: "Nature" },
  { id: "walls", short: "Walls" },
  { id: "blueprints", short: "Plans" },
] as const;

function groupOf(id: BuildItem) {
  if (id.startsWith("blueprint-")) return 3;
  if (id === "ramp" || id === "wall") return 2;
  if (id === "crumb" || id === "twig" || id === "leaf") return 1;
  return 0;
}

const FIRST_BLUEPRINT = UNLOCKS.flatMap(({ ids }) => ids).find((id) => id.startsWith("blueprint-"));

const GROUP_TOTALS = GROUPS.map((_, group) => [...PIECE_KINDS, ...BLUEPRINT_IDS].filter((id) => groupOf(id) === group).length);

export class BuildPalette {
  readonly surface: Surface;
  readonly palette: Carousel;
  readonly away: Dialog;
  readonly exit: IconBubble;
  readonly turn: IconBubble;
  readonly bin: IconBubble;
  readonly undo: IconBubble;
  readonly redo: IconBubble;
  readonly recentre: IconBubble;
  readonly #tray = new Group();
  readonly #strip = new Group();
  readonly #glass = new Glass();
  readonly #shield = new Target();
  readonly #count: CounterChip;
  readonly #countWidth: number;
  readonly #name: LabelPill;
  readonly #tabs: readonly Button[];
  readonly #previous: IconBubble;
  readonly #next: IconBubble;
  #groupCounts = GROUP_TOTALS.map(() => 0);
  #targetKind: BuildItem | null = null;
  #targetVerb = "";
  onChoose: (() => void) | null = null;
  readonly #reason = new Group();
  readonly #reasonIcon: Sprite;
  readonly #hint: CounterChip;
  #hintLesson: BuildLesson | null = null;
  #hintWidth = 0;
  #notebook: Notebook | null = null;
  #notebookRevision = -1;
  #blueprintSeal?: Seal;
  #headingSpace = 0;
  readonly #occupied = { x: 0, y: 0, w: 0, h: 0 };
  #nameX = 0;
  #worldBottom = 0;
  #frame: Frame | null = null;
  #pointing = false;
  #shown = false;
  #ids: readonly BuildItem[] = [];
  #itemsText = "";
  #glyphs: GlyphSet | null = null;
  #lastReason: PlacementReason = PlacementReason.Ok;
  #shownCount = -1;

  constructor(kit: Kit) {
    this.surface = new Surface(kit, "build-mode", "none");
    const s = this.surface;
    s.root.visible = false;
    s.root.opacity = 0;
    s.root.motion().opacity.tune(MOTION.fade);
    const bubble = (id: string, icon: IconId, label?: string) => new IconBubble(s, id, { icon, label, labelAbove: true });
    // World markers sit behind the tray so their targets never steal a palette drag.
    kit.layer.add(this.#reason, s.content);
    const reasonGlass = new Glass();
    reasonGlass.radius = 17.5;
    kit.layer.add(reasonGlass, this.#reason).place(0, 0, 35, 35);
    this.#reasonIcon = kit.layer.sprite(kit.icon("blocked-edge"), this.#reason).place(4, 4, 27, 27);
    this.#reason.visible = false;
    kit.layer.add(this.#tray, s.content);
    this.#tray.motion().dy.tune(MOTION.rise, MOTION.spring.damping);
    kit.layer.add(this.#glass, this.#tray);
    this.#glass.radius = 32;
    this.#glass.shadow = 0.42;
    this.#shield.owner = s.owner;
    kit.layer.add(this.#shield, this.#tray).is("build-tray");
    this.#strip.clipChildren = true;
    kit.layer.add(this.#strip, this.#tray);
    this.palette = new Carousel(s, "palette", { items: [], index: 0, visible: 4, strip: true, peek: true }, this.#strip);
    this.palette.semantic = { name: "Build palette" };
    this.palette.onChange = () => this.#label();
    this.#tabs = GROUPS.map(({ id }, group) => {
      const tab = new Button(s, `group-${id}`, { labelSize: TYPE.min, iconSize: LOCK_ICON }, this.#tray);
      tab.semantic = { kind: "tab", name: WORDS[id], group: "Piece groups" };
      tab.onActivate = () => {
        const index = this.#ids.findIndex((id) => groupOf(id) === group);
        if (index < 0) return;
        this.onChoose?.();
        this.choose(index);
        this.surface.focusOn(this.palette);
      };
      return tab;
    });
    this.#previous = new IconBubble(s, "palette-prev", { icon: "chevron-left" }, this.#tray);
    this.#next = new IconBubble(s, "palette-next", { icon: "chevron-right" }, this.#tray);
    this.#previous.semantic = { name: "Previous piece" };
    this.#next.semantic = { name: "Next piece" };
    this.#previous.onActivate = () => { this.onChoose?.(); this.step(-1); };
    this.#next.onActivate = () => { this.onChoose?.(); this.step(1); };
    this.turn = bubble("turn", "rotate", WORDS.turn);
    this.turn.semantic = { name: WORDS.turn };
    this.#name = new LabelPill(kit, s.owner, "selection", this.#tray);
    this.#name.show(true);
    this.#count = new CounterChip(s, "count", { text: `0/${MAX_PIECES}` });
    this.#count.semantic = { name: "Pieces placed" };
    this.#countWidth = CounterChip.widthFor(kit, { text: `${MAX_PIECES}/${MAX_PIECES}` }) + 4;
    this.exit = bubble("exit", "back", WORDS.exit);
    this.exit.semantic = { name: "Exit Build" };
    this.undo = bubble("undo", "undo", WORDS.undo);
    this.redo = bubble("redo", "redo", WORDS.redo);
    this.bin = bubble("bin", "bin", WORDS.bin);
    this.recentre = bubble("recentre", "frame-follow", WORDS.recentre);
    this.#hint = new CounterChip(s, "hint", { icon: "remote-press", iconSize: HINT_ICON, text: "" });
    this.#hint.root.visible = false;
    this.away = new Dialog(kit, "build-away");
  }

  get pane() { return this.#occupied; }
  get selected() { return this.#ids[this.palette.index]; }
  get items() { return this.#itemsText; }
  get visibleHint() { return this.#hint.root.visible ? this.#hintLesson : null; }

  offer(builder: Builder) {
    const ids = [...builder.availablePieces(), ...builder.availableBlueprints()];
    const key = ids.join(" ");
    if (key === this.#itemsText) return;
    const selected = this.selected;
    this.#itemsText = key;
    this.#ids = ids;
    this.#groupCounts = GROUPS.map((_, group) => ids.filter((id) => groupOf(id) === group).length);
    this.palette.setItems(ids.map((id) => ({
      id, icon: id.startsWith("blueprint-") ? id as IconId : `piece-${id}` as IconId,
      label: PIECES[id],
    })), ids.indexOf(selected));
    this.#tabLabels();
    this.#label();
  }

  updateBlueprintSeal(notebook: Notebook) {
    if (this.#notebook === notebook && this.#notebookRevision === notebook.revision) return;
    this.#notebook = notebook;
    this.#notebookRevision = notebook.revision;
    const previous = this.#blueprintSeal;
    this.#blueprintSeal = FIRST_BLUEPRINT ? sealOf(notebook.state, FIRST_BLUEPRINT) : undefined;
    if (previous?.have !== this.#blueprintSeal?.have || previous?.moment !== this.#blueprintSeal?.moment) this.#tabLabels();
  }

  choose(index: number) {
    this.palette.choose(index);
  }

  /** Where a piece or blueprint is in the palette, or -1. */
  indexOf(id: string) {
    return this.#ids.indexOf(id as BuildItem);
  }

  step(direction: -1 | 1, wrap = true) {
    const count = this.#ids.length;
    const next = this.palette.index + direction;
    if (count) this.choose(wrap ? (next + count) % count : next);
  }

  stepGroup(direction: -1 | 1) {
    const item = this.selected;
    if (!item) return;
    const current = groupOf(item);
    for (let i = 1; i < GROUPS.length; i++) {
      const group = (current + i * direction + GROUPS.length) % GROUPS.length;
      const index = this.#ids.findIndex((id) => groupOf(id) === group);
      if (index < 0) continue;
      this.choose(index);
      return;
    }
  }

  show() {
    this.#shown = true;
    const root = this.surface.root;
    root.visible = true;
    root.motion().opacity.to(1);
    this.#tray.motion().dy.snap(38).to(0);
    this.surface.focusOn(this.palette);
  }

  hide() {
    this.#shown = false;
    this.surface.showFocus(false);
    this.surface.root.motion().opacity.to(0);
    this.#tray.motion().dy.to(uiPreferences.reduceMotion ? 0 : 38);
    this.marker(false, PlacementReason.Ok, 0, 0);
    this.aimLabel(null, false);
    this.hint(null, null);
  }

  aimLabel(aim: Aim | null, removing: boolean, moving = false, cueInWorld = false) {
    const target = aim?.showing === "target";
    const verb = target ? (cueInWorld ? "" : removing ? WORDS.bin : WORDS.pickUp)
      : aim?.showing === "piece" && moving ? WORDS.move : "";
    const kind = aim && (target || verb) ? aim.piece.kind : null;
    if (verb === this.#targetVerb && kind === this.#targetKind) return;
    this.#targetVerb = verb;
    this.#targetKind = kind;
    this.surface.showFocus(!this.#pointing && this.#shown && !kind);
    this.#label();
  }

  #tabLabels() {
    for (const [group, tab] of this.#tabs.entries()) {
      const spec = GROUPS[group];
      const full = WORDS[spec.id];
      const count = GROUP_TOTALS[group] - this.#groupCounts[group];
      const sealed = this.#groupCounts[group] === 0;
      // Sealed blueprints show the moment that opens the next one and the count, where the tab has room.
      const seal = sealed && spec.id === "blueprints" ? this.#blueprintSeal : undefined;
      const route = seal && `${spec.short} ${sealCount(seal)}`;
      const sealFits = !!route && tab.fitsLabel(route);
      tab.icon = seal && sealFits ? sealMomentIcon(seal) : sealed ? "lock" : undefined;
      tab.label = route && sealFits ? route
        : sealed && tab.fitsLabel(`${full} ${count}`) ? `${full} ${count}`
        : sealed && tab.fitsLabel(`${spec.short} ${count}`) ? `${spec.short} ${count}`
        : tab.fitsLabel(full) ? full : spec.short;
      tab.enabled = !sealed;
      tab.semantic!.description = seal ? sealDescription(seal) : count > 0 ? `${count} locked` : undefined;
    }
  }

  #label() {
    const id = this.selected;
    if (!id) return;
    const name = PIECES[this.#targetKind ?? id];
    this.#name.text = this.#targetVerb ? `${this.#targetVerb} · ${name}` : name;
    this.#name.placeAt(this.#nameX, -this.#headingSpace);
    const selectedGroup = groupOf(id);
    for (const [group, tab] of this.#tabs.entries()) {
      tab.glass.jelly = group === selectedGroup && !this.#targetKind;
      tab.semantic!.selected = group === selectedGroup;
    }
  }

  layout(frame: Frame, pointing: boolean) {
    this.#frame = frame;
    this.#pointing = pointing;
    const { width, height } = frame.design;
    const { left, right, bottom } = frame.safe;
    const cx = (width + left - right) / 2;
    const margin = frame.coarse || (pointing && Math.min(width, height) < 440) ? 8 : Math.max(14, height * 0.05);
    const available = width - left - right - 2 * margin;
    const portrait = pointing && height > width;
    const compactPortrait = portrait && available < 325;
    const d = compactPortrait ? SIZE.target : pointing ? 48 : 43;
    const gap = compactPortrait ? 6 : 7;
    const chip = this.#countWidth;
    const sideRoom = 2 * (Math.max(d + chip + 22, 4 * d + 3 * gap + 12));
    const alongside = pointing && !portrait && available >= sideRoom + 230;
    const compactLandscape = pointing && !portrait && !alongside;

    const actionWidth = 3 * d + 2 * gap;
    const band = portrait ? available : compactLandscape ? available - actionWidth - 13 :
      Math.min(500, alongside ? available - sideRoom : available);
    const foot = height - bottom - margin;
    const rail = compactPortrait ? 52 : pointing ? 72 : 62;
    const x = compactLandscape ? left + margin : cx - band / 2;
    const y = foot - rail - (portrait ? d + (compactPortrait ? 6 : 12) : 0);
    this.#tray.place(x, y, band, rail);
    this.#glass.place(0, 0, band, rail);
    this.#shield.place(0, 0, band, rail);
    const browse = band < 340 ? SIZE.target : 38;
    const stripW = band - 2 * browse - 8;
    this.#strip.place(browse + 4, 0, stripW, rail);
    this.palette.place(1, 4, stripW - 2, rail - 8);
    this.#previous.place(4, (rail - browse) / 2, browse, browse);
    this.#next.place(band - browse - 4, (rail - browse) / 2, browse, browse);
    const tabHeight = pointing ? 36 : 30;
    const tabWidth = (band - 3 * SPACE.xs) / 4;
    let tabX = 0;
    this.#tabs.forEach((tab, i) => {
      const w = tabWidth + (band < 250 ? i < 2 ? -2 : 2 : 0);
      tab.place(tabX, -tabHeight - SPACE.xs, w, tabHeight);
      tabX += w + SPACE.xs;
    });
    this.#headingSpace = tabHeight + SIZE.labelPill + (compactPortrait ? 7 : 10);
    this.#nameX = portrait && !compactPortrait ? (band + chip + gap) / 2 : band / 2;
    this.#name.maxWidth = portrait && !compactPortrait ? band - chip - gap : band;
    this.#tabLabels();
    this.#label();
    this.#tabs.forEach((tab, i) => tab.place(i * (tabWidth + 4), -tabHeight - 4, tabWidth, tabHeight));
    const controlsY = portrait ? foot - d : y + (rail - d) / 2;
    const rightEdge = width - right - margin;
    const exitX = compactLandscape ? rightEdge - d : alongside ? x - d - chip - 22 : x;
    const binX = compactLandscape ? rightEdge - d : alongside ? x + band + 12 + 3 * (d + gap) : x + band - d;
    this.exit.place(exitX, compactLandscape ? y - d - 4 : controlsY, d, d);
    this.recentre.place(left + margin, frame.safe.top + margin, d, d);
    const remoteDocked = available >= band + 2 * (chip + d + 20);
    const remoteCountX = remoteDocked ? x + band + 12 : cx - chip / 2;
    const countX = exitX + d + gap;
    const chipX = compactLandscape || compactPortrait ? rightEdge - chip : portrait ? x : pointing ? countX : remoteCountX;
    const chipY = compactPortrait ? frame.safe.top + margin + (d - 31) / 2 : compactLandscape ? y - d - 41 : portrait ? y - this.#headingSpace : pointing ? controlsY + (d - 31) / 2 : remoteDocked ? y + 16 : y - this.#headingSpace - 37;
    this.#count.place(chipX, chipY, chip, 31);
    this.undo.place(binX - 2 * (d + gap), controlsY, d, d);
    this.redo.place(binX - d - gap, controlsY, d, d);
    this.turn.place(compactLandscape ? binX - 2 * (d + gap) : binX - 3 * (d + gap), compactLandscape ? y - d - 4 : controlsY, d, d);
    if (pointing) this.bin.place(binX, controlsY, d, d);
    else this.bin.place(chipX + chip + 8, chipY + (31 - d) / 2, d, d);
    this.#worldBottom = y - this.#headingSpace;
    this.#occupied.y = Math.min(this.#worldBottom, this.exit.root.y);
    this.#occupied.w = width;
    this.#occupied.h = height - this.#occupied.y;
    this.away.layout(width, height, frame.safe);
  }

  /** The overlay follows a projected ghost using two quads; its atlas art stays put. */
  marker(visible: boolean, reason: PlacementReason, x: number, y: number) {
    const frame = this.#frame;
    const showReason = visible && reason !== PlacementReason.Ok;
    if (showReason && (!this.#reason.visible || this.#lastReason !== reason)) {
      this.#lastReason = reason;
      this.#reasonIcon.image = this.surface.kit.icon(REASONS[reason]);
      popIn(this.#reason, 0.78, MOTION.spring.response, MOTION.spring.damping);
    }
    this.#reason.visible = showReason;
    this.palette.semantic!.description = visible ? REASON_TEXT[reason] : undefined;
    if (!visible || !frame) return;
    const { width } = frame.design;
    const safe = frame.safe;
    const side = x > width / 2 ? -1 : 1;
    const top = Math.max(safe.top + 8, Math.min(this.#worldBottom - 52, y - 39));
    if (this.#reason.visible) {
      this.#reason.place(Math.max(safe.left + 4, Math.min(width - safe.right - 39, x + side * 40 - 16)), top - 8, 35, 35);
    }
  }

  hint(lesson: BuildLesson | null, glyphs: GlyphSet | null, x = 0, y = 0, atGhost = false) {
    const frame = this.#frame;
    const root = this.#hint.root;
    root.visible = !!lesson && !!glyphs && !!frame && !this.#pointing;
    if (!root.visible || !lesson || !glyphs || !frame) return;
    if (lesson !== this.#hintLesson || glyphs !== this.#glyphs) {
      this.#hintLesson = lesson;
      this.#glyphs = glyphs;
      const icon = HINT_GLYPHS[lesson][glyphs === "remote" ? 0 : glyphs === "pad" ? 1 : 2];
      const text = WORDS.hints[lesson];
      this.#hintWidth = CounterChip.widthFor(this.surface.kit, { icon, iconSize: HINT_ICON, text }) + 8;
      this.#hint.icon = icon;
      this.#hint.text = text;
      this.#hint.place(0, 0, this.#hintWidth, HINT_HEIGHT);
      popIn(root, 0.88, MOTION.spring.response, MOTION.spring.damping);
    }
    const { left, right, top } = frame.safe;
    const near = atGhost && lesson !== "build-choose" && lesson !== "build-exit";
    const hintX = near ? (x > frame.design.width / 2 ? x - this.#hintWidth - 24 : x + 24) : this.#tray.x;
    const hintY = near ? y - HINT_HEIGHT - 32 : this.#worldBottom - HINT_HEIGHT - SIZE.labelPill - 12;
    root.x = Math.max(left + 12, Math.min(frame.design.width - right - this.#hintWidth - 12, hintX));
    root.y = Math.max(top + 12, Math.min(this.#worldBottom - HINT_HEIGHT - 8, hintY));
  }

  update(dt: number, pointing: boolean, builder: Builder, removing: boolean, overBin: boolean) {
    this.away.update(dt);
    if (!this.surface.root.visible) return;
    if (pointing !== this.#pointing && this.#frame) this.layout(this.#frame, pointing);
    const count = builder.count;
    if (count !== this.#shownCount) {
      this.#shownCount = count;
      this.#count.text = `${count}/${MAX_PIECES}`;
    }
    this.undo.enabled = builder.canUndo;
    this.redo.enabled = builder.canRedo;
    this.bin.enabled = count > 0;
    this.bin.glass.jelly = removing || overBin;
    this.bin.root.visible = pointing || removing;
    this.turn.enabled = !removing;
    this.exit.root.visible = this.undo.root.visible = this.redo.root.visible = pointing;
    this.turn.root.visible = this.recentre.root.visible = pointing;
    this.#previous.root.visible = this.#next.root.visible = this.#ids.length > 1;
    this.surface.showFocus(!pointing && this.#shown && !this.#targetKind);
    this.surface.update(dt);
    if (!this.#shown && this.surface.root.opacity < 0.002) this.surface.root.visible = false;
  }
}
