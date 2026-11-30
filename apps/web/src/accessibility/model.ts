// Optional host projection: no DOM, draw calls, polling or simulation commands.
import type { MenuItem } from "@fly/ui";
import { MAX_FLIES } from "@fly/net";
import { placeInfo } from "../places/catalog.ts";
import type { Game } from "../game.ts";
import { ABOUT } from "../ui/shell/about.ts";

export type AccessibleItem = {
  id: string;
  name: string;
  kind: MenuItem["kind"];
  disabled?: boolean;
  value?: string | number;
  options?: string[];
  min?: number;
  max?: number;
  step?: number;
  secret?: boolean;
};
export type AccessibleScreen = { key: string; name: string; status: string; focus: string; items: AccessibleItem[]; body?: string };
export type AccessCommand = { id: string; action: "activate" | "focus" | "value" | "submit"; value?: string | number };

export function projectItem(item: MenuItem): AccessibleItem {
  const result: AccessibleItem = { id: item.id, name: item.label || "Settings page", kind: item.kind, disabled: item.disabled };
  if (item.kind === "action") {
    const details = [item.description, item.count ? `${item.count[0]} of ${item.count[1]} flies` : "", item.locked ? "Password required" : "", item.everyone ? "Open to everyone" : ""];
    result.name = [result.name, ...details].filter(Boolean).join(", ");
  } else if (item.kind === "choice") {
    result.options = item.options.map((o) => o.label);
    result.value = item.index;
  } else if (item.kind === "slider") Object.assign(result, { value: item.value, min: item.min, max: item.max, step: item.step });
  else { result.value = item.value; result.secret = item.secret; }
  return result;
}

/** The item a focused widget belongs to: itself, or the item its id starts with (a tab, "page:display", is the "page" choice). */
function itemOf(items: readonly AccessibleItem[], focused: string): string {
  if (items.some((i) => i.id === focused)) return focused;
  const owner = focused.slice(0, focused.indexOf(":"));
  return owner && items.some((i) => i.id === owner) ? owner : "back";
}

/** A screen made of the kit's cards, as assistive tech is told it: its items, and what each does. */
type Projected = { accessItems(): AccessibleItem[]; access(id: string, value?: number): void; focusItem(id: string): void; readonly focusedId: string };

export class MenuAccess {
  readonly game: Game;
  constructor(game: Game) { this.game = game; }

  #projected(): Projected | null {
    const g = this.game;
    const id = g.screen;
    return id === "home" || id === "settings" ? g.screens[id] : null;
  }

  read(): AccessibleScreen {
    const g = this.game;
    // The fly's name, asked: the name to keep (or edit), and the button that keeps it.
    if (g.nameCard.isOpen) return { key: "name", name: "Your fly's name", status: "", focus: "name-keep", items: [{ id: "name", kind: "field", name: "Name", value: g.nameCard.name }, { id: "name-keep", kind: "action", name: `Keep ${g.nameCard.name}` }] };
    if (g.loading) return { key: "loading", name: "Flies", status: g.brain.status === "failed" ? "The brain could not wake. Try again." : g.brain.status === "running" ? "" : "The brain is waking", focus: "retry", items: g.brain.status === "failed" ? [{ id: "retry", kind: "action", name: "Try again" }] : [] };
    const id = g.screen;
    const online = g.screens.online;
    const table = g.table;
    const rooms = online.view === "rooms" ? g.lobbyStatus === "lost" ? "Can't reach rooms" : g.lobbyStatus === "stale" ? "Reconnecting to rooms" : g.lobbyStatus === "version" ? "Update needed" : g.rooms === null ? "Looking for rooms" : g.rooms.length ? `${g.rooms.length} ${g.rooms.length === 1 ? "room" : "rooms"} available` : "No rooms open" : "";
    const atDoor = online.view === "door";
    const context = table?.joined && g.online ? `${placeInfo(g.online.place ?? g.here).name}, ${g.online.others.list.length + g.online.mine.length} of ${MAX_FLIES} flies, ${g.online.room?.locked ? "Password required" : "No password"}` : "";
    const status = id === "online" && atDoor ? `${g.knock?.name ?? "Room"}. ${online.note ? online.heading : "Password required"}` : id === "online" ? [online.heading, table ? table.joined ? `Joined ${table.name ?? "room"}. Code ${table.code}` : "Joining room" : g.tableEnded === "left" ? "Left the room" : "", rooms, context].filter(Boolean).join(". ") : id === "home" ? g.brain.status === "running" ? "Brain awake" : g.brain.status === "failed" ? "Its brain could not wake" : "Its brain is waking" : "";
    const projected = this.#projected();
    const items = projected ? projected.accessItems() : id === "online" ? online.menu.items.map(projectItem) : [];
    items.push({ id: "back", name: id === "play" ? "Home" : id === "home" ? "Play" : "Back", kind: "action" });
    const name = id === "home" ? "Flies" : id === "online" ? (atDoor ? `Join ${g.knock?.name ?? "room"}` : online.heading) : id === "settings" ? "Settings" : id === "play" ? "Playing" : id === "about" ? "About" : id === "journal" ? "Journal" : id === "notebook" ? "Notebook" : id === "fly-book" ? "Fly book" : id === "places" ? "Places" : id === "sync" ? "iCloud and transfer" : "Coming soon";
    const focus = projected ? itemOf(items, projected.focusedId) : id === "online" ? (online.menu.focused?.id ?? "back") : "back";
    return { key: id === "online" ? `online:${online.view}` : id, name, status, focus, items, body: id === "about" ? ABOUT.map((b) => `${b.heading ?? ""}. ${b.body}`).join("\n\n") : context || undefined };
  }

  send(command: AccessCommand) {
    const g = this.game;
    if (command.action !== "focus" || !g.wallpaper) g.accessInput();
    if ((command.id === "retry" || command.id === "back") && command.action === "focus") return;
    if (g.nameCard.isOpen) {
      if (command.id === "name" && command.action === "value") g.nameCard.rename(String(command.value ?? ""));
      else if ((command.id === "name" && command.action === "submit") || (command.id === "name-keep" && command.action === "activate")) g.nameCard.keep();
      g.menuChanged();
      return;
    }
    if (command.id === "retry") { g.retryBrain(); g.menuChanged(); return; }
    if (command.id === "back") { g.back(); return; }
    const projected = this.#projected();
    if (projected) {
      if (command.action === "focus") projected.focusItem(command.id);
      else if (command.action === "activate" || command.action === "value") projected.access(command.id, command.action === "value" ? Number(command.value) : undefined);
      g.menuChanged();
      return;
    }
    if (g.screen !== "online") return;
    const screen = g.screens.online;
    const item = screen.menu.item(command.id);
    if (!item || item.disabled) return;
    if (command.action === "focus") { screen.focus(item.id); return; }
    if (command.action === "submit") screen.submitField(item.id);
    else if (command.action === "value" && item.kind === "field") screen.editValue(item.id, String(command.value ?? ""));
    else {
      const value = command.action === "value" ? Number(command.value) : undefined;
      screen.access(item.id, item.kind === "slider" && value !== undefined ? (value - item.min) / (item.max - item.min) : value);
    }
    g.menuChanged();
  }
}
