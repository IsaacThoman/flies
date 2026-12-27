import XCTest

/// One journey on the fresh installation made by npm run ios:check. The first launch
/// and the relaunch use the same bundle, storage and unmodified game settings.
@MainActor
final class AliveTests: XCTestCase {
  private let app = XCUIApplication()

  override func setUp() {
    continueAfterFailure = false
  }

  func testTheFlyIsAlive() throws {
    let (first, firstXCTestS) = try launch("first")

    // Count game draws, not the extra animation callbacks WebKit offers at a higher refresh rate.
    let measured = try app.wait("draws and simulated brain time to advance", timeout: 60) {
      $0.drawn > first.drawn + 40 && $0.brainSimMs > first.brainSimMs + 1000 && ($0.number("brainSpeed") ?? 0) > 0
    }
    let elapsed = try XCTUnwrap(measured.number("drawnAt")) - XCTUnwrap(first.number("drawnAt"))
    XCTAssertGreaterThan(elapsed, 0)
    let fly = try XCTUnwrap(measured.data("kept"))
    XCTAssertEqual(fly.split(separator: ":").count, 3, "slot, saved identity and birth time")
    // Wait through the full idle interval once. A wake gesture must leave
    // the world untouched, even when the first launch itself was slow.
    try app.wait("the Tray to fade") { $0.playing && $0.data("controls") == "false" }
    let awake = try controls()
    XCTAssertEqual(awake.data("slot"), "sugar")
    XCTAssertTrue(try XCTUnwrap(awake.inputs).isEmpty)
    try tools()
    try depthAndRewind()
    let backInPlay = try changeLight()
    let pause = try hideAndReturn(backInPlay)

    // Headless simulators may have no hardware keyboard. Touch drives every required step.
    let before = try app.wait("Play") { $0.playing }
    app.typeKey(XCUIKeyboardKey.downArrow.rawValue, modifierFlags: [])
    let keyboard = (try? app.wait("a key", timeout: 3) { $0.keys > before.keys }) != nil

    app.terminate()
    let (restored, relaunchXCTestS) = try launch("relaunch")
    XCTAssertEqual(restored.data("kept"), fly, "the same fly")
    XCTAssertEqual(restored.data("sunFrom"), "chosen")
    XCTAssertEqual(restored.data("hours"), "12.00", "the light chosen on the Shelf")
    try app.wait("a brain reply after relaunch") { $0.playing && $0.brainSimMs > 0 }
    try app.capture("FLY_SCREENSHOT")

    let metrics: [String: Any] = [
      "firstXCTestS": firstXCTestS,
      "relaunchXCTestS": relaunchXCTestS,
      "fps": Double(measured.drawn - first.drawn) * 1000 / elapsed,
      "speed": try XCTUnwrap(measured.number("brainSpeed")),
      "brainLoad": (measured.brainWallMs - first.brainWallMs) / (measured.brainSimMs - first.brainSimMs),
      "spikesPerSecond": try XCTUnwrap(measured.number("spikesPerSecond")),
      "frameMs": try XCTUnwrap(measured.number("frameMs")),
      "quality": try XCTUnwrap(measured.number("quality")),
      "engine": try XCTUnwrap(measured.data("brainEngine")),
      "keyboard": keyboard,
      "hiddenMs": pause.ms,
    ]
    let json = try JSONSerialization.data(withJSONObject: metrics, options: [.sortedKeys])
    print("check: \(String(decoding: json, as: UTF8.self))")
  }

  private func launch(_ name: String) throws -> (Report, TimeInterval) {
    app.launchArguments = ["-FlyReport", "0.25", "-FlyReportLaunch", name]
    let launched = Date()
    app.launch()
    let state = try app.wait("one live fly in Play", timeout: 180) { $0.playing }
    let elapsed = Date().timeIntervalSince(launched)
    XCTAssertEqual(state.data("edition"), "full")
    XCTAssertEqual(state.data("place"), "lab")
    XCTAssertEqual(state.data("flies"), "1")
    XCTAssertEqual(state.data("visit"), "-1")
    XCTAssertEqual(state.data("autoJoin"), "")
    XCTAssertEqual(state.data("table"), "")
    XCTAssertEqual(state.data("slot"), "sugar")
    XCTAssertEqual(state.data("depth"), "2.00")
    XCTAssertEqual(state.data("view"), "follow")
    XCTAssertEqual(state.data("atRoot"), "false")
    // A fetch from fly:// is labelled "network" by the loader, and can't be put in an HTTP cache.
    XCTAssertEqual(state.data("from"), "network")
    XCTAssertEqual(state.data("brainEngine"), "wasm")
    XCTAssertTrue(state.cached == nil || state.cached == 0, "cached brain entries \(String(describing: state.cached))")
    return (state, elapsed)
  }

  private func controls() throws -> Report {
    let play = try app.wait("Play") { $0.playing }
    if play.targets["trace"] != nil { return play }
    // An element-based two-finger tap may hit the status bar. Wake with
    // a drag, ending on the returning Tray so it cannot leave a drop.
    let start = app.webViews.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
    start.press(forDuration: 0.1, thenDragTo: try app.point("cancel", in: play))
    return try app.wait("the controls to wake") { $0.playing && $0.targets["trace"] != nil }
  }

  private func tools() throws {
    // The positive Trace input numbers are defined in apps/web/src/why/signals.ts.
    let tools = [
      ("sugar", "feed", "sugar"), ("bitter", "feed", "laced"), ("feather", "feather", "feather"),
      ("air", "blow", "gentle"), ("ball", "swoop", "ball"),
    ]
    // Sugar is already selected. Make the first Tray tap a measurable change.
    for index in [1, 0, 2, 3, 4] {
      let (slot, id, variant) = tools[index]
      let key = "tray:\(index)"
      let tray = try controls()
      let picked = try app.tap(key, in: tray) {
        $0.data("slot") == slot && $0.data("tool") == id && $0.data("variant") == variant && $0.drawn > tray.drawn
      }
      XCTAssertEqual(picked.data("device"), "touch")
      XCTAssertFalse(try XCTUnwrap(picked.inputs).contains(index + 1), "selecting \(slot) must not use it")
      if slot == "feather" || slot == "air" {
        try app.point("hold", in: picked).press(forDuration: 0.7)
      } else {
        try app.point("fly", in: picked).tap()
      }
      // A short use can fall between two reports, and even a missed stroke
      // belongs on the Trace. The fly decides whether to respond.
      try app.wait("\(slot) recorded and released") {
        $0.pointers > picked.pointers && $0.inputs?.contains(index + 1) == true &&
          $0.data("stroking") == "false" && $0.data("puffSpeed") == "0" && $0.data("ball") == "false"
      }
    }
  }

  private func depthAndRewind() throws {
    let live = try controls()
    let fly = try live.point("depth:2"), inside = try live.point("depth:3")
    let halfway = CGVector(dx: fly.dx, dy: (fly.dy + inside.dy) / 2)
    try app.point("depth:2", in: live).press(forDuration: 0.1, thenDragTo: app.webViews.firstMatch.coordinate(withNormalizedOffset: halfway))
    let between = try app.wait("a fractional depth after lifting the finger") {
      $0.pointers > live.pointers && abs(($0.number("depth") ?? 0) - 2.5) < 0.15
    }
    let settledAt = try XCTUnwrap(between.number("drawnAt")) + 750
    // A transition that merely passed through this depth must not pass the check.
    var state = try app.wait("the lens to stay between stops") { ($0.number("drawnAt") ?? 0) > settledAt }
    XCTAssertEqual(try XCTUnwrap(state.number("depth")), 2.5, accuracy: 0.15)
    let panel = live.data("bench") == "true" ? "bench" : "hidden"
    for (stop, view) in [(1, "table"), (2, "follow"), (4, "brain"), (5, "eyes"), (3, "inside")] {
      state = try app.tap("depth:\(stop)", in: state) {
        $0.number("depth") == Double(stop) && $0.data("view") == view && $0.data("eyesView") == (view == "eyes" ? "eyes" : panel)
      }
      if view == "brain" {
        XCTAssertGreaterThan(try XCTUnwrap(state.number("xray")), 0.9)
        try app.capture("FLY_BRAIN_SCREENSHOT")
      }
      XCTAssertEqual(state.data("slot"), "ball")
    }

    let replay = try app.tap("trace", in: state) {
      $0.data("rewind") == "true" && $0.data("view") == "why" && $0.number("whyAt") != nil && $0.targets["close"] != nil
    }
    XCTAssertEqual(replay.data("controls"), "false")
    XCTAssertEqual(replay.data("screen"), "play")
    let web = app.webViews.firstMatch
    let start = web.coordinate(withNormalizedOffset: CGVector(dx: 0.8, dy: 0.25))
    let end = web.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0.25))
    start.press(forDuration: 0.1, thenDragTo: end)
    let paused = try app.wait("a scrub to pause playback") {
      $0.pointers > replay.pointers && $0.data("rewind") == "true" && $0.data("whyPlaying") == "false"
    }
    // The first paused sample may have been taken partway through the drag.
    let settled = try app.wait("the final scrub position") { $0.drawn > paused.drawn && $0.data("whyPlaying") == "false" }
    let still = try app.wait("the brain to run behind the paused recording") { $0.brainSimMs > settled.brainSimMs + 500 }
    XCTAssertEqual(still.data("whyPlaying"), "false")
    let playhead = try XCTUnwrap(still.number("whyAt"))
    XCTAssertEqual(playhead, try XCTUnwrap(settled.number("whyAt")))
    end.press(forDuration: 0.1, thenDragTo: start)
    let later = try app.wait("a forward scrub to move the paused playhead") {
      $0.pointers > still.pointers && $0.data("whyPlaying") == "false" && ($0.number("whyAt") ?? playhead) > playhead
    }
    try app.capture("FLY_REWIND_SCREENSHOT")
    let playing = try app.tap("play", in: later) { $0.data("whyPlaying") == "true" && $0.number("whyAt") != later.number("whyAt") }
    try app.tap("close", in: playing) {
      $0.playing && $0.data("view") == "inside" && $0.data("depth") == "3.00" && $0.data("slot") == "ball"
    }
  }

  private func changeLight() throws -> Report {
    let live = try controls()
    let shelf = try app.tap("depth:0", in: live) {
      $0.data("screen") == "shelf" && $0.data("atRoot") == "true" && $0.targets["noon"] != nil
    }
    XCTAssertEqual(shelf.places, [
      ["place:lab", "Lab bench"], ["place:picnic", "Garden table"],
      ["place:windowsill", "Windowsill"], ["place:restaurant", "Café table"],
    ])
    let noon = try app.tap("noon", in: shelf) { $0.data("hours") == "12.00" && $0.data("sunFrom") == "chosen" }
    let now = try app.tap("light", in: noon) { $0.data("sunFrom") == "clock" }
    try app.point("light", in: now).press(forDuration: 0.1, thenDragTo: app.point("noon", in: now))
    let chosen = try app.wait("the light wheel at noon") {
      $0.data("screen") == "shelf" && $0.data("hours") == "12.00" && $0.data("sunFrom") == "chosen"
    }
    try app.capture("FLY_SHELF_SCREENSHOT")
    return try app.tap("place:lab", in: chosen) {
      $0.playing && $0.data("atRoot") == "false" && $0.data("depth") == "2.00" && $0.data("hours") == "12.00"
    }
  }

  private func hideAndReturn(_ before: Report) throws -> Report.Pause {
    XCUIDevice.shared.press(.home)
    XCTAssertTrue(app.wait(for: .runningBackgroundSuspended, timeout: 15) || app.state == .runningBackground)
    app.activate()
    let resumed = try app.wait("the same page to report a pause and a return to Play", timeout: 60) {
      $0.playing && ($0.lastHidden?.count ?? 0) > (before.lastHidden?.count ?? 0)
    }
    let pause = try XCTUnwrap(resumed.lastHidden)
    XCTAssertGreaterThan(pause.ms, 0)
    XCTAssertEqual(pause.drawn, 0)
    XCTAssertEqual(pause.lifeMs, 0)
    XCTAssertEqual(resumed.data("kept"), before.data("kept"))
    XCTAssertEqual(resumed.data("slot"), before.data("slot"))
    try app.wait("the brain and the world to carry on", timeout: 60) {
      $0.drawn > resumed.drawn + 40 && $0.brainSimMs > resumed.brainSimMs + 1000
    }
    return pause
  }
}
