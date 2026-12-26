// The web build's own steps (vite.config.ts): the brain file, the service
// worker and the web app manifest. docs/web.md says what the build is and how
// to host it.

import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import type { Connect, Plugin } from "vite";
import { availablePlaces, type Edition } from "../apps/web/src/instrument.ts";
import type { BrainFile } from "../apps/web/src/brain/download.ts";
import { encodeWire } from "../apps/web/src/brain/wire.ts";
import { CODE_LENGTH } from "../packages/net/src/protocol.ts";

// Scene modules do work on import and Vite emits ?url assets before tree
// shaking. Select both up front. TV needs the full set for the Café soak.
export function placeBundle(edition: Exclude<Edition, "tv">): Plugin {
  const places = availablePlaces(edition);
  const prints = new Set(places.map((id) => id + ".jpg?url"));
  const renderers = new Set<string>(places.map((id) => id === "restaurant" ? "cafe" : id));
  // The shared world barrel also exports every floor and their room registry.
  const worlds = new Set<string>([...availablePlaces("rooms"), "cafe", "places"]);
  function excluded(id: string) {
    if (id.includes("/packages/world/src/")) {
      const world = path.basename(id, ".ts");
      return worlds.has(world) && !renderers.has(world);
    }
    return id.includes("/apps/web/src/online/") ||
      id.endsWith("/apps/web/src/ui/screens/visit.ts") || id.endsWith("/apps/web/src/ui/screens/visit-art.ts");
  }
  return {
    name: "flies-places",
    enforce: "pre",
    config: () => ({ define: { "import.meta.env.FLY_BUNDLE": JSON.stringify(edition) } }),
    // These modules only initialize their own data. Any live import still fails the check below.
    transform(_code, id) {
      if (edition !== "rooms" && excluded(id)) return { moduleSideEffects: false };
    },
    load(id) {
      if (edition !== "rooms" && id.endsWith("/apps/web/src/places/edition.ts")) {
        return `export { sceneFor } from "./edition.${edition}.ts";`;
      }
      if (id.includes("/ui/postcards/") && id.endsWith(".jpg?url") && !prints.has(path.basename(id))) {
        return 'export default "";';
      }
    },
    // Another importer can bring a renderer back even when its export is unused.
    generateBundle(_options, bundle) {
      if (edition === "rooms") return;
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== "chunk") continue;
        for (const id in chunk.modules) {
          const scene = /\/apps\/web\/src\/places\/([^/]+)\//.exec(id)?.[1];
          if (scene && !renderers.has(scene)) this.error(`${chunk.fileName} includes a renderer outside the ${edition} edition: ${id}`);
        }
        const extra = Object.keys(chunk.modules).find(id => excluded(id) && chunk.modules[id].renderedLength > 0);
        if (extra) this.error(`${chunk.fileName} includes code outside the ${edition} edition: ${extra}`);
      }
    },
  };
}

const root = path.join(import.meta.dirname, "..");
const CONNECTOME = path.join(root, "packages/brain/data/connectome.bin");
const ANATOMY = path.join(root, "packages/brain/data/anatomy.bin");
const MODULE = path.join(root, "packages/brain-native/wasm/fly-brain.wasm");
const WIRE_SOURCE = path.join(root, "apps/web/src/brain/wire.ts");
/** Encoding takes a few seconds, so the result is kept here between runs, by what it was made from. */
const CACHE = path.join(root, "node_modules/.cache/fly-brain");

const sha256 = (data: Uint8Array | string) => createHash("sha256").update(data).digest("hex");

/** The name that appears below the installed icon. */
export const APP_NAME = "flies";
export const DESCRIPTION =
  "Offer sugar to a fruit fly. See through its eyes, then rewind what it did. Its simulated brain has 166,700 neurons wired from the FlyEM male CNS connectome.";
/** The colour round the picture and behind the loading screen (apps/web/index.html). */
export const BACKGROUND = "#24262a";

/** The most a part of a data file holds: well under what any static host takes in one file, and little to fetch again when one breaks off. */
export const PART_BYTES = 4 * 1024 * 1024;

type Built = BrainFile & { dir: string };

/**
 * A data file for the browser (apps/web/src/brain/download.ts): gzipped, cut
 * into parts named `<name>.<n>.<hash>.bin` for their contents, and kept in
 * node_modules/.cache under `key` (what it was made from), so it is made once.
 * Or, for a file a host should serve as what it is, not gzipped and named
 * with its own extension.
 */
export function dataFile(name: string, key: string, make: () => Uint8Array, { gzip = true, extension = "bin", cache = CACHE } = {}): Built {
  // Different zlib versions can produce different part hashes for the same input.
  const zlib = gzip ? `:${process.versions.zlib}` : "";
  // Older builds could leave a nonempty directory without parts.json, blocking a rename.
  const dir = path.join(cache, `v2-${name}-${sha256(key + PART_BYTES + gzip + extension + zlib)}`);
  const meta = path.join(dir, "parts.json");
  if (!fs.existsSync(meta)) {
    const zipped = gzip ? gzipSync(make(), { level: 9 }) : make();
    const parts: BrainFile["parts"] = [];
    fs.mkdirSync(cache, { recursive: true });
    const temp = fs.mkdtempSync(`${dir}-`);
    try {
      for (let at = 0, i = 0; at < zipped.length; at += PART_BYTES, i++) {
        const bytes = zipped.subarray(at, at + PART_BYTES);
        const digest = sha256(bytes);
        const url = `brain/${name}.${i}.${digest.slice(0, 16)}.${extension}`;
        fs.writeFileSync(path.join(temp, path.basename(url)), bytes);
        parts.push({ url, bytes: bytes.length, sha256: digest });
      }
      fs.writeFileSync(path.join(temp, "parts.json"), JSON.stringify({ bytes: zipped.length, parts } satisfies BrainFile));
      fs.renameSync(temp, dir);
    } catch (error) {
      fs.rmSync(temp, { recursive: true, force: true });
      // A concurrent build may have published a complete directory first.
      if ((error as NodeJS.ErrnoException).syscall !== "rename" || !fs.existsSync(meta)) throw error;
    }
  }
  return { ...(JSON.parse(fs.readFileSync(meta, "utf8")) as BrainFile), dir };
}

/** The connectome in its wire form (apps/web/src/brain/wire.ts), as a data file. */
export function brainFile(): Built | null {
  if (!fs.existsSync(CONNECTOME)) return null;
  const raw = fs.readFileSync(CONNECTOME);
  return dataFile("connectome", sha256(raw) + fs.readFileSync(WIRE_SOURCE, "utf8"), () => encodeWire(new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength)));
}

/**
 * The brain built as WebAssembly (packages/brain-native/wasm/fly-brain.wasm,
 * committed), as a data file of one part: not gzipped, so a host serves it as
 * application/wasm and may compress it on the way as it does any other.
 */
export function moduleFile(): Built {
  const raw = fs.readFileSync(MODULE);
  return dataFile("fly-brain", sha256(raw), () => new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength), { gzip: false, extension: "wasm" });
}

/** Where each neuron is (packages/brain/src/anatomy.ts), as a data file, when brain:fetch has built it. */
export function anatomyFile(): Built | null {
  if (!fs.existsSync(ANATOMY)) return null;
  const raw = fs.readFileSync(ANATOMY);
  return dataFile("anatomy", sha256(raw), () => new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength));
}

/** Bundle the connectome and worker module. Only the development tools
 * need the optional positions file. The live nerve view uses region rates. */
export function brain(): Plugin {
  let files: Built[] = [];
  let base = "/";
  const serve: Connect.NextHandleFunction = (req, res, next) => {
    const url = req.url?.split("?")[0];
    for (const file of files) {
      const part = file.parts.find((p) => url === `${base}${p.url}`);
      if (!part) continue;
      res.setHeader("Content-Type", part.url.endsWith(".wasm") ? "application/wasm" : "application/octet-stream");
      res.setHeader("Content-Length", String(part.bytes));
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      fs.createReadStream(path.join(file.dir, path.basename(part.url))).pipe(res);
      return;
    }
    next();
  };
  const info = (file: Built | null): BrainFile | null => file && { bytes: file.bytes, parts: file.parts };
  return {
    name: "fly-brain",
    config(_config, { command, mode }) {
      if (command === "build" && !fs.existsSync(CONNECTOME)) throw new Error("connectome.bin is missing: npm run brain:fetch before building");
      const connectome = brainFile();
      const module = moduleFile();
      const anatomy = command === "serve" || mode === "instrument-test" ? anatomyFile() : null;
      if (!connectome) console.warn("connectome.bin is missing (npm run brain:fetch): the game will have no brain");
      files = [connectome, module, anatomy].filter((f) => f !== null);
      return {
        define: { __FLY_BRAIN__: JSON.stringify(info(connectome)), __FLY_BRAIN_MODULE__: JSON.stringify(info(module)), __FLY_ANATOMY__: JSON.stringify(info(anatomy)) },
      };
    },
    configResolved(config) {
      base = config.base.startsWith("/") ? config.base : "/";
    },
    configureServer: (server) => void server.middlewares.use(serve),
    configurePreviewServer: (server) => void server.middlewares.use(serve),
    writeBundle(options) {
      if (!options.dir) return;
      fs.mkdirSync(path.join(options.dir, "brain"), { recursive: true });
      for (const file of files) for (const part of file.parts) fs.copyFileSync(path.join(file.dir, path.basename(part.url)), path.join(options.dir, part.url));
    },
  };
}

const SERVICE_WORKER = path.join(root, "apps/web/src/offline/sw.ts");
const ICONS = path.join(root, "assets/web");

/**
 * Where the apps (the Apple TV's, the iPhone and iPad's) find the room server and which site their
 * invitations open, read by apps/web/src/online/invite.ts: `ROOMS_URL` (a room server for
 * development, such as ws://192.168.1.20:8787/rooms) and `FLY_SITE_URL`, else Flies' own site.
 * A browser at a site uses that site's.
 */
export function appSite(env: NodeJS.ProcessEnv = process.env): Record<string, string> {
  return { __FLY_ROOMS__: JSON.stringify(env.ROOMS_URL ?? ""), __FLY_SITE__: JSON.stringify(env.FLY_SITE_URL ?? "") };
}

/** Where Apple's devices look for the apps a site vouches for: always at the site's root, whatever folder the game is in. */
export const SITE_ASSOCIATION = ".well-known/apple-app-site-association";
/** The iPhone and iPad app's bundle ID (scripts/ios.ts), which is the Apple TV app's. */
const APP_BUNDLE_ID = "com.isaacthoman.flies";

/** Only legacy hosts that still handle room links should claim the old
 * app links and shared credentials. Signing the native app is independent. */
export function siteAssociation(teamId?: string): string | null {
  if (!teamId || teamId === "0") return null;
  if (!/^[A-Z0-9]{10}$/.test(teamId)) throw new Error(`APPLE_TEAM_ID must be a Team ID, ten capital letters and digits, not ${JSON.stringify(teamId)}`);
  const app = `${teamId}.${APP_BUNDLE_ID}`;
  const association = {
    applinks: { details: [{ appIDs: [app], components: [{ "/": "/", "?": { table: "?".repeat(CODE_LENGTH) }, comment: "A table's link" }] }] },
    webcredentials: { apps: [app] },
  };
  return `${JSON.stringify(association, null, 2)}\n`;
}

/** Fixed document names still need a content version: a policy-only release must replace offline text. */
export function offlineVersion(files: readonly string[], documents: Readonly<Record<string, string | Uint8Array>>): string {
  const contents = Object.entries(documents).sort(([a], [b]) => a.localeCompare(b)).map(([name, source]) => `${name}:${sha256(source)}`);
  return sha256(files.join("\n") + contents.join("\n")).slice(0, 16);
}

/**
 * The parts that make the page an app: the manifest with its icons, the
 * service worker that keeps the page for opening offline (it leaves the brain
 * to the page, download.ts), given FLY_SITE_URL, absolute links for link
 * previews, and the site's association with the iPhone
 * and iPad app. Build only: the dev server has none of them.
 */
export function webApp({ siteUrl = process.env.FLY_SITE_URL, teamId = process.env.APPLE_TEAM_ID }: { siteUrl?: string; teamId?: string } = {}): Plugin {
  const association = siteAssociation(teamId);
  return {
    name: "fly-web-app",
    apply: "build",
    // After the page itself is written, so the service worker's version covers it.
    enforce: "post",
    buildStart() {
      this.emitFile({ type: "chunk", id: SERVICE_WORKER, fileName: "sw.js" });
    },
    transformIndexHtml: {
      order: "post",
      handler(html) {
        html = html.replace("</head>", `  <link rel="manifest" href="manifest.webmanifest" />\n  </head>`);
        if (siteUrl) {
          const site = siteUrl.endsWith("/") ? siteUrl : `${siteUrl}/`;
          html = html.replace(/(<meta property="og:image" content=")\.?\/?([^"]+)"/, (_m, start: string, file: string) => `${start}${new URL(file, site).href}"`);
          html = html.replace("</head>", `  <meta property="og:url" content="${site}" />\n  </head>`);
        }
        return html;
      },
    },
    generateBundle(_options, bundle) {
      const emitted: string[] = [];
      const icon = (name: string) => {
        const file = this.getFileName(this.emitFile({ type: "asset", name, source: fs.readFileSync(path.join(ICONS, name)) }));
        emitted.push(file);
        return file;
      };
      const manifest = {
        id: "./",
        name: APP_NAME,
        short_name: APP_NAME,
        description: DESCRIPTION,
        start_url: "./",
        scope: "./",
        display: "fullscreen",
        display_override: ["fullscreen", "standalone"],
        background_color: BACKGROUND,
        theme_color: BACKGROUND,
        categories: ["entertainment", "education"],
        icons: [
          { src: icon("icon-192.png"), sizes: "192x192", type: "image/png", purpose: "any" },
          { src: icon("icon-512.png"), sizes: "512x512", type: "image/png", purpose: "any" },
          { src: icon("icon-maskable-512.png"), sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      };
      this.emitFile({ type: "asset", fileName: "manifest.webmanifest", source: `${JSON.stringify(manifest, null, 2)}\n` });
      emitted.push("manifest.webmanifest");
      if (association) this.emitFile({ type: "asset", fileName: SITE_ASSOCIATION, source: association });
      // Everything the page needs to open, kept by the service worker: not the brain, which the page keeps
      // itself, nor the link preview's picture or the site's association, which only other sites look at.
      const page = bundle["index.html"];
      if (page?.type !== "asset") throw new Error("The page must be written before the service worker's list");
      const files = ["./", ...[...Object.keys(bundle), ...emitted].filter((name) => name !== "sw.js" && name !== "index.html" && name !== SITE_ASSOCIATION && !/\.map$|\/preview-/.test(name))];
      const unique = [...new Set(files)].sort();
      const documents: Record<string, string | Uint8Array> = { "index.html": page.source };
      for (const name of unique) {
        const asset = bundle[name];
        if (asset?.type === "asset") documents[name] = asset.source;
      }
      const version = offlineVersion(unique, documents);
      const sw = bundle["sw.js"];
      if (sw?.type !== "chunk") throw new Error("The service worker wasn't built");
      sw.code = sw.code.replaceAll("__FLY_PRECACHE__", JSON.stringify(unique)).replace("__FLY_VERSION__", JSON.stringify(version));
    },
  };
}
