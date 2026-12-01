import assert from "node:assert/strict";
import { test } from "node:test";
import type { TableSocket, TableSocketStatus, TextEntry, TextRequest } from "@fly/contracts";
import { CLOSE, EVERYONE, MAX_FLIES, PROTOCOL, seriesCode, seriesFor } from "@fly/net";
import type { RoomWire } from "@fly/net";
import { frameFor, TV_FRAME } from "../src/display.ts";
import { Lobby } from "../src/online/lobby.ts";
import { suggestName } from "../src/online/invite.ts";
import { DEFAULT_SETTINGS } from "../src/settings.ts";
import { VisitScreen } from "../src/ui/screens/visit.ts";
import type { Knock, NewRoom, Shell, TableNow } from "../src/ui/screens/types.ts";

import { NativeTextEntry } from "../src/ui/text-entry.ts";
import { kitRig } from "./shell-rig.ts";
import { frames } from "./shapes.ts";

/** Typing as a browser's input would: the test types, and presses Return or Escape. */
class FakeTyping implements TextEntry {
  active: string | null = null;
  value = "";
  caret = 0;
  request: TextRequest | null = null;
  #ended: "done" | "cancel" | null = null;
  begin(request: TextRequest) {
    this.request = request;
    this.active = request.id;
    this.value = request.value;
    this.caret = request.value.length;
  }
  end() {
    this.active = null;
  }
  type(text: string) {
    this.value += text;
    this.caret = this.value.length;
  }
  finish(how: "done" | "cancel") {
    this.active = null;
    this.#ended = how;
  }
  take() {
    const e = this.#ended;
    this.#ended = null;
    return e;
  }
}

const ROOMS: RoomWire[] = [
  { code: "aaaaaaaaaa", name: "Sunny Crumbs", place: "greenhouse", flies: 3, locked: false },
  { code: "bbbbbbbbbb", name: "Secret Sugar", place: "lab", flies: 1, locked: true },
  { code: "cccccccccc", name: "Packed", place: "picnic", flies: MAX_FLIES, locked: false },
];

const EVERYONE_ROOM: RoomWire = { code: EVERYONE, name: "Everyone", place: "picnic", flies: MAX_FLIES, locked: false, everyone: true };
const EVERYONE_TABLE: TableNow = { name: "Everyone", code: EVERYONE, link: `https://x/?table=${EVERYONE}`, starting: false, joined: true, everyone: true, place: "picnic", flies: 2, disconnect: "", others: [{ id: 1, colours: ["#ffd21f"] }] };

function world(canShare = true, frame = TV_FRAME) {
  const typing = new FakeTyping();
  const did: string[] = [];
  const state = { lobbyStatus: "connecting" as Lobby["status"], rooms: null as RoomWire[] | null, table: null as TableNow | null, knock: null as Knock | null, ended: null as Shell["tableEnded"], started: null as NewRoom | null };
  const shell: Shell = {
    settings: { ...DEFAULT_SETTINGS },
    maxFlies: 4,
    brain: { status: "running" } as unknown as Shell["brain"],
    meter: {} as Shell["meter"],
    life: {} as Shell["life"],
    smellMemory: () => null,
    weatherOutside: false,
    weatherAttribution: () => null,
    shape: frame,
    glyphs: null,
    open() {},
    back: () => did.push("back"),
    play() {},
    watch() {},
    applySettings() {},
    canPlayOnline: true,
    get table() {
      return state.table;
    },
    get tableEnded() {
      return state.ended;
    },
    get knock() {
      return state.knock;
    },
    door(room) {
      state.knock = room && { ...room, wrong: false, seq: (state.knock?.seq ?? 0) + 1 };
    },
    here: "windowsill",
    get rooms() {
      return state.rooms;
    },
    typing,
    get lobbyStatus() { return state.lobbyStatus; },
    canShare,
    startRoom(room) {
      state.started = room;
      did.push(`start ${room.name}`);
    },
    joinRoom: (code, password) => did.push(`join ${code}${password ? ` ${password}` : ""}`),
    shareTable: async () => "copied",
    removeFly: (id) => did.push(`remove ${id}`),
    get visiting() {
      return shell.settings.visit >= 0;
    },
    goHome() {
      shell.settings.visit = -1;
      state.table = null;
      did.push("home");
    },
  };
  const { kit, layer, step: animate } = kitRig(frame);
  const screen = new VisitScreen(shell, kit, () => new Promise(() => {}));
  screen.show();
  screen.enter();
  const step = () => screen.update(1 / 60);
  const settle = () => animate((dt) => screen.update(dt));
  return { screen, shell, state, typing, did, step, settle, layer };
}

test("Visit shows live postcards and public listings, with one calm action for a full table", () => {
  const { screen, state, step, settle, did } = world();
  const lab = seriesCode(seriesFor("lab"));
  state.rooms = [EVERYONE_ROOM, { code: lab, name: "Lab bench", place: "lab", flies: 2, locked: false, everyone: true }, ...ROOMS];
  state.lobbyStatus = "open";
  step();
  assert.match(screen.accessSurface.describe().find((item) => item.id === `room:${EVERYONE}`)!.name, /picnic table.*128 flies/i);
  assert.match(screen.accessSurface.describe().find((item) => item.id === `room:${lab}`)!.name, /Lab bench.*2 flies/i);
  assert.ok(!screen.accessSurface.describe().some((item) => item.id === "home"));
  screen.access({ id: "room:cccccccccc", action: "activate" });
  assert.equal(screen.note, "full");
  assert.deepEqual(screen.accessSurface.describe().map((i) => i.id), ["dialog-action"]);
  screen.press("select", false);
  settle();
  screen.access({ id: `room:${lab}`, action: "activate" });
  assert.deepEqual(did, [`join ${lab}`]);
});

test("Visit focuses Everyone’s table once the lobby is ready, without stealing an explicit focus", () => {
  for (const touched of [false, true]) {
    const { screen, state, step } = world();
    assert.equal(screen.focusedId, "new");
    if (touched) screen.focusItem("code");
    state.rooms = [{ ...EVERYONE_ROOM, flies: 0 }];
    state.lobbyStatus = "open";
    step();
    assert.equal(screen.focusedId, touched ? "code" : `room:${EVERYONE}`);
    screen.enter();
    assert.equal(screen.focusedId, `room:${EVERYONE}`);
  }
});

test("creation uses the typed name and selected place, lock and listing", () => {
  const { screen, state, typing, step } = world();
  screen.access({ id: "new", action: "activate" });
  assert.equal(screen.view, "new");
  assert.equal(screen.accessSurface.describe().find((i) => i.id === "password"), undefined);
  screen.typeNow("name");
  typing.value = "Warm Pebble";
  typing.finish("done");
  step();
  screen.access({ id: "place", action: "value", value: 0 });
  screen.access({ id: "listed", action: "activate" });
  screen.access({ id: "locked", action: "activate" });
  screen.typeNow("password");
  assert.equal(typing.request?.kind, "new-password");
  typing.type("crumbs");
  typing.finish("done");
  step();
  screen.access({ id: "create", action: "activate" });
  assert.deepEqual(state.started, { name: "Warm Pebble", place: "picnic", listed: false, password: "crumbs" });
});

test("code keypad and hidden text entry both submit a valid invitation", () => {
  const { screen, typing, did, step } = world();
  screen.access({ id: "code", action: "activate" });
  assert.equal(screen.view, "code");
  assert.equal(screen.accessSurface.describe().find((item) => item.id === "join")?.disabled, true);
  for (const char of "abcdefghjk") screen.access({ id: `key:${char}`, action: "activate" });
  screen.access({ id: "delete", action: "activate" });
  screen.access({ id: "key:k", action: "activate" });
  screen.access({ id: "join", action: "activate" });
  assert.deepEqual(did, ["join abcdefghjk"]);
  screen.typeNow("code");
  typing.value = "ABCDEFGHJK";
  typing.finish("done");
  step();
  assert.deepEqual(did, ["join abcdefghjk", "join abcdefghjk"]);
});

test("locked tables open a password field and a refusal can be dismissed and tried again", () => {
  const { screen, state, typing, did, step, settle } = world();
  state.rooms = ROOMS;
  step();
  screen.access({ id: "room:bbbbbbbbbb", action: "activate" });
  assert.equal(screen.view, "door");
  screen.press("select", false);
  assert.equal(typing.active, "password");
  typing.type("bad");
  typing.finish("done");
  step();
  assert.deepEqual(did, ["join bbbbbbbbbb bad"]);
  state.knock = { ...state.knock!, wrong: true, seq: 2 };
  state.ended = "locked";
  step();
  assert.equal(screen.note, "wrong");
  screen.press("select", false);
  settle();
  screen.press("select", false);
  assert.equal(typing.request?.value, "");
  typing.type("good");
  typing.finish("done");
  step();
  assert.deepEqual(did, ["join bbbbbbbbbb bad", "join bbbbbbbbbb good"]);
});

test("a visit offers Go home, sharing on supported hosts, and browsing while seated", () => {
  for (const canShare of [true, false]) {
    const { screen, state, step, did } = world(canShare);
    state.table = EVERYONE_TABLE;
    step();
    assert.equal(screen.view, "room");
    assert.equal(screen.accessSurface.describe().some((item) => item.id === "share"), canShare);
    screen.access({ id: "rooms", action: "activate" });
    step();
    assert.equal(screen.view, "rooms");
    assert.equal(state.table, EVERYONE_TABLE);
    screen.press("back", false);
    assert.equal(screen.view, "room");
    screen.access({ id: "home", action: "activate" });
    assert.deepEqual(did, ["home"]);
    assert.equal(screen.view, "rooms");
  }
});

test("a removed participant's reused seat cannot inherit its old target", () => {
  const { screen, state, did, step } = world();
  state.table = { ...EVERYONE_TABLE, everyone: false, starting: true };
  step();
  const old = screen.accessSurface.describe().find((item) => item.id.startsWith("remove:"))!.id;
  const target = screen.surface.widgets.get(old)!;
  state.table = { ...state.table, others: [{ id: 1, colours: ["#ffffff"] }] };
  step();
  target.select();
  screen.access({ id: old, action: "activate" });
  assert.deepEqual(did, []);
  screen.access({ id: screen.accessSurface.describe().find((item) => item.id.startsWith("remove:"))!.id, action: "activate" });
  assert.deepEqual(did, ["remove 1"]);
});

test("Visit recovers after the lobby reopens or a table closes", () => {
  const { screen, state, step, settle } = world();
  state.lobbyStatus = "lost";
  step();
  const describe = () => screen.accessSurface.describe();
  assert.equal(describe().find((item) => item.id === "panel")?.name, "Room server offline");
  for (const id of ["new", "code", `room:${EVERYONE}`]) {
    assert.equal(describe().find((item) => item.id === id)?.disabled, true);
  }
  screen.access({ id: "new", action: "activate" });
  assert.equal(screen.view, "rooms");
  assert.equal(screen.note, "");
  state.lobbyStatus = "open";
  step();
  assert.equal(describe().find((item) => item.id === "panel"), undefined);
  assert.equal(describe().find((item) => item.id === "new")?.disabled, undefined);
  for (const failure of ["unknown", "removed"] as const) {
    state.ended = failure;
    step();
    assert.equal(screen.note, failure);
    screen.access({ id: "dialog-action", action: "activate" });
    settle();
  }
  screen.access({ id: "new", action: "activate" });
  assert.equal(screen.view, "new");
});

test("the keypad stays inside the safe area, with its last row clear of Join", () => {
  for (const [name, frame] of [["TV", TV_FRAME] as const, ...frames(), ["a small phone on its side", frameFor(568, 320, undefined, true)] as const]) {
    const { screen } = world(true, frame);
    screen.access({ id: "code", action: "activate" });
    const panel = screen.pane!;
    const join = screen.surface.widgets.get("join")!.root;
    for (const key of "23456789abcdefghjkmnpqrstuvwxyz") {
      const target = screen.surface.widgets.get(`key:${key}`)!.root;
      assert.ok(target.x >= 0 && target.x + target.w <= panel.w, name);
      assert.ok(target.y + target.h <= join.y, name);
    }
  }
});

test("the field being edited remains above a landscape phone keyboard", () => {
  const { screen } = world();
  screen.access({ id: "new", action: "activate" });
  screen.typeNow("name");
  const frame = frameFor(844, 390, { top: 0, left: 0, right: 0, bottom: 200 }, true);
  screen.layout(frame);
  const field = screen.surface.widgets.get("name")!.root;
  const panel = screen.pane!;
  assert.ok(panel.y + field.y + field.h <= frame.design.height - frame.safe.bottom);
  assert.equal(screen.surface.widgets.get("create")!.root.visible, false);
});

test("an unchanged listing keeps its target when another room's occupancy updates during a tap", () => {
  const { screen, state, did, layer, step, settle } = world();
  state.rooms = ROOMS;
  settle();
  const row = screen.surface.widgets.get("room:aaaaaaaaaa")!;
  const box = row.bounds({ x: 0, y: 0, w: 0, h: 0 });
  const x = box.x + box.w / 2, y = box.y + box.h / 2;
  const hit = layer.hitAt(x, y, 0, screen.id)!.screen;
  screen.point({ x, y, hit, dx: 0, dy: 0, type: "down", tap: false });
  state.rooms = [ROOMS[0], { ...ROOMS[1], flies: 2 }, ROOMS[2]];
  step();
  assert.equal(screen.surface.widgets.get(row.id), row);
  screen.point({ x, y, hit, dx: 0, dy: 0, type: "up", tap: true });
  assert.deepEqual(did, ["join aaaaaaaaaa"]);
});

test("a pending visit offers Go home before the room answers", () => {
  const { screen, shell, did, step } = world();
  shell.settings.visit = 0;
  step();
  screen.access({ id: "home", action: "activate" });
  assert.deepEqual(did, ["home"]);
  assert.equal(shell.visiting, false);
});

test("the native keyboard completes a focused Visit code field", () => {
  const { shell, did } = world();
  const { kit, step } = kitRig();
  let complete: ((value: string | null) => void) | undefined;
  const typing = new NativeTextEntry({
    ask(label, value, kind, done) {
      assert.deepEqual([label, value, kind], ["Code", "", "code"]);
      complete = done;
    },
    close() {},
  });
  const screen = new VisitScreen({ ...shell, typing }, kit, () => new Promise(() => {}));
  screen.show();
  screen.enter();
  screen.surface.showFocus(true);
  screen.press("right", false);
  step((dt) => screen.update(dt));
  screen.focusItem("code");
  screen.press("select", false);
  assert.equal(screen.focusedId, "key:2");
  step((dt) => screen.update(dt));
  screen.press("up", false);
  assert.equal(screen.focusedId, "code");
  screen.press("select", false);
  assert.ok(complete);
  complete("ABCDEFGHJK");
  step((dt) => screen.update(dt));
  assert.deepEqual(did, ["join abcdefghjk"]);
});

test("Visit keeps postcards and paging clear of action targets across screen shapes", () => {
  for (const [name, frame] of [["TV", TV_FRAME] as const, ...frames(), ["a small phone on its side", frameFor(568, 320, undefined, true)] as const]) {
    const { screen, shell, state, step } = world(true, frame);
    state.lobbyStatus = "open";
    state.rooms = [EVERYONE_ROOM, ...ROOMS, { ...ROOMS[0], code: "dddddddddd" }];
    shell.settings.visit = 0;
    step();
    const clear = () => {
      const foot = screen.surface.widgets.get(screen.view === "rooms" ? "new" : "home")!.root.y;
      for (const widget of screen.surface.widgets.values()) {
        const id = widget.id;
        if (id.startsWith("room:") || id.startsWith("remove:") || id === "next" || id === "prev" ||
          (screen.view === "rooms" && id === "home")) assert.ok(widget.root.y + widget.root.h <= foot, `${name}: ${id}`);
      }
    };
    clear();
    state.table = { ...EVERYONE_TABLE, everyone: false, starting: true,
      others: Array.from({ length: 4 }, (_, id) => ({ id: id + 2, colours: ["#aabbcc"] })) };
    step();
    clear();
  }
});

test("suggested names are two words, from a few each", () => {
  const seen = new Set<string>();
  for (let i = 0; i < 200; i++) seen.add(suggestName());
  assert.ok(seen.size > 50);
  for (const name of seen) assert.match(name, /^[A-Z][a-z]+ [A-Z][a-z]+$/);
});

class FakeSocket implements TableSocket {
  status: TableSocketStatus = "connecting";
  closeCode = 0;
  closeReason = "";
  readonly sent: string[] = [];
  readonly inbox: string[] = [];
  send(data: string | Uint8Array) {
    if (typeof data === "string") this.sent.push(data);
  }
  drain(text: (m: string) => void) {
    for (const m of this.inbox.splice(0)) text(m);
  }
  close() {
    this.status = "closed";
  }
}

test("the lobby asks to browse once open, takes each list it is told (only well-formed rooms), and opens again when it drops", () => {
  const sockets: FakeSocket[] = [];
  const lobby = new Lobby(() => {
    const s = new FakeSocket();
    sockets.push(s);
    return s;
  }, "ws://rooms");
  lobby.update(0.016);
  assert.deepEqual(sockets[0].sent, []);
  sockets[0].status = "open";
  lobby.update(0.016);
  assert.deepEqual(sockets[0].sent.map((m) => JSON.parse(m)), [{ type: "browse", v: PROTOCOL }]);
  assert.equal(lobby.rooms, null);
  sockets[0].inbox.push(JSON.stringify({ type: "rooms", rooms: [ROOMS[0], { code: "x", name: 3 }] }));
  lobby.update(0.016);
  assert.deepEqual(lobby.rooms, [ROOMS[0]]);
  assert.equal(lobby.status, "open");

  sockets[0].status = "closed";
  sockets[0].closeCode = 1006;
  lobby.update(0.016);
  assert.equal(lobby.status, "stale");
  assert.deepEqual(lobby.rooms, [ROOMS[0]], "the last list it had, until it hears again");
  lobby.update(1);
  assert.equal(sockets.length, 2, "again");
  sockets[1].status = "closed";
  sockets[1].closeCode = CLOSE.version;
  lobby.update(0.016);
  assert.equal(lobby.status, "version", "a newer room server: the page reloads");
});

test("a non-message JSON value cannot stop the room list receiving a later list", () => {
  const socket = new FakeSocket();
  const lobby = new Lobby(() => socket, "ws://rooms");
  socket.status = "open";
  socket.inbox.push("null");
  assert.doesNotThrow(() => lobby.update(0));
  assert.equal(lobby.rooms, null);
  socket.inbox.push(JSON.stringify({ type: "rooms", rooms: ROOMS }));
  lobby.update(0);
  assert.deepEqual(lobby.rooms, ROOMS);
  lobby.close();
});
