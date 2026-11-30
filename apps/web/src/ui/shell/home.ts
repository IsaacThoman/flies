// Home (docs/design.md, "Structure"): the tiles over the dimmed world, which
// keeps living behind them. A tile opens by growing into its screen while the
// rest dims, and that screen closes back into it. Back returns to Play (on
// the Apple TV, Back here leaves for the system, as tvOS expects: the host
// takes it before the game sees it).

import { DIM, Glass, MOTION, SPACE, Scrim, Tile, Tween, easeInOut, uiPreferences } from "@fly/ui";
import type { IconId, Kit } from "@fly/ui";
import type { RemoteButton } from "@fly/contracts";
import type { Frame } from "../../display.ts";
import type { ScreenId, Shell } from "../screens/types.ts";
import { KitScreen } from "./screen.ts";
import type { SoonScreen } from "./soon.ts";
import { STRINGS } from "../strings.ts";

export type HomeTileId = keyof typeof STRINGS.home;

const TILES: readonly { id: HomeTileId; icon: IconId }[] = [
  { id: "fly", icon: "home-fly" },
  { id: "notebook", icon: "home-notebook" },
  { id: "album", icon: "home-album" },
  { id: "places", icon: "home-places" },
  { id: "lessons", icon: "home-lessons" },
  { id: "visit", icon: "home-visit" },
  { id: "watch", icon: "home-watch" },
  { id: "settings", icon: "home-settings" },
];

/** A tile's side at most, design units: big for the couch, never crowding. */
const MOST = 118;

export class HomeScreen extends KitScreen {
  readonly id = "home";
  readonly tiles: Tile[] = [];
  readonly #scrim = new Scrim(...DIM.color, 0);
  /** The glass a tile grows into its screen as, and shrinks back from. */
  readonly #grower = new Glass();
  readonly #grow = new Tween(0);
  readonly #soon: SoonScreen;
  /** Where a screen's pane is, to grow into: null for the whole screen (the game knows its screens). */
  paneOf: (screen: ScreenId) => { x: number; y: number; w: number; h: number } | null = () => null;
  /** The tile the open screen grew from, to close back into. */
  #from = -1;
  #opening: ScreenId | null = null;
  #x0 = 0;
  #y0 = 0;
  #w0 = 0;
  #h0 = 0;
  #x1 = 0;
  #y1 = 0;
  #w1 = 0;
  #h1 = 0;
  readonly #whole = { x: 0, y: 0, w: 0, h: 0 };

  constructor(shell: Shell, kit: Kit, soon: SoonScreen) {
    super(shell, kit, "home", "row");
    this.#soon = soon;
    const layer = kit.layer;
    layer.add(this.#scrim, this.surface.content);
    this.#scrim.motion().opacity.tune(MOTION.fade);
    TILES.forEach((t, i) => {
      const tile = new Tile(this.surface, t.id, { icon: t.icon, label: STRINGS.home[t.id] });
      tile.group = "tiles";
      tile.onActivate = () => this.#choose(i);
      this.tiles.push(tile);
    });
    layer.add(this.#grower, this.surface.root);
    this.#grower.visible = false;
  }

  /** The tile with this id, for the first-launch glow and tests. */
  tile(id: HomeTileId) {
    return this.tiles[TILES.findIndex((t) => t.id === id)];
  }

  readonly #shelf = { x: 0, y: 0, w: 0, h: 0 };

  override get pane() { return this.#shelf; }
  get growerPane() { return this.#grower.visible ? this.#grower : null; }

  layout(frame: Frame) {
    const { width: W, height: H } = frame.design;
    const safe = frame.safe;
    this.#scrim.place(0, 0, W, H);
    const left = safe.left + SPACE.xl;
    const top = safe.top + SPACE.xl;
    const w = W - safe.left - safe.right - 2 * SPACE.xl;
    const h = H - safe.top - safe.bottom - 2 * SPACE.xl;
    // Four across, two down, wherever there's room for it; on a phone held upright, three across, low, in reach of a thumb, with the fly in view above.
    const upright = w < h;
    const columns = upright ? 3 : 4;
    const board = upright ? w : w * 0.72;
    const rows = Math.ceil(TILES.length / columns);
    // Wide enough apart for two names side by side (a touch screen names every tile).
    const gap = upright ? SPACE.xl : Math.max(SPACE.lg, Math.min(SPACE.xxl, w * 0.03));
    // Room under each tile for its label pill.
    const below = 30 + SPACE.sm;
    const rowGap = upright ? SPACE.md : gap;
    const side = Math.floor(Math.min(MOST, (board - gap * (columns - 1)) / columns, (h - (rowGap + below) * (rows - 1) - below) / rows));
    const gridH = rows * side + (rows - 1) * (rowGap + below);
    const y0 = upright ? top + h - gridH - below : top + (h - gridH - below) / 2;
    const gridW = columns * side + (columns - 1) * gap;
    const x0 = left + w - board;
    this.#shelf.x = x0 + (board - gridW) / 2;
    this.#shelf.y = y0;
    this.#shelf.w = gridW;
    this.#shelf.h = gridH + below;
    this.tiles.forEach((tile, i) => {
      const r = Math.floor(i / columns);
      // A short last row is centred under the others.
      const inRow = Math.min(columns, TILES.length - r * columns);
      const rowW = inRow * side + (inRow - 1) * gap;
      const c = i % columns;
      tile.place(Math.round(x0 + (board - rowW) / 2 + c * (side + gap)), Math.round(y0 + r * (side + rowGap + below)), side, side);
    });
    this.#whole.x = safe.left + SPACE.lg;
    this.#whole.y = safe.top + SPACE.lg;
    this.#whole.w = W - safe.left - safe.right - 2 * SPACE.lg;
    this.#whole.h = H - safe.top - safe.bottom - 2 * SPACE.lg;
  }

  /** What the glass grows to: the screen's own pane, or the whole screen. */
  #growTo(screen: ScreenId) {
    const r = this.paneOf(screen) ?? this.#whole;
    this.#x1 = r.x;
    this.#y1 = r.y;
    this.#w1 = r.w;
    this.#h1 = r.h;
  }

  override enter() {
    // Back from a screen a tile grew into: it closes back into that tile, from where that screen's pane was.
    if (this.#from >= 0) {
      this.surface.focusOn(this.tiles[this.#from]);
      this.#start(this.#from, false);
    }
    this.#opening = null;
  }

  /** Play took over from a screen Home opened: nothing to close back into. */
  forget() {
    this.#from = -1;
  }

  /** A touch screen has no hover to name a tile: there they're all named. */
  labelAll(on: boolean) {
    for (const t of this.tiles) t.labelled = on;
  }

  override show() {
    super.show();
    this.#scrim.motion().opacity.to(DIM.opacity);
    this.#grower.visible = false;
    for (const t of this.tiles) t.root.motion().opacity.snap(1);
  }

  override hide() {
    super.hide();
    this.#scrim.motion().opacity.to(0);
  }

  override press(button: RemoteButton, repeat: boolean) {
    // Mid-grow, it is already on its way.
    if (this.#opening) return;
    super.press(button, repeat);
  }

  override update(dt: number): boolean {
    const g = this.#grow;
    if (!g.settled) {
      if (uiPreferences.reduceMotion) g.snap(g.target);
      else g.step(dt);
      const k = g.value;
      const grower = this.#grower;
      grower.place(this.#x0 + (this.#x1 - this.#x0) * k, this.#y0 + (this.#y1 - this.#y0) * k, this.#w0 + (this.#w1 - this.#w0) * k, this.#h0 + (this.#h1 - this.#h0) * k);
      grower.radius = 20 + 10 * k;
      // Growing, the other tiles dim away; shrinking, the glass fades into the tile as it lands.
      const opening = this.#opening !== null;
      // The tiles' own springs hold their opacity: the grow sets it through them, settled.
      for (const t of this.tiles) t.root.motion().opacity.snap(opening ? 1 - 0.85 * k : 1 - 0.85 * (1 - Math.min(1, k * 1.4)));
      if (g.settled) {
        if (opening) this.#open(this.#opening!);
        else {
          grower.visible = false;
          for (const t of this.tiles) t.root.motion().opacity.snap(1);
        }
      }
    }
    return super.update(dt);
  }

  #choose(i: number) {
    if (this.#opening) return;
    const id = TILES[i].id;
    // Watch is the screensaver at once: there's no screen to grow into.
    if (id === "watch") {
      this.shell.watch();
      return;
    }
    this.#opening = this.#target(id);
    this.#from = i;
    this.#growTo(this.#opening);
    this.#start(i, true);
  }

  /** The screen a tile opens: its own, the nearest that exists, or a placeholder. */
  #target(id: HomeTileId): ScreenId {
    switch (id) {
      case "fly":
        if (this.shell.openFlyBook) return "fly-book";
        break;
      case "notebook":
        return "notebook";
      case "album":
        return "album";
      case "places":
        return "places";
      case "lessons":
        return "lessons";
      case "settings":
        return "settings";
      case "visit":
        if (this.shell.canPlayOnline) return "online";
        break;
    }
    const tile = TILES.find((t) => t.id === id)!;
    this.#soon.about(tile.icon, STRINGS.home[id]);
    return "soon";
  }

  #start(i: number, opening: boolean) {
    if (uiPreferences.reduceMotion) {
      this.#grow.snap(opening ? 1 : 0);
      this.#grower.visible = false;
      if (opening && this.#opening) this.#open(this.#opening);
      return;
    }
    const tile = this.tiles[i].root;
    this.#x0 = tile.x;
    this.#y0 = tile.y;
    this.#w0 = tile.w;
    this.#h0 = tile.h;
    const grower = this.#grower;
    grower.visible = true;
    const g = this.#grow;
    g.snap(opening ? 0 : 1).to(opening ? 1 : 0, MOTION.grow, easeInOut);
  }

  /** Grown: the screen takes over, and Home, glass and all, fades under it. The album is opened by the game's one way into it. */
  #open(screen: ScreenId) {
    this.#opening = null;
    if (TILES[this.#from]?.id === "album" && this.shell.openAlbum) this.shell.openAlbum();
    else this.shell.open(screen);
  }
}
