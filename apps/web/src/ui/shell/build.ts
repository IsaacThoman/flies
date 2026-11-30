import { Carousel, CounterChip, Dialog, Glass, Group, IconBubble, LabelPill, MOTION, SIZE, Sprite, Surface, Target, popIn, uiPreferences } from "@fly/ui";
import type { GlyphSet, IconId, Kit } from "@fly/ui";
import { MAX_PIECES, PlacementReason } from "@fly/world";
import type { BuildLesson } from "../../settings.ts";
import type { Frame } from "../../display.ts";
import type { Builder, BuildItem } from "../../tools/build.ts";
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

function groupOf(id: BuildItem) {
  if (id.startsWith("blueprint-")) return WORDS.blueprints;
  if (id === "ramp" || id === "wall") return WORDS.walls;
  if (id === "crumb" || id === "twig" || id === "leaf") return WORDS.nature;
  return WORDS.dishes;
}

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
  readonly #glass = new Glass();
  readonly #shield = new Target();
  readonly #count: CounterChip;
  readonly #countWidth: number;
  readonly #name: LabelPill;
  readonly #reason = new Group();
  readonly #reasonIcon: Sprite;
  readonly #hint: CounterChip;
  #hintLesson: BuildLesson | null = null;
  #hintWidth = 0;
  #compact = false;
  #headingSpace = 0;
  readonly #occupied = { x: 0, y: 0, w: 0, h: 0 };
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
    this.turn = bubble("turn", "rotate", WORDS.turn).place(0, 0, 48, 48);
    this.turn.root.visible = false;
    kit.layer.add(this.#tray, s.content);
    this.#tray.motion().dy.tune(MOTION.rise, MOTION.spring.damping);
    kit.layer.add(this.#glass, this.#tray);
    this.#glass.radius = 32;
    this.#glass.shadow = 0.42;
    this.#shield.owner = s.owner;
    kit.layer.add(this.#shield, this.#tray).is("build-tray");
    this.palette = new Carousel(s, "palette", { items: [], index: 0, visible: 4, strip: true }, this.#tray);
    this.palette.semantic = { name: "Build palette" };
    this.palette.onChange = () => this.#label();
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
    this.palette.setItems(ids.map((id) => ({
      id, icon: id.startsWith("blueprint-") ? id as IconId : `piece-${id}` as IconId,
      label: PIECES[id],
    })), ids.indexOf(selected));
    this.#label();
  }

  choose(index: number) {
    this.palette.choose(index);
  }

  step(direction: -1 | 1) {
    const count = this.#ids.length;
    if (count) this.choose((this.palette.index + direction + count) % count);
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
    this.marker(false, PlacementReason.Ok, 0, 0, false);
    this.hint(null, null);
  }

  #label() {
    const id = this.selected;
    if (!id) return;
    const group = groupOf(id);
    this.#name.text = this.#compact ? group : `${PIECES[id]} · ${group}`;
    const center = this.#compact ? this.#name.width / 2 : this.#tray.w / 2;
    this.#name.placeAt(center, -this.#headingSpace);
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
    const d = pointing ? 48 : 43;
    const gap = 7;
    const chip = this.#countWidth;
    const sideRoom = 2 * (Math.max(d + chip + 22, 3 * d + 2 * gap + 12));
    const alongside = pointing && !portrait && available >= sideRoom + 230;
    const compactLandscape = pointing && !portrait && !alongside;
    this.#compact = portrait || compactLandscape;
    const actionWidth = 3 * d + 2 * gap;
    const band = portrait ? available : compactLandscape ? available - actionWidth - 13 :
      Math.min(480, alongside ? available - sideRoom : available);
    const foot = height - bottom - margin;
    const rail = pointing ? 72 : 62;
    const x = compactLandscape ? left + margin : cx - band / 2;
    const y = foot - rail - (portrait ? d + 12 : 0);
    this.#tray.place(x, y, band, rail);
    this.#glass.place(0, 0, band, rail);
    this.#shield.place(0, 0, band, rail);
    this.palette.place(7, 4, band - 14, rail - 8);
    this.#headingSpace = pointing ? 38 : 34;
    this.#name.maxWidth = portrait ? band - chip - gap : band;
    this.#label();
    const controlsY = portrait ? foot - d : y + (rail - d) / 2;
    const rightEdge = width - right - margin;
    const exitX = compactLandscape ? rightEdge - d : alongside ? x - d - chip - 22 : x;
    const binX = compactLandscape ? rightEdge - d : alongside ? x + band + 12 + 2 * (d + gap) : x + band - d;
    this.exit.place(exitX, compactLandscape ? y - d - 4 : controlsY, d, d);
    this.recentre.place(left + margin, frame.safe.top + margin, d, d);
    const remoteDocked = available >= band + 2 * (chip + d + 20);
    const remoteCountX = remoteDocked ? x + band + 12 : cx - chip / 2;
    const countX = exitX + d + gap;
    const chipX = compactLandscape ? exitX - gap - chip : portrait ? x + band - chip : pointing ? countX : remoteCountX;
    const chipY = this.#compact ? y - this.#headingSpace : pointing ? controlsY + (d - 31) / 2 : remoteDocked ? y + 16 : y - 69;
    this.#count.place(chipX, chipY, chip, 31);
    this.undo.place(binX - 2 * (d + gap), controlsY, d, d);
    this.redo.place(binX - d - gap, controlsY, d, d);
    if (pointing) this.bin.place(binX, controlsY, d, d);
    else this.bin.place(chipX + chip + 8, chipY + (31 - d) / 2, d, d);
    this.#worldBottom = y - this.#headingSpace;
    this.#occupied.y = Math.min(this.#worldBottom, this.exit.root.y);
    this.#occupied.w = width;
    this.#occupied.h = height - this.#occupied.y;
    this.away.layout(width, height, frame.safe);
  }

  /** The overlay follows a projected ghost using two quads; its atlas art stays put. */
  marker(visible: boolean, reason: PlacementReason, x: number, y: number, turn: boolean) {
    const frame = this.#frame;
    const showReason = visible && reason !== PlacementReason.Ok;
    if (showReason && (!this.#reason.visible || this.#lastReason !== reason)) {
      this.#lastReason = reason;
      this.#reasonIcon.image = this.surface.kit.icon(REASONS[reason]);
      popIn(this.#reason, 0.78, MOTION.spring.response, MOTION.spring.damping);
    }
    this.#reason.visible = showReason;
    this.palette.semantic!.description = visible ? REASON_TEXT[reason] : undefined;
    this.turn.root.visible = visible && turn && this.#pointing;
    if (!visible || !frame) return;
    const { width } = frame.design;
    const safe = frame.safe;
    const side = x > width / 2 ? -1 : 1;
    const top = Math.max(safe.top + 8, Math.min(this.#worldBottom - 52, y - 39));
    if (this.#reason.visible) {
      this.#reason.place(Math.max(safe.left + 4, Math.min(width - safe.right - 39, x + side * 40 - 16)), top - 8, 35, 35);
    }
    if (this.turn.root.visible) this.turn.root.place(Math.max(safe.left + 4, Math.min(width - safe.right - 52, x - side * 33 - 24)), top, 48, 48);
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
    this.exit.root.visible = this.undo.root.visible = this.redo.root.visible = this.recentre.root.visible = pointing;
    this.surface.showFocus(!pointing && this.#shown);
    this.surface.update(dt);
    if (!this.#shown && this.surface.root.opacity < 0.002) this.surface.root.visible = false;
  }
}
