// Where the fly's record lives: iCloud or this device, bringing a fly back from
// another screen, and moving one in or out with a transfer code. The game says
// what is on offer (Game.syncPanel and syncActions, docs/design.md "One fly on
// every screen"); while the fly is elsewhere this is all there is. A later
// screen of its own will replace this list.

import { Menu } from "@fly/ui";
import { fitMenu, menuSpace } from "../layout.ts";
import { MenuScreen } from "./menu-screen.ts";
import type { Shell } from "./types.ts";
import { STRINGS } from "../strings.ts";

export function syncScreen(shell: Shell) {
  const rows = () => shell.syncPanel?.() ?? shell.syncActions?.() ?? [];
  const menu = new Menu(rows(), { wrap: true });
  return new MenuScreen(shell, {
    id: "sync",
    heading: STRINGS.sync.heading,
    menu,
    place: (frame) => fitMenu(menuSpace(frame), { items: Math.max(3, menu.items.length), width: 420, row: 44, heading: true, foot: 26, values: false, raise: 0 }),
    onEnter: () => menu.replaceFrom(0, rows()),
    onActivate(item) {
      shell.syncAction?.(item.id);
    },
    onBack: () => shell.back(),
  });
}
