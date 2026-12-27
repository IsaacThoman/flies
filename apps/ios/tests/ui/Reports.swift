import XCTest

/// An optional host report, read through the fly-report accessibility element.
struct Report: Decodable {
  struct Pause: Decodable {
    let count, drawn: Int
    let ms, lifeMs: Double
  }

  let dataset: [String: String]?
  let targets: [String: [Double]]
  let places: [[String]]
  let inputs: [Int]?
  let pointers, keys: Int
  let brainWallMs, brainSimMs: Double
  let cached: Int?
  let visibility: String
  let lastHidden: Pause?

  func data(_ key: String) -> String? { dataset?[key] }
  func number(_ key: String) -> Double? { data(key).flatMap(Double.init) }
  var drawn: Int { data("drawn").flatMap(Int.init) ?? 0 }
  var playing: Bool {
    visibility == "visible" && data("hidden") == "false" && data("screen") == "play" &&
      data("brain") == "running" && data("ready") == "true" && data("rewind") == "false" && data("wallpaper") == "false"
  }

  func point(_ key: String) throws -> CGVector {
    guard let p = targets[key], p.count == 2, p.allSatisfy({ (0...1).contains($0) }) else {
      throw Failure("Missing or off-screen target \(key) in \(targets)")
    }
    return CGVector(dx: p[0], dy: p[1])
  }
}

struct Failure: Error, CustomStringConvertible {
  let description: String
  init(_ description: String) { self.description = description }
}

@MainActor
extension XCUIApplication {
  private struct Sample: Decodable { let page: Report }

  @discardableResult
  func wait(_ what: String, timeout: TimeInterval = 20, _ done: (Report) -> Bool) throws -> Report {
    let element = descendants(matching: .any)["fly-report"]
    let until = Date().addingTimeInterval(timeout)
    let decoder = JSONDecoder()
    var last = "none"
    while Date() < until {
      let changed = NSPredicate(format: "exists == TRUE AND value != nil AND value != '' AND value != %@", last)
      let next = XCTNSPredicateExpectation(predicate: changed, object: element)
      guard XCTWaiter.wait(for: [next], timeout: max(0, until.timeIntervalSinceNow)) == .completed,
            let raw = element.value as? String else { break }
      last = raw
      let state = try decoder.decode(Sample.self, from: Data(raw.utf8)).page
      if state.data("bootFailure") == "true" { throw Failure("Page failed to load while waiting for \(what). Report \(raw)") }
      if state.data("brain") == "failed" { throw Failure("Brain failed while waiting for \(what). Report \(raw)") }
      if done(state) { return state }
    }
    throw Failure("Waited \(Int(timeout)) s for \(what). Last report \(last)")
  }

  func point(_ key: String, in state: Report) throws -> XCUICoordinate {
    webViews.firstMatch.coordinate(withNormalizedOffset: try state.point(key))
  }

  @discardableResult
  func tap(_ key: String, in state: Report, until done: (Report) -> Bool) throws -> Report {
    try point(key, in: state).tap()
    return try wait("a tap on \(key)") { $0.pointers > state.pointers && done($0) }
  }

  func capture(_ name: String) throws {
    if let path = ProcessInfo.processInfo.environment[name] {
      try XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: path))
    }
  }
}
