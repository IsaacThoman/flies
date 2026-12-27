// Drive the public game by name and keyboard. Canvas state tells us when
// the game has acted, including what the fly actually felt.
// --site <built directory> --evidence <directory> checks a release as shipped.
// A local run also builds the private harness to exercise the retained rooms UI.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { chromium, webkit } from "playwright";
import type { Browser, Locator, Page } from "playwright";
import axe from "axe-core";
import { AT_ROOT_PROPERTY } from "@fly/contracts";
import { build } from "vite";
import { MAX_FLIES, PROTOCOL, tableCode } from "@fly/net";
import { startServer } from "../../server/src/server.ts";
import { serveSite } from "../../../scripts/serve.ts";
import { chromiumPath, contextFor, gpuFlags, holdSteady, waitFor, waitForGameTime, waitWithin } from "../../../scripts/play.ts";
import { frameFor } from "../src/display.ts";
import type { Game } from "../src/game.ts";
import { TRAY_TOOLS } from "../src/tools/hands.ts";
import type { Rect } from "../src/ui/layout.ts";
import { cardLayout } from "../src/why/layout.ts";
import { useEdition } from "./shell.ts";

const { values: { site, evidence, browser: engine } } = parseArgs({ options: {
  site: { type: "string" }, evidence: { type: "string" }, browser: { type: "string" },
} });
const nextTab = engine === "webkit" ? "Alt+Tab" : "Tab";
const transcript: string[] = [];
if (evidence) fs.mkdirSync(evidence, { recursive: true });
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "flies-access-"));

function controls(page: Page) {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const heading = (name: string) => page.getByRole("heading", { name, exact: true }).waitFor();
  const focused = (target: Locator) => target.evaluate((node) => node === document.activeElement);
  async function tab(target: Locator) {
    await target.waitFor();
    for (let n = 0; n < 40; n++) {
      if (await focused(target)) return target;
      await page.keyboard.press(nextTab);
    }
    throw new Error(`Tab never reached ${target}`);
  }
  async function activate(name: string) {
    await tab(button(name));
    await page.keyboard.press("Enter");
  }
  async function dump(name: string) {
    const tree = await page.locator("body").ariaSnapshot();
    transcript.push(`\n${name}\n${tree}`);
    if (evidence) {
      fs.writeFileSync(path.join(evidence, `${name}.tree.txt`), tree);
      await page.locator("#game").screenshot({ path: path.join(evidence, `${name}.png`) });
    }
  }
  async function audit(name: string) {
    await dump(name);
    if (!await page.evaluate(() => "axe" in window)) await page.addScriptTag({ content: axe.source });
    const result = await page.evaluate(async () => (globalThis as unknown as { axe: typeof axe }).axe.run(document,
      { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] } }));
    if (evidence) fs.writeFileSync(path.join(evidence, `${name}.axe.json`), JSON.stringify(result.violations, null, 2));
    assert.deepEqual(result.violations.map((v) => v.id), [], name);
  }
  return { button, heading, focused, tab, activate, dump, audit };
}

// The native shell sends this event if VoiceOver changes mid-session.
function voiceOver(page: Page, enabled: boolean) {
  return page.evaluate((enabled) => {
    Object.assign(globalThis, { __flyVoiceOver: enabled });
    window.dispatchEvent(new Event("flyvoiceoverchange"));
  }, enabled);
}

// VoiceOver explores the mirror by position. An ordinary tap at the same point belongs to the canvas.
async function aligned(page: Page, drawn: Record<string, Rect>) {
  const targets = await page.locator("section :is(button, input, select)").evaluateAll(nodes => {
    const { canvas, shape: { unit } } = (globalThis as unknown as { __fly: Game }).__fly;
    return nodes.map(node => {
      const { x, y, width, height, right, bottom } = node.getBoundingClientRect();
      return {
        name: node.getAttribute("aria-label"), box: [x, y, width, height].map(n => n / unit),
        inside: x >= 0 && y >= 0 && right <= innerWidth && bottom <= innerHeight && width > 1 && height > 1,
        through: document.elementFromPoint(x + width / 2, y + height / 2) === canvas,
      };
    });
  });
  for (const [name, { x, y, w, h }] of Object.entries(drawn)) {
    const actual = targets.find(t => t.name === name)?.box;
    const expected = [x, y, w, h];
    assert.ok(actual?.every((n, i) => Math.abs(n - expected[i]) <= 1), `${name} at ${actual}, drawn at ${expected}`);
  }
  for (const target of targets) {
    assert.ok(target.inside, `${target.name} has no usable on-screen target at ${target.box}`);
    assert.ok(target.through, `${target.name} intercepts canvas input`);
  }
}

async function resizePlay(page: Page) {
  for (const size of [{ width: 402, height: 874 }, page.viewportSize()!]) {
    await page.setViewportSize(size);
    const { width, height } = frameFor(size.width, size.height);
    await waitFor(page, `frame=${width}x${height}`);
    const drawn = await page.evaluate(names => {
      const { tray, fader } = (globalThis as unknown as { __fly: Game }).__fly;
      const { x, y, w, h } = fader.root;
      const keys = Object.fromEntries(names.map((name, i) => [name, tray.keyRect(i)]));
      return { ...keys, Depth: { x, y, w, h }, Rewind: tray.traceRect };
    }, TRAY_TOOLS.map(tool => tool.name));
    await aligned(page, drawn);
  }
}

async function tools(page: Page) {
  const { button, focused, tab, activate, dump, audit } = controls(page);
  const selected = async (name: string, state: string) => {
    await waitWithin(page, `screen=play,${state}`, 8);
    assert.deepEqual(await page.getByRole("button", { pressed: true }).allTextContents(), [name]);
  };
  await selected("Sugar", "slot=sugar,tool=feed,variant=sugar,food=0");
  await tab(button("Bitter"));
  assert.equal(await button("Sugar").getAttribute("aria-pressed"), "true");
  const stale = await button("Drop sugar").evaluate(async node => {
    const drop = node as HTMLButtonElement;
    const choose = (name: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!.click();
    choose("Ball");
    drop.click(); // Already queued before the mirror refreshes.
    await Promise.resolve();
    choose("Sugar");
    await Promise.resolve();
    drop.click(); // The new Drop sugar has its own button.
    const { hands } = (globalThis as unknown as { __fly: Game }).__fly;
    return { ball: hands.ball.active, dropped: hands.events.dropped };
  });
  assert.deepEqual(stale, { ball: false, dropped: null });
  assert.ok(await focused(button("Sugar")));
  await activate("Drop sugar");
  await waitWithin(page, "food=1", 8);
  await activate("Bitter");
  await selected("Bitter", "slot=bitter,tool=feed,variant=laced,food=1");
  await activate("Drop bitter");
  await waitWithin(page, "food=2", 8);
  await activate("Ball");
  await selected("Ball", "slot=ball,tool=swoop,variant=ball,ball=false");
  await activate("Send the ball");
  await waitWithin(page, "ball=true", 8);
  await waitWithin(page, "ball=false", 8);

  await activate("Feather");
  await selected("Feather", "slot=feather,tool=feather,variant=feather,stroking=false");
  for (const [part, contact] of [["face", "FrontLeft 1.00.*FrontRight 1.00"], ["back", "(?:Notum|Abdomen) 1.00"]]) {
    const start = `Stroke its ${part}`;
    await activate(start);
    await waitWithin(page, `stroking=true,touch>0.9,touched~${contact}`, 8);
    await page.getByText(new RegExp(`^Trace\\. Feather on its ${part}`)).waitFor();
    assert.equal(await button(start).count(), 0);
    assert.ok(await focused(button("Stop stroking")), "a second press can release the Feather");
    await dump(`feather-${part}`);
    await activate("Stop stroking");
    await waitWithin(page, "stroking=false,pointer=following", 8);
    assert.ok(await focused(button("Feather")));
    // Two touches separated by less than 150 ms are one bar in the Trace.
    await waitForGameTime(page, 0.25);
  }
  await activate("Air");
  await selected("Air", "slot=air,tool=blow,variant=gentle,puffSpeed=0");
  await activate("Blow air");
  await waitWithin(page, "puffSpeed>450,wind>0.05", 8);
  assert.ok(await focused(button("Stop blowing")), "a second press can release Air");
  await page.getByText(/^Trace\. Air/).waitFor();
  await audit("air");
  await activate("Stop blowing");
  await waitWithin(page, "puffSpeed=0", 8);
  assert.ok(await focused(button("Air")));

  await activate("Blow air");
  await waitWithin(page, "puffSpeed>0", 8);
  await voiceOver(page, false);
  await waitWithin(page, "puffSpeed=0", 8);
  assert.equal(await button("Air").count(), 0);
  assert.equal(await page.locator("#game").getAttribute("aria-hidden"), null);
  await voiceOver(page, true);
  await button("Blow air").waitFor();
  assert.equal(await button("Air").getAttribute("aria-pressed"), "true");
  transcript.push("Turning VoiceOver off released Air. The selected tool returned when VoiceOver resumed.");
}

async function rewind(page: Page) {
  const { button, heading, tab, activate, audit } = controls(page);
  await activate("Rewind");
  await heading("Rewind");
  await waitWithin(page, "rewind=true,why~.+", 8);
  await page.getByText(/^Recorded nervous system\..*The world is still live\./).waitFor();
  assert.equal(await button("Shelf").count(), 0);
  await activate("Pause replay");
  const state = await waitWithin(page, "whyPlaying=false", 8);
  const count = Number(state.whyCount);
  const event = page.getByRole("slider", { name: "Event", exact: true });
  if (count > 1) {
    await tab(event);
    await page.keyboard.press("Home");
    await waitWithin(page, "whyIndex=0", 8);
    assert.equal(await event.inputValue(), "1");
    assert.ok((await event.getAttribute("aria-valuetext"))?.startsWith(`1 of ${count}. `));
    await page.keyboard.press("End");
    await waitWithin(page, `whyIndex=${count - 1}`, 8);
    assert.equal(await event.inputValue(), String(count));
    assert.ok((await event.getAttribute("aria-valuetext"))?.startsWith(`${count} of ${count}. `));
  } else assert.equal(await event.count(), 0);
  const timeline = await tab(page.getByRole("slider", { name: "Replay timeline" }));
  const { bounds, seek } = cardLayout(await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.shape));
  await aligned(page, { "Replay timeline": { ...seek, x: bounds.x + seek.x, y: bounds.y + seek.y } });
  await page.keyboard.press("End");
  const last = await timeline.inputValue();
  assert.equal(last, await timeline.getAttribute("max"));
  await page.keyboard.press("Home");
  assert.equal(await timeline.inputValue(), await timeline.getAttribute("min"));
  assert.notEqual(await timeline.inputValue(), last);
  await audit("rewind");
  await activate("Play at quarter speed");
  await waitWithin(page, "whyPlaying=true", 8);
  await activate("Back to now");
  await waitWithin(page, "rewind=false,slot=air", 8);
  await heading("Lab bench");
}

async function depth(page: Page) {
  const { heading, tab, activate, button, focused, audit } = controls(page);
  const slider = await tab(page.getByRole("slider", { name: "Depth" }));
  const scale: Record<string, string> = {
    "10 mm": "10 millimetres", "5 mm": "5 millimetres", "1 mm": "1 millimetre",
    "500 µm": "500 micrometres", "100 µm": "100 micrometres", "50 µm": "50 micrometres",
  };
  async function stop(value: number, name: string) {
    assert.equal(await slider.inputValue(), String(value));
    assert.equal(await slider.getAttribute("aria-valuetext"), name);
    const state = await waitWithin(page, `depth=${value}.00,screen=play`, 8);
    if (value === 5) {
      assert.equal(state.view, "eyes");
      assert.equal(state.scale, "");
      assert.equal(await page.getByText(/^Scale\./).count(), 0);
    } else {
      if (value === 4) assert.equal(state.view, "brain");
      assert.ok(scale[state.scale], state.scale);
      await page.getByText(`Scale. ${scale[state.scale]}`, { exact: true }).waitFor();
    }
  }
  await stop(2, "Fly");
  await page.keyboard.press("ArrowLeft");
  await stop(1, "Place");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await stop(3, "Inside");
  await page.getByText(/^Nervous system\. Brain and nerve cord\. Brightness/).waitFor();
  await audit("inside");
  await page.keyboard.press("ArrowRight");
  await stop(4, "Focus");
  assert.ok(await focused(slider), "the row change leaves the slider under the keyboard");
  await page.getByText(/^Nervous system\. Brain and nerve cord\. Brightness/).waitFor();
  assert.equal(await page.getByText(/^Fly’s eyes\./).count(), 0);
  assert.equal(await button("Sugar").count(), 0);
  await aligned(page, await page.evaluate(() => {
    const { inspectionStrip: strip } = (globalThis as unknown as { __fly: Game }).__fly;
    return { "Pause fly": strip.playback, "Quarter speed": strip.speed, Rewind: strip.trace };
  }));
  await activate("Pause fly");
  await waitWithin(page, "focusPaused=true", 4);
  assert.ok(await focused(button("Resume fly")));
  await activate("Quarter speed");
  await waitWithin(page, "focusSpeed=0.25,focusPaused=true", 4);
  assert.equal(await button("Quarter speed").getAttribute("aria-pressed"), "true");
  await activate("Next structure");
  await page.getByText(/^Medulla, left\. Average .* hertz/).waitFor();
  assert.equal(await page.getByRole("status").textContent(), "Medulla, left");
  await activate("Previous structure");
  await page.getByText(/^Lamina, left\. Average .* hertz/).waitFor();
  assert.equal(await page.getByRole("status").textContent(), "Lamina, left");
  await audit("focus");
  await activate("Resume fly");
  await waitWithin(page, "focusPaused=false,focusSpeed=0.25", 4);
  await activate("Overview");
  await page.getByText("Choose a structure", { exact: true }).waitFor();
  await tab(slider);
  await page.keyboard.press("ArrowRight");
  await stop(5, "Eyes");
  assert.equal(await button("Quarter speed").count(), 0);
  assert.equal(await button("Pause fly").count(), 0);
  await page.getByText(/^Fly’s eyes\. Light sampled by .* facets/).waitFor();
  await audit("eyes");
  await page.keyboard.press("Escape");
  await stop(2, "Fly");
  await page.keyboard.press("Escape");
  await heading("Shelf");
}

async function shelf(page: Page, hasPolicy: boolean) {
  const { button, heading, focused, tab, activate, audit } = controls(page);
  const state = await waitWithin(page, "screen=shelf,atRoot=true", 8);
  assert.ok(await focused(button("Lab bench")));
  assert.equal(await button("Lab bench").getAttribute("aria-pressed"), "true");
  assert.equal(await page.getByRole("button", { name: /Visit|Garden table|Windowsill|Café table|Kitchen counter|Greenhouse/ }).count(), 0);
  for (const [name, level] of [["Hunger", Number(state.hunger)], ["Sleep pressure", Number(/pressure ([\d.]+)/.exec(state.rhythm)?.[1])]] as const) {
    const meter = page.getByRole("meter", { name });
    const value = Number(await meter.getAttribute("value"));
    assert.ok(Math.abs(value - level * 100) <= 1, `${name} tracks the fly`);
    assert.equal(await meter.getAttribute("aria-valuetext"), `${value} percent, modelled`);
  }
  await audit("shelf");
  const about = await page.evaluate(() => {
    const { screens } = (globalThis as unknown as { __fly: Game }).__fly;
    const { wx, wy, w, h, wa, wd } = screens.shelf.surface.widgets.get("about")!.root;
    return { x: wx, y: wy, w: w * wa, h: h * wd };
  });
  await aligned(page, { About: about });
  if (evidence) {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const version = await page.evaluate(() => {
      document.documentElement.style.fontSize = "20px";
      return (globalThis as unknown as { __fly: Game }).__fly.display.version;
    });
    await page.waitForFunction((before) => (globalThis as unknown as { __fly: Game }).__fly.display.version > before, version);
    await audit("shelf-larger");
    await page.evaluate(() => document.documentElement.style.removeProperty("font-size"));
    await page.emulateMedia({ reducedMotion: "no-preference" });
  }
  const light = await tab(page.getByRole("slider", { name: "Light" }));
  await page.keyboard.press("End");
  await waitWithin(page, "hours=23.00,sunFrom=chosen", 8);
  assert.equal(await light.getAttribute("aria-valuetext"), "23:00");
  await page.keyboard.press("Home");
  await waitWithin(page, "sunFrom=clock", 8);
  assert.equal(await light.getAttribute("aria-valuetext"), "Now");
  await tab(page.getByRole("listbox", { name: "Pace" }));
  await page.keyboard.press("ArrowDown");
  await waitWithin(page, "rhythm~pace natural", 8);
  const delay = await tab(page.getByRole("listbox", { name: "Idle camera" }));
  await page.keyboard.press("ArrowUp");
  assert.equal(await delay.inputValue(), "5 min");

  await activate("About");
  await heading("About the fly");
  await page.getByText(/One fly, 166,700 neurons/).waitFor();
  await audit("about");
  // Published builds share the footer between Notices and Privacy.
  const notices = hasPolicy ? "Notices" : "Acknowledgements";
  assert.equal(await button("Privacy").count(), hasPolicy ? 1 : 0);
  await activate(notices);
  await heading("Acknowledgements");
  await activate("Next acknowledgement");
  await waitWithin(page, "acknowledgement=1", 8);
  await activate("Previous acknowledgement");
  await waitWithin(page, "acknowledgement=0", 8);
  await audit("acknowledgements");
  await page.keyboard.press("Escape");
  await heading("About the fly");
  assert.ok(await focused(button(notices)));
  if (hasPolicy) {
    await activate("Privacy");
    await heading("Privacy policy");
    await page.getByText(/operates Flies/).waitFor();
    assert.ok(await focused(button("Back")));
    await audit("privacy");
    await page.keyboard.press("Escape");
    await heading("About the fly");
    assert.ok(await focused(button("Privacy")));
  }
  await activate("Back");
  await heading("Shelf");
  assert.ok(await focused(button("About")));

  if (await page.evaluate(() => typeof CompressionStream !== "undefined")) {
    await activate("Transfer fly");
    await heading("Transfer fly");
    await button("Export fly").waitFor();
    await button("Import file").waitFor();
    await audit("transfer");
    await activate("Back");
    await heading("Shelf");
    assert.ok(await focused(button("Transfer fly")));
  } else assert.equal(await button("Transfer fly").count(), 0);

  await activate("Lab bench");
  await heading("Lab bench");
  await tab(page.getByRole("slider", { name: "Depth" }));
  await page.keyboard.press("Home");
  await heading("Shelf");
  await activate("Return to fly");
  await heading("Lab bench");
  await activate("Shelf");
  await heading("Shelf");
  await tab(delay);
  await page.keyboard.press("Home");
  assert.equal(await delay.inputValue(), "15 s");
  await activate("Return to fly");
  await waitFor(page, "screen=play,wallpaper=true");
  await heading("Watch");
  await audit("watch");
  await activate("Return to fly");
  await waitWithin(page, "screen=play,wallpaper=false,controls=true", 8);
  await heading("Lab bench");
}

async function quietPage(page: Page) {
  // On a static page the moving fly must not churn assistive controls.
  const mutations = await page.evaluateHandle(() => {
    let count = 0;
    const observer = new MutationObserver((entries) => { count += entries.length; });
    observer.observe(document.querySelector("section")!, { subtree: true, childList: true, attributes: true, characterData: true });
    return () => { observer.disconnect(); return count; };
  });
  await waitForGameTime(page, 2);
  assert.equal(await mutations.evaluate((finish) => finish()), 0);
  await mutations.dispose();
  transcript.push("No semantic DOM mutations over two seconds of game time on About.");
  if (!evidence) return;
  await page.evaluate(async () => {
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = () => 0;
    await new Promise<void>((resolve) => raf(() => raf(() => resolve())));
  });
  const mirrored = await page.screenshot({ path: path.join(evidence, "mirror.png") });
  await page.locator("section").evaluate((node) => node.remove());
  const canvasOnly = await page.screenshot({ path: path.join(evidence, "canvas.png") });
  assert.ok(mirrored.equals(canvasOnly), "hidden semantic tree changes no screen pixels");
  transcript.push("The paused page had identical pixels with and without the semantic tree.");
}

async function publicGame(page: Page, url: string, hasPolicy: boolean) {
  const { button, heading, activate, audit } = controls(page);
  await page.goto(`${url}?accessibility=0`);
  await waitFor(page, "screen=play,edition=web", 120_000);
  await voiceOver(page, true);
  const assertDisabled = async () => {
    assert.equal(await button("Sugar").count(), 0);
    assert.equal(await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.accessibilityChanged), null);
  };
  await assertDisabled();
  // Check again after startup. Navigating during a cache write can report
  // a stopped WebKit context even when the page handled the rejection.
  await waitFor(page, "screen=play,edition=web,brain=running", 120_000);
  await assertDisabled();
  transcript.push("The accessibility=0 override disables semantic controls and the host subscription.");
  await page.goto(url);
  await waitFor(page, "screen=play,edition=web,place=lab,brain=running,table=", 120_000);
  await heading("Lab bench");
  assert.equal(await button("Visit").count(), 0);
  await audit("playing");
  await tools(page);
  await resizePlay(page);
  await rewind(page);
  await depth(page);
  await shelf(page, hasPolicy);
  await activate("Shelf");
  await activate("About");
  await heading("About the fly");
  await quietPage(page);
}

async function postcards(page: Page, url: string) {
  const { heading, button, tab, activate, audit } = controls(page);
  await useEdition(page, "full");
  await page.goto(`${url}?accessibility=1`);
  await waitFor(page, "screen=play,edition=full,place=lab", 120_000);
  await voiceOver(page, false);
  await tab(page.getByRole("slider", { name: "Depth" }));
  await page.keyboard.press("ArrowRight");
  await waitWithin(page, "depth=3.00", 8);
  await page.getByText(/^Scale\./).waitFor();
  await activate("Shelf");
  await heading("Shelf");
  for (const place of ["Lab bench", "Garden table", "Windowsill", "Café table"]) {
    await tab(button(place));
    assert.equal(await button(place).getAttribute("aria-pressed"), String(place === "Lab bench"));
  }
  assert.equal(await button("Visit").count(), 0);
  await audit("postcards");
  // The native remote asks who owns Back synchronously, before the next game frame.
  const rootAfter = (name: string) => button(name).evaluate((node, flag) => {
    (node as HTMLButtonElement).click();
    return (globalThis as Record<string, unknown>)[flag];
  }, AT_ROOT_PROPERTY);
  const about = await rootAfter("About");
  await heading("About the fly");
  const shelf = await rootAfter("Back");
  await heading("Shelf");

  await tab(button("Garden table"));
  const travel = await button("Garden table").evaluate(async node => {
    (node as HTMLButtonElement).click();
    await Promise.resolve(); // Read the newly published screen before the veil lifts.
    return {
      status: document.querySelector('[role="status"]')?.textContent,
      actions: Array.from(document.querySelectorAll("section button"), b => b.textContent),
    };
  });
  // As soon as the controls return, a deliberate action can interrupt the wide shot.
  const arrival = await button("Drop sugar").evaluate(node => {
    const game = (globalThis as unknown as { __fly: Game }).__fly;
    // The wide arrival shot has no ruler. Don't offer the previous place's scale.
    const staleScale = !game.panel.root.visible && Array.from(document.querySelectorAll("section p"))
      .some(p => p.textContent?.startsWith("Scale."));
    (node as HTMLButtonElement).click();
    return { staleScale, dropped: game.hands.events.dropped };
  });
  assert.deepEqual({ about, shelf, travel, arrival }, {
    about: false, shelf: true, travel: { status: "Moving to Garden table", actions: [] },
    arrival: { staleScale: false, dropped: "sugar" },
  });
  await waitFor(page, "screen=play,place=picnic,moving=,food=1", 240_000);
  await heading("Garden table");
}

async function privateRooms(page: Page, url: string) {
  const { button, focused, tab, activate, dump, audit } = controls(page);
  const rooms = await startServer({ port: 0, dataDir: path.join(scratch, "rooms"), log() {} });
  const address = `ws://127.0.0.1:${rooms.port}/rooms`;
  const code = tableCode((bytes) => crypto.getRandomValues(bytes));
  const peers: WebSocket[] = [];
  async function join(start = false) {
    const peer = new WebSocket(address);
    peers.push(peer);
    await new Promise<void>((resolve, reject) => {
      peer.onopen = () => peer.send(JSON.stringify({
        type: "hello", v: PROTOCOL, table: code, key: crypto.randomUUID(), password: "apples",
        start: start ? { name: "Garden", place: "picnic", listed: true, light: "noon", weather: "clear", zone: "UTC", offset: 0 } : undefined,
      }));
      peer.onmessage = (event) => {
        if (typeof event.data !== "string") return;
        const message = JSON.parse(event.data);
        if (message.type === "welcome") resolve();
        if (message.type === "refused") reject(new Error(message.reason));
      };
      peer.onerror = () => reject(new Error("Room fixture failed"));
      peer.onclose = () => reject(new Error("Room fixture disconnected"));
    });
    return peer;
  }
  try {
    await useEdition(page, "rooms");
    await page.goto(`${url}?accessibility=1&rooms=${encodeURIComponent(address)}`);
    await waitFor(page, "screen=play,edition=rooms,table=", 120_000);
    await join(true);
    // No public navigation leads here. Only this private build allows entry.
    await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.open("online"));
    await waitFor(page, "screen=online,onlineView=rooms");
    const room = (count: number) => `Garden, Garden table, ${count} of ${MAX_FLIES} flies, Password required`;
    const garden = await tab(button(room(1)));
    const focusedRoom = await garden.elementHandle();
    await waitFor(page, "ring=true");
    assert.equal(await page.getByRole("status").textContent(), "", "the populated directory clears its loading message");
    await audit("rooms");
    const peer = await join();
    await button(room(2)).waitFor();
    assert.ok(await focusedRoom!.evaluate((node) => node === document.activeElement));
    await dump("rooms-occupied");
    peer.send(JSON.stringify({ type: "bye" }));
    peer.close();
    await garden.waitFor();
    assert.ok(await focusedRoom!.evaluate((node) => node === document.activeElement));
    transcript.push("The focused room kept the same node as occupancy changed from one fly to two and back.");
    await activate("Make a table");
    const name = await tab(page.getByRole("textbox", { name: "Name", exact: true }));
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type("𐐀".repeat(25));
    assert.equal(await name.inputValue(), "𐐀".repeat(24));
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type("Orchard");
    await dump("create");
    await activate("Create");
    await waitFor(page, "online=joined");
    await audit("joined");
    await activate("Go home");
    await waitFor(page, "onlineView=rooms,table=");
    await activate(room(1));
    // A password field has no implicit textbox role.
    const password = page.getByLabel("Password", { exact: true });
    assert.ok(await focused(password), "the locked room opens on Password");
    await page.keyboard.type("wrong");
    await page.keyboard.press("Enter");
    await page.getByRole("status").filter({ hasText: "That password didn’t match." }).waitFor();
    assert.ok(await focused(button("OK")), "the error dialog takes focus");
    await dump("wrong-password");
    await activate("OK");
    await waitFor(page, "onlineView=door,note=");
    assert.ok(await focused(password), "dismissing the error returns focus to Password");
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type("apples");
    await page.keyboard.press("Enter");
    await waitFor(page, "online=joined");
    await dump("joined-locked");
    await activate("Go home");
    await waitFor(page, "onlineView=rooms,table=");
    await garden.waitFor();
    await audit("left");
  } finally {
    for (const peer of peers) peer.close();
    await rooms.stop();
  }
}

async function check(browser: Browser, mode: "production" | "instrument-test", ...tasks: (typeof publicGame)[]) {
  const dir = site ?? path.join(scratch, mode);
  if (!site) await build({ mode, logLevel: "warn", build: { outDir: dir, emptyOutDir: true } });
  const served = await serveSite({ dir });
  try {
    for (const run of tasks) {
      const errors: string[] = [];
      const page = await browser.newPage(contextFor({ url: served.url }));
      page.setDefaultTimeout(20_000);
      page.on("pageerror", (error) => errors.push(error.message));
      try {
        await holdSteady(page.context());
        await run(page, served.url, fs.existsSync(path.join(dir, "privacy/index.html")));
        assert.deepEqual(errors, []);
      } catch (error) {
        console.error(await page.locator("body").ariaSnapshot(), errors);
        throw error;
      } finally {
        await page.close();
      }
    }
  } finally {
    await served.close();
  }
}

let browser: Browser | undefined;
try {
  browser = engine === "webkit" ? await webkit.launch({ executablePath: process.env.WEBKIT_PATH })
    : await chromium.launch({ executablePath: chromiumPath(), args: gpuFlags() });
  await check(browser, "production", publicGame);
  if (!site) await check(browser, "instrument-test", postcards, privateRooms);
  transcript.push("Tasks complete. Axe reported no WCAG A/AA violations on the audited views.");
  console.log(transcript.join("\n"));
} finally {
  if (evidence) fs.writeFileSync(path.join(evidence, "transcript.txt"), transcript.join("\n"));
  await browser?.close();
  fs.rmSync(scratch, { recursive: true, force: true });
}
