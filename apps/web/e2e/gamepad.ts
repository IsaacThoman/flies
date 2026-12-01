import type { Page } from "playwright";
import { waitForGameTime } from "../../../scripts/play.ts";
import type { Game } from "../src/game.ts";

/** Installs a standard gamepad and returns a function that taps one button. */
export async function testGamepad(page: Page) {
  await page.evaluate(() => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
    const pad = { connected: true, mapping: "standard", axes: [0, 0, 0, 0], buttons };
    const { __fly: game } = globalThis as unknown as { __fly: Game };
    Object.defineProperty(navigator, "getGamepads", { value: () => [pad] });
    // A slow UI wait can outlast the D-pad's repeat delay. Give the game
    // exactly one frame with the button held and one to observe its release.
    Object.assign(window, { tapTestPad: (i: number) => new Promise<void>((resolve, reject) => {
      const frame = game.frame;
      const released = { pressed: false, value: 0 };
      const restore = () => {
        clearTimeout(watchdog);
        buttons[i] = released;
        game.frame = frame;
      };
      const watchdog = setTimeout(() => {
        restore();
        reject(new Error(`The game did not finish a tap on gamepad button ${i}`));
      }, 60_000);
      buttons[i] = { pressed: true, value: 1 };
      game.frame = (dt, now) => {
        try {
          frame.call(game, dt, now);
        } catch (error) {
          restore();
          reject(error);
          throw error;
        }
        if (buttons[i].pressed) buttons[i] = released;
        else {
          restore();
          resolve();
        }
      };
    }) });
    window.dispatchEvent(new Event("gamepadconnected"));
  });
  await waitForGameTime(page, 0.1);
  return (button: number) => page.evaluate((i) => (window as unknown as { tapTestPad(i: number): Promise<void> }).tapTestPad(i), button);
}
