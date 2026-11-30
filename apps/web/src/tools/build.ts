// The Build tool: pieces of the kit (packages/world/src/kit.ts) set down,
// turned and taken away in the place the fly lives in, and kept there between
// launches. A piece set down is part of the world the fly's body meets, its
// eyes see and the camera keeps out of; this keeps the place's pieces, puts
// them into the world, and says where the next one would go. How they look is
// scene/kit.ts.
//
// Builds are the player's own: at a table with others
// every fly has to meet the same world, so there the place is as it is made,
// and the pieces come back when the fly is alone again (docs/online.md).

import { BUILD_GRID, MAX_PIECES, PIECE_KINDS, PlacementReason, World, fits, isPieceKind, keepPieces, keptPieces, pieceAt, pieceAngle, placementObstruction, restingHeight, snap, withPieces } from "@fly/world";
import type { Piece, PieceKind, Place, Vec3 } from "@fly/world";
import { loadBuilds, saveBuilds } from "../settings.ts";
import { BLUEPRINT_IDS, BLUEPRINTS, isBlueprintId } from "./blueprints.ts";
import type { BlueprintId } from "./blueprints.ts";

export type BuildItem = PieceKind | BlueprintId;
export type BuildAction = BuildItem | "move" | "pick-up" | "turn" | "remove" | "clear";

const TARGET_REACH = 1.5;
const NUDGES = 10;
const HISTORY_LIMIT = 30;
const nextTurn = (turns: number, direction: 1 | -1) => (turns + direction + 8) % 8;
const samePose = (a: Piece, b: Piece) => a.x === b.x && a.y === b.y && a.z === b.z && a.turns === b.turns;

type Flies = readonly Readonly<Vec3>[];
type Foods = readonly { x: number; y: number; z: number; r: number }[];
type Edit = { index: number; before: Piece[]; after: Piece[] };
type BuildHistory = { place: Place; pieces: Piece[]; undo: Edit[]; redo: Edit[] };
type Held = { index: number; piece: Piece; turns: number };

/** Reused by point. Read it before calling point again. */
export type Aim = {
  /** First ghost piece, or the targeted built piece. */
  readonly piece: Piece;
  /** Every ghost piece, in blueprint order. Empty when no ghost is shown. */
  readonly pieces: readonly Piece[];
  showing: "piece" | "target" | "none";
  blueprint: BlueprintId | null;
  turns: number;
  reason: PlacementReason;
  readonly ok: boolean;
  /** The piece the hand is on, or -1. */
  target: number;
};

export class Builder {
  /** This place's pieces, in the order they were set down. */
  get pieces(): readonly Readonly<Piece>[] { return this.#pieces; }
  #pieces: Piece[] = [];
  /** The place's own world, without the pieces. */
  readonly base: World;
  /** Built pieces are in the world when the fly is at home. */
  get active() { return this.#active; }
  #active = true;
  /** Counts each change to what is in the world, for the view to build it again. */
  version = 0;
  /** The player's fingertip also takes up space (tools/finger.ts). */
  keepOut: (piece: Piece) => boolean = () => false;
  /** Live notebook predicate. Restored pieces and edits to built pieces bypass it. */
  isUnlocked: (id: BuildItem) => boolean = () => true;
  /** Called after the collision world changes, including temporary pickup and cancel. */
  onChange: (restored?: Readonly<Piece>) => void = () => {};
  /** The way new pieces are set down, in eighths of a turn. */
  turns = 0;
  readonly #ghosts: Piece[] = [];
  readonly #pool: Piece[] = [];
  readonly #fitPieces: Piece[] = [];
  readonly aim: Aim = {
    piece: { kind: "tile-blue", x: 0, z: 0, turns: 0, y: 0 }, pieces: this.#ghosts,
    showing: "none", blueprint: null, turns: 0, reason: PlacementReason.Overlap, target: -1,
    get ok() { return this.reason === PlacementReason.Ok; },
  };
  readonly #world: World;
  #place: Place;
  #id = "";
  readonly #saved: Record<string, unknown>;
  readonly #save: (builds: Record<string, unknown>) => void;
  readonly #history = new Map<string, BuildHistory>();
  #held: Held | null = null;
  #pointed: BuildAction | null = null;
  /** Only static fit is cached. Flies, food and the finger may move between frames. */
  readonly #aimFor = { action: "", x: NaN, z: NaN, y: NaN, turns: -1, version: -1, following: false };
  #staticReason: PlacementReason = PlacementReason.Ok;

  constructor(world: World, saved: Record<string, unknown> = loadBuilds(), save: (builds: Record<string, unknown>) => void = saveBuilds) {
    this.#world = world;
    this.#place = world.place;
    this.base = new World(world.place);
    this.#saved = saved;
    this.#save = save;
    this.#pool.push(this.aim.piece);
    const maxGhosts = Math.max(...BLUEPRINT_IDS.map((id) => BLUEPRINTS[id].length));
    while (this.#pool.length < maxGhosts) this.#pool.push({ ...this.aim.piece });
  }

  /** Entering with an unfinished move leaves the previous place's saved build intact. */
  enter(id: string, place: Place) {
    this.#restoreHeld();
    this.#id = id;
    this.#place = place;
    this.base.load(place);
    const history = this.#history.get(id);
    if (history && history.place !== place) this.#history.delete(id);
    this.#pieces = history?.place === place ? history.pieces : keptPieces(this.#saved[id], this.base);
    this.#apply();
  }

  /** Install a synced layout without carrying the previous version's ghost or undo history into it. */
  restore(saved: Record<string, unknown>) {
    const changedIn = (id: string) => JSON.stringify(this.#saved[id]) !== JSON.stringify(saved[id]);
    const changed = changedIn(this.#id);
    for (const id of this.#history.keys()) if (changedIn(id)) this.#history.delete(id);
    for (const id of Object.keys(this.#saved)) if (!Object.hasOwn(saved, id)) delete this.#saved[id];
    Object.assign(this.#saved, saved);
    if (!changed) return false;
    this.#restoreHeld();
    this.#pieces = keptPieces(this.#saved[this.#id], this.base);
    this.#apply();
    return true;
  }

  /** Whether pieces are in the world (alone) or put away (at a table). */
  setActive(active: boolean) {
    if (active === this.active) return;
    this.#restoreHeld();
    this.#active = active;
    this.#apply();
  }

  get moving() { return this.#held !== null; }
  get count() { return this.#pieces.length + Number(this.moving); }
  get canUndo() { return this.active && !this.moving && (this.#history.get(this.#id)?.undo.length ?? 0) > 0; }
  get canRedo() { return this.active && !this.moving && (this.#history.get(this.#id)?.redo.length ?? 0) > 0; }

  availablePieces(): PieceKind[] { return PIECE_KINDS.filter((id) => this.isUnlocked(id)); }
  availableBlueprints(): BlueprintId[] { return BLUEPRINT_IDS.filter((id) => this.isUnlocked(id)); }

  /** Fit of one piece at its given height. Pass its current index when rotating it in place. */
  fits(piece: Piece, flies: Flies, foods: Foods, skip = -1): PlacementReason {
    if (!this.active) return PlacementReason.AwayFromHome;
    if (this.count >= MAX_PIECES && skip < 0) return PlacementReason.Full;
    const reason = fits(this.base, this.#pieces, piece, skip);
    return reason === PlacementReason.Ok ? this.#obstruction(piece, flies, foods) : reason;
  }

  #obstruction(piece: Piece, flies: Flies, foods: Foods): PlacementReason {
    const reason = placementObstruction(piece, flies, this.#place.start, foods);
    if (reason !== PlacementReason.Ok) return reason;
    return this.keepOut(piece) ? PlacementReason.Overlap : PlacementReason.Ok;
  }

  /**
   * Preview an action at the hand's world point. Following the fly can nudge
   * a new ghost forward for the legacy tool. Point again after rotating or editing.
   */
  point(action: BuildAction, at: Readonly<Vec3>, following: boolean, fly: Readonly<Vec3>, flies: Flies, foods: Foods): Aim {
    this.#pointed = action;
    const aim = this.aim;
    aim.target = -1;
    aim.showing = "none";
    aim.blueprint = null;
    if (!this.active) {
      aim.reason = PlacementReason.AwayFromHome;
    } else if (action === "move" ? this.#held === null : this.#held !== null) {
      aim.reason = PlacementReason.Overlap;
    } else if (action === "clear") {
      aim.reason = this.#pieces.length ? PlacementReason.Ok : PlacementReason.Overlap;
    } else if (action === "pick-up" || action === "turn" || action === "remove") {
      aim.target = pieceAt(this.#pieces, at.x, at.y, at.z, TARGET_REACH);
      aim.reason = aim.target < 0 ? PlacementReason.Overlap : PlacementReason.Ok;
      if (aim.target >= 0) {
        aim.showing = "target";
        Object.assign(aim.piece, this.#pieces[aim.target]);
      }
    } else {
      return this.#pointGhost(action, at, following && action !== "move", fly, flies, foods);
    }
    this.#aimFor.action = "";
    this.#ghosts.length = 0;
    return aim;
  }

  #pointGhost(action: BuildItem | "move", at: Readonly<Vec3>, following: boolean, fly: Readonly<Vec3>, flies: Flies, foods: Foods) {
    const aim = this.aim;
    const blueprint = action !== "move" && isBlueprintId(action) ? action : null;
    const layout = blueprint ? BLUEPRINTS[blueprint] : null;
    const turns = this.#held?.turns ?? this.turns;
    const x = snap(at.x);
    const z = snap(at.z);
    const was = this.#aimFor;
    if (was.action !== action || was.x !== x || was.z !== z || Math.abs(was.y - at.y) > 0.01 || was.turns !== turns || was.version !== this.version || was.following !== following) {
      was.action = action;
      was.x = x;
      was.z = z;
      was.y = at.y;
      was.turns = turns;
      was.version = this.version;
      was.following = following;
      this.#prepare(action, layout, x, z, at.y, turns);
      const reason = following ? this.#ghostReason(action, flies, foods) : PlacementReason.Ok;
      if (reason !== PlacementReason.Ok && reason !== PlacementReason.Full && reason !== PlacementReason.Locked) {
        const dx = at.x - fly.x;
        const dz = at.z - fly.z;
        const d = Math.hypot(dx, dz) || 1;
        for (let k = 1; k <= NUDGES; k++) {
          this.#prepare(action, layout, snap(at.x + dx / d * BUILD_GRID * k), snap(at.z + dz / d * BUILD_GRID * k), at.y, turns);
          if (this.#ghostReason(action, flies, foods) === PlacementReason.Ok) break;
          if (k === NUDGES) this.#prepare(action, layout, x, z, at.y, turns);
        }
      }
    }
    aim.showing = "piece";
    aim.blueprint = blueprint;
    aim.turns = turns;
    aim.reason = this.#ghostReason(action, flies, foods);
    return aim;
  }

  #prepare(action: BuildItem | "move", layout: (typeof BLUEPRINTS)[BlueprintId] | null, x: number, z: number, y: number, turns: number) {
    const ghosts = this.#ghosts;
    const n = layout?.length ?? 1;
    ghosts.length = n;
    let reason: PlacementReason = this.#pieces.length + n > MAX_PIECES ? PlacementReason.Full : PlacementReason.Ok;
    const planned = this.#fitPieces;
    planned.length = 0;
    if (layout && reason === PlacementReason.Ok) for (const piece of this.#pieces) planned.push(piece);
    const held = this.#held?.piece;
    const originalCell = held && x === snap(held.x) && z === snap(held.z)
      && restingHeight(this.base, held.x, held.z, y + 0.3) === held.y;
    const angle = pieceAngle({ turns });
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    for (let i = 0; i < n; i++) {
      const ghost = ghosts[i] = this.#pool[i];
      const part = layout?.[i];
      ghost.kind = part?.[0] ?? held?.kind ?? action as PieceKind;
      ghost.x = part ? x + part[1] * c + part[2] * s : originalCell ? held.x : x;
      ghost.z = part ? z - part[1] * s + part[2] * c : originalCell ? held.z : z;
      ghost.turns = (turns + (part?.[3] ?? 0)) % 8;
      const rest = restingHeight(this.base, ghost.x, ghost.z, y + 0.3);
      ghost.y = rest ?? y;
      if (reason === PlacementReason.Ok) {
        reason = rest === null
          ? this.base.onTable(ghost.x, ghost.z) ? PlacementReason.Slope : PlacementReason.Edge
          : fits(this.base, layout ? planned : this.#pieces, ghost);
      }
      if (layout) planned.push(ghost);
    }
    this.#staticReason = reason;
  }

  #ghostReason(action: BuildItem | "move", flies: Flies, foods: Foods): PlacementReason {
    if (action !== "move" && !this.isUnlocked(action)) return PlacementReason.Locked;
    if (this.#staticReason !== PlacementReason.Ok) return this.#staticReason;
    // Returning to the original pose is the same as canceling, even if food has since fallen there.
    if (action === "move" && samePose(this.#held!.piece, this.aim.piece)) return PlacementReason.Ok;
    for (const piece of this.#ghosts) {
      const reason = this.#obstruction(piece, flies, foods);
      if (reason !== PlacementReason.Ok) return reason;
    }
    return PlacementReason.Ok;
  }

  /** Apply the most recent preview for this action. Live blockers are checked again at commit. */
  use(action: BuildAction, flies: Flies, foods: Foods): boolean {
    const aim = this.aim;
    if (!this.active || this.#pointed !== action) return false;
    if (action === "clear") {
      if (!aim.ok) return false;
      this.#edit(0, this.#pieces.slice(), []);
    } else if (action === "pick-up") {
      return this.pickUp(aim.target);
    } else if (action === "remove") {
      if (!aim.ok) return false;
      this.#edit(aim.target, [this.#pieces[aim.target]], []);
    } else if (action === "turn") {
      if (!aim.ok) return false;
      // The legacy Turn tool skips blocked angles.
      const piece = this.#pieces[aim.target];
      const turned = { ...piece };
      for (let k = 1; k < 8; k++) {
        turned.turns = (piece.turns + k) % 8;
        if (this.fits(turned, flies, foods, aim.target) === PlacementReason.Ok) {
          this.turns = turned.turns;
          this.#edit(aim.target, [piece], [turned]);
          return true;
        }
      }
      return false;
    } else {
      if (aim.showing !== "piece") return false;
      aim.reason = this.#ghostReason(action, flies, foods);
      if (!aim.ok) return false;
      if (action === "move") {
        const held = this.#held!;
        const ghost = aim.piece;
        this.#restoreHeld();
        const piece = held.piece;
        if (samePose(ghost, piece)) {
          this.#apply(piece);
        } else {
          this.#edit(held.index, [piece], [{ ...ghost }]);
        }
      } else {
        this.#edit(this.#pieces.length, [], this.#ghosts.map((piece) => ({ ...piece })));
      }
    }
    return true;
  }

  pickUp(index: number): boolean {
    const piece = this.#pieces[index];
    if (!this.active || this.#held || !piece) return false;
    this.#held = { index, piece, turns: piece.turns };
    this.#pieces.splice(index, 1);
    this.#apply();
    return true;
  }

  #restoreHeld() {
    const held = this.#held;
    if (!held) return;
    this.#pieces.splice(held.index, 0, held.piece);
    this.#held = null;
  }

  cancelMove(): boolean {
    const held = this.#held;
    if (!held) return false;
    this.#restoreHeld();
    this.#apply(held.piece);
    return true;
  }

  /** Dropping the carried piece into the bin turns the pickup into an undoable removal. */
  removeHeld(): boolean {
    const held = this.#held;
    if (!held) return false;
    this.#restoreHeld();
    this.#edit(held.index, [held.piece], []);
    return true;
  }

  /** Rotate the next placement, or the piece that is being carried. */
  rotateGhost(direction: 1 | -1 = 1): boolean {
    if (!this.active) return false;
    if (this.#held) this.#held.turns = nextTurn(this.#held.turns, direction);
    else this.turns = nextTurn(this.turns, direction);
    this.#pointed = null;
    return true;
  }

  /** Turn exactly one eighth. A blocked turn leaves the piece in place and returns its reason. */
  rotatePiece(index: number, flies: Flies, foods: Foods, direction: 1 | -1 = 1): PlacementReason {
    if (!this.active) return PlacementReason.AwayFromHome;
    const piece = this.#pieces[index];
    if (!piece || this.#held) return PlacementReason.Overlap;
    const turned = { ...piece, turns: nextTurn(piece.turns, direction) };
    const reason = this.fits(turned, flies, foods, index);
    if (reason === PlacementReason.Ok) this.#edit(index, [piece], [turned]);
    return reason;
  }

  /** A blocked replay leaves the edit available for another try. */
  undo(flies: Flies, foods: Foods): boolean {
    return this.canUndo && this.#replay(true, flies, foods);
  }

  redo(flies: Flies, foods: Foods): boolean {
    return this.canRedo && this.#replay(false, flies, foods);
  }

  #replay(undo: boolean, flies: Flies, foods: Foods): boolean {
    const history = this.#history.get(this.#id)!;
    const from = undo ? history.undo : history.redo;
    const to = undo ? history.redo : history.undo;
    const edit = from.at(-1)!;
    const pieces = undo ? edit.before : edit.after;
    // Earlier poses already passed the static checks against the rest of this build.
    for (const p of pieces) if (this.#obstruction(p, flies, foods) !== PlacementReason.Ok) return false;
    from.pop();
    to.push(edit);
    this.#replace(edit.index, undo ? edit.after.length : edit.before.length, pieces);
    return true;
  }

  #edit(index: number, before: Piece[], after: Piece[]) {
    let history = this.#history.get(this.#id);
    if (!history) this.#history.set(this.#id, (history = { place: this.#place, pieces: this.#pieces, undo: [], redo: [] }));
    if (history.undo.length === HISTORY_LIMIT) history.undo.shift();
    history.undo.push({ index, before, after });
    history.redo.length = 0;
    this.#replace(index, before.length, after);
  }

  #replace(index: number, cut: number, pieces: Piece[]) {
    this.#pieces.splice(index, cut, ...pieces);
    this.#apply();
    this.#saved[this.#id] = keepPieces(this.#pieces);
    this.#save(this.#saved);
  }

  #apply(restored?: Piece) {
    this.#pointed = null;
    this.#world.load(this.active ? withPieces(this.#place, this.#pieces) : this.#place);
    this.version++;
    this.onChange(restored);
  }
}

/** The Build tool's kind, as what it does. */
export function buildAction(variant: string): BuildAction | null {
  return isPieceKind(variant) || isBlueprintId(variant) || variant === "turn" || variant === "remove" || variant === "clear" ? variant : null;
}
