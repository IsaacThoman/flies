import CoreHaptics
import Foundation

/// The game sends actual contact, independent of the much slower canvas state observer.
/// Nothing is replayed after an interruption. The next contact can start a fresh engine.
@MainActor
final class Haptics {
  static let supported = CHHapticEngine.capabilitiesForHardware().supportsHaptics

  enum Feel: Equatable {
    case tap(intensity: Float, sharpness: Float)
    case hum(intensity: Float, sharpness: Float)
    case quiet
  }

  private var engine: CHHapticEngine?
  private var generation = 0
  private var hum: (any CHHapticAdvancedPatternPlayer)?
  private var expiry: Timer?

  private var enabled: Bool { UserDefaults.standard.object(forKey: "haptics") as? Bool ?? true }

  /// Air is in mm/s at the hand. A region's value is its mean firing rate in Hz.
  static func feel(_ event: String, value: Double) -> Feel? {
    guard value.isFinite else { return nil }
    switch event {
    case "tool": return .tap(intensity: 0.32, sharpness: 0.82)
    case "land": return .tap(intensity: 0.46, sharpness: 0.18)
    case "stop": return .tap(intensity: 0.56, sharpness: 0.72)
    case "end": return .tap(intensity: 0.64, sharpness: 0.12)
    case "takeoff": return .tap(intensity: 0.72, sharpness: 0.94)
    case "feather" where value > 0:
      return .tap(intensity: Float(min(1, value)) * 0.44, sharpness: 0.24)
    case "tick": return .tap(intensity: 0.28, sharpness: 0.55)
    case "air" where value > 0:
      let ramp = Float(min(1, max(0, (value - 450) / 850)))
      return .hum(intensity: 0.16 + ramp * 0.33, sharpness: 0.08)
    case "hum" where value > 20:
      let over = value - 20
      return .hum(intensity: 0.18 + Float(over / (over + 45)) * 0.54, sharpness: 0.38)
    case "quiet": return .quiet
    default: return nil
    }
  }

  /// Warm the engine under the launch image. Automatic shutdown lets the hardware idle.
  func prepare() {
    guard Self.supported, enabled, engine == nil else { return }
    do {
      let next = try CHHapticEngine()
      next.playsHapticsOnly = true
      next.isAutoShutdownEnabled = true
      let id = generation
      let interrupted: @Sendable () -> Void = { [weak self] in
        Task { @MainActor in
          if self?.generation == id { self?.stop() }
        }
      }
      next.stoppedHandler = { _ in interrupted() }
      next.resetHandler = interrupted
      try next.start()
      engine = next
    } catch {
      // A call or a system interruption can still have the hardware.
      stop()
    }
  }

  func play(_ event: String, value: Double) {
    guard Self.supported, enabled else { return stop() }
    guard let feel = Self.feel(event, value: value) else { return }
    if feel == .quiet { return stopHum() }
    prepare()
    guard let engine else { return }
    do {
      switch feel {
      case let .tap(intensity, sharpness):
        let tap = CHHapticEvent(eventType: .hapticTransient, parameters: [
          CHHapticEventParameter(parameterID: .hapticIntensity, value: intensity),
          CHHapticEventParameter(parameterID: .hapticSharpness, value: sharpness),
        ], relativeTime: 0)
        let pattern = try CHHapticPattern(events: [tap], parameters: [])
        try engine.makePlayer(with: pattern).start(atTime: CHHapticTimeImmediate)
      case let .hum(intensity, sharpness):
        let controls = [
          CHHapticDynamicParameter(parameterID: .hapticIntensityControl, value: intensity, relativeTime: 0),
          CHHapticDynamicParameter(parameterID: .hapticSharpnessControl, value: sharpness, relativeTime: 0),
        ]
        if let hum {
          try hum.sendParameters(controls, atTime: CHHapticTimeImmediate)
        } else {
          // Intensity controls multiply, sharpness controls add. Put the starting
          // values in the pattern too, so even the first instant is gentle.
          let vibration = CHHapticEvent(eventType: .hapticContinuous, parameters: [
            CHHapticEventParameter(parameterID: .hapticIntensity, value: 1),
            CHHapticEventParameter(parameterID: .hapticSharpness, value: 0),
          ], relativeTime: 0, duration: 30)
          let pattern = try CHHapticPattern(events: [vibration], parameters: controls)
          let player = try engine.makeAdvancedPlayer(with: pattern)
          player.loopEnabled = true
          try player.start(atTime: CHHapticTimeImmediate)
          hum = player
          // A lost WebKit process or stalled frame must never leave a motor running.
          let timer = Timer(timeInterval: 0.25, repeats: false) { [weak self] _ in
            MainActor.assumeIsolated { self?.stopHum() }
          }
          RunLoop.main.add(timer, forMode: .common)
          expiry = timer
        }
        expiry?.fireDate = Date(timeIntervalSinceNow: 0.25)
      case .quiet: break
      }
    } catch {
      stop()
    }
  }

  private func stopHum() {
    expiry?.invalidate()
    expiry = nil
    try? hum?.stop(atTime: CHHapticTimeImmediate)
    hum = nil
  }

  func stop() {
    generation &+= 1
    stopHum()
    engine?.stop(completionHandler: nil)
    engine = nil
  }
}
