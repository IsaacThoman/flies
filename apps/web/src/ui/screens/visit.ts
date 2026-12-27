import { CODE_ALPHABET, CODE_LENGTH, EVERYONE, MAX_FLIES, PASSWORD_MAX, ROOM_NAME_MAX, everyoneSeries, isTableCode, roomName } from "@fly/net";
import { phoneLayout, sheetWidth } from "../layout.ts";
import type { RoomWire } from "@fly/net";
import { Button, Dialog, ListRow, MOTION, Panel, SIZE, Scrim, Stepper, Toggle, TYPE, measure, slideIn, write } from "@fly/ui";
import type { Card, IconId, Kit, Widget } from "@fly/ui";
import type { RemoteButton } from "@fly/contracts";
import type { SemanticCommand, WidgetSemantics } from "@fly/ui";
import type { Frame } from "../../display.ts";
import { suggestName } from "../../online/invite.ts";
import { PLACES, isPlaceId, placeInfo } from "../../places/catalog.ts";
import type { PlaceId } from "../../places/catalog.ts";
import { KitScreen } from "../shell/screen.ts";
import type { NewRoom, Point, Shell, TableNow } from "./types.ts";
import { VisitCode, VisitLine, VisitPrint, flyCount, paintInvite } from "./visit-art.ts";

type View = "directory" | "rooms" | "new" | "code" | "door" | "room";
type Field = "name" | "password" | "code";
const DIGITS = [...CODE_ALPHABET];
const SHORT = 365;
const PLACES_LABELS = PLACES.map((p) => p.name);
const FAILURE = {
  wrong: "That password didn’t match.",
  full: "This table has no seats left.",
  offline: "The room server couldn’t be reached.",
  unknown: "This table has closed.",
  removed: "The host removed your flies from the table.",
  busy: "The room server is busy right now.",
  version: "Update Flies to visit this table.",
  malformed: "This table couldn’t open.",
  elsewhere: "Your flies are at this table on another screen.",
  name: "Use a name with letters or numbers.",
  code: "Enter the ten letters and numbers on the invitation.",
} as const;
type Failure = keyof typeof FAILURE;

export class VisitScreen extends KitScreen {
  readonly id = "online";
  readonly #panel: Panel;
  readonly #title: Card;
  readonly #dialog: Dialog;
  readonly #shade = new Scrim(0.02, 0.07, 0.14, 0.21);
  readonly #controls = new Map<string, Widget>();
  readonly #kept = new Set<string>();
  readonly #lineStyle = new Map<string, string>();
  #prints = new Map<PlaceId, HTMLImageElement>();
  readonly #load: (id: PlaceId) => Promise<HTMLImageElement>;
  readonly #requested = new Set<PlaceId>();
  readonly #occupants = new WeakMap<object, number>();
  #sequence = 0;
  #rows: string[] = [];
  #rooms: readonly RoomWire[] | null = null;
  #lobby: Shell["lobbyStatus"];
  #roomsText = "";
  #tablePage = 0;
  #directoryPage = 0;
  #builtView: View | null = null;
  #knock = -1;
  #ended: Shell["tableEnded"] = null;
  #looking = false;
  #visiting = false;
  #doorFrom: "rooms" | "code" | "directory" = "rooms";
  #draft: NewRoom = { name: "", listed: true, password: "", place: "picnic" };
  #locked = false;
  #password = "";
  #code = "";
  #editing: Field | null = null;
  #note: Failure | "" = "";
  #copied = 0;
  #sharePending = false;
  #content: Card | null = null;
  #subtitle: Card | null = null;
  #frame: Frame;
  #table: TableNow | null = null;
  view: View = "rooms";

  constructor(shell: Shell, kit: Kit, load: (id: PlaceId) => Promise<HTMLImageElement>) {
    super(shell, kit, "online");
    this.#frame = shell.shape;
    this.#load = load;
    kit.layer.add(this.#shade, this.surface.content);
    this.#panel = new Panel(this.surface, "panel");
    this.#title = kit.layer.card("visit:title", 1, 1, (g, w, h) => {
      const status = this.view === "rooms" ? this.#lobbyMessage() : "";
      write(g, this.heading, 0, h / 2 - (status ? 9 : 0), { size: w < 230 ? TYPE.emphasis : TYPE.heading, width: w });
      if (status) write(g, status, 0, h / 2 + 14, { size: TYPE.caption, ink: "soft", width: w });
    }, this.#panel.root);
    this.#title.hittable = false;
    this.#dialog = new Dialog(kit, this.id, this.surface.root);
    this.#dialog.onClose = () => {
      const wrong = this.#note === "wrong";
      this.#note = "";
      if (wrong) this.focusItem("password");
      else if (this.shell.glyphs) this.surface.showFocus(true);
      this.shell.menuChanged?.();
    };
    this.layout(shell.shape);
  }

  get heading() {
    switch (this.view) {
      case "rooms": return "Visit";
      case "directory": return "Public tables";
      case "new": return "Make a table";
      case "code": return "Join with a code";
      case "door": return this.shell.knock?.name || "Locked table";
      case "room": return this.#table?.name || "Joining…";
    }
  }

  get note() { return this.#note; }
  get message() { return this.#note ? FAILURE[this.#note] : ""; }
  override get focusedId() { return this.#dialog.isOpen ? "dialog-action" : super.focusedId; }
  override get focusId() { return this.#dialog.isOpen ? "dialog-action" : super.focusId; }
  override get semanticFocus() { return this.#dialog.isOpen || super.semanticFocus; }
  get accessSurface() { return this.#dialog.isOpen ? this.#dialog.accessSurface : this.surface; }

  #waitingForRoomFocus = false;

  override enter() {
    this.#looking = false;
    this.#doorFrom = "rooms";
    this.#visiting = this.shell.visiting;
    this.#directoryPage = 0;
    this.#tablePage = 0;
    this.#table = this.shell.table;
    this.view = this.#table ? "room" : this.shell.knock ? "door" : "rooms";
    this.#waitingForRoomFocus = this.view === "rooms" && !this.#firstJoinable();
    this.#refresh("");
    this.#reconcile();
  }

  override hide() {
    this.#finishTyping();
    if (this.#dialog.isOpen) this.#dialog.close();
    super.hide();
  }

  #unavailable() {
    return !this.shell.canPlayOnline || this.#lobby === "version" || this.#lobby === "lost" || this.#lobby === "stale";
  }

  #lobbyMessage() {
    return this.#lobby === "version" ? "Update needed" : this.#lobby === "stale" ? "Reconnecting…" :
      this.#unavailable() ? "Room server offline" : "";
  }

  #failure(note: Failure) {
    this.#finishTyping();
    this.#note = note;
    this.surface.showFocus(false);
    this.#dialog.open({ text: FAILURE[note], icon: note === "wrong" ? "lock" : "home-visit", actionLabel: "OK" });
    this.shell.menuChanged?.();
  }

  #beforeJoin() {
    if (!this.#unavailable()) return true;
    this.#failure(this.#lobby === "version" ? "version" : "offline");
    return false;
  }

  #show(view: View, focus?: string) {
    this.#finishTyping();
    this.view = view;
    this.#refresh(focus);
    slideIn(this.#panel.root, 0, 14, MOTION.rise);
  }

  #reconcile() {
    const shell = this.shell;
    const table = shell.table;
    const knock = shell.knock;
    const oldView = this.view;
    const rooms = shell.rooms;
    const roomsChanged = this.#rooms !== rooms || this.#lobby !== shell.lobbyStatus || this.#visiting !== shell.visiting;
    this.#visiting = shell.visiting;
    if (this.#rooms !== rooms) {
      this.#rooms = rooms;
      this.#roomsText = (rooms ?? []).map((r) => `${r.code}:${r.name}:${r.place}:${r.flies}:${r.locked ? 1 : 0}`).join(";");
    }
    this.#lobby = shell.lobbyStatus;
    const tableChanged = table !== this.#table;
    const lostTable = this.#table !== null && table === null;
    this.#table = table;

    if (knock && knock.seq !== this.#knock) {
      this.#knock = knock.seq;
      this.#password = "";
      this.view = "door";
    } else if (table?.joined && !this.#looking) this.view = "room";
    else if (table && this.view !== "door" && !this.#looking) this.view = "room";
    else if (!table && this.view === "room") this.view = knock ? "door" : "rooms";
    else if (!knock && this.view === "door") this.view = this.#doorFrom;
    if (lostTable && !table) this.#looking = false;

    const changed = (roomsChanged && (this.view === "rooms" || this.view === "directory")) ||
      (tableChanged && (this.view === "room" || this.view === "door"));
    if (oldView !== this.view || changed) {
      if (oldView !== this.view) this.#finishTyping();
      const ready = this.view === "rooms" && this.#waitingForRoomFocus && this.#firstJoinable();
      if (ready || oldView !== this.view) this.#waitingForRoomFocus = false;
      this.#refresh(ready || oldView !== this.view ? "" : undefined);
    }

    const ended = shell.tableEnded;
    if (ended !== this.#ended) {
      this.#ended = ended;
      if (ended === "locked" && knock?.wrong) this.#failure("wrong");
      else if (ended && ended !== "left" && ended !== "locked") this.#failure(ended);
    }
    if (table?.disconnect && this.view === "room" && this.#disconnect !== table.disconnect) {
      this.#disconnect = table.disconnect;
      this.#failure(table.disconnect);
    } else if (!table?.disconnect) this.#disconnect = "";
  }

  #disconnect: "offline" | "" = "";

  override update(dt: number) {
    if (this.shown) {
      this.#followTyping();
      this.#reconcile();
      if (this.#copied > 0) {
        this.#copied = Math.max(0, this.#copied - dt);
        if (!this.#copied) this.#updateShare();
      }
    }
    this.#dialog.update(dt);
    return super.update(dt);
  }

  #refresh(focus?: string) {
    const before = focus ?? this.focusedId;
    const sameView = this.#builtView === this.view;
    this.#builtView = this.view;
    if (!sameView || (this.view !== "rooms" && this.view !== "directory" && this.view !== "room")) {
      for (const widget of this.#controls.values()) this.surface.drop(widget);
      this.#controls.clear();
      this.#lineStyle.clear();
    }
    this.#kept.clear();
    if (this.#content) this.kit.layer.remove(this.#content);
    if (this.#subtitle) this.kit.layer.remove(this.#subtitle);
    this.#content = this.#subtitle = null;
    this.#rows = [];
    this.#title.invalidate();
    this.#panel.semantic = undefined;
    const back = this.#button("back", "Back", () => this.backVisit(), "back", false, false);
    back.label = "";
    if (this.view === "rooms") this.#browse();
    if (this.view === "directory") this.#directory();
    if (this.view === "new") this.#make();
    if (this.view === "code") this.#keypad();
    if (this.view === "door") this.#door();
    if (this.view === "room") this.#room();
    for (const [id, widget] of this.#controls) {
      if (this.#kept.has(id)) continue;
      this.surface.drop(widget);
      this.#controls.delete(id);
      this.#lineStyle.delete(id);
    }
    this.layout(this.#frame);
    const target = this.#controls.get(before);
    this.surface.focusOn(target?.focusable ? target : this.#controls.get(this.#defaultFocus()) ?? back);
    this.shell.menuChanged?.();
  }

  #firstJoinable() {
    if (this.#unavailable()) return null;
    const rooms = this.#rooms ?? [];
    const listed = this.#inlineDirectory(this.#frame) ? rooms.filter((r) => !r.everyone).slice(0, this.#pageSize()) : [];
    const room = rooms.find((r) => r.code === EVERYONE && r.flies < MAX_FLIES) ??
      rooms.find((r) => r.everyone && r.flies < MAX_FLIES) ?? listed.find((r) => !r.locked && r.flies < MAX_FLIES);
    return room ? `room:${room.code}` : null;
  }

  #defaultFocus() {
    switch (this.view) {
      case "rooms": return this.#firstJoinable() ?? (this.#unavailable() ? "back" : "new");
      case "directory": return this.#rows[0] ?? "back";
      case "new": return "name";
      case "code": return `key:${DIGITS[0]}`;
      case "door": return "password";
      case "room": return this.#controls.has("share") ? "share" : "home";
    }
  }

  #track(widget: Widget, semantic?: Partial<WidgetSemantics>) {
    this.#controls.set(widget.id, widget);
    this.#kept.add(widget.id);
    widget.semantic = semantic;
  }

  #button(id: string, label: string, action: () => void, icon?: IconId, primary = false, access = true, size: number = TYPE.label) {
    const existing = this.#controls.get(id);
    const button = existing instanceof Button ? existing : new Button(this.surface, id, { label, icon, primary, labelSize: size }, this.#panel.root);
    button.label = label;
    button.enabled = true;
    button.onActivate = action;
    this.#track(button, access ? undefined : { name: label });
    return button;
  }

  #label(text: string) {
    this.#subtitle = this.kit.layer.card("visit:subtitle", 1, 1, (g, w, h) => {
      const size = measure(g, text, TYPE.label) <= w ? TYPE.label : measure(g, text, TYPE.caption) <= w ? TYPE.caption : TYPE.min;
      write(g, text, 0, h / 2, { size, ink: "soft", width: w });
    }, this.#panel.root);
    this.#subtitle.hittable = false;
  }

  #browse() {
    const rooms = this.#rooms ?? [];
    const everyone = rooms.find((r) => r.code === EVERYONE);
    const unavailable = this.#unavailable();
    const make = this.#button("new", "Make a table", () => {
      if (!this.#beforeJoin()) return;
      this.#draft = { name: suggestName(), listed: true, password: "", place: this.shell.here };
      this.#locked = false;
      this.#show("new", "name");
    }, undefined, true, true, TYPE.caption);
    const code = this.#button("code", "Join with a code", () => {
      if (!this.#beforeJoin()) return;
      this.#code = "";
      this.#show("code", "");
    }, undefined, false, true, TYPE.caption);
    make.enabled = code.enabled = !unavailable;
    if (unavailable) this.#panel.semantic = { kind: "text", name: this.#lobbyMessage() };
    if (this.shell.visiting && !this.#looking) this.#button("home", "Go home", () => this.#goHome(), undefined, false, true, TYPE.caption);
    this.#postcard(`room:${EVERYONE}`, "Everyone’s table",
      everyone && isPlaceId(everyone.place) ? everyone.place : this.shell.here,
      everyone && !unavailable ? flyCount(everyone.flies) : "", true,
      unavailable ? undefined : () => this.#join(EVERYONE));
    for (const place of PLACES) {
      const room = rooms.find((r) => r.everyone && r.place === place.id && everyoneSeries(r.code) > 0);
      const id = `room:${room?.code ?? place.id}`;
      this.#postcard(id, place.name, place.id, room && !unavailable ? flyCount(room.flies) : "", false,
        room && !unavailable ? () => this.#join(room.code) : undefined);
    }
    if (!this.#inlineDirectory(this.#frame)) {
      this.#button("directory", "Public tables", () => this.#show("directory"), undefined, false, false, TYPE.caption);
      return;
    }
    this.#directory();
  }

  #inlineDirectory(frame: Frame) {
    const { design, safe } = frame;
    const w = design.width - safe.left - safe.right;
    const h = design.height - safe.top - safe.bottom;
    const inner = design.height > design.width ? w - 36 : sheetWidth(w, 14, 696) - 36;
    return inner >= 500 && h >= SHORT && !this.#side(frame);
  }

  #side(frame: Frame) {
    const { design, safe } = frame;
    const width = design.width - safe.left - safe.right;
    return frame.coarse && width >= 620 && design.width > design.height;
  }

  #pageSize(frame = this.#frame) {
    const h = frame.design.height - frame.safe.top - frame.safe.bottom;
    return this.view === "room" && h < 282 ? 1 : h < SHORT ? 2 : 3;
  }

  #directory() {
    const perPage = this.#pageSize();
    const directory = (this.#rooms ?? []).filter((r) => !r.everyone);
    const unavailable = this.#unavailable();
    this.#directoryPage = Math.min(this.#directoryPage, Math.max(0, Math.ceil(directory.length / perPage) - 1));
    if (unavailable && this.view === "rooms") return;
    this.#label(this.#lobbyMessage() || (!this.#rooms ? "Finding public tables…" :
      !directory.length ? "No public tables" : this.view === "directory" ? "" : "Public tables"));
    if (unavailable) return;
    for (const room of directory.slice(this.#directoryPage * perPage, (this.#directoryPage + 1) * perPage)) this.#listed(room);
    this.#pager(this.#directoryPage, directory.length, (page) => {
      this.#directoryPage = page;
      this.#refresh();
    });
  }

  #postcard(id: string, name: string, place: PlaceId, count: string, large: boolean, activate?: () => void) {
    const known = this.#controls.get(id);
    const samePlace = known instanceof VisitPrint && known.placeId === place;
    if (known && !samePlace) this.surface.drop(known);
    const print = samePlace ? known : new VisitPrint(this.surface, this.#panel.root, id, name, place, count, large);
    print.count = count;
    print.enabled = !!activate;
    print.onActivate = activate ?? null;
    const image = this.#prints.get(place);
    if (image && !samePlace) print.image = image;
    else if (!this.#requested.has(place)) {
      this.#requested.add(place);
      void this.#load(place).then((art) => {
        this.#prints.set(place, art);
        for (const widget of this.#controls.values()) {
          if (widget instanceof VisitPrint && widget.placeId === place) widget.image = art;
        }
      }, () => this.#requested.delete(place));
    }
    const where = large ? placeInfo(place).name : "";
    this.#track(print, { id, kind: "action", name: [name, where, count].filter(Boolean).join(", "), disabled: !activate });
  }

  #listed(room: RoomWire) {
    const id = `room:${room.code}`;
    const place = isPlaceId(room.place) ? placeInfo(room.place) : null;
    const where = place?.name ?? room.place;
    const full = room.flies >= MAX_FLIES;
    const style = JSON.stringify([room.name, room.place, room.locked]);
    const held = this.#controls.get(id);
    const existing = held instanceof VisitLine && style === this.#lineStyle.get(id);
    if (held && !existing) this.surface.drop(held);
    const detail = `${where} · ${full ? "Full" : flyCount(room.flies)}`;
    const line = existing ? held : new VisitLine(this.surface, this.#panel.root, id, room.name, detail,
      room.locked || !place ? [] : [place.colour], { locked: room.locked });
    line.detail = detail;
    this.#lineStyle.set(id, style);
    line.onActivate = () => {
      if (full) return this.#failure("full");
      if (room.locked) {
        this.#doorFrom = this.view === "directory" ? "directory" : "rooms";
        this.shell.door({ code: room.code, name: room.name });
        this.#reconcile();
      } else this.#join(room.code);
    };
    this.#rows.push(id);
    this.#track(line, { id, name: [room.name, where, `${room.flies} of ${MAX_FLIES} flies`, room.locked ? "Password required" : "", full ? "Full" : ""].filter(Boolean).join(", "), kind: "action" });
  }

  #pager(page: number, length: number, set: (page: number) => void) {
    const pages = Math.ceil(length / this.#pageSize());
    if (pages <= 1) return;
    const prev = this.#button("prev", "Previous page", () => set(page - 1), "chevron-left");
    const next = this.#button("next", "Next page", () => set(page + 1), "chevron-right");
    prev.semantic = { name: prev.label };
    next.semantic = { name: next.label };
    prev.label = next.label = "";
    prev.enabled = page > 0;
    next.enabled = page < pages - 1;
  }

  #make() {
    this.#field("name", "Name");
    const place = new Stepper(this.surface, "place", {
      label: "Place", choices: PLACES_LABELS, index: PLACES.findIndex((p) => p.id === this.#draft.place), wrap: true,
    }, this.#panel.root);
    place.onChange = (index) => { this.#draft.place = PLACES[index].id; this.shell.menuChanged?.(); };
    this.#track(place);

    const locked = new Toggle(this.surface, "locked", { label: "Require password", value: this.#locked }, this.#panel.root);
    locked.onChange = (value) => {
      this.#finishTyping();
      this.#locked = value;
      this.#showPassword();
    };
    this.#track(locked, { name: "Require password" });
    this.#field("password", "Password");
    const listed = new Toggle(this.surface, "listed", { label: "List publicly", value: this.#draft.listed }, this.#panel.root);
    listed.onChange = (value) => { this.#draft.listed = value; this.shell.menuChanged?.(); };
    this.#track(listed, { name: "List publicly" });
    this.#button("create", "Create", () => {
      this.#finishTyping();
      if (!this.#beforeJoin()) return;
      const name = roomName(this.#draft.name);
      if (!name) return this.#failure("name");
      if (this.#locked && !this.#draft.password) return this.focusItem("password");
      this.#looking = false;
      this.shell.startRoom({ ...this.#draft, name, password: this.#locked ? this.#draft.password : "" });
      this.#reconcile();
    }, undefined, true);
    this.#showPassword(false);
  }

  #showPassword(layout = true) {
    const password = this.#controls.get("password")!;
    password.root.visible = this.#locked;
    if (layout) {
      this.layout(this.#frame);
      this.shell.menuChanged?.();
    }
  }

  #keypad() {
    this.#field("code", "Code");
    for (const char of DIGITS) this.#button(`key:${char}`, char.toUpperCase(), () => {
      this.#finishTyping();
      if (this.#code.length < CODE_LENGTH) this.#store("code", this.#code + char);
    }, undefined, false, true, TYPE.body);
    this.#button("delete", "Delete", () => {
      this.#finishTyping();
      this.#store("code", this.#code.slice(0, -1));
    });
    this.#button("join", "Join", () => this.submitField("code"), undefined, true);
    this.#updateField("code");
  }

  #door() {
    this.#field("password", "Password");
    this.#button("join", this.#table && !this.#table.joined ? "Joining…" : "Join", () => this.submitField("password"), undefined, true);
    this.#updateField("password");
  }

  #room() {
    const table = this.#table;
    if (!table) return;
    this.#button("home", "Go home", () => this.#goHome(), undefined, false, true, TYPE.caption);
    if (table.everyone) this.#button("rooms", "Browse tables", () => {
      this.#looking = true;
      this.#show("rooms", "new");
    }, undefined, false, true, TYPE.caption);
    if (!table.joined) {
      this.#label(table.disconnect ? "Reconnecting…" : "On the way to the table…");
      return;
    }
    const total = `${placeInfo(table.place).name} · ${flyCount(table.flies)}`;
    this.#label(total);
    this.#panel.semantic = { kind: "text", name: total };
    this.#content = this.kit.layer.card("visit:invite", 1, 1, (g, w, h) => paintInvite(g, w, h, table.code, phoneLayout(this.#frame) ? "" : table.link), this.#panel.root);
    this.#content.hittable = false;
    if (this.shell.canShare) this.#button("share", this.#copied ? "Link copied" : "Share the link", () => void this.#share(table.code), undefined, true, true, TYPE.caption);

    const others = table.others;
    const perPage = this.#pageSize();
    this.#tablePage = Math.min(this.#tablePage, Math.max(0, Math.ceil(others.length / perPage) - 1));
    for (const other of others.slice(this.#tablePage * perPage, (this.#tablePage + 1) * perPage)) {
      let sequence = this.#occupants.get(other);
      if (!sequence) this.#occupants.set(other, sequence = ++this.#sequence);
      const id = `${table.starting ? "remove" : "player"}:${other.id}:${sequence}`;
      const style = other.colours.join(",");
      const held = this.#controls.get(id);
      const existing = held instanceof VisitLine && style === this.#lineStyle.get(id);
      if (held && !existing) this.surface.drop(held);
      const count = flyCount(other.colours.length);
      const row = existing ? held : new VisitLine(this.surface, this.#panel.root, id, count, "Guest", other.colours,
        { remove: table.starting, readOnly: !table.starting });
      this.#lineStyle.set(id, style);
      row.onActivate = table.starting ? () => {
        if (this.shell.table?.others.includes(other)) this.shell.removeFly(other.id);
      } : null;
      this.#rows.push(id);
      this.#track(row, table.starting ? { id, kind: "action", name: `Remove player ${other.id}, ${count}` } : { kind: "text", name: `Guest, ${count}` });
    }
    this.#pager(this.#tablePage, others.length, (page) => {
      this.#tablePage = page;
      this.#refresh();
    });
  }

  async #share(code: string) {
    if (this.#sharePending) return;
    this.#sharePending = true;
    try {
      const how = await this.shell.shareTable();
      if (!this.shown || this.view !== "room" || this.shell.table?.code !== code) return;
      if (how === "copied") {
        this.#copied = 2.5;
        this.#updateShare();
      }
    } finally {
      this.#sharePending = false;
    }
  }

  #updateShare() {
    const button = this.#controls.get("share");
    if (!(button instanceof Button)) return;
    button.label = this.#copied ? "Link copied" : button.root.w < 125 ? "Share link" : "Share the link";
    this.shell.menuChanged?.();
  }

  #field(id: Field, label: string) {
    const field = id === "code" ? new VisitCode(this.surface, this.#panel.root, id) : new ListRow(this.surface, id, { label }, this.#panel.root);
    field.onActivate = () => this.typeNow(id);
    const canType = !!this.shell.typing && !(this.view === "door" && this.#table?.code === this.shell.knock?.code);
    this.#track(field, { id, kind: "field", name: label, description: undefined, value: this.#value(id), secret: id === "password", disabled: !canType });
    field.enabled = canType;
    this.#updateField(id);
  }

  #value(id: Field) {
    if (id === "code") return this.#code;
    if (id === "name") return this.#draft.name;
    return this.view === "new" ? this.#draft.password : this.#password;
  }

  #updateField(id: Field) {
    const widget = this.#controls.get(id);
    const item = widget?.semantic;
    if (!widget || !item) return;
    const value = this.#value(id);
    const typing = this.shell.typing;
    const caret = typing?.active === id ? [...typing.value.slice(0, typing.caret)].length : -1;
    if (widget instanceof VisitCode) widget.setValue(value.toUpperCase(), caret);
    else if (widget instanceof ListRow) {
      const letters = id === "password" ? Array.from(value, () => "•") : [...value];
      if (caret >= 0) letters.splice(caret, 0, "│");
      widget.value = letters.join("") || (this.#landscapePhone() ? "Type" : "Tap to type");
    }
    item.value = value;
    const join = this.#controls.get("join");
    if (join && (id === "password" || id === "code")) {
      join.enabled = id === "code" ? isTableCode(value) : !!value && this.#table?.code !== this.shell.knock?.code;
    }
    const erase = this.#controls.get("delete");
    if (erase) {
      erase.enabled = this.#code.length > 0;
    }
  }

  #store(id: Field, value: string) {
    if (id === "code") this.#code = [...value.toLowerCase()].filter((c) => CODE_ALPHABET.includes(c)).slice(0, CODE_LENGTH).join("");
    else if (id === "name") this.#draft.name = [...value].slice(0, ROOM_NAME_MAX).join("");
    else if (this.view === "new") this.#draft.password = [...value].slice(0, PASSWORD_MAX).join("");
    else this.#password = [...value].slice(0, PASSWORD_MAX).join("");
    this.#updateField(id);
    this.shell.menuChanged?.();
  }

  typeNow(id: string) {
    const typing = this.shell.typing;
    const field = this.#controls.get(id)?.describe();
    if (!typing || field?.kind !== "field" || field.disabled || typing.active === id || this.#dialog.isOpen) return;
    this.#finishTyping();
    const key = id as Field;
    this.#editing = key;
    typing.begin({ id, label: field.name, kind: key === "password" && this.view === "new" ? "new-password" : key,
      value: this.#value(key), max: key === "code" ? CODE_LENGTH : key === "name" ? ROOM_NAME_MAX : PASSWORD_MAX });
    this.shell.menuChanged?.();
  }

  #typedValue = "";
  #typedCaret = -1;

  #followTyping() {
    const typing = this.shell.typing;
    const id = this.#editing;
    if (!id || !typing) return;
    const ended = typing.take();
    if (ended) {
      this.#editing = null;
      this.#store(id, typing.value);
      if (ended === "done") this.submitField(id);
    } else if (typing.value !== this.#typedValue || typing.caret !== this.#typedCaret) {
      this.#typedValue = typing.value;
      this.#typedCaret = typing.caret;
      this.#store(id, typing.value);
    }
  }

  #finishTyping() {
    const id = this.#editing;
    const typing = this.shell.typing;
    if (!id || !typing) return;
    this.#editing = null;
    this.#typedCaret = -1;
    typing.end();
    typing.take();
    this.#store(id, typing.value);
  }

  submitField(id: string) {
    if (this.#dialog.isOpen) return;
    if (id === "code" && this.view === "code") {
      this.#finishTyping();
      if (isTableCode(this.#code)) {
        this.#doorFrom = "code";
        this.#join(this.#code);
      } else if (this.#code) this.#failure("code");
    } else if (id === "password" && this.view === "door" && this.shell.knock) {
      this.#finishTyping();
      if (this.#password) this.#join(this.shell.knock.code, this.#password);
    }
  }

  #join(code: string, password?: string) {
    if (!this.#beforeJoin()) return;
    this.#looking = false;
    this.#tablePage = 0;
    this.shell.joinRoom(code, password);
    this.#reconcile();
  }

  #goHome() {
    this.shell.door(null);
    this.shell.goHome();
    this.#looking = false;
    this.#table = null;
    this.#copied = 0;
    this.#show("rooms", "new");
  }

  backVisit() {
    if (this.#dialog.isOpen) return this.#dialog.close();
    this.#finishTyping();
    if (this.view === "door") {
      this.shell.door(null);
      this.#show(this.#doorFrom, this.#doorFrom === "code" ? "code" : undefined);
    } else if (this.view === "new" || this.view === "code" || this.view === "directory") this.#show("rooms", this.view === "new" ? "new" : this.view);
    else if (this.#looking && this.#table) {
      this.#looking = false;
      this.#show("room", "rooms");
    } else this.shell.back();
  }

  override press(button: RemoteButton, repeat: boolean) {
    this.#waitingForRoomFocus = false;
    if (this.#dialog.isOpen) { this.#dialog.press(button, repeat); return; }
    if (button === "back" && !repeat) { this.backVisit(); return; }
    const before = this.focusedId;
    if (this.view === "new" && this.surface.showingFocus && (button === "up" || button === "down")) {
      const ids = this.#landscapePhone() ? ["name", "locked", "place", "password", "listed", "create"] :
        ["name", "place", "locked", "password", "listed", "create"];
      const order = ids.filter((id) => this.#controls.get(id)?.focusable);
      const at = order.indexOf(before);
      if (at >= 0) {
        const target = order[at + (button === "down" ? 1 : -1)];
        if (target) {
          this.surface.focusOn(target);
          this.shell.menuChanged?.();
          return;
        }
      }
    }
    super.press(button, repeat);
    if (before !== this.focusedId) this.shell.menuChanged?.();
  }

  override point(point: Point) {
    if (point.type === "down") this.#waitingForRoomFocus = false;
    if (this.#dialog.isOpen) this.#dialog.point(point);
    else super.point(point);
  }

  access(command: SemanticCommand) {
    if (command.action === "focus") this.#waitingForRoomFocus = false;
    const field = this.accessSurface.widgets.get(command.id)?.describe();
    if (field?.kind === "field" && !field.disabled) {
      if (command.action === "submit") return this.submitField(command.id);
      if (command.action === "value") return this.#store(command.id as Field, String(command.value ?? ""));
      if (command.action === "focus") return this.focusItem(command.id);
    }
    // A native field activation opens the same keyboard as a remote press.
    this.accessSurface.access(command);
  }

  focusItem(id: string) {
    this.#waitingForRoomFocus = false;
    const target = this.#controls.get(id);
    if (!target?.focusable || this.#dialog.isOpen) return;
    this.surface.focusOn(target);
    this.surface.showFocus(true);
  }

  #landscapePhone() {
    return phoneLayout(this.#frame) && this.#frame.design.width > this.#frame.design.height;
  }

  override layout(frame: Frame) {
    const inlineChanged = this.#inlineDirectory(frame) !== this.#inlineDirectory(this.#frame);
    const pagingChanged = this.#pageSize(frame) !== this.#pageSize();
    const phone = phoneLayout(frame);
    const phoneChanged = phone !== phoneLayout(this.#frame);
    this.#frame = frame;
    if (this.shown && ((inlineChanged && this.view === "rooms") || (phoneChanged && this.view === "room") || pagingChanged)) { this.#refresh(); return; }
    const { design, safe } = frame;
    const availableW = design.width - safe.left - safe.right;
    const availableH = design.height - safe.top - safe.bottom;
    const portrait = design.height > design.width;
    const pad = portrait ? 10 : 18;
    const compactKeypad = this.#landscapePhone() && this.view === "code";
    const margin = portrait || compactKeypad ? 8 : 14;
    const side = this.#side(frame);
    const preferred = side ? 500 : this.view === "rooms" || this.view === "room" ? 696 : this.view === "code" ? 566 : 476;
    const w = portrait || phone ? Math.min(preferred, Math.max(1, availableW - 2 * margin)) : sheetWidth(availableW, margin, preferred);
    const inner = w - 2 * pad;
    const wide = inner >= 500;
    const inline = this.#inlineDirectory(frame);
    const short = availableH < SHORT;
    const perPage = this.#pageSize(frame);
    const keyCols = compactKeypad ? Math.max(5, Math.min(11, Math.floor((inner + 1) / 36))) :
      inner >= 420 ? 8 : inner >= 276 ? 7 : inner >= 220 ? 6 : 5;
    const keyRows = Math.ceil(DIGITS.length / keyCols);
    const roomWide = !portrait && inner >= (short ? 300 : 412);
    const hasPager = this.#controls.has("next");
    const rosterHeight = this.#rows.length * 44 + (hasPager ? 38 : 0);
    const directoryHeight = Math.max(140, 84 + this.#rows.length * 54 + (phone || hasPager ? 37 : 0));
    const ideal = this.view === "rooms" ? wide || !portrait ? 420 : 454 :
      this.view === "directory" ? directoryHeight :
      this.view === "room" ? (this.#table?.joined ? phone ? (roomWide ? Math.max(240, 162 + rosterHeight) : 242 + rosterHeight) : roomWide ? 360 : 385 + rosterHeight : 200) :
        this.view === "code" ? 182 + keyRows * 49 : this.view === "new" ? (this.#locked ? 387 : 330) + (phone && portrait ? 24 : 0) : 208;
    const h = Math.min(ideal, availableH - (portrait ? Math.max(2 * margin, Math.min(56, availableH * 0.1)) : 2 * margin));
    const x = safe.left + (portrait ? Math.round((availableW - w) / 2) : availableW - w - margin);
    const y = safe.top + (portrait ? availableH - h - margin : Math.round((availableH - h) / 2));
    this.#shade.place(0, 0, design.width, design.height);
    this.#panel.place(x, y, w, h);
    this.#dialog.layout(design.width, design.height, safe);

    const put = (id: string, x: number, y: number, w: number, h: number) => this.#controls.get(id)?.place(x, y, w, h);
    const card = (node: Card | null, x: number, y: number, w: number, h: number) => {
      if (!node) return;
      this.kit.layer.resizeCard(node, w, h);
      node.place(x, y, w, h);
    };
    const top = short ? 54 : 64;
    const foot = h - SIZE.pill - pad;
    const pillGap = wide ? 25 : 8;
    const pillInset = wide && this.view === "rooms" ? 10 : 0;
    const backRoom = phone ? SIZE.target + (this.view === "room" ? 20 : 8) : 0;
    const footer = inner - backRoom;
    const pair = (footer - 2 * pillInset - pillGap) / 2;
    const fieldLane = compactKeypad ? Math.min(210, inner / 2) : 0;
    card(this.#title, pad + 2, 8, inner - (compactKeypad ? fieldLane + 8 : phone ? 2 : SIZE.target + 13), 48);
    put("back", w - pad - SIZE.target, phone ? foot + 4 : 14, SIZE.target, SIZE.target);
    // A landscape software keyboard can leave room for just the active field.
    const compactEdit = availableH < 260 ? this.#editing : null;
    for (const [id, widget] of this.#controls) {
      widget.root.visible = compactEdit ? id === compactEdit || id === "back" :
        id !== "password" || this.view !== "new" || this.#locked;
    }
    if (compactEdit) {
      put("back", w - pad - SIZE.target, 14, SIZE.target, SIZE.target);
      put(compactEdit, pad, Math.min(top, Math.max(0, h - 50)), inner, Math.min(48, h));
      return;
    }

    if (this.view === "directory") {
      card(this.#subtitle, pad, top, inner, 28);
      this.#rows.forEach((id, index) => put(id, pad, top + index * 54, inner, 48));
      this.#placePager(pad, foot + 4, footer);
    } else if (this.view === "rooms") {
      const split = !inline && !portrait && inner >= 300;
      const left = split ? Math.round(inner * (phone ? 0.65 : 0.59)) : wide ? Math.round(inner * 0.59) : inner;
      const columnGap = wide ? 28 : 16;
      const right = wide || split ? inner - left - columnGap : inner;
      const rightX = wide || split ? pad + left + columnGap : pad;
      const cols = split || left >= 270 ? 3 : 2;
      const galleryRows = Math.ceil(PLACES.length / cols);
      const cellW = Math.floor((left - (cols - 1) * 8) / cols);
      const hasHome = this.#controls.has("home");
      const footerRows = Number(!inline) + Number(hasHome);
      const heroGap = wide ? 16 : 8;
      const artSpace = foot - top - footerRows * 40 - (galleryRows - 1) * 8 - heroGap - 8;
      const hero = Math.max(48, Math.min(96, artSpace - galleryRows * 48, artSpace * 0.38));
      const cellH = split ? Math.min(71, Math.floor((foot - top - 8 - (galleryRows - 1) * 8) / galleryRows)) :
        Math.max(44, Math.min(86, (artSpace - hero) / galleryRows));
      put(`room:${EVERYONE}`, split ? rightX : pad, top, split ? right : left, split ? hasHome ? 64 : 88 : hero);
      const printY = split ? top : top + hero + heroGap;
      PLACES.forEach((place, index) => {
        const room = this.#rooms?.find((r) => r.everyone && r.place === place.id && everyoneSeries(r.code) > 0);
        put(`room:${room?.code ?? place.id}`, pad + (index % cols) * (cellW + 8), printY + Math.floor(index / cols) * (cellH + 8), cellW, cellH);
      });
      const dirY = top;
      card(this.#subtitle, rightX, dirY, right, 29);
      const directoryBottom = foot - (this.#controls.has("home") && !wide ? 40 : 0);
      const page = this.#controls.has("next");
      const rowGap = 5;
      const rowH = Math.min(50, Math.max(36, Math.floor((directoryBottom - dirY - 35 - (page ? 37 : 0)) / perPage) - rowGap));
      this.#rows.forEach((id, index) => put(id, rightX, dirY + 31 + index * (rowH + rowGap), right, rowH));
      if (page) this.#placePager(rightX, dirY + 31 + perPage * (rowH + rowGap), right);
      const compactFooter = phone && !inline;
      const actionY = compactFooter && !split ? foot - 40 : foot;
      const actionWidth = compactFooter ? ((split ? left : inner) - pillGap) / 2 : pair;
      const browseCode = this.#controls.get("code");
      const directoryWidth = split ? right - (compactFooter ? backRoom : 0) : compactFooter ? footer : inner;
      put("directory", split ? rightX : pad, compactFooter ? foot + 4 : foot - 40, directoryWidth, SIZE.target);
      const directory = this.#controls.get("directory");
      if (directory instanceof Button) directory.label = directory.fitsLabel("Public tables") ? "Public tables" : "Public";
      put("home", split ? rightX : pad, foot - (!inline && !split ? 80 : 40), split ? right : wide ? left : inner, SIZE.target);
      const actionHeight = actionY < foot ? SIZE.target : SIZE.pill;
      put("new", pad + pillInset, actionY, actionWidth, actionHeight);
      put("code", pad + pillInset + actionWidth + pillGap, actionY, actionWidth, actionHeight);
      if (browseCode instanceof Button) browseCode.label = browseCode.fitsLabel("Join with a code") ? "Join with a code" : "Join by code";
    } else if (this.view === "new") {
      const locked = this.#controls.get("locked");
      const listed = this.#controls.get("listed");
      const compactForm = this.#landscapePhone();
      const colGap = 12;
      const colW = compactForm ? Math.ceil(inner / 2) : inner;
      if (locked instanceof Toggle) locked.label = colW < 230 ? "Password" : "Require password";
      if (listed instanceof Toggle) listed.label = colW < 210 ? "Public" : "List publicly";
      if (compactForm) {
        const formY = top - 4;
        const formH = foot - formY;
        const nameH = Math.min(SIZE.row, Math.floor(formH / 3) + 6);
        const rowH = Math.min(SIZE.row, Math.floor((formH - nameH) / 2));
        const nameW = inner - colW - colGap;
        const x = pad + nameW + colGap;
        put("name", pad, formY, nameW, nameH);
        put("locked", x, formY, colW, nameH);
        put("place", pad, formY + nameH + 2, inner, rowH);
        const last = formY + nameH + rowH + 4;
        put("password", pad, last, nameW, rowH);
        put("listed", x, last, colW, rowH);
      } else {
        const ids = this.#locked ? ["name", "place", "locked", "password", "listed"] : ["name", "place", "locked", "listed"];
        const place = this.#controls.get("place");
        const remaining = ids.length - 1;
        const room = foot - top - remaining * 5;
        const preferredPlaceH = place instanceof Stepper ? place.heightFor(inner) : SIZE.row;
        const placeH = Math.min(preferredPlaceH, Math.max(SIZE.row, room - remaining * SIZE.target));
        const rowH = Math.min(SIZE.row, Math.floor((room - placeH) / remaining));
        let y = top;
        for (const id of ids) {
          const row = id === "place" ? placeH : rowH;
          put(id, pad, y, inner, row);
          y += row + 5;
        }
      }
      put("create", pad, foot + (compactForm ? 4 : 0), footer, compactForm ? 40 : SIZE.pill);
    } else if (this.view === "door") {
      put("password", pad, top, inner, SIZE.row);
      put("join", pad, foot, footer, SIZE.pill);
    } else if (this.view === "code") {
      put("code", compactKeypad ? pad + inner - fieldLane : pad, compactKeypad ? 12 : top, compactKeypad ? fieldLane : inner, compactKeypad ? 36 : 48);
      const gap = compactKeypad ? 1 : portrait ? 2 : 4;
      const keysWidth = inner + (phone ? 8 : 0);
      const kw = (keysWidth - (keyCols - 1) * gap) / keyCols;
      const keypadY = compactKeypad ? top : top + 52;
      const kh = Math.min(49, Math.floor((foot - keypadY - (keyRows - 1) * gap - 4) / keyRows));
      DIGITS.forEach((key, index) => {
        const row = Math.floor(index / keyCols);
        const cells = Math.min(keyCols, DIGITS.length - row * keyCols);
        const rowLeft = pad + (inner - (cells * (kw + gap) - gap)) / 2;
        put(`key:${key}`, rowLeft + (index % keyCols) * (kw + gap), keypadY + row * (kh + gap), kw, kh);
      });
      put("delete", pad, foot, pair, SIZE.pill);
      put("join", pad + pair + pillGap, foot, pair, SIZE.pill);
    } else {
      card(this.#subtitle, pad, top - 4, inner, 28);
      const phoneStack = phone && !roomWide && !!this.#content && this.#controls.has("share") && this.#controls.has("rooms");
      const actions = ["share", "rooms", "home"].filter((id) => this.#controls.has(id) && (!phoneStack || id !== "home"));
      const inviteY = top + (short ? 21 : 29);
      const hasRows = this.#rows.length > 0;
      const shareW = roomWide ? Math.floor(inner * 0.43) : inner;
      const page = this.#controls.has("next");
      const rowH = short ? 36 : 40;
      const peopleH = this.#rows.length * (rowH + 4) + (page ? 38 : 0);
      const inviteH = phone ? 46 : Math.min(roomWide ? 246 : 225, Math.max(84, foot - inviteY - (roomWide ? 6 : peopleH + 9)));
      card(this.#content, pad, inviteY, shareW, inviteH);
      const peopleX = roomWide ? pad + shareW + 16 : pad;
      const peopleY = roomWide ? inviteY : inviteY + inviteH + 4;
      const peopleW = roomWide ? inner - shareW - 16 : inner;
      if (hasRows) this.#rows.forEach((id, index) => put(id, peopleX, peopleY + index * (rowH + 4), peopleW, rowH));
      if (page) this.#placePager(peopleX, peopleY + this.#rows.length * (rowH + 4), peopleW);
      const actionW = ((phoneStack ? inner : footer) - 7 * (actions.length - 1)) / actions.length;
      actions.forEach((id, index) => put(id, pad + index * (actionW + 7), phoneStack ? foot - 42 : foot, actionW, phoneStack ? SIZE.target : SIZE.pill));
      if (phoneStack) put("home", pad, foot, footer, SIZE.pill);
      const share = this.#controls.get("share");
      if (share instanceof Button && !this.#copied) share.label = actionW < 125 ? "Share link" : "Share the link";
      const browse = this.#controls.get("rooms");
      if (browse instanceof Button) browse.label = actionW < 120 ? "Browse" : "Browse tables";
    }
  }

  #placePager(x: number, y: number, width: number) {
    this.#controls.get("prev")?.place(x, y, SIZE.target, SIZE.target);
    this.#controls.get("next")?.place(x + width - SIZE.target, y, SIZE.target, SIZE.target);
  }

  publish(d: DOMStringMap) {
    d.onlineView = this.view;
    d.note = this.#note;
    d.typing = this.shell.typing?.active ?? "";
    d.visitLock = this.view === "new" ? String(this.#locked) : "";
    d.rooms = this.#roomsText;
  }
}
