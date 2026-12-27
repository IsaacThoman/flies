import assert from "node:assert/strict";
import type { Page } from "playwright";
import { ESCAPE_ON } from "@fly/body";
import { SWOOP_DIVE, SWOOP_HOLD, SWOOP_SECONDS } from "@fly/world";
import { URGENT_HZ } from "../src/eyes/eyes.ts";
import type { Game } from "../src/game.ts";

/** Watch one real throw, giving the eyes and the brain time to exchange each picture on software GL. */
export async function watchSwoop(page: Page) {
  // Leave time for a reply to the final close-up while the ball is still nearby.
  const responseEnd = SWOOP_DIVE + SWOOP_HOLD + 0.15 / SWOOP_SECONDS;
  const probe = await page.evaluateHandle(([dive, responseEnd, interval]) => {
    const game = (globalThis as unknown as { __fly: Game }).__fly;
    const result = {
      pictures: 0, available: 0, submitted: 0, facets: true, loom: 0,
      left: 0, right: 0, giantFiber: 0, escape: 0, tookOff: false, jump: 0, ahead: 0, lean: 0,
    };
    if (game.hands.current.id !== "swoop" || game.hands.ball.active) throw new Error("Ball must be in hand and ready to throw");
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
      let since = 0;
      game.frame = (dt, now) => {
        // When the runner takes a long time to draw, one wall-clock frame can
        // advance nearly a third of the dive. Let readback and the worker finish
        // before advancing game time by at most one 60 Hz step.
        const at = life.brain.stateAt;
        const approaching = !started || hands.ball.t <= responseEnd;
        if (approaching && (pending || at === lastCommandAt)) return;
        lastCommandAt = at;
        const elapsed = approaching ? Math.min(dt, interval) : dt;
        frame.call(game, elapsed, now);
        if (hands.ball.active) {
          started = true;
          if (hands.ball.t <= dive) {
            // A completed picture may have started a frame earlier. Check the
            // actual submission cadence independently of GPU readback latency.
            result.pictures += eyes.updates - lastPicture;
            since += elapsed;
            if (!stage.reflected && since >= interval - 1e-3) result.available++;
            if (eyes.costCalls > 0) {
              result.submitted++;
              since = 0;
            }
            result.facets &&= !!life.sensed.light && life.sensed.light === eyes.light;
            result.loom = Math.max(result.loom, life.sensed.loomLeft, life.sensed.loomRight);
          }
          if (hands.ball.t > dive / 2 && hands.ball.t <= responseEnd) {
            const state = life.brain.state;
            const rates = state?.stats.rates;
            result.left = Math.max(result.left, rates?.["vision.looming left"] ?? 0);
            result.right = Math.max(result.right, rates?.["vision.looming right"] ?? 0);
            result.giantFiber = Math.max(result.giantFiber, rates?.DNp01 ?? 0);
            result.escape = Math.max(result.escape, state?.command.escape ?? 0);
            if (life.body.events.jumped) {
              result.tookOff = true;
              result.jump = state?.command.escape ?? 0;
              result.lean = state?.command.lean ?? 0;
              result.ahead = life.intent.takeOffAhead;
            }
          }
        } else if (started) {
          restore();
          resolve(result);
        }
        lastPicture = eyes.updates;
      };
    });
    return { observation };
  }, [SWOOP_DIVE, responseEnd, 1 / URGENT_HZ]);
  try {
    await page.keyboard.press("Enter");
    const result = await probe.evaluate(({ observation }) => observation);
    assert.ok(result.pictures > 0 && result.facets, "the brain received fresh facet light during the dive");
    assert.equal(result.loom, 0, "the body supplies no synthetic looming when the brain has eyes");
    assert.ok(result.available > 0 && result.submitted >= 0.75 * result.available,
      `urgent eye renders during dive: ${result.submitted} submissions, ${result.available} eligible frames`);
    if (result.tookOff) {
      assert.ok(result.jump >= ESCAPE_ON, `escape at take-off: ${result.jump}`);
      assert.equal(result.ahead, result.lean < 0 ? -1 : 1, "the brain's lean sets the direction of the jump");
    }
    return result;
  } finally {
    await probe.dispose();
  }
}
