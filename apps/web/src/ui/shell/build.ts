import { Carousel, CounterChip, Dialog, Glass, Group, IconBubble, LabelPill, MOTION, Sprite, Surface, Target, popIn } from "@fly/ui";
import type { GlyphSet, IconId, Kit } from "@fly/ui";
import { MAX_PIECES, PlacementReason } from "@fly/world";
import type { Frame } from "../../display.ts";
import type { Builder, BuildItem } from "../../tools/build.ts";
import { STRINGS } from "../strings.ts";

const WORDS = STRINGS.build;
const PIECES = STRINGS.notebook.kit;

const REASONS: Record<Exclude<PlacementReason, "ok">, IconId> = {
  fly: "blocked-fly", food: "blocked-food", slope: "blocked-slope", edge: "blocked-edge",
  overlap: "blocked-overlap", full: "blocked-full", "away-from-home": "place-house", locked: "lock",
};

const HINTS = {
  remote: ["remote-left", "remote-click", "remote-up", "remote-down", "remote-play-pause", "remote-back"],
  pad: ["remote-left", "pad-a", "remote-up", "remote-down", "pad-y", "pad-b"],
  keys: ["remote-left", "key-enter", "remote-up", "remote-down", "key-space", "key-escape"],
} as const satisfies Record<GlyphSet, readonly IconId[]>;
const ACTIONS = ["remote-right", "slot-build", "rotate", "bin", "undo", "back"] as const;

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
  readonly #tray = new Group();
  readonly #glass = new Glass();
  readonly #shield = new Target();
  readonly #count: CounterChip;
  readonly #countWidth: number;
  readonly #name: LabelPill;
  readonly #reason = new Group();
  readonly #reasonIcon: Sprite;
  readonly #hints = new Group();
  readonly #hintGlyphs;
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
    this.palette.onChange = () => this.#label();
    this.#name = new LabelPill(kit, s.owner, "selection", this.#tray);
    this.#name.show(true);
    this.#count = new CounterChip(s, "count", { text: `0/${MAX_PIECES}` });
    this.#countWidth = CounterChip.widthFor(kit, { text: `${MAX_PIECES}/${MAX_PIECES}` }) + 4;
    this.exit = bubble("exit", "back", WORDS.exit);
    this.undo = bubble("undo", "undo", WORDS.undo);
    this.redo = bubble("redo", "redo", WORDS.redo);
    this.bin = bubble("bin", "bin", WORDS.bin);
    kit.layer.add(this.#hints, s.content);
    const hintGlass = new Glass();
    hintGlass.radius = 17;
    hintGlass.shadow = 0.4;
    kit.layer.add(hintGlass, this.#hints).place(0, 0, 264, 34);
    this.#hintGlyphs = ACTIONS.map((action, i) => {
      const x = 8 + i * 42;
      const glyph = kit.layer.sprite(kit.icon(HINTS.remote[i]), this.#hints).place(x, 6, 22, 22);
      kit.layer.sprite(kit.icon(action), this.#hints).place(x + 21, 9, 17, 17);
      return glyph;
    });
    this.away = new Dialog(kit, "build-away");
  }

  get selected() { return this.#ids[this.palette.index]; }
  get items() { return this.#itemsText; }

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
    this.#tray.motion().dy.to(38);
    this.marker(false, PlacementReason.Ok, 0, 0, false);
  }

  #label() {
    const id = this.selected;
    if (!id) return;
    const group = groupOf(id);
    this.#name.text = `${PIECES[id]} · ${group}`;
    this.#name.placeAt(this.#tray.w / 2, -34);
  }

  layout(frame: Frame, pointing: boolean) {
    this.#frame = frame;
    this.#pointing = pointing;
    const { width, height } = frame.design;
    const { left, right, top, bottom } = frame.safe;
    const cx = (width + left - right) / 2;
    const margin = frame.coarse ? 9 : Math.max(14, height * 0.05);
    const available = width - left - right - 2 * margin;
    const sideRoom = 2 * (3 * 43 + 22);
    const alongside = pointing && available >= sideRoom + 246;
    const band = Math.min(480, alongside ? available - sideRoom : available);
    const foot = height - bottom - margin;
    const x = cx - band / 2;
    const y = foot - 62;
    this.#tray.place(x, y, band, 62);
    this.#glass.place(0, 0, band, 62);
    this.#shield.place(0, 0, band, 62);
    this.palette.place(7, 4, band - 14, 54);
    this.#name.maxWidth = band;
    this.#label();
    const d = 43;
    const chip = this.#countWidth;
    const controlsY = alongside ? y + 9 : y - 85;
    const exitX = alongside ? x - d - chip - 22 : x + 2;
    const binX = alongside ? x + band + 12 + 2 * (d + 5) : x + band - d - 2;
    this.exit.place(exitX, controlsY, d, d);
    const remoteDocked = available >= band + 2 * (chip + d + 20);
    const remoteCountX = remoteDocked ? x + band + 12 : cx - chip / 2;
    const countX = exitX + d + 9;
    const separateCount = pointing && !alongside && countX + chip + 8 > binX - 2 * (d + 5);
    const chipX = separateCount ? x + band - chip : pointing ? countX : remoteCountX;
    const chipY = separateCount ? controlsY - 38 : pointing ? controlsY + 6 : remoteDocked ? y + 16 : y - 69;
    this.#count.place(chipX, chipY, chip, 31);
    this.undo.place(binX - 2 * (d + 5), controlsY, d, d);
    this.redo.place(binX - d - 5, controlsY, d, d);
    if (pointing) this.bin.place(binX, controlsY, d, d);
    else this.bin.place(chipX + chip + 8, chipY + (31 - d) / 2, d, d);
    this.#hints.place(cx - 132, top + margin, 264, 34);
    this.#hints.scale = Math.min(1, available / 264);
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
    this.turn.root.visible = visible && turn && this.#pointing;
    if (!visible || !frame) return;
    const { width } = frame.design;
    const safe = frame.safe;
    const side = x > width / 2 ? -1 : 1;
    const top = Math.max(safe.top + 8, Math.min(this.#tray.y - 78, y - 39));
    if (this.#reason.visible) {
      this.#reason.place(Math.max(safe.left + 4, Math.min(width - safe.right - 39, x + side * 40 - 16)), top - 8, 35, 35);
    }
    if (this.turn.root.visible) this.turn.root.place(Math.max(safe.left + 4, Math.min(width - safe.right - 52, x - side * 33 - 24)), top, 48, 48);
  }

  update(dt: number, pointing: boolean, builder: Builder, removing: boolean, overBin: boolean, hints: GlyphSet | null) {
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
    this.exit.root.visible = this.undo.root.visible = this.redo.root.visible = pointing;
    this.#hints.visible = !!hints && !pointing;
    if (hints && hints !== this.#glyphs) {
      this.#glyphs = hints;
      for (let i = 0; i < this.#hintGlyphs.length; i++) this.#hintGlyphs[i].image = this.surface.kit.icon(HINTS[hints][i]);
    }
    this.surface.showFocus(!pointing && this.#shown);
    this.surface.update(dt);
    if (!this.#shown && this.surface.root.opacity < 0.002) this.surface.root.visible = false;
  }
}
