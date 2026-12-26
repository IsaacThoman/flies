// The private rooms harness still accepts a code from a phone's keyboard
// and submits it with the control drawn beside the field.

import assert from "node:assert/strict";
import type { ChildProcess } from "node:child_process";
import { tableCode } from "@fly/net";
import { startServer as startRooms } from "../../server/src/server.ts";
import { Fingers, openGame, startServer, stopServer, targetOf, waitFor } from "../../../scripts/play.ts";
import { fakeFly } from "../../../scripts/tables.ts";
import type { FakeFly } from "../../../scripts/tables.ts";
import type { Game } from "../src/game.ts";

const rooms = await startRooms({ port: 0, dataDir: null, log() {} });
const endpoint = `ws://127.0.0.1:${rooms.port}/rooms`;
const code = tableCode((bytes) => crypto.getRandomValues(bytes));
let peer: FakeFly | null = null;
let vite: ChildProcess | null = null;
let opened: Awaited<ReturnType<typeof openGame>> | null = null;
try {
  peer = await fakeFly(endpoint, code, 0, new Set(), { place: "picnic", light: "clock", weather: "now", zone: "UTC", offset: 0, name: "Input table", listed: true });
  const served = await startServer();
  vite = served.server;
  opened = await openGame({
    url: `${served.url}?alone&rooms=${encodeURIComponent(endpoint)}`, device: "iPhone 13", steady: true, edition: "rooms",
  });
  const { page, errors } = opened;
  await waitFor(page, "screen=play,edition=rooms");
  const fingers = await Fingers.on(page);
  // The shipped Shelf has no route to the directory.
  await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.open("online"));
  await waitFor(page, "screen=online,onlineView=rooms,rooms~Input");
  await fingers.tap(await targetOf(page, "kit:code"));
  await waitFor(page, "onlineView=code");
  await fingers.tap(await targetOf(page, "kit:code"));
  await waitFor(page, "typing=code");
  await page.keyboard.type(code.toUpperCase());
  await page.waitForFunction((code) => {
    const { screens } = (globalThis as unknown as { __fly: Game }).__fly;
    if (!screens.online) return false;
    const { widgets } = screens.online.accessSurface;
    return widgets.get("code")?.describe()?.value === code && widgets.get("join")?.enabled;
  }, code);
  await fingers.tap(await targetOf(page, "kit:join"));
  await waitFor(page, "screen=online,online=joined,onlineView=room,roomName=Input table,typing=,device=touch,focus=,ring=false");
  assert.deepEqual(errors, [], "no page errors while typing and joining");
  console.log("✓ touch code entry joins through the in-engine submit control");
} finally {
  await opened?.browser.close();
  peer?.close();
  await rooms.stop();
  if (vite) await stopServer(vite);
}
