// WebKit and browsers add these controls to their accessibility tree. The canvas
// remains the visible interface and retains pointer hit testing.
import type { Box, Surface, WidgetSemantics } from "@fly/ui";
import type { Frame } from "../display.ts";
import type { Game } from "../game.ts";
import { browserLayout } from "./layout.ts";
import { MenuAccess } from "./model.ts";

export const VOICE_OVER_EVENT = "flyvoiceoverchange";

export function accessibilityEnabled(search: string): boolean {
  const setting = new URLSearchParams(search).get("accessibility");
  if (setting === "0" || setting === "1") return setting === "1";
  // WebKit tells us when VoiceOver is enabled. Browsers have no such signal.
  return (globalThis as { __flyVoiceOver?: boolean }).__flyVoiceOver ?? true;
}

export function browserAccessibility(game: Game) {
  const model = new MenuAccess(game);
  const root = document.createElement("section");
  root.style.cssText = "position:fixed;inset:0;overflow:clip;pointer-events:none;opacity:0;";
  const heading = document.createElement("h1");
  const body = document.createElement("p");
  body.id = "fly-access-body";
  const controls = document.createElement("div");
  const live = document.createElement("div");
  live.setAttribute("role", "status");
  live.setAttribute("aria-live", "polite");
  live.setAttribute("aria-atomic", "true");
  root.append(heading, body, controls, live);
  document.body.append(root);
  const canvas = game.canvas;
  canvas.setAttribute("aria-hidden", "true");

  type Entry = { node: HTMLElement; kind: WidgetSemantics["kind"] };
  const nodes = new Map<string, Entry>();
  const groups = new Map<string, HTMLElement>();
  const composing = new WeakSet<Element>();
  let key = "";
  let announced = 0;
  let lastAnnouncement = -Infinity;
  let previousSurface: Surface | null | undefined;
  let previousFocus = "";
  let engaged = false;
  let pending = false;
  let restoreFocus = false;
  let movingFocus = false;
  let disposed = false;
  const send = (id: string, action: "activate" | "value" | "submit", value?: string | number) => {
    engaged = true;
    model.send({ id, action, value });
  };
  root.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      send("back", "activate");
    }
    const node = e.target as HTMLElement;
    if (node.getAttribute("role") !== "tab") return;
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) return;
    const tabs = Array.from(node.parentElement!.querySelectorAll<HTMLButtonElement>('[role="tab"]:enabled'));
    const index = tabs.indexOf(node as HTMLButtonElement);
    const next = e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 :
      (index + tabs.length + (e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 1)) % tabs.length;
    e.preventDefault();
    tabs[next]?.focus({ preventScroll: true });
    tabs[next]?.click();
  });
  root.addEventListener("keyup", (e) => e.stopPropagation());
  root.addEventListener("keypress", (e) => e.stopPropagation());

  function create(item: WidgetSemantics): HTMLElement {
    let node: HTMLElement;
    if (item.kind === "choice") {
      const select = document.createElement("select");
      select.addEventListener("change", () => send(item.id, "value", select.selectedIndex));
      node = select;
    } else if (item.kind === "field" || item.kind === "slider") {
      const input = document.createElement("input");
      input.name = item.id;
      input.type = item.kind === "slider" ? "range" : item.secret ? "password" : "text";
      input.autocomplete = item.secret ? (key === "online:new" ? "new-password" : "current-password") : "off";
      input.addEventListener("compositionstart", () => composing.add(input));
      input.addEventListener("compositionend", () => { composing.delete(input); send(item.id, "value", input.value); });
      input.addEventListener("input", () => { if (!composing.has(input)) send(item.id, "value", input.value); });
      input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); send(item.id, "submit"); } });
      node = input;
    } else if (item.kind === "text") node = document.createElement("p");
    else if (item.kind === "meter") {
      node = document.createElement("meter");
    } else {
      const button = document.createElement("button");
      button.type = "button";
      if (item.kind === "switch" || item.kind === "tab") button.setAttribute("role", item.kind);
      button.addEventListener("click", () => {
        if (button.isConnected) send(item.id, "activate");
      });
      node = button;
    }
    node.addEventListener("focus", () => {
      if (movingFocus) return;
      restoreFocus = false;
      engaged = true;
      model.send({ id: item.id, action: "focus" });
    });
    return node;
  }

  function sync() {
    pending = false;
    if (disposed) return;
    const state = model.read();
    const changed = key !== state.key || previousSurface !== state.surface;
    previousSurface = state.surface;
    const ownedFocus = root.contains(document.activeElement);
    const focusedId = [...nodes].find(([, entry]) => entry.node === document.activeElement)?.[0];
    // The row below the Trace changes when crossing Focus. The slider
    // still owns the next keystroke, including a deliberate step to Eyes.
    const focusMoved = previousFocus !== state.focus && focusedId !== "fader";
    previousFocus = state.focus;
    if (focusedId && !state.items.some((item) => item.id === focusedId && !item.disabled)) restoreFocus = true;
    if (changed) { controls.replaceChildren(); nodes.clear(); groups.clear(); key = state.key; }
    const modal = state.surface?.semanticModal === true;
    attribute(root, "role", modal ? "dialog" : undefined);
    attribute(root, "aria-modal", modal ? true : undefined);
    attribute(root, "aria-describedby", modal && state.body ? body.id : undefined);
    attribute(root, "aria-label", state.name);
    setText(heading, state.name);
    setText(body, state.body ?? "");
    if (body.hidden !== !state.body) body.hidden = !state.body;
    const event = state.announcement;
    if (changed || state.key !== "play" || state.status) setText(live, state.status);
    if (event && event.id !== announced) {
      announced = event.id;
      const now = performance.now();
      if (!changed && (event.selection || now - lastAnnouncement >= 3000)) {
        lastAnnouncement = now;
        live.replaceChildren(document.createTextNode(event.text));
      }
    }

    const { shape } = game;
    const layout = browserLayout(shape, state, game.tray);
    place(heading, layout.heading, shape);
    if (layout.body) place(body, layout.body, shape);
    place(live, layout.live, shape);
    const tabGroups = new Set(state.items.filter((item) => item.kind === "tab").map((item) => item.group ?? "Tabs"));
    for (const [id, entry] of nodes) if (!layout.items.has(id)) { entry.node.remove(); nodes.delete(id); }
    for (const [id, group] of groups) if (!tabGroups.has(id)) { group.remove(); groups.delete(id); }
    let previous: HTMLElement | null = null;
    const tabTails = new Map<HTMLElement, HTMLElement>();
    for (const item of state.items) {
      let entry = nodes.get(item.id);
      if (entry?.kind !== item.kind) {
        entry?.node.remove();
        entry = { node: create(item), kind: item.kind };
        nodes.set(item.id, entry);
      }
      const { node } = entry;
      if (item.kind === "tab") {
        const id = item.group ?? "Tabs";
        let group = groups.get(id);
        if (!group) {
          group = document.createElement("div");
          group.setAttribute("role", "tablist");
          group.setAttribute("aria-label", id === "page" ? "Settings pages" : heading.textContent + " tabs");
          groups.set(id, group);
        }
        if (!tabTails.has(group)) {
          order(controls, group, previous);
          previous = group;
        }
        order(group, node, tabTails.get(group) ?? null);
        tabTails.set(group, node);
      } else {
        order(controls, node, previous);
        previous = node;
      }
      let description = item.description;
      if (item.kind === "action" && item.value !== undefined) {
        description = [item.value, description].filter(Boolean).join(". ");
      }
      if (item.position && item.size && item.size > 1) {
        description = [description, `${item.position} of ${item.size}`].filter(Boolean).join(". ");
      }
      attribute(node, "aria-description", description);
      attribute(node, "aria-expanded", item.expanded);
      if (item.kind !== "text") attribute(node, "aria-label", item.name);
      if (item.kind === "tab") {
        attribute(node, "aria-selected", !!item.selected);
        attribute(node, "tabindex", item.selected && !item.disabled ? "0" : "-1");
      } else if (item.kind === "switch") attribute(node, "aria-checked", !!item.checked);
      else if (item.kind === "action") attribute(node, "aria-pressed", item.selected);
      if (item.kind === "text") setText(node, [item.name, item.value, description].filter((part) => part !== undefined && part !== "").join(". "));
      if (node instanceof HTMLButtonElement) setText(node, item.name);
      if (node instanceof HTMLSelectElement) {
        const options = item.options ?? [];
        // Keep native inline choices and their keyboard navigation.
        attribute(node, "size", String(Math.max(2, options.length)));
        if (node.options.length !== options.length || options.some((label, i) => node.options[i].text !== label)) node.replaceChildren(...options.map((label) => new Option(label)));
        if (node.selectedIndex !== Number(item.value)) node.selectedIndex = Number(item.value);
      }
      if (node instanceof HTMLInputElement) {
        if (node.type === "range") {
          attribute(node, "min", String(item.min));
          attribute(node, "max", String(item.max));
          attribute(node, "step", String(item.step));
          attribute(node, "aria-valuetext", item.valueText);
        }
        if (!composing.has(node) && node.value !== String(item.value ?? "")) node.value = String(item.value ?? "");
      }
      if (node instanceof HTMLMeterElement) {
        attribute(node, "min", String(item.min ?? 0));
        attribute(node, "max", String(item.max ?? 100));
        attribute(node, "value", String(item.value));
        attribute(node, "aria-valuetext", item.valueText);
      }
      if (node instanceof HTMLButtonElement || node instanceof HTMLInputElement || node instanceof HTMLSelectElement) {
        if (node.disabled !== !!item.disabled) node.disabled = !!item.disabled;
      }
      place(node, layout.items.get(item.id)!, shape);
    }
    const elsewhere = !ownedFocus && !!document.activeElement && document.activeElement !== document.body;
    if (engaged && !elsewhere && (changed || restoreFocus || (ownedFocus && (focusMoved || !root.contains(document.activeElement))))) {
      const preferred = nodes.get(state.focus)?.node;
      const available = preferred?.matches("button:enabled,input:enabled,select:enabled");
      const target = available ? preferred : controls.querySelector<HTMLElement>("button:enabled:not([tabindex='-1']),input:enabled,select:enabled");
      movingFocus = true;
      target?.focus({ preventScroll: true });
      movingFocus = false;
      // Joining temporarily disables the door's field. Return when the server answers.
      restoreFocus = !available;
    }
  }
  game.accessibilityChanged = () => {
    if (!pending) { pending = true; queueMicrotask(sync); }
  };
  sync();
  return () => {
    if (game.accessTarget) game.useAccessible("stop");
    disposed = true;
    game.accessibilityChanged = null;
    canvas.removeAttribute("aria-hidden");
    root.remove();
  };
}

function place(node: HTMLElement, box: Box, { design }: Frame) {
  // A fixed percentage of the viewport follows the canvas even on a resize
  // that keeps the same aspect ratio and therefore the same design layout.
  const { x, y, w, h } = box;
  // Some readers use the text run's bounds. Wrap long notices inside the
  // page and keep all options of an inline list inside the painted key.
  const size = node instanceof HTMLInputElement ? 16 :
    node instanceof HTMLSelectElement ? Math.max(1, Math.floor(h / (2 * node.size))) :
    Math.min(12, Math.sqrt(w * h / (node.textContent?.length || 1)));
  attribute(node, "style", "position:absolute;box-sizing:border-box;margin:0;padding:0;border:0;min-width:0;min-height:0;" +
    `left:${100 * x / design.width}%;top:${100 * y / design.height}%;width:${100 * w / design.width}%;height:${100 * h / design.height}%;` +
    `font:${size}px/1 monospace;text-align:center;align-content:center;word-break:break-all;overflow:clip;`);
}

function setText(node: HTMLElement, text: string) {
  if (node.textContent !== text) node.textContent = text;
}

function attribute(node: HTMLElement, name: string, value?: string | boolean) {
  if (value === undefined) {
    if (node.hasAttribute(name)) node.removeAttribute(name);
  } else if (node.getAttribute(name) !== String(value)) node.setAttribute(name, String(value));
}

function order(parent: HTMLElement, node: HTMLElement, previous: HTMLElement | null) {
  if (node.parentElement !== parent || node.previousElementSibling !== previous) {
    parent.insertBefore(node, previous ? previous.nextSibling : parent.firstChild);
  }
}
