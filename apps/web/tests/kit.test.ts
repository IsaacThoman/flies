// The Build tool and the kit's pieces in the game: where the hand sets one
// down, turning and taking away, keeping them, putting them away at a table,
// and drawing them in two draws with their tops where the world has them.

import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { MAX_PIECES, PICNIC, PIECE_KINDS, Pantry, PlacementReason, WORLDS, World, createSurface, footprintS2, pieceAngle, pieceSolid, topHeight } from "@fly/world";
import type { Piece, PieceKind } from "@fly/world";
import { KitView, kitGeometries } from "../src/scene/kit.ts";
import { Daylight } from "../src/scene/light.ts";
import { WeatherNow } from "../src/scene/weather.ts";
import { Notebook } from "../src/notebook/notebook.ts";
import { BLUEPRINT_IDS, BLUEPRINTS } from "../src/tools/blueprints.ts";
import { Builder } from "../src/tools/build.ts";
import type { BuildAction } from "../src/tools/build.ts";
import { picnic } from "../src/places/picnic/index.ts";

/** An open stretch of the picnic table, toward the lake. */
const OPEN = { x: -40, y: 0, z: -170 };
const FLY = { x: -40, y: 0, z: -200 };

function setup(saved: Record<string, unknown> = {}) {
  const world = new World(PICNIC);
  const kept: Record<string, unknown>[] = [];
  const builder = new Builder(world, saved, (b) => kept.push(JSON.parse(JSON.stringify(b))));
  builder.enter("picnic", PICNIC);
  const at = (action: BuildAction, x: number, z: number, following = false, fly = FLY) => builder.point(action, { x, y: world.heightAt(x, z), z }, following, fly, [fly], []);
  const build = (action: BuildAction, x: number, z: number, following = false, fly = FLY) => {
    at(action, x, z, following, fly);
    return builder.use(action, [fly], []);
  };
  return { world, builder, kept, at, build };
}

test("a piece goes down where the hand is, on the grid, into the world the fly meets", () => {
  const { world, builder, build } = setup();
  assert.ok(build("tile-blue", OPEN.x + 0.4, OPEN.z - 0.3));
  assert.deepEqual(builder.pieces, [{ kind: "tile-blue", x: -40, z: -170, turns: 0, y: 0 }]);
  const s = world.surface(-40, -170, createSurface());
  assert.equal(world.solids[s.solid].name, "blue tile");
  assert.equal(s.y, 0.5);
  // Not into it again.
  assert.equal(build("tile-red", OPEN.x + 3, OPEN.z), false);
});

test("following the fly, a piece that has no room just in front of it goes on out until it has", () => {
  const { builder, build } = setup();
  const fly = { x: -40, y: 0, z: -180 };
  // The hand waits just in front of its mouth, too near for a tile.
  assert.ok(build("tile-yellow", -40, -177.5, true, fly));
  const p = builder.pieces[0];
  assert.ok(p.z - 7 >= fly.z + 2.2 - 1e-9, `clear of the fly: ${p.z}`);
  assert.equal(p.x, -40);
  // Pointed at exactly, it isn't moved: no room there, nothing built.
  assert.equal(build("tile-red", -40, -185, false, fly), false);
});

test("turning a ghost keeps its center after following aim nudges it clear of the fly", () => {
  const { builder, at } = setup();
  const fly = { x: -40, y: 0, z: -180 };
  const { piece: { x, z }, ok } = at("tile-yellow", -40, -177.5, true, fly);
  assert.ok(ok && z > -177.5);
  builder.rotateGhost();
  const rotated = at("tile-yellow", -40, -177.5, true, fly);
  assert.equal(rotated.turns, 1);
  assert.deepEqual([rotated.piece.x, rotated.piece.z], [x, z]);
});

test("the piece under the hand can turn an eighth at a time and be taken away", () => {
  const { builder, build, world } = setup();
  build("wall", OPEN.x, OPEN.z);
  assert.equal(builder.target({ ...OPEN, x: OPEN.x + 5 }), 0);
  assert.equal(builder.rotatePiece(0, [], []), PlacementReason.Ok);
  assert.equal(builder.pieces[0].turns, 1);
  assert.equal(builder.rotatePiece(0, [], []), PlacementReason.Ok);
  assert.equal(builder.pieces[0].turns, 2);
  assert.equal(builder.target({ ...OPEN, x: OPEN.x + 9 }), -1);
  assert.equal(build("remove", OPEN.x + 50, OPEN.z), false, "nothing there");
  assert.ok(build("remove", OPEN.x, OPEN.z));
  assert.deepEqual(builder.pieces, []);
  assert.equal(world.solids.length, PICNIC.solids.length);
});

test("no more than the most a place keeps", () => {
  const { builder, build } = setup();
  let n = 0;
  for (let i = 0; i < 8 && n < MAX_PIECES + 2; i++) for (let k = 0; k < 8 && n < MAX_PIECES + 2; k++, n++) build("tile-blue", -100 + i * 15, -250 + k * 15);
  assert.equal(builder.pieces.length, MAX_PIECES);
});

test("what is built is kept for its place, comes back with it, and a place's own pieces stay its own", () => {
  const { kept, build } = setup();
  build("dish-blue", OPEN.x, OPEN.z);
  build("ramp", OPEN.x + 30, OPEN.z);
  const saved = kept.at(-1)!;
  const again = setup(saved);
  assert.deepEqual(again.builder.pieces.map((p) => p.kind), ["dish-blue", "ramp"]);
  assert.equal(again.world.solids.length, PICNIC.solids.length + 2);
  // Elsewhere, nothing built yet.
  const elsewhere = new Builder(new World(PICNIC), saved, () => {});
  elsewhere.enter("windowsill", PICNIC);
  assert.deepEqual(elsewhere.pieces, []);
});

test("at a table the pieces are put away, out of the world, and nothing can be built; alone again, they are back", () => {
  const { world, builder, build } = setup();
  build("wall", OPEN.x, OPEN.z);
  builder.setActive(false);
  assert.equal(world.solids.length, PICNIC.solids.length);
  assert.equal(build("tile-red", OPEN.x + 40, OPEN.z), false);
  assert.equal(builder.pieces.length, 1, "still kept");
  builder.setActive(true);
  assert.equal(world.solids.length, PICNIC.solids.length + 1);
});

test("the pieces are drawn in two draws however many there are, and a ghost only while building", () => {
  const { builder, build } = setup();
  for (let i = 0; i < 6; i++) build(PIECE_KINDS[i % PIECE_KINDS.length], -100 + i * 30, -170);
  const scene = new THREE.Scene();
  const view = new KitView(scene);
  const light = new Daylight("noon", picnic.palettes);
  const weather = new WeatherNow();
  view.update(builder, null, false, 1, 0, light, weather, true);
  const drawn = () => {
    const meshes: THREE.Object3D[] = [];
    scene.traverseVisible((o) => {
      if ((o as THREE.Mesh).isMesh) meshes.push(o);
    });
    return meshes.length;
  };
  assert.equal(drawn(), 2);
  const aim = builder.point("crumb", { x: 0, y: 0, z: -230 }, false, FLY, [FLY], []);
  view.update(builder, aim, false, 1, 0, light, weather, true);
  assert.equal(drawn(), 3);
  builder.setActive(false);
  view.update(builder, null, false, 1, 0, light, weather, true);
  assert.equal(drawn(), 0);
});

test("each piece is drawn on the world's shape of it: nothing drawn stands above its top, or rises off the table outside it", () => {
  for (const [kind, geometry] of kitGeometries()) {
    const piece: Piece = { kind: kind as PieceKind, x: 0, z: 0, turns: 0, y: 0 };
    const solid = pieceSolid(piece);
    const pos = geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      // On its edge counts as in it.
      if (footprintS2(solid.footprint, x, z) <= 1 + 1e-4) assert.ok(y <= topHeight(solid, x * 0.9999, z * 0.9999) + 0.06, `${kind}: drawn at ${y.toFixed(3)} over its top ${topHeight(solid, x, z).toFixed(3)} at ${x.toFixed(2)}, ${z.toFixed(2)}`);
      // Outside it only what is flat enough not to matter to a fly (a leaf's stalk).
      else assert.ok(y < 0.5, `${kind}: drawn ${y.toFixed(2)} high outside its shape at ${x.toFixed(2)}, ${z.toFixed(2)}`);
    }
  }
});

test("undo and redo replay place, rotate, move and remove in order, including saved builds", () => {
  const { builder, world, kept, build, at } = setup();
  const states: Piece[][] = [[]];
  const record = () => states.push(builder.pieces.map((p) => ({ ...p })));
  const { x, z } = OPEN;
  assert.ok(build("wall", x, z));
  record();
  assert.ok(build("crumb", x + 25, z));
  record();
  assert.equal(builder.rotatePiece(0, [], []), PlacementReason.Ok);
  record();
  assert.ok(at("pick-up", x, z).ok);
  assert.ok(builder.use("pick-up", [], []));
  assert.ok(builder.rotateGhost(-1));
  assert.ok(build("move", x, z + 40));
  record();
  assert.ok(build("remove", x + 25, z));
  record();
  assert.ok(build("remove", x, z + 40));
  record();

  const verify = (state: readonly Piece[]) => {
    assert.deepEqual(builder.pieces, state);
    assert.equal(world.solids.length, PICNIC.solids.length + state.length);
    assert.deepEqual(setup(kept.at(-1)).builder.pieces, state);
  };
  for (let i = states.length - 2; i >= 0; i--) {
    assert.ok(builder.undo([], []));
    verify(states[i]);
  }
  assert.equal(builder.canUndo, false);
  assert.equal(builder.undo([], []), false);
  for (let i = 1; i < states.length; i++) {
    assert.ok(builder.redo([], []));
    verify(states[i]);
  }
  assert.equal(builder.redo([], []), false);
  assert.ok(builder.undo([], []));
  assert.ok(build("crumb", x + 30, z + 30));
  assert.equal(builder.canRedo, false);
  assert.equal(builder.redo([], []), false);
});

test("pickup is temporary, can return to its own spot, and is canceled on travel or leaving home", () => {
  const { builder, world, kept, build, at } = setup();
  const { x, z } = OPEN;
  assert.ok(build("tile-blue", x, z));
  const original = builder.pieces[0];
  assert.ok(builder.pickUp(0));
  assert.equal(builder.moving, true);
  assert.equal(builder.count, 1);
  assert.equal(world.heightAt(x, z), 0);
  assert.equal(kept.length, 1);
  assert.deepEqual(setup(kept.at(-1)).builder.pieces, [original], "reload during pickup");
  assert.equal(builder.pickUp(0), false);
  assert.equal(builder.undo([], []), false);
  assert.equal(build("move", 1000, 1000), false);
  assert.equal(builder.moving, true);
  assert.equal(at("move", x, z).reason, PlacementReason.Ok);
  assert.ok(builder.use("move", [], []));
  assert.equal(world.heightAt(x, z), 0.5);
  assert.equal(kept.length, 1, "putting it back creates no edit");
  assert.ok(builder.pickUp(0));
  assert.ok(builder.rotateGhost());
  assert.ok(builder.cancelMove());
  assert.deepEqual(builder.pieces, [original]);
  assert.equal(builder.cancelMove(), false);

  assert.ok(builder.pickUp(0));
  builder.setActive(false);
  assert.equal(builder.moving, false);
  assert.deepEqual(builder.pieces, [original]);
  assert.equal(builder.undo([], []), false);
  assert.equal(builder.rotatePiece(0, [], []), PlacementReason.AwayFromHome);
  assert.equal(at("move", x, z).reason, PlacementReason.AwayFromHome);
  builder.setActive(true);
  assert.ok(builder.pickUp(0));
  builder.enter("windowsill", WORLDS.windowsill);
  assert.equal(builder.moving, false);
  assert.equal(builder.canUndo, false);
  builder.enter("picnic", PICNIC);
  assert.deepEqual(builder.pieces, [original]);
  assert.ok(builder.undo([], []), "the picnic history survived travel");
  assert.deepEqual(builder.pieces, []);
  assert.equal(setup(kept.at(-1)).builder.canRedo, false, "history is memory-only");
});

test("discarding a carried piece commits one undoable removal", () => {
  const { builder, build } = setup();
  assert.ok(build("tile-blue", OPEN.x, OPEN.z));
  const original = builder.pieces[0];
  assert.ok(builder.pickUp(0));
  assert.ok(builder.removeHeld());
  assert.equal(builder.count, 0);
  assert.equal(builder.moving, false);
  assert.equal(builder.removeHeld(), false);
  assert.ok(builder.undo([], []));
  assert.deepEqual(builder.pieces, [original]);
  assert.ok(builder.redo([], []));
  assert.equal(builder.count, 0);
});

test("a live obstruction refuses history replay atomically and leaves it available", () => {
  const { builder, build } = setup();
  const { x, z } = OPEN;
  assert.ok(build("blueprint-path", x, z));
  assert.ok(builder.undo([], []));
  const food = { x, y: 0, z: z + 15, r: 1 };
  assert.equal(builder.redo([], [food]), false);
  assert.equal(builder.pieces.length, 0);
  assert.ok(builder.canRedo);
  assert.ok(builder.redo([], []));
  assert.ok(build("remove", x, z + 15));
  assert.equal(builder.undo([food], []), false);
  assert.equal(builder.pieces.length, 2);
  assert.ok(builder.canUndo);
  assert.ok(builder.undo([], []));
  assert.equal(builder.pieces.length, 3);
});

test("only the latest 30 edits can be undone in each place, with the same redo range", () => {
  const { builder, build } = setup();
  assert.ok(build("wall", OPEN.x, OPEN.z));
  for (let i = 0; i < 33; i++) assert.equal(builder.rotatePiece(0, [], []), PlacementReason.Ok);
  for (let i = 0; i < 30; i++) assert.ok(builder.undo([], []));
  assert.equal(builder.pieces[0].turns, 3);
  assert.equal(builder.undo([], []), false);
  for (let i = 0; i < 30; i++) assert.ok(builder.redo([], []));
  assert.equal(builder.pieces[0].turns, 1);
  assert.equal(builder.redo([], []), false);
});

test("ghosts and built pieces turn by exactly an eighth and check the new footprint", () => {
  const { builder, build, at } = setup();
  const { x, z } = OPEN;
  assert.ok(build("wall", x, z));
  assert.ok(build("crumb", x + 5, z - 5));
  assert.equal(builder.rotatePiece(0, [], []), PlacementReason.Overlap);
  assert.equal(builder.pieces[0].turns, 0);
  assert.equal(builder.rotatePiece(0, [], [], -1), PlacementReason.Ok);
  assert.equal(builder.pieces[0].turns, 7);
  assert.ok(builder.undo([], []));
  assert.equal(builder.pieces[0].turns, 0);
  assert.ok(builder.pickUp(0));
  assert.ok(at("move", x, z).ok);
  assert.ok(builder.rotateGhost());
  assert.equal(builder.use("move", [], []), false, "must point again after rotating");
  assert.equal(at("move", x, z).reason, PlacementReason.Overlap);
  assert.ok(builder.cancelMove());
  assert.ok(builder.rotateGhost(-1));
  assert.equal(at("wall", x - 30, z).piece.turns, 7);
});

test("fit reasons distinguish geometry, the fly, food, capacity and being away", () => {
  const { builder, build, at } = setup();
  const { x, z } = OPEN;
  const p = { kind: "tile-blue", ...OPEN, turns: 0 } as const;
  const foods = [{ x, y: 0, z, r: 1 }];
  assert.equal(builder.fits(p, [], []), PlacementReason.Ok);
  assert.equal(builder.fits(p, [OPEN], []), PlacementReason.Fly);
  assert.equal(builder.fits(p, [], foods), PlacementReason.Food);
  assert.equal(builder.fits({ ...p, x: 310, z: -240 }, [], []), PlacementReason.Edge);
  const apple = PICNIC.solids.find((solid) => solid.name === "apple")!.footprint;
  assert.equal(builder.point("tile-blue", { x: apple.x + 10, y: 200, z: apple.z }, false, FLY, [], []).reason, PlacementReason.Slope);
  assert.equal(at("tile-blue", x, z).reason, PlacementReason.Ok);
  assert.equal(builder.use("tile-blue", [], foods), false, "food arrived after the preview");
  assert.equal(builder.aim.reason, PlacementReason.Food);
  assert.ok(builder.use("tile-blue", [], []), "the obstruction moved away");
  assert.equal(at("tile-blue", x, z).reason, PlacementReason.Overlap);
  assert.ok(build("remove", x, z));
  assert.ok(at("tile-yellow", x, z).ok);
  at("remove", x, z);
  assert.equal(at("tile-yellow", x, z).pieces.length, 1, "returning to a previous aim still has a ghost");
  const freeX = -160;
  for (let i = 0; i < 64 && builder.count < MAX_PIECES - 2; i++) build("tile-blue", -100 + i % 8 * 15, -250 + Math.floor(i / 8) * 15);
  assert.equal(builder.count, MAX_PIECES - 2);
  assert.equal(at("blueprint-path", freeX, z).reason, PlacementReason.Full);
  assert.ok(build("tile-blue", freeX, z + 30));
  assert.ok(build("tile-blue", freeX, z - 30));
  assert.equal(at("tile-blue", freeX, z).reason, PlacementReason.Full);
  assert.ok(builder.pickUp(0));
  assert.ok(build("move", freeX, z), "a move doesn't need an extra slot");
  assert.equal(builder.count, MAX_PIECES);
  builder.setActive(false);
  assert.equal(builder.fits(p, [], []), PlacementReason.AwayFromHome);
  assert.equal(at("tile-blue", x, z).reason, PlacementReason.AwayFromHome);
});

test("the live notebook gates new placements, including blueprints, while kept pieces can still be edited", () => {
  const { builder, at, build } = setup({ picnic: [["wall", OPEN.x, OPEN.z, 0, 0]] });
  const notebook = new Notebook(null, "test-fly");
  builder.isUnlocked = (id) => notebook.isUnlocked(id);
  assert.deepEqual(builder.availablePieces(), ["tile-blue", "tile-yellow", "crumb"]);
  assert.deepEqual(builder.availableBlueprints(), []);
  assert.equal(at("wall", -80, -170).reason, PlacementReason.Locked);
  assert.equal(at("blueprint-path", -80, -170).reason, PlacementReason.Locked);
  assert.equal(builder.pieces[0].kind, "wall");
  assert.ok(builder.pickUp(0));
  assert.ok(build("move", OPEN.x + 25, OPEN.z));
  notebook.unlock("blueprint-path");
  assert.deepEqual(builder.availableBlueprints(), ["blueprint-path"]);
  assert.ok(build("blueprint-path", -80, -170));
});

test("a blueprint uses the fit of every piece and commits no partial placement", () => {
  const { builder, world, kept, at, build } = setup();
  const { x, z } = OPEN;
  assert.ok(build("crumb", x, z + 15));
  assert.equal(at("blueprint-path", x, z).reason, PlacementReason.Overlap);
  assert.equal(builder.use("blueprint-path", [], []), false);
  assert.equal(kept.length, 1);
  assert.equal(world.solids.length, PICNIC.solids.length + 1);
  assert.ok(builder.undo([], []));
  assert.ok(at("blueprint-path", x, z).ok);
  assert.equal(builder.use("blueprint-path", [{ x, y: 0, z: z + 15 }], []), false);
  assert.equal(builder.aim.reason, PlacementReason.Fly);
  assert.deepEqual(builder.pieces, []);
  assert.ok(builder.canRedo, "a refused edit doesn't cut off redo");
  assert.ok(builder.use("blueprint-path", [], []));
  assert.equal(builder.pieces.length, 3);
  assert.equal(builder.redo([], []), false);
});

test("every blueprint can be rotated, placed, saved and undone in every place", () => {
  // A clear spot from each place's geometry, in blueprint palette order.
  const spots: Record<string, readonly (readonly [number, number])[]> = {
    greenhouse: [[-5, 80], [45, 80], [47.5, 85], [40, 77.5]],
    picnic: [[-15, 0], [-15, 0], [-7.5, -7.5], [-5, -5]],
    windowsill: [[65, 7.5], [65, 2.5], [65, 7.5], [65, 2.5]],
    lab: [[5, 35], [5, 35], [5, 35], [22.5, 37.5]],
    restaurant: [[-262.5, 2342.5], [-262.5, 2342.5], [-250, 2335], [-247.5, 2342.5]],
    kitchen: [[50, 187.5], [50, 187.5], [70, 147.5], [50, 197.5]],
  };
  for (const [id, place] of Object.entries(WORLDS)) {
    for (const [i, blueprint] of BLUEPRINT_IDS.entries()) {
      const world = new World(place);
      const saved = {};
      const builder = new Builder(world, saved, () => {});
      builder.enter(id, place);
      builder.rotateGhost();
      const [x, z] = spots[id][i];
      const foods = new Pantry(world, place.patches).foods;
      const aim = builder.point(blueprint, { x, y: place.start.y ?? 0, z }, false, FLY, [], foods);
      const label = `${id} ${blueprint}`;
      assert.equal(aim.reason, PlacementReason.Ok, label);
      assert.equal(aim.blueprint, blueprint, label);
      assert.equal(aim.turns, 1, label);
      for (const [index, [kind, dx, dz, local = 0]] of BLUEPRINTS[blueprint].entries()) {
        const p = aim.pieces[index];
        assert.equal(p.kind, kind, label);
        assert.equal(p.turns, (local + 1) % 8, label);
        assert.ok(Math.abs(p.x - (x + (dx + dz) * Math.SQRT1_2)) < 1e-9, label);
        assert.ok(Math.abs(p.z - (z + (dz - dx) * Math.SQRT1_2)) < 1e-9, label);
      }
      assert.ok(builder.use(blueprint, [], foods), label);
      assert.equal(world.solids.length, place.solids.length + aim.pieces.length, label);
      const reload = new Builder(new World(place), JSON.parse(JSON.stringify(saved)), () => {});
      reload.enter(id, place);
      assert.deepEqual(reload.pieces, builder.pieces, label);
      assert.ok(builder.undo([], []), label);
      assert.equal(builder.pieces.length, 0, label);
      assert.equal(builder.undo([], []), false, label);
      assert.ok(builder.redo([], []), label);
      assert.equal(builder.pieces.length, BLUEPRINTS[blueprint].length, label);
    }
  }
});

test("reloading touching walls preserves the exact positions of a diagonal maze", () => {
  const place = WORLDS.greenhouse;
  const world = new World(place);
  const saved = {};
  const builder = new Builder(world, saved, () => {});
  builder.enter("greenhouse", place);
  builder.rotateGhost();
  const at = { x: 55, y: 0, z: 5 };
  assert.ok(builder.point("blueprint-maze", at, false, FLY, [], []).ok);
  assert.ok(builder.use("blueprint-maze", [], []));
  const reload = new Builder(new World(place), JSON.parse(JSON.stringify(saved)), () => {});
  reload.enter("greenhouse", place);
  assert.deepEqual(reload.pieces, builder.pieces);
  const first = builder.pieces[0];
  assert.ok(builder.pickUp(0));
  const stalePointer = { ...first, y: first.y + 3 };
  const aim = builder.point("move", stalePointer, false, FLY, [], []);
  assert.equal(aim.reason, PlacementReason.Ok);
  assert.deepEqual(aim.piece, first);
  assert.ok(builder.use("move", [stalePointer], []), "returning the same piece cancels the move");
  assert.deepEqual(builder.pieces[0], first);
});

test("a blueprint ghost is one mesh and its vertices match the placed arrangement", () => {
  const { builder, at } = setup();
  const view = new KitView(new THREE.Scene());
  const light = new Daylight("noon", picnic.palettes);
  const weather = new WeatherNow();
  builder.rotateGhost();
  const aim = at("blueprint-garden", OPEN.x, OPEN.z);
  assert.ok(aim.ok);
  view.update(builder, aim, false, 1, 0, light, weather, true);
  const drawn = view.group.children.filter((v) => v.visible);
  assert.equal(drawn.length, 1);
  const mesh = drawn[0] as THREE.Mesh;
  mesh.updateMatrixWorld();
  const positions = mesh.geometry.getAttribute("position");
  const edge = mesh.geometry.getAttribute("ghostEdge");
  let index = 0;
  const vertex = new THREE.Vector3();
  const expected = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  for (const piece of aim.pieces) {
    const source = kitGeometries().get(piece.kind)!.getAttribute("position");
    for (let i = 0; i < source.count; i++) {
      assert.equal(edge.getX(index), 0);
      vertex.fromBufferAttribute(positions, index++).applyMatrix4(mesh.matrixWorld);
      expected.fromBufferAttribute(source, i).applyAxisAngle(up, pieceAngle(piece));
      expected.x += piece.x;
      expected.y += piece.y;
      expected.z += piece.z;
      assert.ok(vertex.distanceTo(expected) < 1e-5);
    }
    const firstEdge = index;
    while (index < edge.count && edge.getX(index) === 1) {
      vertex.fromBufferAttribute(positions, index++).applyMatrix4(mesh.matrixWorld);
      assert.ok(Math.abs(vertex.y - piece.y - 0.075) < 1e-5, "the rim follows this part's resting height");
    }
    assert.ok(index > firstEdge, "every part has a visible footprint");
  }
  assert.equal(index, positions.count);
});
