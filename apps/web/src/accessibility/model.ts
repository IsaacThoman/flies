// The host projects the current canvas surface and sends commands through the same actions.
import type { SemanticCommand, Surface, WidgetSemantics } from "@fly/ui";
import { MAX_FLIES } from "@fly/net";
import { placeInfo } from "../places/catalog.ts";
import type { Game } from "../game.ts";

type AccessibleScreen = {
  key: string;
  surface?: Surface | null;
  name: string;
  status: string;
  focus: string;
  items: WidgetSemantics[];
  body?: string;
};

type Source = { surface: Surface | null; accessBody?: string };

export class MenuAccess {
  readonly game: Game;
  constructor(game: Game) { this.game = game; }

  #source(): Source | null {
    const g = this.game;
    switch (g.screen) {
      case "play": return g.ring.isOpen ? g.ring : g.hud;
      case "places": return { surface: g.placesScreen?.accessSurface ?? null, accessBody: g.placesScreen?.accessBody };
      case "online": return { surface: g.screens.online.accessSurface, accessBody: g.screens.online.message || undefined };
      default: return g.screens[g.screen];
    }
  }

  read(): AccessibleScreen {
    const g = this.game;
    if (g.loading) {
      const failed = g.brain.status === "failed";
      return { key: "loading", name: "Flies", status: failed ? "The brain could not wake. Try again." : "The brain is waking", focus: "retry", items: failed ? [{ id: "retry", kind: "action", name: "Try again" }] : [] };
    }
    if (g.wallpaper) return {
      key: "watch", name: "Watch", status: "", focus: "leave-watch",
      items: [{ id: "leave-watch", name: "Leave Watch", kind: "action" }],
    };
    const id = g.screen;
    const online = g.screens.online;
    const table = g.table;
    const atDoor = online.view === "door";
    const source = this.#source();
    const surface = source?.surface;
    const owner = surface?.owner;
    const ring = owner === "ring";
    const roomStatus = online.view === "rooms" || online.view === "directory" ?
      g.lobbyStatus === "lost" ? "Room server offline" : g.lobbyStatus === "stale" ? "Reconnecting to rooms" :
      g.lobbyStatus === "version" ? "Update needed" : g.rooms === null ? "Finding public tables" : g.rooms.some((room) => !room.everyone) ? "" : "No player tables listed" : "";
    const status = id === "online" ? online.message || (atDoor ? "Password required" : table ?
      table.joined ? `Joined ${table.name ?? "room"}. Code ${table.code}` : "Joining room" :
      g.tableEnded === "left" ? "Left the room" : roomStatus) : id === "home" && g.brain.status === "failed" ? "Its brain could not wake" : "";
    const context = id === "online" && table?.joined
      ? `${placeInfo(table.place).name}. ${table.flies} of ${MAX_FLIES} flies. ${g.online?.room?.locked ? "Password required" : "No password"}.` : undefined;
    const items = surface?.describe() ?? [];
    if (id === "play" && owner === "play") {
      for (const companion of g.accessCompanions()) {
        items.push({ ...companion, kind: "action", group: "Companions" });
      }
      const eyes = g.accessEyes;
      if (eyes) items.push({ id: "eyes-lens", kind: "text", name: "Fly’s eyes", description: eyes });
      if (g.nerves.state !== "hidden") items.push({
        id: "nerves-lens", kind: "text", name: "Nervous system",
        description: g.accessNerves,
      });
      if (g.statsPanel.state !== "hidden") items.push({ id: "stats-lens", kind: "text", name: "Fly stats", description: g.accessStats });
      items.push(...g.why.accessItems());
      items.push({ id: "open-ring", name: "Open tool ring", kind: "action", expanded: false });
      if (table?.joined && g.online) {
        const visit = items.find((item) => item.id === "visit-table");
        if (visit) visit.name = `Visit, ${table.name ?? "Table"}, ${g.online.others.list.length + g.online.mine.length} of ${MAX_FLIES} flies`;
      }
    }
    const back = id === "home" ? "Play" : id === "play" ? ring ? "Close tool ring" : "Home" : "Back";
    const backWidget = items.find((item) => item.id === "back");
    if (backWidget) backWidget.name = back;
    else if (id !== "sync" || g.syncView().canGoBack) {
      if (!items.some((item) => item.name === "Back" || item.id === "exit" || (item.id === "home" && owner === "play") || (item.id === "play" && id === "home"))) {
        items.push({ id: "back", name: back, kind: "action", expanded: ring || undefined });
      }
    }
    const name = id === "home" ? "Flies" : id === "online" ? (atDoor ? `Join ${g.knock?.name ?? "room"}` : online.heading) : id === "settings" ? "Settings" : id === "play" ? ring ? "Tool ring" : "Playing" : id === "about" ? g.screens.about.accessName : id === "places" ? "Places" : g.screens.sync.accessName;
    const focus = surface?.semanticFocusId ?? "back";
    const key = id === "online" ? `online:${online.view}` : id === "play" ? owner ?? id : id;
    return { key, surface, name, status, focus, items, body: source?.accessBody ?? context };
  }

  send(command: SemanticCommand) {
    const g = this.game;
    if (g.wallpaper) {
      if (command.action === "activate") {
        g.accessInput();
        g.menuChanged();
      }
      return;
    }
    if (command.id === "leave-watch") return;
    g.accessInput();
    const source = this.#source();
    const surface = source?.surface;
    const activate = command.action === "activate";
    if (command.id === "retry") {
      if (activate && g.loading && g.brain.status === "failed") g.retryBrain();
    } else if (g.loading) return;
    else if (command.id === "back" && activate) {
      switch (g.screen) {
        case "places": g.placesScreen?.press("back", false); break;
        case "about": g.screens.about.press("back", false); break;
        case "online": g.screens.online.press("back", false); break;
        default: g.back();
      }
    } else if (g.screen === "online") g.screens.online.access(command);
    else if (g.screen === "settings") g.screens.settings.access(command);
    else if (surface?.owner === "play" && command.id.startsWith("why-")) {
      g.why.access(command);
    } else if (surface?.owner === "play" && command.id.startsWith("follow:")) {
      if (activate) g.accessFollow(Number(command.id.slice("follow:".length)));
    } else if (surface?.owner === "play" && command.id === "open-ring") {
      if (activate) g.accessOpenRing();
    } else {
      surface?.access(command);
    }
    g.menuChanged();
  }
}
