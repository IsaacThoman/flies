import assert from "node:assert/strict";
import { test } from "node:test";
import { AT_ROOT_PROPERTY } from "@fly/contracts";
import type { NativeVoiceOverBridge, VoiceOverAction, VoiceOverScreen } from "@fly/contracts";
import { createFly } from "@fly/fly";
import { Button, Kit, Slider, Stepper, Surface, Toggle, UiLayer, instrumentTheme } from "@fly/ui";
import type { WidgetSemantics } from "@fly/ui";
import { createPicnic } from "@fly/world";
import { MenuAccess } from "../src/accessibility/model.ts";
import { connectTvOSAccessibility } from "../src/accessibility/tvos.ts";
import { TV_FRAME } from "../src/display.ts";
import type { Game } from "../src/game.ts";
import { Depth } from "../src/instrument.ts";
import { Hands, selectTrayTool } from "../src/tools/hands.ts";
import { VisitScreen } from "../src/ui/screens/visit.ts";
import { Fader } from "../src/ui/shell/fader.ts";
import type { PlateScreen } from "../src/ui/shell/plate.ts";
import { LightWheel } from "../src/ui/shell/shelf-dials.ts";
import { Tray } from "../src/ui/shell/tray.ts";
import { NativeTextEntry } from "../src/ui/text-entry.ts";
import { Trace } from "../src/ui/trace.ts";
import { Recorder } from "../src/why/recorder.ts";
import { ReplayView } from "../src/why/replay.ts";
import { TOOL } from "../src/why/signals.ts";
import { blankCanvas } from "./canvas.ts";
import { fly, run } from "./recording.ts";
import { screenRig } from "./shell-rig.ts";

function rig() {
  const make = (width: number, height: number) => ({ width, height, getContext: blankCanvas });
  const surface = new Surface(new Kit(new UiLayer(make), make), "about");
  const screens: VoiceOverScreen[] = [];
  const announcements: string[] = [];
  const adjustments: (string | undefined)[] = [];
  const focusEchoes: boolean[] = [];
  const bridge: NativeVoiceOverBridge = {
    session: 0,
    publish(json, announcement, adjustedId, focusEcho = false) {
      focusEchoes.push(focusEcho);
      adjustments.push(adjustedId);
      screens.push(JSON.parse(json));
      if (announcement) announcements.push(announcement);
    },
  };
  let backs = 0;
  const about = {
    surface, accessName: "About", accessBody: "A fruit fly on your screen",
    press(button: string) { if (button === "back") backs++; },
  };
  const game = {
    screen: "about", screens: { about, online: { view: "rooms" } }, rooms: [],
    accessibilityChanged: null, accessInput() {}, menuChanged() { game.accessibilityChanged?.(); },
  } as unknown as Game;
  const connect = (session = 1) => {
    bridge.session = session;
    connectTvOSAccessibility(game, bridge);
  };
  const session = (number: number) => {
    bridge.session = number;
    bridge.onSession!(number);
  };
  const current = () => screens.at(-1)!;
  const send = (id: string, action: VoiceOverAction, surface = current().surface) => bridge.onCommand!(surface, id, action);
  return { about, game, surface, screens, announcements, adjustments, focusEchoes, bridge, connect, session, send, current, backs: () => backs };
}

test("tvOS leaves the projection dormant until enabled and drops queued work on disable", async (t) => {
  const r = rig();
  const read = t.mock.method(MenuAccess.prototype, "read");
  r.connect(0);
  r.game.menuChanged();
  assert.equal(r.game.accessibilityChanged, null);
  assert.equal(r.bridge.onCommand, undefined);
  assert.equal(read.mock.callCount(), 0);
  r.session(1);
  const first = r.current();
  const stale = r.bridge.onCommand!;
  r.game.menuChanged();
  r.game.menuChanged();
  await Promise.resolve();
  assert.equal(read.mock.callCount(), 2);
  assert.equal(r.screens.length, 1);
  r.about.accessBody = "The visible page changed";
  r.game.menuChanged();
  r.session(0);
  await Promise.resolve();
  assert.equal(read.mock.callCount(), 2);
  assert.equal(r.game.accessibilityChanged, null);
  assert.equal(r.bridge.onCommand, undefined);
  r.session(2);
  assert.equal(r.current().session, 2);
  assert.notEqual(r.current().surface, first.surface);
  stale(first.surface, "back", "activate");
  r.send("back", "activate", first.surface);
  assert.equal(r.backs(), 0);
});

function playRig() {
  const r = rig();
  const panel = new Surface(r.surface.kit, "play");
  const hands = new Hands(createPicnic());
  const depth = new Depth();
  const tray = new Tray(panel);
  tray.layout(TV_FRAME, false);
  const fader = new Fader(panel);
  fader.layout(TV_FRAME, tray.bounds.y, false);
  const trace = new Trace(panel);
  trace.layout(tray.traceRect);
  const recorder = new Recorder();
  trace.sync(recorder, false);
  const sent: string[] = [];
  Object.assign(r.game, {
    screen: "play", here: "picnic", panel, hands, depth, fader, tray, trace, xray: { amount: 0 }, eyesView: {},
    chooseTool(index: number) { Object.assign(r.game, { accessTarget: null }); selectTrayTool(hands, index); },
    setDepth(value: number) { depth.set(value, false, false, false); },
    useAccessible(target: string) {
      Object.assign(r.game, { accessTarget: target === "stop" || target === "use" ? null : target });
      sent.push(target);
      r.game.menuChanged();
    },
  });
  r.connect();
  const item = (id: string) => r.current().items.find((i) => i.id === id);
  return { ...r, item, tray, depth, recorder, trace, sent };
}

test("tvOS rejects a queued Drop sugar after Ball selection on the same Play surface", async () => {
  const r = playRig();
  const { surface, items } = r.current();
  const sugar = items.find((item) => item.name === "Drop sugar")!;
  r.send("tool:ball", "activate", surface);
  r.send(sugar.id, "activate", surface);
  assert.deepEqual(r.sent, []);
  await Promise.resolve();
  assert.equal(r.current().surface, surface);
  assert.equal(r.current().focus, "tool:ball");
  assert.equal(r.item(sugar.id), undefined);
  const ball = r.current().items.find((item) => item.name === "Send the ball")!;
  r.send(sugar.id, "activate", surface);
  r.send(ball.id, "activate", surface);
  assert.deepEqual(r.sent, ["use"]);
});

test("Play exposes the Tray, Trace and intended Depth, and losing Stop releases a held tool", async () => {
  const r = playRig();
  const { item, tray, depth, recorder, trace, sent } = r;
  assert.deepEqual(item("tool:feather")?.bounds, tray.keyRect(2));
  assert.equal(item("open-rewind"), undefined);
  run(recorder, fly(), 0.1);
  trace.sync(recorder, false);
  r.game.menuChanged();
  await Promise.resolve();
  assert.deepEqual(item("open-rewind")?.bounds, tray.traceRect);
  assert.equal(item("trace")?.value, trace.summary);
  r.send("fader", "increment");
  r.send("fader", "increment");
  await Promise.resolve();
  assert.equal(item("fader")?.value, "Focus");
  r.send("fader", "increment");
  r.send("tool:feather", "focus");
  r.send("tool:feather", "activate");
  await Promise.resolve();
  assert.equal(depth.value, 2);
  assert.equal(item("fader")?.value, "Eyes");
  assert.equal(item("tool:feather")?.selected, true);
  assert.equal(r.focusEchoes.at(-1), false);
  for (const id of ["face", "back-stroke", "shelf"]) {
    const box = item(id)!.bounds;
    assert.ok(box.x + box.w <= tray.bounds.x);
  }
  r.send("face", "activate");
  await Promise.resolve();
  const stopStroke = r.current().focus;
  assert.equal(item(stopStroke)?.name, "Stop stroking");
  assert.equal(r.focusEchoes.at(-1), false);
  assert.equal(item("face"), undefined);
  r.send("tool:air", "activate");
  await Promise.resolve();
  r.send("air", "activate");
  r.send(stopStroke, "activate");
  await Promise.resolve();
  assert.equal(item(r.current().focus)?.name, "Stop blowing");
  const count = r.screens.length;
  r.session(0);
  await Promise.resolve();
  assert.deepEqual(sent, ["face", "air", "stop"]);
  assert.equal(r.screens.length, count);
});

test("adjusting between two isolated Sugar events publishes a distinct VoiceOver value without moving focus", async () => {
  const r = rig();
  const recorder = new Recorder(), f = fly();
  run(recorder, f, 1);
  for (let i = 0; i < 2; i++) {
    run(recorder, f, 0.1, TOOL.sugar);
    run(recorder, f, 3.1);
  }
  const why = new ReplayView(createFly().nerves, r.surface.kit.layer);
  why.open(recorder);
  Object.assign(r.game, { screen: "play", replaying: true, why });
  r.connect();
  const event = () => r.current().items.find((item) => item.id === "why-event")!;
  const { surface, focus } = r.current();
  assert.equal(focus, event().id);
  // UIKit may still have a playback update queued when it posts the gesture.
  const latest = event().value;
  why.togglePlayback();
  r.game.menuChanged();
  await Promise.resolve();
  assert.equal(r.screens.length, 2);
  assert.equal(event().value, latest);
  r.send(focus, "decrement");
  await Promise.resolve();
  assert.equal(why.eventIndex, 0);
  assert.equal(r.current().surface, surface);
  assert.equal(r.current().focus, focus);
  assert.deepEqual([event().value, latest], ["1 of 2. Tool, Sugar.", "2 of 2. Tool, Sugar."]);
  assert.deepEqual(r.adjustments, [undefined, undefined, focus]);

  r.send(focus, "decrement"); // already at the first event
  why.togglePlayback();
  r.game.menuChanged();
  await Promise.resolve();
  assert.deepEqual(r.adjustments, [undefined, undefined, focus, undefined]);
});

test("tvOS mirrors the kit's order, focus, labels, state and transformed design bounds", async () => {
  const r = rig();
  r.surface.semanticModal = true;
  r.surface.content.place(12, 17, 400, 300);
  const button = new Button(r.surface, "choose", { label: "Feather" }).place(32, 44, 56, 44);
  button.semantic = { kind: "action", selected: true, position: 3, size: 5 };
  const slider = new Slider(r.surface, "depth", { label: "Depth", min: 0, max: 5, step: 1, value: 3 });
  slider.semantic = { valueText: "Inside" };
  new Stepper(r.surface, "pace", { label: "Pace", choices: ["Lively", "Natural"], index: 1 });
  const toggle = new Toggle(r.surface, "weather", { label: "Real weather", value: false });
  toggle.enabled = false;
  r.surface.focusOn(slider);
  r.connect();
  const screen = r.current();
  assert.equal(screen.width, TV_FRAME.design.width);
  assert.equal(screen.height, TV_FRAME.design.height);
  assert.equal(screen.modal, true);
  assert.equal(screen.focus, "depth");
  assert.deepEqual(screen.items.map((i) => i.id), ["", "choose", "depth", "pace", "weather", "back"]);
  const [heading, feather, depth, pace, weather] = screen.items;
  assert.equal(heading.name, r.about.accessName);
  assert.equal(heading.value, r.about.accessBody);
  assert.equal(feather.name, "Feather");
  assert.equal(feather.selected, true);
  assert.equal(feather.value, "3 of 5");
  assert.deepEqual(feather.bounds, { x: 44, y: 61, w: 56, h: 44 });
  assert.equal(depth.value, "Inside");
  assert.equal(pace.value, "Natural");
  assert.equal(weather.value, "Off");
  assert.equal(weather.disabled, true);
  r.send("choose", "focus");
  await Promise.resolve();
  assert.equal(r.current().surface, screen.surface);
  assert.equal(r.current().focus, "choose");
  assert.equal(r.surface.showingFocus, true);
});

test("a delayed Light focus reply leaves the reader on Hunger, even when the moves share a snapshot", async () => {
  for (const together of [false, true]) {
    const r = rig();
    const shelf = screenRig(TV_FRAME, { here: "lab" }).shelf("tv");
    r.game.screens.shelf = shelf;
    Object.assign(r.game, { screen: "shelf" });
    r.connect();
    r.send("light", "focus");
    if (!together) await Promise.resolve();
    r.send("hunger", "focus");
    await Promise.resolve();
    assert.equal(shelf.surface.showingFocus, false);
    assert.equal(r.current().focus, "light");
    assert.deepEqual(r.focusEchoes, together ? [false, true] : [false, true, false]);
  }
});

test("a superseded focus reply cannot silence a later game move to the same control", async () => {
  const r = rig();
  const first = new Button(r.surface, "first", { label: "First" });
  const next = new Button(r.surface, "next", { label: "Next" });
  r.surface.focusOn(first);
  r.surface.showFocus(true);
  r.connect();
  r.send("next", "focus");
  r.surface.focusOn(first);
  await Promise.resolve();
  assert.equal(r.screens.length, 1);
  r.surface.focusOn(next);
  r.game.menuChanged();
  await Promise.resolve();
  assert.equal(r.current().focus, "next");
  assert.deepEqual(r.focusEchoes, [false, false]);
});

test("tvOS separates focus, activation and escape and rejects stale or disabled controls", async () => {
  const r = rig();
  let clicks = 0;
  const button = new Button(r.surface, "use", { label: "Use" });
  button.onActivate = () => { clicks++; };
  r.connect();
  r.send("use", "focus");
  assert.equal(clicks, 0);
  r.send("use", "activate");
  assert.equal(clicks, 1);
  button.enabled = false;
  r.send("use", "activate");
  r.send("unknown", "activate");
  assert.equal(clicks, 1);
  const host = globalThis as Record<string, unknown>;
  try {
    host[AT_ROOT_PROPERTY] = true;
    r.send("", "escape");
    assert.equal(r.backs(), 0);
    host[AT_ROOT_PROPERTY] = false;
    r.send("", "escape");
    assert.equal(r.backs(), 1);
  } finally {
    delete host[AT_ROOT_PROPERTY];
  }
  const old = r.current().surface;
  r.about.surface = new Surface(r.surface.kit, "about");
  new Button(r.about.surface, "use", { label: "Use" }).onActivate = () => { clicks++; };
  r.about.surface.focusOn("use");
  r.send("use", "activate", old);
  await Promise.resolve();
  assert.notEqual(r.current().surface, old);
  assert.equal(r.current().focus, "use");
  assert.equal(r.focusEchoes.at(-1), false);
  r.send("use", "activate", old);
  assert.equal(clicks, 1);
  r.send("use", "activate");
  assert.equal(clicks, 2);
});

test("rapid VoiceOver adjustments use current kit values, including partial final steps", async () => {
  const r = rig();
  const light = new Slider(r.surface, "light", { label: "Light", min: 0, max: 1, step: 0.3, value: 0 });
  const pace = new Stepper(r.surface, "pace", { label: "Pace", choices: ["Lively", "Natural"], index: 0 });
  r.connect();
  for (let i = 0; i < 5; i++) r.send("light", "increment");
  assert.equal(light.value, 1);
  r.send("light", "decrement");
  assert.ok(Math.abs(light.value - 0.9) < 1e-10);
  r.send("pace", "increment");
  r.send("pace", "increment");
  assert.equal(pace.index, 1);
  r.send("pace", "decrement");
  assert.equal(pace.index, 0);
  await Promise.resolve();
  assert.equal(r.screens.length, 2);
  assert.equal(r.current().focus, "pace");
});

test("the centre press returns Light to Now without treating a Fader press as stop zero", () => {
  const r = rig();
  const depths: number[] = [], hours: (number | null)[] = [];
  const fader = new Fader(r.surface);
  fader.onDepth = (depth) => depths.push(depth);
  fader.layout(TV_FRAME, 350, false);
  const plate = { surface: r.surface, theme: instrumentTheme(false) } as PlateScreen;
  const wheel = new LightWheel(plate, r.surface.content, (hour) => hours.push(hour));
  wheel.place(100, 100, 90, 90);
  wheel.read(7);
  r.connect();
  const item = r.current().items.find((item) => item.id === "light")!;
  assert.equal(item.activates, true);
  assert.equal(item.value, "07:00");
  assert.match(item.hint!, /return to Now/);
  assert.equal(r.current().items.find((item) => item.id === "fader")!.activates, undefined);
  r.send("fader", "activate");
  r.send("fader", "increment");
  assert.deepEqual(depths, [3]);
  r.send("light", "activate");
  r.send("light", "increment");
  assert.deepEqual(hours, [null, 0]);
});

test("tvOS never passes field secrets to UIKit and keeps read-only values available on request", (t) => {
  const r = rig();
  const bounds = { x: 10, y: 310, w: 180, h: 50 };
  const items: WidgetSemantics[] = [
    { id: "password", name: "Password", kind: "field", secret: true, value: "private 🪰", description: "private 🪰" },
    { id: "hunger", name: "Hunger", kind: "meter", value: 60, valueText: "60 percent", description: "Modelled" },
    { id: "trace", name: "Trace", kind: "text", description: "Feather on its face. Then grooming.", bounds },
  ];
  t.mock.method(MenuAccess.prototype, "read", () => ({ key: "play", name: "Play", status: "", focus: "trace", items }));
  const send = t.mock.method(MenuAccess.prototype, "send", () => {});
  r.connect();
  const screen = r.current();
  assert.ok(!JSON.stringify(screen).includes("private"));
  assert.equal(screen.items[2].value, "60 percent. Modelled");
  assert.equal(screen.items[3].value, items[2].description);
  assert.deepEqual(screen.items[3].bounds, bounds);
  assert.ok(screen.items[2].bounds.y < screen.items[3].bounds.y);
  r.send("hunger", "increment");
  r.send("trace", "activate");
  r.send("password", "activate");
  assert.deepEqual(send.mock.calls.map((call) => call.arguments), [[{ id: "password", action: "activate" }]]);
  assert.deepEqual(r.announcements, []);
});

test("Visit focus leaves the keyboard down, activation opens it once, and only the room gets the password", async () => {
  const r = rig();
  const requests: string[] = [], joined: string[][] = [];
  let complete: ((value: string | null) => void) | undefined;
  const typing = new NativeTextEntry({
    ask(label, value, kind, done) {
      assert.deepEqual([label, value], ["Password", ""]);
      requests.push(kind);
      complete = done;
    },
    close() {},
  });
  const knock = { code: "bbbbbbbbbb", name: "Secret Sugar", seq: 1, wrong: false };
  Object.assign(r.game, {
    screen: "online", shape: TV_FRAME, here: "picnic", canPlayOnline: true,
    table: null, tableEnded: null, lobbyStatus: "open", knock, typing,
    joinRoom(code: string, password: string) { joined.push([code, password]); },
  });
  const visit = new VisitScreen(r.game, r.surface.kit, () => new Promise(() => {}));
  r.game.screens.online = visit;
  visit.show();
  visit.enter();
  r.connect();
  const door = r.current();
  r.send("password", "focus");
  assert.equal(visit.focusedId, "password");
  assert.equal(requests.length, 0);
  r.send("password", "activate");
  r.send("password", "activate");
  assert.deepEqual(requests, ["password"]);
  complete!("crumbs");
  visit.update(1 / 60);
  await Promise.resolve();
  assert.deepEqual(joined, [[knock.code, "crumbs"]]);
  assert.ok(!JSON.stringify(r.screens).includes("crumbs"));
  Object.assign(r.game, { knock: { ...knock, wrong: true, seq: 2 }, tableEnded: "locked" });
  visit.update(1 / 60);
  await Promise.resolve();
  assert.equal(r.current().modal, true);
  assert.notEqual(r.current().surface, door.surface);
  assert.equal(r.current().items[0].value, visit.message);
  r.send("password", "activate", door.surface);
  assert.deepEqual(requests, ["password"]);
  r.send("", "escape");
  visit.update(1);
  await Promise.resolve();
  assert.equal(r.current().modal, false);
  assert.equal(r.current().focus, "password");
  assert.equal(typing.active, null);
  r.send("password", "activate");
  assert.deepEqual(requests, ["password", "password"]);
  complete!(null);
  visit.update(1 / 60);
  assert.equal(joined.length, 1);
});

test("tvOS throttles automatic results but announces every new structure selection", async (t) => {
  const r = rig();
  let now = 10;
  t.mock.method(performance, "now", () => now);
  const state: ReturnType<MenuAccess["read"]> = {
    key: "play", name: "Play", status: "", focus: "", items: [], announcement: { id: 1, text: "Old event" },
  };
  t.mock.method(MenuAccess.prototype, "read", () => state);
  r.connect();
  state.status = "Watch";
  r.game.menuChanged();
  await Promise.resolve();
  assert.deepEqual(r.announcements, []);
  const result = async (id: number, text: string, at: number, selection = false) => {
    now = at;
    state.announcement = { id, text, selection };
    r.game.menuChanged();
    await Promise.resolve();
  };
  await result(2, "Grooming", 100);
  await result(3, "Backing", 3099);
  await result(3, "Backing", 3100);
  await result(4, "Grooming", 3100);
  await result(4, "Grooming", 9200);
  await result(5, "Medulla, left", 9250, true);
  await result(6, "Lobula, left", 9350, true);
  state.key = "watch";
  await result(7, "Past event", 9400);
  assert.deepEqual(r.announcements, ["Grooming", "Grooming", "Medulla, left", "Lobula, left"]);
});
