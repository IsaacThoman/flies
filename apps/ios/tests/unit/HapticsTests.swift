import XCTest

@testable import Flies

/// The game owns contact timing. The app translates its messages into tactile events.
@MainActor
final class HapticsTests: XCTestCase {
  func testTheFiveTapsAreDistinctAndTheStopIsCrisperThanTheEnd() throws {
    let events = ["tool", "land", "stop", "end", "takeoff"]
    let taps = try events.map { try XCTUnwrap(Haptics.feel($0, value: 1)) }
    for (i, tap) in taps.enumerated() {
      guard case .tap = tap else { return XCTFail(events[i]) }
      XCTAssertFalse(taps.prefix(i).contains(tap))
    }
    guard case let .tap(_, stop) = taps[2], case let .tap(_, end) = taps[3] else { return XCTFail() }
    XCTAssertGreaterThan(stop, end)
  }

  func testTheFeatherTapsAsFirmlyAsItIsFelt() {
    guard case let .tap(rest, _) = Haptics.feel("feather", value: 0.4),
          case let .tap(stroke, _) = Haptics.feel("feather", value: 1) else { return XCTFail() }
    XCTAssertEqual(rest, 0.4 * stroke, accuracy: 0.0001)
    XCTAssertNil(Haptics.feel("feather", value: 0))
    XCTAssertEqual(Haptics.feel("feather", value: 2), Haptics.feel("feather", value: 1))
  }

  func testAirAndFastMeanRatesAreBoundedRisingHums() {
    for (event, values) in [("air", [450.0, 875, 1300]), ("hum", [20.01, 40, 100, 1e10])] {
      var previous: Float = 0
      for value in values {
        guard case let .hum(intensity, sharpness) = Haptics.feel(event, value: value) else { return XCTFail(event) }
        XCTAssertGreaterThan(intensity, previous)
        XCTAssertLessThan(intensity, 1)
        XCTAssertTrue((0...1).contains(sharpness))
        previous = intensity
      }
    }
    XCTAssertEqual(Haptics.feel("air", value: 1300), Haptics.feel("air", value: 1e10))
    XCTAssertNil(Haptics.feel("air", value: 0))
    XCTAssertNil(Haptics.feel("hum", value: 20))
    guard case .tap = Haptics.feel("tick", value: 1) else { return XCTFail() }
    XCTAssertEqual(Haptics.feel("quiet", value: 0), .quiet)
  }

  func testInvalidInputIsSilent() {
    for value in [Double.nan, .infinity, -.infinity] {
      XCTAssertNil(Haptics.feel("air", value: value))
      XCTAssertNil(Haptics.feel("hum", value: value))
      XCTAssertNil(Haptics.feel("tick", value: value))
    }
    XCTAssertNil(Haptics.feel("unknown", value: 1))
  }
}
