import { Notebook } from "../src/notebook/notebook.ts";
import type { Shell } from "../src/ui/screens/types.ts";
import { HomeScreen } from "../src/ui/shell/home.ts";
import { SoonScreen } from "../src/ui/shell/soon.ts";
import { Kit, UiLayer } from "@fly/ui";
import type { KitPoint } from "@fly/ui";
import { TV_FRAME } from "../src/display.ts";
import type { Frame } from "../src/display.ts";
import { blankCanvas } from "./canvas.ts";

export function kitRig(frame: Frame = TV_FRAME, canvas = blankCanvas) {
  const make = (width: number, height: number) => ({ width, height, getContext: () => canvas() });
  const layer = new UiLayer(make);
  const kit = new Kit(layer, make);
  const { width, height } = frame.design;
  layer.resize(width, height, width, height);
  const step = (update: (dt: number) => unknown, count = 60) => {
    for (let i = 0; i < count; i++) {
      update(1 / 60);
      layer.update(1 / 60);
    }
  };
  function tap(owner: string, x: number, y: number, point: (p: KitPoint & { type: "down" | "up" }) => unknown) {
    const hit = layer.hitAt(x, y, 0, owner)?.screen ?? null;
    const p = { x, y, hit, dx: 0, dy: 0 };
    point({ ...p, type: "down", tap: false });
    point({ ...p, type: "up", tap: true });
    return hit;
  }
  return { kit, layer, step, tap };
}


export function homeRig(shell: Shell, kit: Kit, homeJournal: ConstructorParameters<typeof HomeScreen>[0]["homeJournal"] = null, fill?: (notebook: Notebook) => void) {
  const notebook = new Notebook(null, "home-test");
  fill?.(notebook);
  const host = {
    ...shell,
    here: "picnic" as const,
    notebook,
    notebookAlbum: "home-test",
    homeJournal,
    homeBadge: { name: "Pip", activity: "walking" as const, colour: "#43a8be", needs: [], companions: [] },
    trySighting() {},
  };
  return new HomeScreen(host, kit, new SoonScreen(shell, kit), null, async () => { throw Error("No postcards in this test"); });
}
