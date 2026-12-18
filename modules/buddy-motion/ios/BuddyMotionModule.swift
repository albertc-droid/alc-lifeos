import ExpoModulesCore
import QuartzCore
import UIKit

/// Buddy's iPhone animations on Core Animation (v1.37.0).
///
/// Until 1.36, search's dimmed page and card were moved by JavaScript-side animation libraries (React Native's
/// Animated, then Reanimated): each frame was worked out on the phone's main thread and handed to the screen, so any
/// moment the phone was busy (the keyboard starting, the page laying out) made a frame late. iOS Spotlight instead
/// hands its whole movement to Core Animation once, which plays it in the system's render server at the screen's own
/// rate, so nothing in the app can hold it up. This view does the same: JavaScript only says "open" or "close".
public final class BuddyMotionModule: Module {
  public func definition() -> ModuleDefinition {
    Name("BuddyMotion")

    // A line in the phone's log, so the simulator check can see search reach its native layers.
    Function("note") { (text: String) in
      NSLog("[BuddyMotion] %@", text)
    }

    View(BuddyMotionView.self) {
      Events("onSettled")

      Prop("open") { (view: BuddyMotionView, open: Bool) in
        view.wantOpen = open
      }

      Prop("kind") { (view: BuddyMotionView, kind: String) in
        view.kind = kind
      }

      Prop("waitForKeyboard") { (view: BuddyMotionView, wait: Bool) in
        view.waitForKeyboard = wait
      }

      OnViewDidUpdateProps { (view: BuddyMotionView) in
        view.apply()
      }
    }
  }
}

/// A full-screen layer that comes in and goes away on Core Animation.
///
/// - kind "veil": fades in (180 ms) and out (240 ms), like search's dimmed page.
/// - kind "card": drops 24 points and grows from 92 % (from its top edge) on a spring that overshoots a touch and
///   settles (stiffness 300, damping 22, mass 1: the numbers search used since 1.35.2), turning solid in its first
///   100 ms; closing lifts and shrinks it back as it fades (170 ms).
/// - waitForKeyboard: opening waits for the keyboard to say it's coming (at most 300 ms), so the two start in the same
///   moment, as they do in iOS Spotlight.
/// - onSettled({ open: false }) fires once closing has finished.
///
/// The layer never changes size while it moves (search keeps it full screen), and React sets no opacity or transform
/// on it, so React Native never puts it back mid-move.
final class BuddyMotionView: ExpoView {
  let onSettled = EventDispatcher()

  var wantOpen = false
  var kind = "card"
  var waitForKeyboard = false

  private enum Phase { case hidden, waiting, open, closed }
  private var phase: Phase = .hidden
  private var observingKeyboard = false

  private static let drop: CGFloat = 24
  private static let startScale: CGFloat = 0.92
  private static let holdKey = "buddy.hold"

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    NSLog("[BuddyMotion] layer made")
    hold()
  }

  private var isCard: Bool { kind != "veil" }

  // MARK: - Props

  func apply() {
    NSLog("[BuddyMotion] %@ asked to %@", kind, wantOpen ? "open" : "close")
    if wantOpen {
      guard phase == .hidden else { return }
      hold()
      if waitForKeyboard && !UIAccessibility.isReduceMotionEnabled {
        startWaiting()
      } else {
        open()
      }
    } else {
      guard phase != .closed else { return }
      stopWaiting()
      close()
    }
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil {
      if phase == .waiting {
        stopWaiting()
        phase = .hidden
      }
    } else if phase == .hidden && wantOpen {
      apply()
    }
  }

  // MARK: - Waiting for the keyboard

  private func startWaiting() {
    phase = .waiting
    NSLog("[BuddyMotion] %@ waiting for the keyboard", kind)
    if !observingKeyboard {
      observingKeyboard = true
      NotificationCenter.default.addObserver(
        self,
        selector: #selector(keyboardWillShow(_:)),
        name: UIResponder.keyboardWillShowNotification,
        object: nil
      )
    }
    perform(#selector(waitedLongEnough), with: nil, afterDelay: 0.3)
  }

  private func stopWaiting() {
    NSObject.cancelPreviousPerformRequests(withTarget: self, selector: #selector(waitedLongEnough), object: nil)
    if observingKeyboard {
      observingKeyboard = false
      NotificationCenter.default.removeObserver(self, name: UIResponder.keyboardWillShowNotification, object: nil)
    }
  }

  @objc private func keyboardWillShow(_ note: Notification) {
    startAfterWaiting()
  }

  @objc private func waitedLongEnough() {
    startAfterWaiting()
  }

  private func startAfterWaiting() {
    guard phase == .waiting else { return }
    stopWaiting()
    open()
  }

  // MARK: - Moving

  /// Keeps the layer invisible whatever React Native sets on it (it puts opacity back to 1 when it redraws a view's
  /// look), until the first animation replaces this.
  private func hold() {
    layer.opacity = 0
    guard layer.animation(forKey: Self.holdKey) == nil else { return }
    let still = CABasicAnimation(keyPath: "opacity")
    still.fromValue = 0
    still.toValue = 0
    still.duration = 3600
    still.fillMode = .both
    still.isRemovedOnCompletion = false
    layer.add(still, forKey: Self.holdKey)
  }

  private func open() {
    phase = .open
    let reduce = UIAccessibility.isReduceMotionEnabled
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    layer.removeAllAnimations()
    layer.opacity = 1
    if isCard {
      layer.transform = CATransform3DIdentity
      if !reduce {
        layer.add(spring("transform.scale", from: Self.startScale, to: 1), forKey: "buddy.scale")
        layer.add(spring("transform.translation.y", from: hiddenY(), to: 0), forKey: "buddy.y")
        layer.add(
          timing("opacity", from: 0, to: 1, duration: 0.1, curve: CAMediaTimingFunction(name: .easeOut)),
          forKey: "buddy.opacity"
        )
      }
    } else if !reduce {
      layer.add(
        timing("opacity", from: 0, to: 1, duration: 0.18, curve: CAMediaTimingFunction(controlPoints: 0.3, 0, 0.2, 1)),
        forKey: "buddy.opacity"
      )
    }
    CATransaction.commit()
    NSLog("[BuddyMotion] %@ opened", kind)
  }

  private func close() {
    let wasOpen = phase == .open
    phase = .closed
    let reduce = UIAccessibility.isReduceMotionEnabled
    let opacityNow = presented("opacity") ?? (wasOpen ? 1 : 0)
    let scaleNow = presented("transform.scale") ?? 1
    let yNow = presented("transform.translation.y") ?? 0

    CATransaction.begin()
    CATransaction.setDisableActions(true)
    CATransaction.setCompletionBlock { [weak self] in
      NSLog("[BuddyMotion] closed")
      self?.onSettled(["open": false])
    }
    layer.removeAllAnimations()
    layer.opacity = 0
    if wasOpen && !reduce {
      if isCard {
        let curve = CAMediaTimingFunction(controlPoints: 0.215, 0.61, 0.355, 1) // ease-out cubic
        layer.add(finalTiming("transform.scale", from: scaleNow, to: Self.startScale, duration: 0.17, curve: curve), forKey: "buddy.scale")
        layer.add(finalTiming("transform.translation.y", from: yNow, to: hiddenY(), duration: 0.17, curve: curve), forKey: "buddy.y")
        layer.add(finalTiming("opacity", from: opacityNow, to: 0, duration: 0.17, curve: curve), forKey: "buddy.opacity")
      } else {
        let curve = CAMediaTimingFunction(controlPoints: 0.455, 0.03, 0.515, 0.955) // ease-in-out quad
        layer.add(finalTiming("opacity", from: opacityNow, to: 0, duration: 0.24, curve: curve), forKey: "buddy.opacity")
      }
    } else {
      // Nothing to animate: stay invisible.
      let still = CABasicAnimation(keyPath: "opacity")
      still.fromValue = 0
      still.toValue = 0
      still.duration = 0.01
      still.fillMode = .forwards
      still.isRemovedOnCompletion = false
      layer.add(still, forKey: Self.holdKey)
    }
    CATransaction.commit()
  }

  // MARK: - Helpers

  /// How far up the card starts: 24 points, plus what keeps its top edge in place while it's at 92 % (the layer
  /// scales around its middle).
  private func hiddenY() -> CGFloat {
    var h = bounds.height
    if h <= 0 { h = window?.bounds.height ?? 800 }
    return -(Self.drop + (1 - Self.startScale) * h / 2)
  }

  private func presented(_ keyPath: String) -> CGFloat? {
    guard let value = layer.presentation()?.value(forKeyPath: keyPath) as? NSNumber else { return nil }
    return CGFloat(value.doubleValue)
  }

  private func spring(_ keyPath: String, from: CGFloat, to: CGFloat) -> CASpringAnimation {
    let a = CASpringAnimation(keyPath: keyPath)
    a.mass = 1
    a.stiffness = 300
    a.damping = 22
    a.initialVelocity = 0
    a.fromValue = NSNumber(value: Double(from))
    a.toValue = NSNumber(value: Double(to))
    a.duration = a.settlingDuration
    a.fillMode = .backwards
    a.isRemovedOnCompletion = true
    return a
  }

  private func timing(
    _ keyPath: String, from: CGFloat, to: CGFloat, duration: CFTimeInterval, curve: CAMediaTimingFunction
  ) -> CABasicAnimation {
    let a = CABasicAnimation(keyPath: keyPath)
    a.fromValue = NSNumber(value: Double(from))
    a.toValue = NSNumber(value: Double(to))
    a.duration = duration
    a.timingFunction = curve
    a.fillMode = .backwards
    a.isRemovedOnCompletion = true
    return a
  }

  /// A closing move that keeps its last frame, so the layer stays gone until search is taken away.
  private func finalTiming(
    _ keyPath: String, from: CGFloat, to: CGFloat, duration: CFTimeInterval, curve: CAMediaTimingFunction
  ) -> CABasicAnimation {
    let a = timing(keyPath, from: from, to: to, duration: duration, curve: curve)
    a.fillMode = .both
    a.isRemovedOnCompletion = false
    return a
  }
}
