// The host projects the current canvas surface and sends commands through the same actions.
import type { SemanticCommand, Surface, WidgetSemantics } from "@fly/ui";
import { MAX_FLIES } from "@fly/net";
import { placeInfo } from "../places/catalog.ts";
import type { Game } from "../game.ts";
import { STRINGS } from "../ui/strings.ts";

type AccessibleScreen = {
  key: string;
  surface?: Surface | null;
  framing?: string;
  name: string;
  status: string;
  focus: string;
  items: WidgetSemantics[];
  body?: string;
  reward?: { id: number; text: string };
};

type Source = { surface: Surface | null; accessBody?: string };

export class MenuAccess {
  readonly game: Game;
  constructor(game: Game) { this.game = game; }

  #source(): Source | null {
    const g = this.game;
    // The fly's name, asked (at its arrival, or once in Play): its card is the screen while it asks.
    if (g.nameCard.isOpen) return g.nameCard;
    switch (g.screen) {
      case "play": {
        if (g.buildPalette.away.isOpen) return { surface: g.buildPalette.away.accessSurface, accessBody: g.buildPalette.away.accessBody };
        return g.sugarOffer ? { surface: g.sugarOffer } : g.ring.isOpen ? g.ring : g.building ? g.buildPalette : g.hud;
      }
      case "fly-book": return { surface: g.flyBook?.accessSurface ?? null, accessBody: g.flyBook?.accessBody };
      case "notebook": return { surface: g.notebookScreen?.accessSurface ?? null, accessBody: g.notebookScreen?.accessBody };
      case "places": return { surface: g.placesScreen?.accessSurface ?? null, accessBody: g.placesScreen?.accessBody };
      case "photo": return g.photoMode;
      case "album": return { surface: g.screens.album.accessSurface, accessBody: g.screens.album.accessBody };
      case "online": return { surface: g.screens.online.accessSurface, accessBody: g.screens.online.message || undefined };
      default: return g.screens[g.screen];
    }
  }

  read(): AccessibleScreen {
    const g = this.game;
    if (g.loading && !g.nameCard.isOpen) {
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
    const offer = owner === "sugar-offer";
    const build = owner === "build-mode";
    const roomStatus = online.view === "rooms" || online.view === "directory" ?
      g.lobbyStatus === "lost" ? "Room server offline" : g.lobbyStatus === "stale" ? "Reconnecting to rooms" :
      g.lobbyStatus === "version" ? "Update needed" : g.rooms === null ? "Finding public tables" : g.rooms.some((room) => !room.everyone) ? "" : "No player tables listed" : "";
    const status = id === "online" ? online.message || (atDoor ? "Password required" : table ?
      table.joined ? `Joined ${table.name ?? "room"}. Code ${table.code}` : "Joining room" :
      g.tableEnded === "left" ? "Left the room" : roomStatus) : id === "home" && g.brain.status === "failed" ? "Its brain could not wake" : "";
    const context = id === "online" && table?.joined
      ? `${placeInfo(table.place).name}. ${table.flies} of ${MAX_FLIES} flies. ${g.online?.room?.locked ? "Password required" : "No password"}.` : undefined;
    const items = surface?.describe() ?? [];
    if (id === "photo") {
      const print = g.photoMode?.accessPrint;
      if (print && !items.some((item) => item.id === print.id)) items.push(print);
    }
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
      const mark = g.lessons.accessMark;
      if (mark) items.push(mark);
      if (mark && !items.some((item) => item.id === "lesson-close")) {
        items.push({ id: "lesson-close", name: STRINGS.lesson.spoken.end, kind: "action" });
      }
      items.push(...g.lessons.accessItems());
      items.push({ id: "open-ring", name: "Open tool ring", kind: "action", expanded: false });
      if (table?.joined && g.online) {
        const visit = items.find((item) => item.id === "visit-table");
        if (visit) visit.name = `Visit, ${table.name ?? "Table"}, ${g.online.others.list.length + g.online.mine.length} of ${MAX_FLIES} flies`;
      }
    }
    if (offer) items.push({ id: "open-ring", name: "Open tool ring", kind: "action", expanded: false });
    if (build) {
      items.push({ id: "place", kind: "action", ...g.accessBuildAim });
      for (const [widget, name] of [[g.buildPalette.turn, "Turn"], [g.buildPalette.bin, "Remove"], [g.buildPalette.undo, "Undo"], [g.buildPalette.redo, "Redo"], [g.buildPalette.recentre, STRINGS.build.recentre]] as const) {
        if (!items.some((item) => item.id === widget.id)) items.push({ id: widget.id, name, kind: "action", disabled: !widget.enabled });
      }
    }
    const back = id === "home" ? "Play" : id === "play" ? ring ? "Close tool ring" : offer ? "Dismiss sugar offer" : build ? "Exit Build" : "Home" : "Back";
    const backWidget = items.find((item) => item.id === "back");
    if (backWidget) backWidget.name = back;
    else if ((id !== "fly-book" || surface) && owner !== "name" && (id !== "sync" || g.syncView().canGoBack)) {
      if (!items.some((item) => item.name === "Back" || item.id === "exit" || (item.id === "home" && owner === "play"))) items.push({ id: "back", name: back, kind: "action", expanded: ring || undefined });
    }
    const name = owner === "name" ? STRINGS.flyBook.name : id === "home" ? "Flies" : id === "online" ? (atDoor ? `Join ${g.knock?.name ?? "room"}` : online.heading) : id === "settings" ? "Settings" : id === "play" ? ring ? "Tool ring" : build || owner === "build-away" ? "Build" : "Playing" : id === "photo" ? STRINGS.photo.mode : id === "about" ? g.screens.about.accessName : id === "album" ? "Album" : id === "notebook" ? "Notebook" : id === "fly-book" ? "Fly book" : id === "places" ? "Places" : id === "lessons" ? STRINGS.home.lessons : id === "lesson" ? g.screens.lesson.accessName : id === "sync" ? g.screens.sync.accessName : g.screens.soon.accessName;
    const focus = surface?.semanticFocusId ?? "back";
    const key = owner === "name" ? "name" : id === "online" ? `online:${online.view}` : id === "album" ? `album:${g.screens.album.accessView}` : id === "play" ? owner ?? id : id;
    return { key, surface, name,
      status: ((owner === "play" && g.lessons.running) || id === "lesson" ? g.lessons.announcement : "") || (id === "play" && owner === "play" ? g.hud.returning.announcement : "") || status, focus, items, body: source?.accessBody ?? context,
      framing: id === "photo" ? source?.accessBody : undefined,
      reward: id === "play" && owner === "play" && !g.lessons.running ? g.notebookAnnouncement : undefined };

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
    } else if (g.loading && !g.nameCard.isOpen) return;
    else if (command.id === "back" && activate) {
      switch (g.screen) {
        case "fly-book": g.flyBook?.press("back"); break;
        case "notebook": g.notebookScreen?.press("back", false); break;
        case "places": g.placesScreen?.press("back", false); break;
        case "album": g.screens.album.press("back", false); break;
        case "about": g.screens.about.press("back", false); break;
        case "online": g.screens.online.press("back", false); break;
        default: g.back();
      }
    } else if (g.screen === "online") g.screens.online.access(command);
    else if (g.screen === "settings") g.screens.settings.access(command);
    else if (g.screen === "photo" && command.id === g.photoMode?.accessPrint?.id && activate) g.photoMode.openPrint();
    else if (surface?.owner === "play" && command.id.startsWith("why-")) {
      g.why.access(command);
    } else if (surface?.owner === "play" && command.id.startsWith("follow:")) {
      if (activate) g.accessFollow(Number(command.id.slice("follow:".length)));
    } else if (surface?.owner === "play" && command.id === "lesson-mark") {
      if (activate) g.accessUseLessonMark();
    } else if (surface?.owner === "play" && command.id === "lens-details") {
      if (activate) g.lessons.toggleDetails();
    } else if (surface?.owner === "play" && command.id === "lesson-close") {
      if (activate) g.lessons.stop();
    } else if ((surface?.owner === "play" || surface?.owner === "sugar-offer") && command.id === "open-ring") {
      if (activate) g.accessOpenRing();
    } else if (surface?.owner === "build-mode" && command.id === "palette" && command.action === "value") {
      surface.access({ id: command.id, action: "focus" });
      g.accessBuild(command.id, Number(command.value));
    } else if (!surface?.access(command) && surface?.owner === "build-mode" && activate) {
      g.accessBuild(command.id);
    }
    g.menuChanged();
  }
}
