import { releasePaperwork, shippedDependencyGuard } from "./scripts/notices.ts";
import path from "node:path";
import { defineConfig } from "vite";
import { appSite, brain, placeBundle, webApp } from "./scripts/webBuild.ts";

// The web build: the same game that the Apple TV app runs, in a browser, as
// plain files that work from any static host and from any folder on it
// (docs/web.md). The connectome ships in parts, with a separate copy for
// the native TV brain. The position data stays in the developer build.
export default defineConfig(({ command, mode }) => ({
  root: path.join(import.meta.dirname, "apps/web"),
  publicDir: path.join(import.meta.dirname, "apps/web/public"),
  base: "./",
  build: { outDir: path.join(import.meta.dirname, "dist"), emptyOutDir: true, target: "es2022" },
  worker: { format: "es", plugins: () => [shippedDependencyGuard()] },
  // The private rooms harness can point invitations at a separate origin.
  define: appSite(),
  // Tables with others: the room server (npm run rooms) on the same origin, as the site's web server has it.
  server: { proxy: { "/rooms": { target: `ws://localhost:${process.env.ROOMS_PORT ?? 8787}`, ws: true } } },
  plugins: [
    brain(), releasePaperwork({ web: mode !== "ios" }), webApp(),
    placeBundle(command === "serve" || mode === "instrument-test" ? "rooms" : mode === "ios" ? "full" : "web"),
  ],
}));
