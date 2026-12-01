import assert from "node:assert/strict";
import { test } from "node:test";
import { Kit, UiLayer } from "@fly/ui";
import { measureUi } from "./ui-budget.ts";
import { TV_FRAME } from "../src/display.ts";
import { Notebook } from "../src/notebook/notebook.ts";
import { NotebookScreen } from "../src/ui/screens/notebook.ts";
import { blankCanvas } from "./canvas.ts";

// Each lap contains complete left/right page turns and focus sweeps.
const FRAMES = 132 * 4 * 8;

test("TV notebook page turns and focus springs keep the atlas clean", async (t) => {
  const make = (width: number, height: number) => ({ width, height, getContext: blankCanvas });
  const layer = new UiLayer(make);
  layer.resize(854, 480, 1280, 720);
  const screen = new NotebookScreen(new Kit(layer, make), {
    shape: TV_FRAME, notebook: new Notebook(null, "seed"), notebookAlbum: "fly",
    notebookAlbumChanges: 0, glyphs: "remote", notebookFlyName: () => "Fly 1",
    notebookPicture: () => Promise.resolve(null), openAlbum: () => {}, back: () => {},
  });
  screen.enter();
  const dt = 1 / 60;
  const update = () => {
    screen.update(dt);
    layer.update(dt);
  };
  for (let i = 0; i < 40; i++) update();
  screen.press("right", false);
  screen.press("select", false);
  for (let i = 0; i < 40; i++) update();
  screen.press("down", false);
  for (let i = 0; i < 40; i++) update();
  const draws = layer.atlas.draws;
  for (const page of layer.atlas.pages) page.uploaded();

  let direction = 1;
  let frame = 0;
  const animate = () => {
    if (frame % 66 === 0) {
      screen.swipe(direction);
      direction *= -1;
    } else if (frame % 22 === 5) screen.press("down", false);
    else if (frame % 22 === 16) screen.press("up", false);
    frame++;
    update();
  };

  for (let i = 0; i < FRAMES * 5; i++) animate();
  const ms = await measureUi(t, animate, FRAMES, "Notebook frame").finally(() => {
    assert.equal(layer.atlas.draws, draws);
    for (const page of layer.atlas.pages) assert.equal(page.dirtyCount, 0);
  });
  // Leave headroom above the initial hosted high of 0.05449 ms.
  if (ms !== undefined) assert.ok(ms < 0.069, `${ms.toFixed(4)} M5 Pro CPU ms a frame; budget 0.069`);
});
