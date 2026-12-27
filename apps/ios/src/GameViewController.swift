import UIKit
import WebKit

/// The game: the web build in a web view that fills the window edge to edge, with the launch image
/// over it until the game has drawn its first screen or the page offers a retry.
///
/// While the game shouldn't run (nothing of the app can be seen, or the phone is critically hot),
/// the web view leaves the window and a still of its last frame takes its place. Out of a window
/// the page is hidden, and the game sleeps as it does in a hidden browser tab (apps/web/src/page.ts):
/// no frames, so the fly's life and the brain stop with them. Shown again it carries
/// on from where it was. WebKit hides the page of an app in the background by itself; only the heat
/// needs this, but one way for both keeps them the same.
///
/// The host can still forward old table links. The bundled page runs locally and ignores them.
final class GameViewController: UIViewController, WKScriptMessageHandler, WKNavigationDelegate, UIScrollViewDelegate {
  private let webView: WKWebView
  private let schemeHandler: BundleSchemeHandler
  private let splash = UIImageView(image: UIImage(named: "Launch Image"))
  private let power = Power()
  private let haptics = Haptics()
  private var report: Report?
  private var still: UIView?
  private var shown = false
  /// A room server for development and checks (`-FlyRooms <url>`) instead of the site's.
  private let rooms = ProcessInfo.processInfo.argument(after: "-FlyRooms")
  /// The game's page as it is first loaded: at the table a link opened the app for, if one did.
  private let page: URL
  /// The game in the page has started (`data-ready`), so it hears invitations.
  private var started = false
  /// A table the game is to sit down at once it has started.
  private var invited: String?

  init(table: String?) {
    page = Links.page(rooms: rooms, table: table)
    let www = Bundle.main.resourceURL!.appendingPathComponent("www", isDirectory: true)
    schemeHandler = BundleSchemeHandler(root: www)
    let configuration = WKWebViewConfiguration()
    configuration.setURLSchemeHandler(schemeHandler, forURLScheme: BundleSchemeHandler.scheme)
    configuration.userContentController.addUserScript(WKUserScript(source: PageScripts.host, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    if Haptics.supported {
      configuration.userContentController.addUserScript(WKUserScript(source: PageScripts.haptics, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    }
    configuration.userContentController.addUserScript(WKUserScript(
      source: "window.__flyVoiceOver = \(UIAccessibility.isVoiceOverRunning);", injectionTime: .atDocumentStart, forMainFrameOnly: true))
    #if FLIES_ICLOUD
      configuration.userContentController.addUserScript(WKUserScript(source: PageScripts.save, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    #endif
    webView = WKWebView(frame: .zero, configuration: configuration)
    super.init(nibName: nil, bundle: nil)
    configuration.userContentController.add(WeakMessageHandler(self), name: PageScripts.channel)
    if Haptics.supported {
      configuration.userContentController.add(WeakMessageHandler(self), name: PageScripts.hapticChannel)
    }
    #if FLIES_ICLOUD
      let save = SaveBridge(webView: webView, cloudSave: AppDelegate.cloudSave)
      configuration.userContentController.addScriptMessageHandler(save, contentWorld: .page, name: PageScripts.saveChannel)
    #endif
    report = Report.fromLaunchArguments(webView: webView, configuration: configuration)
    power.onRunningChange = { [weak self] running in self?.run(running) }
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

  /// Some of the app's window can be seen (its scene is in the foreground, focused or not).
  var visible: Bool {
    get { power.visible }
    set { power.visible = newValue }
  }

  override func loadView() {
    let view = UIView()
    view.backgroundColor = PageScripts.background
    webView.isOpaque = false
    webView.backgroundColor = PageScripts.background
    webView.scrollView.backgroundColor = PageScripts.background
    // The page is one canvas laid out by the game: nothing scrolls, zooms or bounces, and the
    // game is told the safe area itself (safeAreaDidChange) rather than being inset by it.
    webView.scrollView.contentInsetAdjustmentBehavior = .never
    webView.scrollView.isScrollEnabled = false
    webView.scrollView.bounces = false
    webView.scrollView.delegate = self
    webView.allowsLinkPreview = false
    webView.navigationDelegate = self
    #if DEBUG
      webView.isInspectable = true
    #endif
    webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    webView.frame = view.bounds
    view.addSubview(webView)
    splash.contentMode = .scaleAspectFill
    splash.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    splash.frame = view.bounds
    view.addSubview(splash)
    report?.attach(to: view)
    self.view = view
  }

  override func viewDidLoad() {
    super.viewDidLoad()
    NotificationCenter.default.addObserver(self, selector: #selector(tellVoiceOver),
      name: UIAccessibility.voiceOverStatusDidChangeNotification, object: nil)
    NotificationCenter.default.addObserver(self, selector: #selector(motionPreferenceChanged(_:)),
      name: UIAccessibility.reduceMotionStatusDidChangeNotification, object: nil)
    NotificationCenter.default.addObserver(self, selector: #selector(stopHaptics),
      name: UIScene.willDeactivateNotification, object: nil)
    registerForTraitChanges([UITraitPreferredContentSizeCategory.self]) { (controller: GameViewController, _: UITraitCollection) in
      controller.tellUiPreferences()
    }
    webView.load(URLRequest(url: page))
    // A page that never draws (a script error while loading) isn't hidden for good.
    DispatchQueue.main.asyncAfter(deadline: .now() + 30) { [weak self] in self?.reveal("splash timeout") }
  }

  override var prefersStatusBarHidden: Bool { true }
  override var prefersHomeIndicatorAutoHidden: Bool { true }

  override func viewSafeAreaInsetsDidChange() {
    super.viewSafeAreaInsetsDidChange()
    tellSafeArea()
  }

  func viewForZooming(in scrollView: UIScrollView) -> UIView? { nil }

  func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
    guard let body = message.body as? [String: Any] else { return }
    if message.name == PageScripts.hapticChannel {
      guard message.webView === webView, message.frameInfo.isMainFrame,
            message.frameInfo.request.url?.scheme == BundleSchemeHandler.scheme,
            let event = body["event"] as? String, let value = body["value"] as? Double else { return }
      guard power.policy.running, viewIfLoaded?.window?.windowScene?.activationState == .foregroundActive else {
        return haptics.stop()
      }
      haptics.play(event, value: value)
      return
    }
    report?.received(body)
    if body["ready"] as? Bool == true {
      reveal("first screen")
      started = true
      if let table = invited {
        invited = nil
        invite(to: table)
      }
    } else if body["failed"] as? Bool == true {
      reveal("retry screen")
    }
    if let wallpaper = body["wallpaper"] as? Bool { power.wallpaper = wallpaper }
  }

  func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
    haptics.stop()
    if power.policy.running { haptics.prepare() }
    tellSafeArea()
    tellVoiceOver()
    tellUiPreferences()
  }

  /// A keyboard (an iPad's, or one paired with a phone) types into the first responder: the page,
  /// where the game reads its keys as the remote's buttons.
  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { webView.becomeFirstResponder() }

  /// iOS may end the page's process to reclaim memory, mostly while the app is in the background:
  /// start the game again (its settings are kept, and the table it was at; the fly's moment is not).
  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    haptics.stop()
    report?.log("web content process ended; reloading")
    started = false
    webView.load(URLRequest(url: Links.page(rooms: rooms, table: nil)))
  }

  /// A development page can listen for table links once it has finished loading.
  func invite(to table: String) {
    report?.log("invited to a table")
    guard started else { return invited = table }
    webView.evaluateJavaScript(Links.invite(to: table))
  }

  func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
    action.request.url?.scheme == BundleSchemeHandler.scheme ? .allow : .cancel
  }

  @objc private func tellVoiceOver() {
    webView.evaluateJavaScript("window.__flyVoiceOver = \(UIAccessibility.isVoiceOverRunning); dispatchEvent(new Event('flyvoiceoverchange'));")
  }

  /// What the notch, the home indicator, rounded corners and a window's controls cover, in CSS
  /// pixels (the page is a point to a pixel). The game reads `__flySafeArea` on the next `resize`
  /// (packages/contracts/src/screen.ts).
  private func tellSafeArea() {
    let inset = view.safeAreaInsets
    let js = "window.\(PageScripts.safeAreaProperty) = { top: \(inset.top), right: \(inset.right), bottom: \(inset.bottom), left: \(inset.left) }; dispatchEvent(new Event(\"resize\"));"
    webView.evaluateJavaScript(js)
  }

  @objc private func motionPreferenceChanged(_ notification: Notification) { tellUiPreferences() }

  @objc private func stopHaptics() { haptics.stop() }

  private func tellUiPreferences() {
    let scale = UIFontMetrics(forTextStyle: .body).scaledValue(for: 20, compatibleWith: traitCollection) / 20
    let js = """
    window.__flyUiPreferences = { reduceMotion: \(UIAccessibility.isReduceMotionEnabled), textScale: \(scale) };
    dispatchEvent(new Event("flies-ui-preferences"));
    """
    webView.evaluateJavaScript(js)
  }

  private func run(_ running: Bool) {
    report?.log(running ? "running" : "paused")
    if running {
      webView.frame = view.bounds
      view.insertSubview(webView, at: 0)
      still?.removeFromSuperview()
      still = nil
      tellUiPreferences()
      webView.becomeFirstResponder()
    } else {
      haptics.stop()
      let still = webView.snapshotView(afterScreenUpdates: false) ?? UIView()
      still.frame = webView.frame
      still.autoresizingMask = [.flexibleWidth, .flexibleHeight]
      view.insertSubview(still, aboveSubview: webView)
      self.still = still
      webView.removeFromSuperview()
    }
  }

  private func reveal(_ reason: String) {
    guard !shown else { return }
    shown = true
    report?.log(reason)
    UIView.animate(withDuration: UIAccessibility.isReduceMotionEnabled ? 0.12 : 0.4,
                   animations: { self.splash.alpha = 0 }) { _ in
      self.splash.removeFromSuperview()
      self.report?.log("splash removed")
    }
  }
}

/// WKUserContentController keeps its handlers strongly; this keeps the controller from being kept alive by its own page.
final class WeakMessageHandler: NSObject, WKScriptMessageHandler {
  private weak var target: (any WKScriptMessageHandler)?
  init(_ target: any WKScriptMessageHandler) { self.target = target }
  func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
    target?.userContentController(controller, didReceive: message)
  }
}
