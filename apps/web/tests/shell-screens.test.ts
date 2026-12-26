import assert from "node:assert/strict";
import { test } from "node:test";
import { Card, HitMap, uiPreferences } from "@fly/ui";
import type { Hit } from "@fly/ui";
import { TV_FRAME, frameFor } from "../src/display.ts";
import type { Point } from "../src/ui/screens/types.ts";
import { SyncScreen } from "../src/ui/screens/sync.ts";
import type { SyncView } from "../src/ui/screens/sync.ts";
import { ABOUT, AboutScreen, noticeWrap } from "../src/ui/shell/about.ts";
import { blankCanvas, writtenOn } from "./canvas.ts";
import { screenRig } from "./shell-rig.ts";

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
    syncView: (): SyncView => transfer ? {
      title: "Transfer code ready",
      detail: "Open the code or file on the other screen.",
      icon: "share",
      canGoBack: true,
      actions: [
        { id: "transfer-copy", label: "Copy code", icon: "share" },
        { id: "transfer-file", label: "Export file", icon: "save" },
        { id: "transfer-paste", label: "Paste code", icon: "pencil" },
        { id: "transfer-read", label: "Import file", icon: "save" },
      ],
    } : {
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
