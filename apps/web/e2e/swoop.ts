import type { Page } from "playwright";
import { SWOOP_DIVE, SWOOP_HOLD, SWOOP_SECONDS } from "@fly/world";
import type { Game } from "../src/game.ts";

/** Watch one real throw, giving the eyes and the brain time to exchange each picture on software GL. */
export async function watchSwoop(page: Page) {
  // Leave time for a reply to the final close-up while the ball is still nearby.
  const responseEnd = SWOOP_DIVE + SWOOP_HOLD + 0.15 / SWOOP_SECONDS;
  const probe = await page.evaluateHandle(([dive, responseEnd]) => {
    const game = (globalThis as unknown as { __fly: Game }).__fly;
    const result = { pictures: 0, left: 0, right: 0, giantFiber: 0, escape: 0, tookOff: false };
    const observation = new Promise<typeof result>((resolve, reject) => {
      const { life, stage, hands, eyes } = game;
      const renderer = stage.renderer;
      const frame = game.frame;
      const read = renderer.readRenderTargetPixelsAsync;
      let started = false;
      let pending = 0;
      let lastCommandAt = -1;
      const restore = () => {
        clearTimeout(timeout);
        game.frame = frame;
        renderer.readRenderTargetPixelsAsync = read;
      };
      const timeout = setTimeout(() => {
        restore();
        reject(new Error("swoop: the throw did not finish in 90 s"));
      }, 90_000);
      renderer.readRenderTargetPixelsAsync = async (...args) => {
        pending++;
        try { return await read.apply(renderer, args); }
        finally { pending--; }
      };
      let lastPicture = eyes.updates;
      game.frame = (dt, now) => {
        // When the runner takes a long time to draw, one wall-clock frame can
        // advance nearly a third of the dive. Let readback and the worker finish
        // before advancing game time by at most one 60 Hz step.
        const at = life.brain.stateAt;
        const approaching = !started || hands.ball.t <= responseEnd;
        if (approaching && (pending || at === lastCommandAt)) return;
        lastCommandAt = at;
        frame.call(game, approaching ? Math.min(dt, 1 / 60) : dt, now);
        if (hands.ball.active) {
          started = true;
          if (hands.ball.t <= dive) result.pictures += eyes.updates - lastPicture;
          if (hands.ball.t > dive / 2 && hands.ball.t <= responseEnd) {
            const state = life.brain.state;
            const rates = state?.stats.rates;
            result.left = Math.max(result.left, rates?.["vision.looming left"] ?? 0);
            result.right = Math.max(result.right, rates?.["vision.looming right"] ?? 0);
            result.giantFiber = Math.max(result.giantFiber, rates?.DNp01 ?? 0);
            result.escape = Math.max(result.escape, state?.command.escape ?? 0);
            result.tookOff ||= life.body.events.jumped;
          }
        } else if (started) {
          restore();
          resolve(result);
        }
        lastPicture = eyes.updates;
      };
    });
    return { observation };
  }, [SWOOP_DIVE, responseEnd]);
  try {
    await page.keyboard.press("Enter");
    return await probe.evaluate(({ observation }) => observation);
  } finally {
    await probe.dispose();
  }
}
