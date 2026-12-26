// IBM's Latin 1 subsets, unchanged (docs/licenses/ibm-plex.txt). The same files
// reach WebKit in the iOS bundle and CoreText through the TV's FontFace shim.
// Load them before measuring or painting the first retained card.

import medium from "./fonts/ibm-plex-sans-500.woff2?url";
import semibold from "./fonts/ibm-plex-sans-600.woff2?url";
import mono from "./fonts/ibm-plex-mono-500.woff2?url";

const FACES = [
  ["IBM Plex Sans", "500", medium],
  ["IBM Plex Sans", "600", semibold],
  ["IBM Plex Mono", "500", mono],
] as const;
/** How long the game waits for them before starting anyway (ms): they're local, so only a stalled load is this slow. */
const WAIT = 1500;

/** Loads the faces; resolves when they're ready, or after WAIT. `late` is called if they arrive after that. */
export function loadFonts(late: () => void): Promise<void> {
  if (typeof FontFace === "undefined" || typeof document === "undefined" || !document.fonts) return Promise.resolve();
  const loads = FACES.map(([family, weight, url]) => {
    const face = new FontFace(family, `url("${url}")`, { weight });
    document.fonts.add(face);
    return face.load();
  });
  return new Promise<void>((resolve) => {
    let waited = false;
    const timeout = setTimeout(() => {
      waited = true;
      resolve();
    }, WAIT);
    void Promise.allSettled(loads).then(() => {
      clearTimeout(timeout);
      if (waited) late();
      else resolve();
    });
  });
}
