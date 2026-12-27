// Read the rendered quads, including the remote's raised focus outline.
// The TV's overscan, a phone's notch and a tablet's home indicator all reach
// the game through the same host contract, in CSS pixels.
import assert from "node:assert/strict";
import { parseArgs } from "node:util";
import { SAFE_AREA_PROPERTY, UI_PREFERENCES_PROPERTY } from "@fly/contracts";
import { QuadKind } from "@fly/ui";
import { chromium } from "playwright";
import type { Page } from "playwright";
import type { BufferGeometry, Mesh, ShaderMaterial, Vector4 } from "three";
import {
  chromiumPath, contextFor, gameUp, gpuFlags, holdSteady, readState, startServer,
  stopServer, waitFor, waitForGameTime, waitWithin,
} from "../../../scripts/play.ts";
import type { Game } from "../src/game.ts";
import { LEVELS } from "../src/quality.ts";
import { safeRect } from "../src/ui/layout.ts";
import { outsideSafe, quadOverflows } from "../tests/tv-safe-bounds.ts";
import { SHAPES } from "../tests/shapes.ts";
import { atlasProfiles } from "./atlas-profiles.ts";
import type { AtlasProfile } from "./atlas-profiles.ts";
import { shelfOrder } from "./places.ts";
import { focusPlate } from "./settings.ts";
import { goToDepth, openShelf, pickTool, useEdition } from "./shell.ts";

const snapshot = (page: Page) => page.evaluate((scrim) => {
  const game = (globalThis as unknown as { __fly: Game }).__fly;
  const { screen, shape, ui, tray, fader, trace, replaying } = game;
  const play = screen === "play" && !replaying;
  // The eye captions and the tablet's nervous system draw outside the
  // retained UI. The first uses design units, the second panel-local pixels.
  const picture = () => {
    if (!game.eyesView.mesh.visible) return null;
    const child = game.eyesView.mesh.children.find((mesh) => mesh.visible) as Mesh<BufferGeometry, ShaderMaterial>;
    const u = child.material.uniforms;
    if (u.labels) {
      const { x, y, z: w, w: h } = u.labels.value as Vector4;
      return { x, y, w, h };
    }
    const { x, y, z, w } = u.uPicture.value as Vector4;
    const sx = shape.design.width / u.uFrame.value.x;
    const sy = shape.design.height / u.uFrame.value.y;
    return { x: (x + u.uPanel.value.x) * sx, y: y * sy, w: (z - x) * sx, h: (w - y) * sy };
  };
  const focus = screen === "play" ? null : game.screens[screen]?.surface.focus.current;
  // A clip can hide the offending part of a raised control. Inspect its
  // outermost ink before clipping as well as checking what reaches the GPU.
  const outline = focus?.focused && ui.quads.find((q) =>
    q.parent === focus.root && !q.culled && q.wOpacity > 0.05 && q.x < 0 && q.y < 0 && q.w > focus.root.w);
  return {
    frame: shape,
    focus: focus?.id,
    outline: outline && {
      lift: -focus.root.dy, scale: focus.root.scale,
      x: outline.wx, y: outline.wy, w: outline.w * outline.wa, h: outline.h * outline.wd,
      left: outline.cx0, top: outline.cy0, right: outline.cx1, bottom: outline.cy1,
    },
    instrument: play && {
      keys: Array.from({ length: 5 }, (_, i) => tray.keyRect(i)),
      tray: tray.bounds, strip: tray.traceRect,
      visible: !trace.root.culled && !fader.root.culled,
      stops: Array.from({ length: 6 }, (_, i) => fader.stopY(i)),
      scale: fader.scaleBarLabel, length: fader.scaleBarWidthDu, perMm: game.director.duPerMm,
      depth: game.depth.value, eyes: game.eyesView.state, picture: picture(),
    },
    replay: replaying && game.why.mesh.visible && game.why.bounds,
    // Four scrims shade the whole world around the nerve drawing. The
    // chart, digits and moving playhead must still fit the safe area.
    quads: ui.quads.filter((q) => !(q.kind === scrim && q.parent?.clipChildren &&
      q.parent.parent === game.why.card)).map((q) => {
      const { kind, culled, wOpacity, wa, wb, wc, wd, wx, wy, w, h, cx0, cy0, cx1, cy1 } = q;
      const name = q === ui.legacy ? "legacy overlay" : "image" in q
        ? (q.image as { name: string }).name : `${q.constructor.name} in ${q.parent?.constructor.name}`;
      return { name, kind, culled, wOpacity, wa, wb, wc, wd, wx, wy, w, h, cx0, cy0, cx1, cy1 };
    }),
  };
}, QuadKind.scrim);

async function tour(page: Page, profile: AtlasProfile) {
  const viewport = page.viewportSize()!;
  const failures: string[] = [];
  const press = async (key: string, spec: string) => {
    await page.keyboard.press(key);
    await waitWithin(page, spec, 8);
  };
  const check = async (screen: string, wanted?: string) => {
    // The screen name is published before the previous surface has faded out.
    await waitForGameTime(page, 0.6);
    const { frame, quads, instrument, focus, outline, replay } = await snapshot(page);
    assert.ok(Math.abs(frame.design.width * frame.unit - viewport.width) < 0.01, `${screen}: viewport width`);
    assert.ok(Math.abs(frame.design.height * frame.unit - viewport.height) < 0.01, `${screen}: viewport height`);
    assert.equal(frame.coarse, profile.input === "touch");
    for (const [side, inset] of Object.entries(frame.safe)) {
      assert.ok(Math.abs(inset * frame.unit - profile.insets[side as keyof typeof frame.safe]) < 0.01, `${screen}: ${side} inset`);
    }
    const results = quadOverflows(quads, frame);
    const area = safeRect(frame);
    assert.ok(results.checked > 0, `${screen} should have visible quads`);
    for (const { name, rect } of results.failures) failures.push(`${screen} / ${name} ${JSON.stringify(rect)} outside ${JSON.stringify(area)}`);

    assert.equal(focus, wanted, `${screen}: remote focus`);
    if (wanted) {
      assert.ok(outline, `${screen}: focus outline missing`);
      assert.ok(outline.lift > 3.5 && outline.scale > 1.05, `${screen}: focus did not lift`);
      const { x, y, w, h, left, top, right, bottom } = outline;
      if (outsideSafe(outline, frame) || x < left - 0.5 || y < top - 0.5 || x + w > right + 0.5 || y + h > bottom + 0.5)
        failures.push(`${screen}: clipped focus on ${wanted} ${JSON.stringify(outline)}`);
    } else if (instrument) {
      const { keys, strip, tray, visible, stops, scale, length, perMm, depth, eyes, picture } = instrument;
      assert.ok(visible && !outsideSafe(tray, frame) && !outsideSafe(strip, frame), `${screen}: live instrument`);
      const min = frame.coarse ? 36 : 44;
      for (const [i, key] of keys.entries()) {
        assert.ok(!outsideSafe(key, frame) && key.w >= min && key.h >= min, `${screen}: key ${i} ${JSON.stringify(key)}`);
        assert.ok(key.y >= strip.y + strip.h && (!i || key.x > keys[i - 1].x + keys[i - 1].w), `${screen}: separate targets`);
        if (frame.coarse) assert.ok(Math.min(key.w, key.h) * frame.unit >= 45, `${screen}: 45 pt minimum`);
      }
      assert.ok(stops.every((y, i) => y >= area.y && y <= area.y + area.h && (!i || y < stops[i - 1])), "six Fader stops");
      if (eyes !== "hidden") {
        assert.ok(picture && picture.w > 0 && picture.h > 0 && !outsideSafe(picture, frame),
          `${screen}: ${eyes} outside the safe area: ${JSON.stringify(picture)}`);
        if (profile.id === "ipad") {
          const split = 0.6 * frame.design.width;
          assert.ok(tray.x + tray.w < split && picture.x > split, `${screen}: ${eyes} and Tray must stay in separate panes`);
        } else assert.ok(picture.y + picture.h <= tray.y, `${screen}: ${eyes} must clear the Tray`);
      }
      if (depth === 5) {
        assert.equal(eyes, "eyes");
        assert.equal(scale, "", "the eye maps have no world scale");
      } else {
        assert.equal(eyes, profile.id === "ipad" ? "bench" : "hidden");
        assert.match(scale, /^(?:10 mm|5 mm|1 mm|500 µm|100 µm|50 µm)$/);
        const expected = parseFloat(scale) * (scale.endsWith("µm") ? 0.001 : 1) * perMm;
        assert.ok(Math.abs(length / expected - 1) <= 0.02, `${screen}: ${scale} at the fly`);
      }
    } else assert.ok(replay && !outsideSafe(replay, frame), "rewind fits its recorded nervous system in the safe area");
    console.log(`${screen}: ${results.checked} quads`);
  };

  await waitFor(page, "screen=play,brain=running,edition=full,place=lab,depth=2.00", 120_000);
  await pickTool(page, "feather");
  await check("Fly / Feather");
  for (const stop of [1, 2, 3, 4, 5] as const) {
    const { view, focus, ring, atRoot } = await goToDepth(page, stop);
    assert.equal(focus, "", "no remote focus in play");
    assert.equal(ring, "false", "no focus outline in play");
    assert.equal(atRoot, "false");
    if (stop === 5) await waitWithin(page, "eyesView=eyes", 8);
    await check(view);
    if (stop >= 3) await press("Escape", "screen=play,view=follow,depth=2.00,slot=feather,atRoot=false");
  }
  await press("Space", "screen=play,rewind=true,atRoot=false,why~.+");
  await check("Rewind");
  await press("Escape", "screen=play,rewind=false,controls=true");
  await goToDepth(page, 1);
  await openShelf(page);
  for (const [i, place] of shelfOrder.entries()) {
    const focus = `place:${place}`;
    if (i) await press("ArrowRight", `screen=shelf,focus=${focus},atRoot=true`);
    await check(`Shelf / ${place}`, focus);
  }
  for (const row of ["light", "pace", "delay", "about", "sync"] as const) {
    await focusPlate(page, row);
    await check(`Plate / ${row}`, row);
    if (row === "about") {
      await press("Enter", "screen=about,atRoot=false");
      await check("About", "acknowledgements");
      await press("Enter", "screen=about,acknowledgement=0");
      await check("Licences", "back");
      await press("Escape", "screen=about,acknowledgement=");
      await press("Escape", "screen=shelf,focus=about,atRoot=true");
    } else if (row === "sync") {
      await press("Enter", "screen=sync,atRoot=false");
      await check("Transfer", "transfer-make");
      await press("Escape", "screen=shelf,focus=sync,atRoot=true");
    }
  }
  await press("Space", "screen=play,view=follow,atRoot=false,controls=true");
  assert.deepEqual(failures, [], `${profile.name}: UI outside safe area or clipped focus (design units)`);
}

const { values } = parseArgs({ options: { url: { type: "string" } } });
const served = values.url ? undefined : await startServer();
try {
  const url = values.url ?? served!.url;
  const browserServer = await chromium.launchServer({ executablePath: chromiumPath(), args: gpuFlags() });
  console.log(`Safe-area processes: Vite ${served?.server.pid ?? "external"}, Chromium ${browserServer.process().pid}`);
  try {
    const browser = await chromium.connect(browserServer.wsEndpoint());
    for (const profile of atlasProfiles) {
      if (profile.input === "mouse") continue;
      const options = contextFor({ ...profile, url });
      // The wrapped app uses the entire screen, including the browser chrome's space.
      if (profile.id === "iphone-landscape" || profile.id === "iphone-portrait") {
        const { width, height } = SHAPES[profile.id === "iphone-landscape" ? "a phone on its side" : "a phone upright"];
        options.viewport = options.screen = { width, height };
      }
      const context = await browser.newContext(options);
      try {
        console.log(profile.name);
        await holdSteady(context, LEVELS.length - 1);
        await useEdition(context, "full");
        await context.addInitScript(({ property, insets, preferences }) => {
          Object.defineProperty(window, property, { value: insets });
          Object.defineProperty(window, preferences, { value: { textScale: 1.2, reduceMotion: false } });
        }, { property: SAFE_AREA_PROPERTY, insets: profile.insets, preferences: UI_PREFERENCES_PROPERTY });
        const page = await context.newPage();
        const errors: string[] = [];
        page.on("pageerror", (error) => errors.push(error.message));
        await page.goto(url);
        await gameUp(page);
        try {
          await tour(page, profile);
        } catch (error) {
          console.error("Canvas state", await readState(page));
          throw error;
        }
        assert.deepEqual(errors, []);
      } finally {
        await context.close();
      }
    }
  } finally {
    await browserServer.kill();
  }
} finally {
  if (served) await stopServer(served.server);
}
