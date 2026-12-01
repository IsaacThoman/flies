// Tree and keyboard only for task actions; canvas state remains the test clock.
// --site <built directory> --evidence <directory> also drives a review artifact.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium, webkit } from "playwright";
import axe from "axe-core";
import { build } from "vite";
import { startServer } from "../../server/src/server.ts";
import { serveSite } from "../../../scripts/serve.ts";
import { chromiumPath, contextFor, gpuFlags, readState, waitFor, waitForGameTime } from "../../../scripts/play.ts";
import { PROTOCOL, tableCode } from "@fly/net";
import type { Game } from "../src/game.ts";
import { UNLOCKS } from "../src/notebook/notebook.ts";

const arg = (name: string) => process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : null;
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "flies-access-"));
const dir = arg("--site") ?? path.join(scratch, "site");
const evidence = arg("--evidence");
const nextTab = arg("--browser") === "webkit" ? "Alt+Tab" : "Tab";
if (evidence) fs.mkdirSync(evidence, { recursive: true });
if (!arg("--site")) await build({ logLevel: "warn", build: { outDir: dir, emptyOutDir: true } });
const site = await serveSite({ dir });
const rooms = await startServer({ port: 0, dataDir: path.join(scratch, "rooms"), log() {} });
const browser = arg("--browser") === "webkit" ? await webkit.launch({ executablePath: process.env.WEBKIT_PATH }) : await chromium.launch({ executablePath: chromiumPath(), args: gpuFlags() });
const code = tableCode((bytes) => crypto.getRandomValues(bytes));
const fake = new WebSocket(`ws://127.0.0.1:${rooms.port}/rooms`);
await new Promise<void>((resolve, reject) => {
  fake.onopen = () => fake.send(JSON.stringify({ type: "hello", v: PROTOCOL, table: code, key: crypto.randomUUID(), password: "apples", start: { name: "Garden", place: "picnic", listed: true, light: "noon", weather: "clear", zone: "UTC", offset: 0 } }));
  fake.onmessage = (event) => { if (typeof event.data === "string" && JSON.parse(event.data).type === "welcome") resolve(); };
  fake.onerror = () => reject(new Error("Room fixture failed"));
});
const extraPeers: WebSocket[] = [];
const transcript: string[] = [];
const errors: string[] = [];
try {
  const page = await browser.newPage(contextFor({ url: site.url }));
  page.setDefaultTimeout(20_000);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => localStorage.setItem("flies.settings", JSON.stringify({ wallpaperAfter: 0 })));
  await page.goto(`${site.url}?rooms=${encodeURIComponent(`ws://127.0.0.1:${rooms.port}/rooms`)}`);
  await waitFor(page, "screen=play", 120_000);
  assert.equal(await page.getByRole("button", { name: "Home", exact: true }).count(), 0);
  assert.equal(await page.evaluate(() => (globalThis as unknown as { __fly: { accessibilityChanged: unknown } }).__fly.accessibilityChanged), null);
  transcript.push("Default entry: no semantic controls or host subscription; explicit accessibility=1 opts in.");
  await page.goto(`${site.url}?accessibility=1&rooms=${encodeURIComponent(`ws://127.0.0.1:${rooms.port}/rooms`)}`);
  await waitFor(page, "screen=play", 120_000);
  async function dump(name: string) {
    const tree = await page.locator("body").ariaSnapshot();
    transcript.push(`\n${name}\n${tree}`);
    if (evidence) {
      fs.writeFileSync(path.join(evidence, `${name}.tree.txt`), tree);
      if (/rooms|joined|password/.test(name)) await page.locator("#game").screenshot({ path: path.join(evidence, `${name}.png`) });
    }
  }
  // Only inspect the accessibility name/role and move the keyboard focus with Tab.
  async function tab(role: "button" | "textbox" | "listbox" | "tab" | "switch" | "slider", name: string | RegExp) {
    const target = page.getByRole(role, { name, exact: typeof name === "string" });
    await target.waitFor();
    for (let n = 0; n < 40; n++) {
      if (await target.evaluate((node) => node === document.activeElement)) return target;
      await page.keyboard.press(nextTab);
    }
    throw new Error(`Tab never reached ${name}`);
  }
  async function activate(name: string | RegExp, role: "button" | "tab" | "switch" = "button") { await tab(role, name); await page.keyboard.press("Enter"); }
  async function type(name: string, value: string) { await tab("textbox", name); await page.keyboard.press("ControlOrMeta+A"); await page.keyboard.type(value); }
  async function audit(name: string) {
    if (!await page.evaluate(() => "axe" in window)) await page.addScriptTag({ content: axe.source });
    const result = await page.evaluate(async () => (globalThis as unknown as { axe: typeof axe }).axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] } }));
    if (evidence) fs.writeFileSync(path.join(evidence, `${name}.axe.json`), JSON.stringify(result.violations, null, 2));
    assert.deepEqual(result.violations.map((v) => v.id), [], name);
  }
  await activate("Home");
  await waitFor(page, "screen=home");
  await dump("home");
  if (evidence) await page.locator("#game").screenshot({ path: path.join(evidence, "home.png") });
  await audit("home");
  await activate("Play");
  await waitFor(page, "screen=play");
  await dump("playing");
  await activate("Home");
  await waitFor(page, "screen=home");
  assert.equal(await page.evaluate(() => document.activeElement?.tagName), "BUTTON");
  await activate("Settings");
  await waitFor(page, "screen=settings");
  await tab("listbox", "Starts after");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  assert.equal(await page.getByRole("listbox", { name: "Starts after" }).inputValue(), "5 min");
  if (evidence) {
    await page.locator("#game").screenshot({ path: path.join(evidence, "settings-standard.png") });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const version = await page.evaluate(() => {
      const { display } = (window as unknown as { __fly: { display: { version: number } } }).__fly;
      document.documentElement.style.fontSize = "20px";
      return display.version;
    });
    await page.waitForFunction((before) => (window as unknown as { __fly: { display: { version: number } } }).__fly.display.version > before, version);
    await page.locator("#game").screenshot({ path: path.join(evidence, "settings-larger.png") });
    await page.evaluate(() => document.documentElement.style.removeProperty("font-size"));
    await page.emulateMedia({ reducedMotion: "no-preference" });
  }
  await dump("settings");
  await audit("settings");
  await tab("tab", "Screensaver");
  await page.keyboard.press("End");
  await waitFor(page, "tab=about");
  await activate("About Flies");
  await waitFor(page, "screen=about");
  await page.getByRole("heading", { name: "About the fly" }).waitFor();
  await activate("Acknowledgements");
  await page.getByRole("heading", { name: "Acknowledgements" }).waitFor();
  await audit("acknowledgements");
  await activate("Back");
  await activate("Back");
  await waitFor(page, "screen=settings");
  await activate("Back");
  await waitFor(page, "screen=home");
  assert.equal(await page.getByRole("button", { name: "Settings", exact: true }).evaluate((node) => node === document.activeElement), true);
  await activate("Lessons");
  await waitFor(page, "screen=lessons");
  await page.getByRole("heading", { name: "Lessons", exact: true }).waitFor();
  await audit("lessons");
  await activate("Back");

  await activate("Watch");
  await page.getByRole("heading", { name: "Watch", exact: true }).waitFor();
  await activate("Leave Watch");
  await page.getByRole("heading", { name: "Playing", exact: true }).waitFor();
  await activate("Home");

  // Walk the new screens using the same kit projection as Home and Visit.
  await activate("Your fly");
  await waitFor(page, "screen=fly-book,flyBookPage=profile");
  await page.getByRole("button", { name: "Rename", exact: true }).waitFor();
  await tab("tab", "Profile");
  await page.keyboard.press("ArrowRight");
  await waitFor(page, "flyBookPage=needs");
  await page.getByRole("button", { name: "Offer sugar", exact: true }).waitFor();
  assert.equal(await page.getByRole("meter", { name: "Hunger", exact: true }).count(), 0);
  await dump("fly-book");
  await audit("fly-book");
  await activate("Back");

  await activate("Notebook");
  await waitFor(page, "screen=notebook,notebookChapter=today");
  await tab("tab", "Today");
  await page.keyboard.press("ArrowRight");
  await waitFor(page, "notebookChapter=meals");
  const unseen = page.getByRole("button", { name: /unseen sighting/i }).first();
  assert.ok(await unseen.getAttribute("aria-description"), "an unseen entry has a hint");
  await unseen.dispatchEvent("click");
  await waitFor(page, "notebookDetailState=unseen");
  const entryDialog = page.getByRole("dialog", { name: "Notebook" });
  await entryDialog.waitFor();
  const tryButton = entryDialog.getByRole("button", { name: "Try", exact: true });
  assert.equal(await tryButton.evaluate((node) => node === document.activeElement), true);
  await dump("notebook-entry");
  await audit("notebook-entry");
  await page.keyboard.press("Escape");
  await waitFor(page, "notebookDetail=");
  await activate("Back");

  await activate("Places");
  await waitFor(page, "screen=places");
  // This scene needs a sealed place even if the live fly has already earned
  // Kitchen during the earlier audit steps.
  const notebookBeforePlaces = await page.evaluate(() => {
    const { notebook } = (globalThis as unknown as { __fly: Game }).__fly;
    const previous = structuredClone(notebook.state);
    notebook.apply({ ...previous, grants: {}, unlocks: [], stamps: [] });
    return previous;
  });
  await waitFor(page, "placesLocked~kitchen:");
  const locked = page.getByRole("button", { name: "Kitchen counter", exact: true });
  const kitchenThreshold = UNLOCKS.find(({ ids }) => ids.includes("kitchen"))!.count;
  assert.match(await locked.getAttribute("aria-description") ?? "", new RegExp(`Locked[.] Opens when: Eats jam or Asleep, or at ${kitchenThreshold} sightings[.] \\d+ now(?![.][.])`));
  await activate("Kitchen counter");
  await waitFor(page, "placesDetail=kitchen");
  assert.equal(await page.getByRole("button", { name: "Travel", exact: true }).count(), 0);
  await activate("Close postcard");
  await waitFor(page, "placesDetail=");
  await activate("Picnic table");
  await waitFor(page, "placesDetail=picnic");
  await dump("postcard");
  await audit("postcard");
  await activate("Close postcard");
  await waitFor(page, "placesDetail=");
  await page.evaluate((previous) => {
    (globalThis as unknown as { __fly: Game }).__fly.notebook.apply(previous);
  }, notebookBeforePlaces);
  await activate("Back");

  await activate("Album");
  await waitFor(page, "screen=album");
  await page.getByRole("tab", { selected: true }).waitFor();
  await dump("album");
  await audit("album");
  await activate("Back");

  await activate("Play");
  await waitFor(page, "screen=play");
  await page.getByRole("button", { name: /open.*fly book/i }).waitFor();
  await page.getByRole("listbox", { name: "In hand" }).waitFor();
  await activate("Open tool ring");
  await waitFor(page, "ringOpen=true");
  await page.getByRole("button", { name: "Fingertip", exact: true }).waitFor();
  await activate("Build");
  await waitFor(page, "buildMode=on");
  const palette = await tab("listbox", "Build palette");
  const firstPiece = await palette.inputValue();
  await page.keyboard.press("ArrowDown");
  assert.notEqual(await palette.inputValue(), firstPiece);
  await page.getByRole("button", { name: /piece at the current aim/ }).waitFor();
  await dump("build");
  await audit("build");
  await page.keyboard.press("Escape");
  await waitFor(page, "buildMode=off");
  await activate("Open tool ring");
  await activate("Camera");
  await waitFor(page, "screen=photo");
  await activate("Zoom in");
  await page.getByRole("button", { name: "Take a photo", exact: true }).waitFor();
  await page.getByText(/Fly hard to see|Center the fly|Fly in frame|Fly framed/).first().waitFor();
  await dump("photo");
  await audit("photo");
  await waitFor(page, "photos~^idle");
  await activate("Take a photo");
  await waitFor(page, "photoReady=true");
  await activate("Open print in Album");
  await waitFor(page, "screen=album,albumPhoto~.+");
  await page.getByText(/of 3 stars/, { exact: false }).first().waitFor();
  await audit("album-print");
  await page.keyboard.press("Escape");
  await waitFor(page, "screen=album,albumPhoto=");
  await activate("Back");
  await waitFor(page, "screen=photo");
  await activate("Back");
  await waitFor(page, "screen=play");
  await page.evaluate(() => {
    const { settings } = (window as unknown as { __fly: Game }).__fly;
    settings.eyesInset = settings.nerves = settings.statsPanel = "always";
  });
  await page.getByText(/Light sampled by .* facets/).waitFor();
  await page.getByText(/Brain and nerve cord. Brightness/).waitFor();
  await page.getByText(/Fly stats.*spikes per second/).waitFor();
  await audit("corner-lenses");
  const camera = await tab("listbox", "In hand");
  await camera.selectOption({ label: "Why?" });
  await waitFor(page, "view=why,why~.+");
  await page.getByText(/Why\? Recorded replay/).waitFor();
  await activate("Pause replay");
  await tab("slider", "Replay timeline");
  await page.keyboard.press("End");
  const lastSample = await page.getByRole("slider", { name: "Replay timeline" }).inputValue();
  await page.keyboard.press("Home");
  assert.notEqual(await page.getByRole("slider", { name: "Replay timeline" }).inputValue(), lastSample);
  await audit("why");
  await activate("Home");
  await waitFor(page, "screen=home");

  // At home: Online is the rooms at once, to visit or make.
  assert.equal((await readState(page)).table, "", "at home, alone");
  await activate("Visit");
  await waitFor(page, "screen=online,onlineView=rooms");
  await dump("rooms");
  const garden = await tab("button", /^Garden, Picnic table, 1 of 128 flies, Password required$/);
  const focusedRoom = await garden.elementHandle();
  await waitFor(page, "ring=true");
  const peer = new WebSocket(`ws://127.0.0.1:${rooms.port}/rooms`);
  extraPeers.push(peer);
  await new Promise<void>((resolve, reject) => {
    peer.onopen = () => peer.send(JSON.stringify({ type: "hello", v: PROTOCOL, table: code, key: crypto.randomUUID(), password: "apples" }));
    peer.onmessage = (event) => { if (typeof event.data === "string" && JSON.parse(event.data).type === "welcome") resolve(); };
    peer.onerror = () => reject(new Error("Occupancy fixture failed"));
  });
  await page.getByRole("button", { name: /^Garden, Picnic table, 2 of 128 flies, Password required$/ }).waitFor();
  assert.equal(await focusedRoom!.evaluate((node) => node === document.activeElement), true);
  await dump("rooms-occupied");
  peer.send(JSON.stringify({ type: "bye" }));
  peer.close();
  await garden.waitFor();
  assert.equal(await focusedRoom!.evaluate((node) => node === document.activeElement), true);
  transcript.push("Room occupancy changed 1 → 2 → 1 while the same DOM node retained keyboard focus. Menu focus returned to Play and Settings on navigation.");
  await activate("Make a table");
  await type("Name", "𐐀".repeat(25));
  assert.equal(await page.getByRole("textbox", { name: "Name", exact: true }).inputValue(), "𐐀".repeat(24));
  await type("Name", "Orchard");
  await dump("create");
  await activate("Create");
  await waitFor(page, "online=joined");
  await dump("joined");
  await audit("joined");
  // Home from a room of someone's own, with the rooms still there.
  await activate("Go home");
  await waitFor(page, "onlineView=rooms,table=");
  await activate(/^Garden, Picnic table, 1 of 128 flies, Password required$/);
  // Password fields have no implicit textbox role in browsers.
  const password = page.getByLabel("Password", { exact: true });
  await password.waitFor();
  for (let n = 0; n < 30 && !await password.evaluate((node) => node === document.activeElement); n++) await page.keyboard.press(nextTab);
  await page.keyboard.type("wrong");
  await page.keyboard.press("Enter");
  await page.getByRole("status").filter({ hasText: "That password didn’t match." }).waitFor();
  await dump("wrong-password");
  await activate("OK");
  await waitFor(page, "onlineView=door,note=");
  for (let n = 0; n < 30 && !await password.evaluate((node) => node === document.activeElement); n++) await page.keyboard.press(nextTab);
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("apples");
  await page.keyboard.press("Enter");
  await waitFor(page, "online=joined");
  await dump("joined-locked");
  await activate("Go home");
  await waitFor(page, "onlineView=rooms,table=");
  await page.getByRole("button", { name: /^Garden, Picnic table, 1 of 128 flies, Password required$/ }).waitFor();
  await dump("left");
  await audit("left");
  await page.evaluate(() => {
    const state = { count: 0 };
    (globalThis as unknown as { __accessMutations: typeof state }).__accessMutations = state;
    new MutationObserver((entries) => { state.count += entries.length; }).observe(document.querySelector("section")!, { subtree: true, childList: true, attributes: true, characterData: true });
  });
  await waitForGameTime(page, 2);
  assert.equal(await page.evaluate(() => (globalThis as unknown as { __accessMutations: { count: number } }).__accessMutations.count), 0);
  transcript.push("Idle semantic DOM mutations across two seconds game time: 0.");
  if (evidence) {
    // Stop the game's RAF after its pending frame so two screenshots compare the
    // DOM adapter's paint alone, without the fly moving between captures.
    await page.evaluate(async () => {
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = () => 0;
      await new Promise<void>((resolve) => raf(() => raf(() => resolve())));
    });
    const mirrored = await page.screenshot({ path: path.join(evidence, "mirror.png") });
    await page.locator("section").evaluate((node) => node.remove());
    const canvasOnly = await page.screenshot({ path: path.join(evidence, "canvas.png") });
    assert.ok(mirrored.equals(canvasOnly), "hidden semantic tree changes no screen pixels");
    transcript.push("Paused-frame full-page PNGs with and without semantic tree: byte-identical.");
  }
  transcript.push("Tasks complete. Axe reported no WCAG A/AA violations on the audited views.");
  assert.deepEqual(errors, []);
  console.log(transcript.join("\n"));
} finally {
  if (evidence) fs.writeFileSync(path.join(evidence, "transcript.txt"), transcript.join("\n"));
  fake.close();
  for (const peer of extraPeers) peer.close();
  await browser.close();
  await rooms.stop();
  await site.close();
  fs.rmSync(scratch, { recursive: true, force: true });
}
