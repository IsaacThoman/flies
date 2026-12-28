// All hosts read the same controls, including named targets for people who
// can't aim a pointer. A command still goes through the living simulation.
import type { SemanticCommand, Surface, WidgetSemantics } from "@fly/ui";
import { MAX_FLIES } from "@fly/net";
import { placeInfo } from "../places/catalog.ts";
import { EYES, STOPS } from "../instrument.ts";
import { STRUCTURES } from "../nerves/structures.ts";
import { TRAY_TOOLS, trayIndex } from "../tools/hands.ts";
import type { Game } from "../game.ts";

type AccessibleScreen = {
  key: string;
  surface?: Surface | null;
  name: string;
  status: string;
  focus: string;
  items: WidgetSemantics[];
  body?: string;
  announcement?: Game["announcement"];
};

export class MenuAccess {
  readonly game: Game;
  constructor(game: Game) { this.game = game; }

  read(): AccessibleScreen {
    const g = this.game;
    if (g.loading) {
      const failed = g.brain.status === "failed";
      return {
        key: "loading", name: "Flies", status: failed ? "The brain could not wake." : "Waking up",
        focus: "retry", items: failed ? [{ id: "retry", kind: "action", name: "Try again" }] : [],
      };
    }
    if (g.wallpaper) return {
      key: "watch", name: "Watch", status: "", focus: "leave-watch",
      items: [{ id: "leave-watch", name: "Return to fly", kind: "action" }],
    };
    if (g.screen === "play") {
      if (g.movingTo) return {
        key: "travel", name: "Flies", status: `Moving to ${placeInfo(g.movingTo).name}`, focus: "", items: [],
      };
      if (!g.replaying) return this.#play();
      const items = g.why.accessItems();
      return { key: "rewind", name: "Rewind", status: "", items,
        focus: items.find((i) => i.kind === "slider" || i.kind === "action")?.id ?? "why-exit" };
    }
    if (g.screen === "online") return this.#online();
    const id = g.screen;
    const screen = g.screens[id];
    const surface = screen.surface;
    const shelf = id === "shelf";
    const name = shelf ? "Shelf" : g.screens[id].accessName;
    const body = shelf ? undefined : g.screens[id].accessBody;
    const items = shelf ? g.screens.shelf.accessItems() : surface.describe();
    if (shelf) {
      if (!items.some((item) => item.id === "back")) items.push({ id: "back", kind: "action", name: "Return to fly" });
    } else if (!items.some((item) => item.id === "back" || item.id === "exit" || item.name === "Back") &&
      (id !== "sync" || g.syncView().canGoBack)) items.push({ id: "back", kind: "action", name: "Back" });
    return { key: id, surface, name, status: "", focus: surface.semanticFocusId ?? "back", items, body };
  }

  #structures(): WidgetSemantics[] {
    const g = this.game, strip = g.inspectionStrip, part = g.focusPart;
    const s = STRUCTURES[part];
    const hz = s ? g.partHz(part) : -1;
    const description = hz < 0 ? "Anatomy only" : (s.pool ? s.pool + " average" : "Average") + " " + hz.toFixed(1) + " hertz";
    const items: WidgetSemantics[] = [
      { id: "previous-structure", kind: "action", name: "Previous structure", bounds: strip.previous },
      { id: "structure", kind: "text", name: s?.label ?? "Choose a structure", description: s ? description : undefined, bounds: strip.label },
      { id: "next-structure", kind: "action", name: "Next structure", bounds: strip.next },
      { id: "overview", kind: "action", name: s ? "Overview" : "Back to Inside", bounds: strip.back },
    ];
    if (g.hasFocusTime) items.push(
      { id: "focus-playback", kind: "action", name: g.focusTime.paused ? "Resume fly" : "Pause fly", bounds: strip.playback },
      { id: "focus-speed", kind: "action", name: "Quarter speed", selected: g.focusTime.quarter, bounds: strip.speed },
    );
    for (const { stem, label, parts, side } of g.landmarks.items) if (!s && label.visible) {
      const { x, y, w, h } = label;
      items.push({ id: "inspect:" + stem, kind: "action", name: "Inspect " + STRUCTURES[parts[side]].label, bounds: { x, y, w, h } });
    }
    return items;
  }

  #tools(): WidgetSemantics[] {
    const g = this.game;
    const index = trayIndex(g.hands);
    const selected = TRAY_TOOLS[index];
    const items: WidgetSemantics[] = TRAY_TOOLS.map((tool, i) => ({
      id: "tool:" + tool.id, name: tool.name, kind: "action", selected: index === i,
      group: "Tools", position: i + 1, size: TRAY_TOOLS.length, bounds: g.tray.keyRect(i),
    }));
    const stop = g.accessTarget && "stop:" + g.accessTarget;
    if (stop) items.push({ id: stop, kind: "action", name: g.accessTarget === "air" ? "Stop blowing" : "Stop stroking" });
    else if (selected.id === "feather") items.push(
      { id: "face", kind: "action", name: "Stroke its face" },
      { id: "back-stroke", kind: "action", name: "Stroke its back" },
    );
    else if (selected.id === "air") items.push({ id: "air", kind: "action", name: "Blow air" });
    else items.push({ id: "use:" + selected.id, kind: "action", name: selected.id === "ball" ? "Send the ball" : "Drop " + selected.name.toLowerCase() });
    return items;
  }

  #play(): AccessibleScreen {
    const g = this.game;
    const items = g.inspecting ? this.#structures() : this.#tools();
    const focus = g.inspecting ? "next-structure" : g.accessTarget ? "stop:" + g.accessTarget : "tool:" + TRAY_TOOLS[trayIndex(g.hands)].id;
    // The intended value advances immediately, even midway through a zoom.
    const value = Math.round(g.depth.target);
    items.push({ id: "fader", kind: "slider", name: "Depth", min: 0, max: EYES, step: 1,
      value, valueText: STOPS[value] });
    const scale = g.accessScale;
    if (scale) items.push(scale);
    const eyes = g.accessEyes;
    if (eyes) items.push({ id: "eyes-lens", kind: "text", name: "Fly’s eyes", description: eyes });
    if (g.xray.amount > 0.1 || g.eyesView.state === "bench") {
      items.push({ id: "nerves-lens", kind: "text", name: "Nervous system", description: g.accessNerves });
    }
    items.push(...g.trace.accessItems(g.recorder, g.traceDownload));
    items.push({ id: "shelf", kind: "action", name: "Shelf" });
    return { key: "play", name: placeInfo(g.here).name, status: "", surface: g.panel, items,
      focus, announcement: g.announcement };
  }

  #online(): AccessibleScreen {
    const g = this.game;
    const online = g.screens.online;
    if ((import.meta.env?.FLY_BUNDLE ?? "rooms") !== "rooms" || !online) return this.#play();
    const surface = online.accessSurface;
    const table = g.table;
    const door = online.view === "door";
    const rooms = online.view === "rooms" || online.view === "directory" ?
      g.lobbyStatus === "lost" ? "Room server offline" : g.lobbyStatus === "stale" ? "Reconnecting to rooms" :
      g.lobbyStatus === "version" ? "Update needed" : g.rooms === null ? "Finding public tables" :
      g.rooms.some((room) => !room.everyone) ? "" : "No player tables listed" : "";
    const status = online.message || (door ? "Password required" : table ?
      table.joined ? "Joined " + (table.name ?? "room") + ". Code " + table.code : "Joining room" :
      g.tableEnded === "left" ? "Left the room" : rooms);
    const context = table?.joined ? placeInfo(table.place).name + ". " + table.flies + " of " + MAX_FLIES +
      " flies. " + (g.online?.room?.locked ? "Password required" : "No password") + "." : undefined;
    const items = surface?.describe() ?? [];
    if (!items.some((item) => item.id === "back" || item.name === "Back")) items.push({ id: "back", name: "Back", kind: "action" });
    return { key: "online:" + online.view, surface, status, items, focus: surface?.semanticFocusId ?? "back",
      name: door ? "Join " + (g.knock?.name ?? "room") : online.heading, body: online.message || context };
  }

  #hasBackButton() {
    const { screen, screens } = this.game;
    if (screen === "play") return false;
    const surface = screen === "online" ? screens.online?.accessSurface : screens[screen].surface;
    // A hidden or disabled Back still owns the command and can reject it.
    return surface?.widgets.has("back") ?? false;
  }

  send(command: SemanticCommand) {
    const g = this.game;
    const { action, id } = command;
    const activate = action === "activate";
    if (g.wallpaper) {
      if (activate) { g.accessInput(); g.menuChanged(); }
      return;
    }
    if (id === "leave-watch") return;
    if (g.loading) {
      if (activate && id === "retry" && g.brain.status === "failed") g.retryBrain();
      return;
    }
    if (g.screen === "play" && g.movingTo) return;
    g.accessInput(action !== "focus");
    if (id === "back" && !this.#hasBackButton()) {
      if (!activate) return;
      if (g.screen === "about" || g.screen === "online") g.screens[g.screen]?.press("back", false);
      else g.back();
    } else if (g.screen === "play") {
      if (g.replaying) g.why.access(command);
      else if (id === "fader" && action === "value") {
        const value = Number(command.value);
        if (Number.isFinite(value) && value >= 0 && value <= EYES) g.setDepth(Math.round(value));
      } else if (activate) {
        if (id === "shelf") g.open("shelf");
        else if (id === "open-rewind") g.openRewind();
        else if (g.inspecting) {
          if (id === "overview") g.leaveStructure();
          else if (id === "focus-playback") g.toggleFocusTime("playback");
          else if (id === "focus-speed") g.toggleFocusTime("speed");
          else if (id.startsWith("inspect:")) g.selectLandmark(id.slice(8));
          else if (id === "next-structure" || id === "previous-structure") g.stepStructure(id === "next-structure" ? 1 : -1);
        } else if (id.startsWith("tool:")) g.chooseTool(TRAY_TOOLS.findIndex((tool) => tool.id === id.slice(5)));
        // A queued press can arrive after the hand changes, before its buttons refresh.
        else if (g.accessTarget) {
          if (id === "stop:" + g.accessTarget) g.useAccessible("stop");
        } else {
          const selected = TRAY_TOOLS[trayIndex(g.hands)];
          if (!selected.hold && id === "use:" + selected.id) g.useAccessible("use");
          else if (selected.id === "air" && id === "air") g.useAccessible("air");
          else if (selected.id === "feather" && (id === "face" || id === "back-stroke")) g.useAccessible(id === "face" ? "face" : "back");
        }
      }
    } else if (g.screen === "online") g.screens.online?.access(command);
    else if (g.screen === "shelf") g.screens.shelf.access(command);
    else g.screens[g.screen].surface.access(command);
    g.menuChanged();
  }
}
