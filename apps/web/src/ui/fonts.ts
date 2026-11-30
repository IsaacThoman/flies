// The interface's type: Nunito (SIL Open Font License; docs/licenses/nunito.txt),
// in the two weights it is drawn in (ui/fonts/, cut down to Latin letters and
// punctuation), built in as assets named by their contents. The Apple TV's host registers a face
// the page loads with CoreText. Cards are drawn once, so the faces are asked for
// before the first is: a card drawn in a fallback face isn't drawn again by itself.

import regular from "./fonts/nunito-400.ttf?url";
import bold from "./fonts/nunito-700.ttf?url";

const FACES = [[400, regular], [700, bold]] as const;
/** How long the game waits for them before starting anyway (ms): they're local, so only a stalled load is this slow. */
const WAIT = 1500;

/** Loads the faces; resolves when they're ready, or after WAIT. `late` is called if they arrive after that. */
export function loadFonts(late: () => void): Promise<void> {
  if (typeof FontFace === "undefined" || typeof document === "undefined" || !document.fonts) return Promise.resolve();
  const loads = FACES.map(([weight, url]) => {
    const face = new FontFace("Nunito", `url(${url})`, { weight: String(weight) });
    document.fonts.add(face);
    return face.load();
  });
  let waited = false;
  const all = Promise.allSettled(loads).then(() => {
    if (waited) late();
  });
  return Promise.race([all, new Promise<void>((resolve) => setTimeout(() => {
    waited = true;
    resolve();
  }, WAIT))]);
}
