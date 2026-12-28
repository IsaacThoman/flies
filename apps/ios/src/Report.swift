import UIKit
import WebKit

/// Optional diagnostics for `-FlyReport <seconds>`. The console, Library/Caches/report.log and
/// the fly-report accessibility element carry the same sample. Targets describe what the game
/// draws so XCUITest can use real touches, even when VoiceOver is off.
@MainActor
final class Report {
  static let identifier = "fly-report"

  private weak var webView: WKWebView?
  private let started = Date()
  private var timer: Timer?
  private var sampling = false
  private let element = UIView(frame: CGRect(x: 0, y: 0, width: 1, height: 1))

  static func fromLaunchArguments(webView: WKWebView, configuration: WKWebViewConfiguration) -> Report? {
    let every = UserDefaults.standard.double(forKey: "FlyReport")
    guard every > 0 else { return nil }
    return Report(webView: webView, configuration: configuration, every: every)
  }

  private init(webView: WKWebView, configuration: WKWebViewConfiguration, every: TimeInterval) {
    self.webView = webView
    configuration.userContentController.addUserScript(WKUserScript(source: Self.counters, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    if let settings = ProcessInfo.processInfo.argument(after: "-FlySettings") {
      configuration.userContentController.addUserScript(WKUserScript(source: Self.change(settings), injectionTime: .atDocumentStart, forMainFrameOnly: true))
    }
    // Accessibility leaves out hidden and fully transparent views; this one is neither, and too faint and small to see.
    element.alpha = 0.02
    element.isUserInteractionEnabled = false
    element.isAccessibilityElement = true
    element.accessibilityIdentifier = Self.identifier
    timer = Timer.scheduledTimer(withTimeInterval: every, repeats: true) { [weak self] _ in
      MainActor.assumeIsolated { self?.sample() }
    }
  }

  /// Puts the accessibility element in the window, over everything else.
  func attach(to view: UIView) {
    view.addSubview(element)
  }

  func log(_ line: String) {
    write("host: \(line) at \(Int(Date().timeIntervalSince(started) * 1000)) ms")
  }

  func received(_ body: [String: Any]) {
    if let milestone = body["milestone"] as? String { log(milestone) }
    if let console = body["console"] as? String { write("page: \(console)") }
  }

  /// To the console, and to `Library/Caches/report.log` (replaced each launch) for runs with no console attached.
  private func write(_ line: String) {
    print(line)
    file?.write(Data((line + "\n").utf8))
  }

  private let file: FileHandle? = {
    // The UI test needs both launches after it has checked persistence.
    let name = switch ProcessInfo.processInfo.argument(after: "-FlyReportLaunch") {
    case "first": "report-first.log"
    case "relaunch": "report-relaunch.log"
    default: "report.log"
    }
    let url = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent(name)
    FileManager.default.createFile(atPath: url.path, contents: nil)
    return try? FileHandle(forWritingTo: url)
  }()

  private func sample() {
    // WebKit can spend many timer ticks compiling the first frame. Skip those ticks
    // instead of queuing reads that would all report the same page.
    guard !sampling, let webView else { return }
    sampling = true
    webView.evaluateJavaScript(Self.read) { [weak self] result, error in
      MainActor.assumeIsolated {
        guard let self else { return }
        defer { self.sampling = false }
        // Nothing yet while the page is still loading.
        guard let page = result as? String else {
          if let error { self.log("report failed: \(error)") }
          return
        }
        let battery = UIDevice.current.batteryState
        let host: [String: Any] = [
          "atMs": Int(Date().timeIntervalSince(self.started) * 1000),
          "memoryMB": Self.footprintMB(),
          "thermalState": ProcessInfo.processInfo.thermalState.rawValue,
          "lowPower": ProcessInfo.processInfo.isLowPowerModeEnabled,
          "charging": battery == .charging || battery == .full,
          "idleTimerDisabled": UIApplication.shared.isIdleTimerDisabled,
          "state": UIApplication.shared.applicationState.rawValue,
          "safeArea": [self.element.superview?.safeAreaInsets.top ?? 0, self.element.superview?.safeAreaInsets.bottom ?? 0],
        ]
        let json = String(data: try! JSONSerialization.data(withJSONObject: host, options: [.sortedKeys]), encoding: .utf8)!
        let line = "{\"host\":\(json),\"page\":\(page)}"
        self.element.accessibilityValue = line
        self.write("report \(line)")
      }
    }
  }

  /// The app's own footprint, as the system counts it against its memory limit. The page runs in
  /// WebKit's processes, which are counted separately.
  private static func footprintMB() -> Double {
    var info = task_vm_info_data_t()
    var count = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<natural_t>.size)
    let result = withUnsafeMutablePointer(to: &info) {
      $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) { task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &count) }
    }
    return result == KERN_SUCCESS ? (Double(info.phys_footprint) / 1_048_576 * 10).rounded() / 10 : -1
  }

  private static let counters = """
  globalThis.__hostReport = { pointers: 0, keys: 0, brainWallMs: 0, brainSimMs: 0, brainAt: 0 };
  const post = body => webkit.messageHandlers.\(PageScripts.channel).postMessage(body);
  const tell = line => post({ console: line });
  // These can happen in either order, between canvas updates and before XCTest's first poll.
  const frame = () => {
    const r = __hostReport;
    const fly = globalThis.__fly;
    const brain = fly?.life?.brain;
    if (!r.play && fly?.canvas.dataset.ready === "true" && !fly.loading && fly.screen === "play" &&
        fly.controlsVisible && fly.panel.root.visible) {
      r.play = true;
      post({ milestone: "Play controls" });
    }
    if (!r.running && brain?.status === "running") {
      r.running = true;
      post({ milestone: "brain running" });
    }
    // Each new state's own cost: the brain's wall time per simulated time is its load on a core.
    if (brain?.state && brain.stateAt !== r.brainAt) {
      if (!r.brainAt) post({ milestone: "first brain state" });
      r.brainAt = brain.stateAt;
      r.brainWallMs += brain.state.stats.wallMs;
      r.brainSimMs += brain.state.stats.simMs;
    }
    if (r.release && fly && fly.time !== r.release.time) {
      if (fly.hands.variant !== r.release.variant) {
        tell("first Tray change in " + Math.round(performance.now() - r.release.at) + " ms");
        removeEventListener("pointerup", trayRelease, true);
      }
      r.release = null;
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  // A tap may miss the world. Only follow a new drop from the frame that
  // handles the release, and confirm it in the pantry before reporting it.
  let lastRelease, watching = false;
  const dropRelease = (event) => {
    const fly = globalThis.__fly;
    if (!fly) return;
    // Keep all releases, even mouse clicks. If two share a frame we can't
    // tell which (if either) placed the food.
    const previous = lastRelease;
    const release = lastRelease = { frame: fly.stage.renderer.info.render.frame };
    if (watching || previous?.frame === release.frame || event.pointerType !== "touch" || !event.isPrimary ||
        event.target !== fly.canvas || fly.screen !== "play" || fly.replaying || fly.wallpaper) return;
    const { hands, life: { pantry }, stage } = fly;
    const kind = hands.variant.id;
    if (kind !== "sugar" && kind !== "laced") return;
    const { width, height } = fly.shape.design;
    const x = event.clientX * width / innerWidth, y = event.clientY * height / innerHeight;
    const box = fly.tray.bounds;
    if (fly.fader.hit(x, y) || (x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h)) return;
    const at = performance.now(), last = pantry.foods.at(-1)?.id ?? 0;
    const marks = fly.handsView.group.getObjectByName("contact-marks");
    let drawn = release.frame, drop, shadowMs;
    const prior = hands.falling.filter(f => f.kind === kind);
    watching = true;
    // Queue behind the game's own animation callback. A display refresh
    // without a render doesn't consume the tap or count as feedback.
    const observe = () => {
      if (fly.glLost || stage.veil >= 1 || fly.screen !== "play" || fly.replaying ||
          fly.life.pantry !== pantry || (!drop && lastRelease !== release)) {
        watching = false;
        return;
      }
      if (stage.renderer.info.render.frame === drawn) return requestAnimationFrame(observe);
      drawn = stage.renderer.info.render.frame;
      drop ??= hands.falling.find(f => f.kind === kind && !prior.includes(f));
      const ms = Math.round(performance.now() - at);
      if (drop && hands.falling.includes(drop)) {
        if (marks?.visible && marks.geometry.drawRange.count > 0) shadowMs ??= ms;
        return requestAnimationFrame(observe);
      }
      watching = false;
      const landed = pantry.foods.filter(f => f.id > last && f.kind === kind);
      if (landed.length <= prior.filter(f => !hands.falling.includes(f)).length) return;
      if (drop && !landed.some(f => f.x === drop.x && f.z === drop.z)) return;
      removeEventListener("pointerup", dropRelease, true);
      const tool = kind === "laced" ? "Bitter" : "Sugar";
      tell(`first ${tool} landing in ${ms} ms` + (shadowMs === undefined ? "" : `, drop shadow in ${shadowMs} ms`));
    };
    requestAnimationFrame(observe);
  };
  addEventListener("pointerup", dropRelease, true);
  // The Tray selects on lift. Only credit a change in the frame that handles the tap.
  const trayRelease = (event) => {
    const fly = globalThis.__fly;
    if (event.pointerType !== "touch" || !fly?.controlsVisible || !fly.panel.root.visible) return;
    const { width, height } = fly.shape.design;
    if (fly.tray.hit(event.clientX * width / innerWidth, event.clientY * height / innerHeight) < 0) return;
    __hostReport.release = { at: performance.now(), time: fly.time, variant: fly.hands.variant };
  };
  addEventListener("pointerup", trayRelease, true);
  // There may be no timer callbacks in the background. Remember the game's actual
  // pause and resume on the page so the first foreground report can include both.
  addEventListener("DOMContentLoaded", () => {
    const canvas = document.getElementById("game");
    if (!canvas) return;
    let away;
    const observer = new MutationObserver(() => {
      const fly = globalThis.__fly;
      if (!fly || !canvas.dataset.drawn) return;
      if (canvas.dataset.hidden === "true") {
        away ??= { at: Date.now(), life: fly.life.time, drawn: Number(canvas.dataset.drawn) };
      } else if (away) {
        __hostReport.lastHidden = {
          count: (__hostReport.lastHidden?.count ?? 0) + 1,
          ms: Date.now() - away.at,
          lifeMs: (fly.life.time - away.life) * 1000,
          drawn: Number(canvas.dataset.drawn) - away.drawn,
        };
        away = null;
      }
    });
    observer.observe(canvas, { attributes: true, attributeFilter: ["data-hidden"] });
    addEventListener("pagehide", () => observer.disconnect(), { once: true });
  }, { once: true });
  // What the browser's cache holds for the brain (apps/web/src/brain/download.ts), for a check that nothing is copied there.
  const cached = () => {
    if (typeof caches === "undefined") return void (__hostReport.cached = null);
    Promise.all(["fly-brain", "fly-brain-module"].map((name) => caches.open(name).then((cache) => cache.keys()))).then(
      (kept) => (__hostReport.cached = kept.reduce((n, keys) => n + keys.length, 0)),
      () => (__hostReport.cached = -1),
    );
  };
  setInterval(cached, 1000);
  addEventListener("pointerdown", () => __hostReport.pointers++, true);
  addEventListener("keydown", () => __hostReport.keys++, true);
  addEventListener("error", (e) => tell(`error: ${e.message} (${e.filename}:${e.lineno})`));
  addEventListener("unhandledrejection", (e) => tell(`unhandled rejection: ${e.reason}`));
  for (const level of ["warn", "error"]) {
    const original = console[level];
    console[level] = (...args) => { tell(`${level}: ${args.join(" ")}`); original.apply(console, args); };
  }
  """

  private static func change(_ settings: String) -> String {
    """
    const change = () => {
      const fly = globalThis.__fly;
      if (!fly) return requestAnimationFrame(change);
      Object.assign(fly.settings, \(settings));
      fly.applySettings();
    };
    requestAnimationFrame(change);
    """
  }

  private static let read = """
  (() => {
    const canvas = document.getElementById("game");
    const fly = globalThis.__fly;
    const r = globalThis.__hostReport;
    if (!r) return null;
    const targets = {}, places = [];
    if (fly && !fly.loading) {
      const { width, height } = fly.shape.design;
      const point = (x, y) => [x / width, y / height];
      const centre = (box) => point(box.x + box.w / 2, box.y + box.h / 2);
      if (fly.screen === "shelf") {
        const shelf = fly.screens.shelf;
        const target = (key, id, v = 0.5) => {
          const box = shelf.surface.widgets.get(id).drawnBounds({});
          const x = box.x + box.w / 2, y = box.y + box.h * v;
          // A postcard in the scrollable row can be outside its clip.
          if (fly.ui.hitAt(x, y, 0, "shelf")?.hit.id === id) targets[key] = point(x, y);
        };
        for (const item of shelf.accessItems()) {
          if (item.group !== "Places") continue;
          places.push([item.id, item.name]);
          target(item.id, item.id);
        }
        target("light", "light");
        target("noon", "light", 0.9);
      } else if (fly.replaying) {
        // Both sizes of the replay card put 44-unit targets in the top right and the footer.
        const { x, y, w, h } = fly.why.bounds;
        targets.close = point(x + w - 25, y + 24);
        targets.play = point(x + w / 2, y + h - 28);
      } else if (fly.screen === "play" && fly.controlsVisible && fly.panel.root.visible) {
        const { fader, tray } = fly;
        for (let i = 0; i < 5; i++) targets["tray:" + i] = centre(tray.keyRect(i));
        for (let i = 0; i < 6; i++) {
          targets["depth:" + i] = point(fader.root.x + fader.root.w / 2, fader.stopY(i));
        }
        targets.trace = centre(tray.traceRect);
        // The camera follows the fly on the left of a landscape iPad. Held tools
        // aim 28 design units above the finger, while taps land at the finger.
        const camera = fly.director.camera, p = fly.life.body.position;
        const v = camera.position.clone().set(p.x, p.y + 0.75, p.z).project(camera);
        targets.fly = [(v.x + 1) / 2, (1 - v.y) / 2];
        targets.hold = [targets.fly[0], targets.fly[1] + 28 / height];
      } else if (fly.screen === "play") {
        // End a wake gesture over the returning Tray to cancel a drop.
        targets.cancel = centre(fly.tray.keyRect(2));
      }
    }
    // A short use may finish between samples. The Trace keeps it independently
    // of whether the fly sensed it or chose to respond.
    const inputs = fly?.trace.events.bars.filter((bar) => bar.start >= 0 && bar.input > 0).map((bar) => bar.input);
    return JSON.stringify({
      dataset: canvas ? { ...canvas.dataset } : null,
      targets, places, inputs,
      lastHidden: r.lastHidden,
      pointers: r.pointers,
      keys: r.keys,
      brainWallMs: Math.round(r.brainWallMs),
      brainSimMs: Math.round(r.brainSimMs),
      brainKept: fly?.life?.brain?.source?.kept ?? null,
      cached: r.cached ?? null,
      digest: !!globalThis.crypto?.subtle,
      visibility: document.visibilityState,
      safeArea: globalThis.\(PageScripts.safeAreaProperty) ?? null,
      size: [innerWidth, innerHeight, devicePixelRatio],
    });
  })()
  """
}

extension ProcessInfo {
  /// What follows `name` on the command line (`-FlySettings <json>`), as it is: the defaults would read
  /// it as an old-style property list, which JSON and URLs aren't.
  func argument(after name: String) -> String? {
    guard let at = arguments.firstIndex(of: name), at + 1 < arguments.count else { return nil }
    return arguments[at + 1]
  }
}
