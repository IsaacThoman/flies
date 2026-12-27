import assert from 'node:assert/strict';

/** Keep the first observation of each milestone even if WebKit reloads the page. */
export function startup(log: string) {
  const at = (name: string) => {
    const match = new RegExp(`^host: ${name} at (\\d+) ms$`, 'm').exec(log);
    assert.ok(match, `missing host milestone ${name}`);
    return Number(match[1]);
  };
  const reveal = /^host: (first screen|retry screen|splash timeout) at (\d+) ms$/m.exec(log);
  assert.ok(reveal, 'missing splash reveal');
  const tray = /^page: first Tray change in (\d+) ms$/m.exec(log);
  const placement = /^page: first (Sugar|Bitter) landing in (\d+) ms(?:, drop shadow in (\d+) ms)?$/m.exec(log);
  return {
    reason: reveal[1], revealMs: Number(reveal[2]), removedMs: at('splash removed'),
    controlsMs: at('Play controls'), runningMs: at('brain running'), replyMs: at('first brain state'),
    trayMs: tray ? Number(tray[1]) : undefined,
    ...(placement && { placement: {
      tool: placement[1], landingMs: Number(placement[2]),
      shadowMs: placement[3] === undefined ? undefined : Number(placement[3]),
    } }),
  };
}
