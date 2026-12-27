#if FLIES_ICLOUD
  import WebKit

  @MainActor
  final class SaveBridge: NSObject, WKScriptMessageHandlerWithReply {
    private weak var webView: WKWebView?
    private let cloudSave: CloudSave

    init(webView: WKWebView, cloudSave: CloudSave) {
      self.webView = webView
      self.cloudSave = cloudSave
      super.init()
      NotificationCenter.default.addObserver(self, selector: #selector(changed(_:)), name: Notification.Name(CloudSave.didChange), object: cloudSave)
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
      guard let webView, message.webView === webView, message.frameInfo.isMainFrame, Self.isGamePage(message.frameInfo.request.url),
            let json = message.body as? String else {
        replyHandler(nil, "Invalid save request")
        return
      }
      cloudSave.request(json) { replyHandler($0, nil) }
    }

    @objc private func changed(_ notification: Notification) {
      guard let webView, Self.isGamePage(webView.url) else { return }
      webView.callAsyncJavaScript("window.dispatchEvent(new Event(name));", arguments: ["name": notification.name.rawValue],
                                  in: nil, in: .page, completionHandler: nil)
    }

    private static func isGamePage(_ url: URL?) -> Bool {
      guard let url, var page = URLComponents(url: url, resolvingAgainstBaseURL: true) else { return false }
      // A room or invitation may be passed to the same bundled document as a query parameter.
      page.query = nil
      page.fragment = nil
      return page.string == BundleSchemeHandler.home.absoluteString
    }
  }
#endif
