import assert from "node:assert/strict";
import { test } from "node:test";
import { Card, HitMap, uiPreferences } from "@fly/ui";
import type { Hit } from "@fly/ui";
import { TV_FRAME, frameFor } from "../src/display.ts";
import { safeRect } from "../src/ui/layout.ts";
import type { Point } from "../src/ui/screens/types.ts";
import { SyncScreen } from "../src/ui/screens/sync.ts";
import type { SyncView } from "../src/ui/screens/sync.ts";
import { ABOUT, AboutScreen, noticeWrap } from "../src/ui/shell/about.ts";
import { blankCanvas, measuredCanvas, writtenOn } from "./canvas.ts";
import { frames } from "./shapes.ts";
import { codeReady, screenRig } from "./shell-rig.ts";

function point(type: Point["type"], x: number, y: number, dy = 0, hit: Hit | null = null): Point {
  return { type, x, y, dy, dx: 0, hit, tap: type === "up" };
}

test("returning from About restores the scrolled Shelf, even when Back interrupts its fade", () => {
  const frame = frameFor(320, 568, undefined, true);
  const calls: string[] = [];
  const { kit, shell, shelf, step, layer, tap } = screenRig(frame, {
    weatherOutside: true, open: (id) => calls.push(id), back: () => calls.push("back"),
  });
  const screen = shelf();
  const about = new AboutScreen(shell, kit);
  const box = (id: string) => screen.surface.widgets.get(id)!.drawnBounds({ x: 0, y: 0, w: 0, h: 0 });
  const pane = screen.pane!;
  const foot = box("about");
  assert.ok(foot.y + foot.h <= pane.y + pane.h);
  assert.ok(box("weather").y + box("weather").h > foot.y);
  for (let i = 0; i < 4; i++) screen.press("down", i > 0);
  assert.equal(screen.focusId, "weather");
  step(screen);
  assert.ok(box("weather").y + box("weather").h > foot.y, "the last setting scrolls into view");
  step(screen, 60);
  const last = box("weather");
  assert.ok(last.y + last.h < foot.y);
  assert.deepEqual(box("about"), foot);
  const first = box("place:lab");
  assert.ok(first.y < pane.y);
  assert.notEqual(layer.hitAt(first.x + first.w / 2, pane.y - 1, 0, screen.id)?.hit.id, "place:lab");
  screen.press("down", false);
  assert.equal(screen.focusId, "about");
  step(screen, 60);
  tap(screen, "about");
  screen.hide();
  about.layout(frame);
  about.show();
  about.enter();
  step(about);
  assert.ok(about.surface.root.opacity > 0 && about.surface.root.opacity < 1);
  about.press("back", false);
  about.hide();
  step(about);
  screen.show();
  screen.enter();
  step(screen, 60);
  assert.equal(screen.focusedId, "about");
  assert.equal(box("place:lab").y, first.y);
  assert.deepEqual(box("about"), foot);
  tap(screen, "about");
  assert.deepEqual(calls, ["about", "back", "about"]);
});

test("a configured privacy policy is reachable offline with remote, touch and assistive focus", () => {
  for (const frame of [TV_FRAME, frameFor(320, 568, undefined, true)]) {
    const { kit, shell, open, step, tap } = screenRig(frame);
    const policy = [{ heading: "Local saves", body: "Only on this device. ".repeat(120) }];
    const screen = new AboutScreen(shell, kit, undefined, policy);
    open(screen);
    assert.deepEqual(screen.surface.describe().map(item => item.id), ["back", "acknowledgements", "privacy"]);
    screen.press("down", false);
    const d: DOMStringMap = {};
    screen.publish(d);
    const offset = d.aboutScroll;
    if (frame.coarse) tap(screen, "privacy");
    else {
      screen.press("right", false);
      assert.equal(screen.surface.semanticFocusId, "privacy");
      screen.press("select", false);
    }
    step(screen, 30);
    assert.equal(screen.accessName, "Privacy policy");
    assert.match(screen.accessBody, /Local saves\. Only on this device/);
    assert.deepEqual(screen.surface.describe().map(item => item.id), ["back"]);
    screen.press("down", false);
    screen.publish(d);
    assert.ok(Number(d.aboutScroll) > 0);
    screen.press("back", false);
    screen.publish(d);
    assert.equal(screen.accessName, "About the fly");
    assert.equal(screen.surface.semanticFocusId, "privacy");
    assert.equal(d.aboutScroll, offset);
    screen.press("left", false);
    screen.press("select", false);
    assert.equal(screen.accessName, "Acknowledgements");
  }
});

test("About scrolls in line steps and restores the article after notices", () => {
  const calls: string[] = [];
  const { kit, shell, open, step, layer, tap } = screenRig(TV_FRAME, { back: () => calls.push("back") });
  const screen = new AboutScreen(shell, kit);
  open(screen);
  const d: DOMStringMap = {};
  screen.publish(d);
  assert.equal(d.aboutScroll, "0");
  screen.point(point("wheel", TV_FRAME.design.width / 2, TV_FRAME.design.height / 2, 5));
  step(screen);
  assert.equal(layer.drawn, 0);
  screen.press("down", false);
  step(screen);
  assert.equal(layer.drawn, 1);
  screen.publish(d);
  const reading = Number(d.aboutScroll);
  assert.equal(reading, 74);

  screen.press("right", false);
  screen.publish(d);
  assert.equal(d.acknowledgement, "0");
  assert.equal(d.aboutScroll, "0");
  screen.press("down", false);
  screen.publish(d);
  assert.ok(Number(d.aboutScroll) > 0);
  step(screen, 60);
  tap(screen, "next-notice");
  screen.publish(d);
  assert.equal(d.acknowledgement, "1");
  assert.equal(d.aboutScroll, "0");
  screen.press("back", false);
  screen.publish(d);
  assert.equal(d.acknowledgement, "");
  assert.equal(Number(d.aboutScroll), reading);
  assert.deepEqual(calls, []);

  step(screen);
  tap(screen, "acknowledgements");
  screen.publish(d);
  assert.equal(d.acknowledgement, "0");
  screen.press("back", false);
  const { width, height } = TV_FRAME.design;
  screen.point(point("down", width / 2, height / 2));
  screen.point(point("drag", width / 2, height / 2 - 50, -50));
  screen.publish(d);
  assert.equal(Number(d.aboutScroll), reading + 50);
  screen.press("back", false);
  assert.deepEqual(calls, ["back"]);
});

test("About leaves room above the focused footer and scrolls past every line even on a short phone", (t) => {
  const before = uiPreferences.textScale;
  t.after(() => { uiPreferences.textScale = before; });
  uiPreferences.textScale = 1.2;
  for (const frame of [frameFor(320, 480, undefined, true), frameFor(480, 320, undefined, true), TV_FRAME]) {
    const { shell, kit, open, layer } = screenRig(frame, { glyphs: "remote" });
    const screen = new AboutScreen(shell, kit);
    open(screen);
    const page = layer.quads.find((q) => q instanceof Card && q.image.name === "about:page");
    assert.ok(page instanceof Card);
    const footer = screen.surface.widgets.get("acknowledgements")!.drawnBounds({ x: 0, y: 0, w: 0, h: 0 });
    assert.ok(page.wy + page.h * page.wd < footer.y - 5);
    const measure = blankCanvas();
    const expected: string[] = [];
    for (const { heading, body } of ABOUT) {
      if (heading) expected.push(...noticeWrap(measure, heading, page.w, 18, 600));
      expected.push(...noticeWrap(measure, body, page.w, 16));
    }
    const missing = new Set(expected);
    for (let i = 0; missing.size && i < expected.length + ABOUT.length; i++) {
      const g = blankCanvas();
      page.image.paint(g, page.w, page.h, new HitMap());
      const lines = writtenOn(g);
      assert.ok(lines.length && lines.at(-1)!.size <= 16 * uiPreferences.textScale, "no heading left by itself");
      for (const line of lines) missing.delete(line.text);
      screen.press("down", false);
    }
    assert.deepEqual([...missing], []);
  }
});

test("About wraps long licence URLs without dropping characters", () => {
  const url = "https://example.org/licenses/a-long-token-without-spaces-or-hyphens-to-wrap-on";
  const g = blankCanvas();
  const lines = noticeWrap(g, url, 180, 16);
  assert.ok(lines.every((line) => g.measureText(line).width <= 180));
  assert.equal(lines.join(""), url);
});

test("an iCloud handoff puts Bring back first and keeps actions inside a short screen", () => {
  const frame = frameFor(568, 320, { top: 4, right: 12, bottom: 8, left: 12 }, true);
  const { kit, shell, open, step, tap } = screenRig(frame);
  const actions: string[] = [];
  let transfer = false;
  const sync = new SyncScreen(Object.assign(shell, {
    syncView: (): SyncView => transfer ? codeReady : {
      title: "Pip is on the iPhone",
      detail: "Bring your fly back to this screen.",
      icon: "settings-display",
      canGoBack: false,
      actions: [
        { id: "icloud-open", label: "Bring back", icon: "home-fly" },
        { id: "icloud-local", label: "Play locally", icon: "place-house" },
        { id: "transfer-open", label: "Transfer fly", icon: "share" },
      ],
    },
    syncAction: (id: string) => { actions.push(id); return true; },
  }), kit);
  open(sync);
  assert.equal(sync.accessName, "Pip is on the iPhone");
  assert.equal(sync.focusedId, "icloud-open");
  assert.ok(!sync.surface.describe().some((item) => item.id === "back"));
  sync.press("select", false);
  step(sync, 60);
  tap(sync, "transfer-open");
  transfer = true;
  sync.refresh();
  step(sync, 60);
  for (const item of sync.surface.describe()) {
    const button = sync.surface.widgets.get(item.id)!;
    const { x, y, w, h } = button.bounds({ x: 0, y: 0, w: 0, h: 0 });
    assert.ok(x >= frame.safe.left && y >= frame.safe.top && x + w <= frame.design.width - frame.safe.right && y + h <= frame.design.height - frame.safe.bottom);
  }
  tap(sync, "transfer-read");
  assert.deepEqual(actions, ["icloud-open", "transfer-open", "transfer-read"]);
});

test("transfer keeps the complete message above reachable keys through a failed save and import", (t) => {
  const before = uiPreferences.textScale;
  t.after(() => { uiPreferences.textScale = before; });
  const inset = frameFor(320, 300, { top: 24, right: 0, bottom: 20, left: 0 }, true);
  const views: SyncView[] = [
    {
      title: "Your fly is on another device", icon: "home-fly", canGoBack: false,
      detail: "Can’t switch to local saves. iCloud is still on.",
      actions: [
        { id: "icloud-open", label: "Bring back", icon: "back" },
        { id: "icloud-local", label: "Play locally", icon: "place-house" },
      ],
    },
    {
      title: "Open your iCloud fly", icon: "save", canGoBack: false,
      detail: "iCloud may also save this device’s fly and its learned memory.",
      actions: [
        { id: "icloud-open", label: "Use iCloud fly", icon: "save" },
        { id: "icloud-local", label: "Play locally", icon: "place-house" },
      ],
    },
    {
      title: "Transfer fly", icon: "share", canGoBack: true,
      detail: "Can’t save on this device. Export your fly before closing.",
      actions: [{ id: "transfer-make", label: "Preparing code…", icon: "share" }, ...codeReady.actions.slice(2)],
    },
    codeReady,
    { ...codeReady, detail: "The saved fly has changed. Reopen Flies before importing." },
    {
      title: "Bring in transferred fly?", icon: "home-fly", canGoBack: true,
      detail: "Juniper will replace Clover and its saved memory on this device.",
      actions: [{ id: "transfer-apply", label: "Replace fly", icon: "check" }],
    },
  ];
  for (const scale of [1, 1.2]) for (const frame of [
    inset, frameFor(480, 320, undefined, true), frameFor(320, 480, undefined, true),
    frameFor(390, 300), TV_FRAME, ...frames().map(([, frame]) => frame),
  ]) {
    uiPreferences.textScale = scale;
    const safe = safeRect(frame);
    for (const view of views) {
      const { kit, shell, layer, open, point } = screenRig(frame, { syncView: () => view });
      const sync = new SyncScreen(shell, kit);
      open(sync);
      const message = `${view.title} in ${safe.w} × ${safe.h} at ${scale}×`;
      const pane = sync.pane!;
      assert.ok(pane.x >= safe.x - 1e-6 && pane.y >= safe.y - 1e-6 &&
        pane.x + pane.w <= safe.x + safe.w + 1e-6 && pane.y + pane.h <= safe.y + safe.h + 1e-6, message);
      assert.equal(sync.focusedId, view.actions[0].id === "transfer-apply" ? "back" : view.actions[0].id);
      let bottom = pane.y;
      for (const [id, copy] of [["title", view.title], ["detail", view.detail]]) {
        const card = layer.quads.find(q => q instanceof Card && q.image.name === "sync:" + id);
        assert.ok(card instanceof Card && !card.culled && card.wy >= bottom, message);
        const g = blankCanvas();
        card.image.paint(g, card.w, card.h, new HitMap());
        const lines = writtenOn(g);
        assert.equal(lines.map(line => line.text).join(" "), copy, message);
        for (const { y, size, width } of lines) {
          assert.ok(size >= 14 * scale && width <= card.w && size <= card.h / lines.length, message);
          assert.ok(y >= size / 2 && y + size / 2 <= card.h, message);
        }
        bottom = card.wy + card.h;
      }
      const ids = view.actions.map(action => action.id);
      if (view.canGoBack) ids.unshift("back");
      assert.deepEqual(sync.surface.describe().map(item => item.id), ids, message);
      for (const id of ids) {
        const { x, y, w, h } = sync.surface.widgets.get(id)!.drawnBounds({ x: 0, y: 0, w: 0, h: 0 });
        assert.ok(x >= pane.x && x + w <= pane.x + pane.w && y >= pane.y && y + h <= pane.y + pane.h, message);
        assert.ok(h >= (frame.coarse ? 36 : 44) && (id === "back" || y >= bottom + 5), message);
        point(sync, id);
      }
    }
  }
});

test("two full-length fly names leave the entire warning and both touch targets visible", (t) => {
  const before = uiPreferences.textScale;
  t.after(() => { uiPreferences.textScale = before; });
  uiPreferences.textScale = 1.2;
  const frame = frameFor(320, 300, { top: 24, right: 0, bottom: 20, left: 0 }, true);
  // Full-width fallback glyphs and emoji need more than the usual half em.
  const canvas = () => measuredCanvas((text, size) => [...text].reduce((w, char) =>
    w + size * (char.length === 2 ? 1.25 : char.charCodeAt(0) > 127 ? 1 : 0.5), 0));
  for (const [incoming, current] of [
    ["初夏の夕暮れにバナナを食べる元気なショウジョウバ", "古いリンゴの木の下で暮らす小さなショウジョウバエ"],
    ["🍎".repeat(24), "🍊".repeat(24)],
  ]) {
    const detail = `${incoming} will replace ${current} and its saved memory on this device.`;
    const { kit, shell, open, point, layer } = screenRig(frame, { syncView: () => ({
      title: "Bring in transferred fly?", icon: "home-fly", canGoBack: true, detail,
      actions: [{ id: "transfer-apply", label: "Replace fly", icon: "check" }],
    }) });
    Object.assign(kit, { g: canvas() });
    const sync = new SyncScreen(shell, kit);
    open(sync);
    assert.equal(sync.focusedId, "back");
    assert.equal(sync.accessBody, detail);
    const body = layer.quads.find(q => q instanceof Card && q.image.name === "sync:detail");
    assert.ok(body instanceof Card && !body.culled);
    const g = canvas();
    body.image.paint(g, body.w, body.h, new HitMap());
    const lines = writtenOn(g);
    assert.equal(lines.map(line => line.text).join("").replaceAll(" ", ""), detail.replaceAll(" ", ""));
    for (const { size, width } of lines) {
      assert.ok(size >= 14 * uiPreferences.textScale && size <= body.h / lines.length);
      assert.ok(width <= body.w * 1.4);
    }
    for (const id of ["back", "transfer-apply"]) {
      const { y, h } = sync.surface.widgets.get(id)!.drawnBounds({ x: 0, y: 0, w: 0, h: 0 });
      assert.ok(y >= frame.safe.top && y + h <= frame.design.height - frame.safe.bottom && h * frame.unit >= 45);
      assert.ok(id === "back" ? y + h <= body.wy : y >= body.wy + body.h + 5);
      point(sync, id);
    }
  }
});

test("the Shelf warns about lost saves and recovers focus when the warning clears", () => {
  for (const original of [undefined, "Transfer fly", "iCloud & transfer"]) {
    const { shell, step, shelf, tap } = screenRig(TV_FRAME, { syncLabel: original });
    const screen = shelf();
    const saveLabel = () => screen.accessItems().find(item => item.id === "sync")?.name;
    assert.equal(saveLabel(), original);
    Object.assign(shell, { syncLabel: "Not saved" });
    step(screen, 30);
    assert.equal(saveLabel(), "Not saved");
    screen.surface.focusOn("sync");
    tap(screen, "sync");
    Object.assign(shell, { syncLabel: original });
    screen.enter();
    step(screen, 30);
    assert.equal(saveLabel(), original);
    assert.equal(screen.focusId, original ? "sync" : "about");
  }
});
