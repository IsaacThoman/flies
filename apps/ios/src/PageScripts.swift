import UIKit

/// What the app adds to the page, including optional bridges for direct game events.
enum PageScripts {
  /// The message handler the page's scripts post to.
  static let channel = "host"
  static let hapticChannel = "fliesHaptics"
  /// WebKit takes a copy as the message is posted. No per-frame polling or payload allocation.
  static let haptics = """
  (() => {
    const message = { event: "", value: 0 };
    const channel = webkit.messageHandlers.\(hapticChannel);
    globalThis.__fliesHaptic = (event, value) => {
      message.event = event;
      message.value = value;
      channel.postMessage(message);
    };
  })();
  """
  #if FLIES_ICLOUD
    static let saveChannel = "fliesSave"
    static let save = """
    globalThis.__fliesSave = (json) => webkit.messageHandlers.\(saveChannel).postMessage(json);
    """
  #endif
  /// Where a host puts the safe area for the game (`SAFE_AREA_PROPERTY`, packages/contracts/src/screen.ts).
  static let safeAreaProperty = "__flySafeArea"
  /// The page's own background (apps/web/index.html), behind the web view while it loads.
  static let background = UIColor(red: 0x24 / 255, green: 0x26 / 255, blue: 0x2a / 255, alpha: 1)

  /// The boot page, the game and the WebGL retry screen can each replace #game.
  /// Once the game has drawn, only Watch affects the host's power policy.
  static let host = """
  (() => {
    const post = body => webkit.messageHandlers.\(channel).postMessage(body);
    let observer = new MutationObserver(check);
    function check() {
      const canvas = document.getElementById("game");
      if (!canvas) return;
      const d = canvas.dataset;
      const ready = d.ready === "true";
      if (!ready && d.bootFailure !== "true" && d.brain !== "failed" && d.failure !== "webgl") return;
      observer.disconnect();
      if (!ready) return post({ failed: true });

      let wallpaper = d.wallpaper === "true";
      post({ ready, wallpaper });
      observer = new MutationObserver(() => {
        const next = d.wallpaper === "true";
        if (next === wallpaper) return;
        wallpaper = next;
        post({ wallpaper });
      });
      observer.observe(canvas, { attributes: true, attributeFilter: ["data-wallpaper"] });
    }
    observer.observe(document, {
      subtree: true, childList: true, attributes: true,
      attributeFilter: ["data-ready", "data-boot-failure", "data-brain", "data-failure"],
    });
    addEventListener("pagehide", () => observer.disconnect(), { once: true });
    check();
  })();
  """
}
