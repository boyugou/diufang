import WebKit

/// What the window around the page does, in the way of its system: Phone.swift and Mac.swift.
protocol Shell: AnyObject {
  /// How far the window reaches into the page: top, right, bottom, left, in pixels. Empty where the page knows by itself.
  var insets: String { get }
  /// Until the page shows something, if only its loading screen, WebKit has nothing but white or black.
  func cover(_ on: Bool)
  /// Where the player is: with a page to go back to, where the whole screen is wanted, and on which ground.
  func at(deep: Bool, full: Bool, scene: String)
  /// The player has chosen the other language.
  func translated()
  func awake(_ on: Bool)
  func share(_ text: String, _ file: URL?, at: CGPoint)
  /// Puts a picture among the player's own. False where that is not usual, or not allowed.
  func keep(_ picture: Data, _ done: @escaping (Bool) -> Void)
  #if os(visionOS)
  func spatial(_ json: String)
  #endif
  func open(_ url: URL)
}

/// The page with the game in it, and all about it that is the same on a Mac, an iPad and an iPhone.
final class Game: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandlerWithReply {
  let web: WKWebView
  let store = Store()
  weak var shell: Shell?
  private static let bridge = try! String(contentsOf: Bundle.main.url(forResource: "bridge", withExtension: "js")!, encoding: .utf8)
  /// After the system closed the app: the addresses that led to where the player was, which comes last. Empty once the page has them in its history.
  private var trail: String

  init(way: String) {
    trail = way
    let c = WKWebViewConfiguration()
    c.setURLSchemeHandler(Files(), forURLScheme: Files.scheme)
    c.mediaTypesRequiringUserActionForPlayback = []
    #if os(iOS)
    // Otherwise the picture of the camera would open in a player that fills the screen.
    c.allowsInlineMediaPlayback = true
    #endif
    #if os(macOS)
    // Otherwise Tab only stops where one can write, and without a mouse nobody gets past the title.
    if #available(macOS 12.3, *) { c.preferences.tabFocusesLinks = true }
    #endif
    web = WKWebView(frame: .zero, configuration: c)
    super.init()
    c.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "app")
    web.navigationDelegate = self
    web.uiDelegate = self
    web.allowsLinkPreview = false
  }

  func load() {
    web.load(URLRequest(url: URL(string: Files.home + (trail.split(separator: " ").last ?? ""))!))
  }

  /// The addresses of the pages that led to where the player is, which comes last.
  var way: String {
    let list = web.backForwardList
    guard trail.isEmpty, let here = list.currentItem else { return trail }
    return (list.backList + [here]).map { "#" + ($0.url.absoluteString.split(separator: "#").dropFirst().first ?? "/") }.joined(separator: " ")
  }

  // ---- what the page asks for; bridge.js is the other half ----

  func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage, replyHandler reply: @escaping (Any?, String?) -> Void) {
    guard let words = message.body as? [Any], let name = words.first as? String, let shell else { return reply(nil, nil) }
    let text = { (i: Int) in words[i] as? String ?? "" }
    let on = { (i: Int) in words[i] as? Bool ?? false }
    let bytes = { (i: Int) in Data(base64Encoded: text(i)) ?? Data() }
    switch name {
    case "all": store.keep(words[1] as? [String: String] ?? [:])
    case "set":
      store.set(text(1), to: words[2] as? String)
      if text(1) == "diufang.lang" { shell.translated() }
    case "painted": shell.cover(false)
    case "at": shell.at(deep: on(1), full: on(2), scene: text(3))
    case "awake": shell.awake(on(1))
    case "share": shell.share(text(1), text(2).isEmpty ? nil : put(bytes(3), as: text(2)), at: CGPoint(x: words[4] as? Double ?? 0, y: words[5] as? Double ?? 0))
    case "keep": return shell.keep(bytes(1)) { reply($0, nil) }
    #if os(visionOS)
    case "spatial": shell.spatial(text(1))
    #endif
    #if os(iOS) || os(visionOS)
    case "paste":
      let board = UIPasteboard.general
      return reply(board.contains(pasteboardTypes: ["com.apple.WebKit.custom-pasteboard-data"]) ? board.string : nil, nil)
    #endif
    default: break
    }
    reply(nil, nil)
  }

  /// Whoever is handed a file may still read it when the player is back in the game, so it stays until the next one.
  private func put(_ bytes: Data, as name: String) -> URL? {
    let folder = FileManager.default.temporaryDirectory.appendingPathComponent("out")
    try? FileManager.default.removeItem(at: folder)
    try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    let file = folder.appendingPathComponent(name)
    return (try? bytes.write(to: file)) == nil ? nil : file
  }

  // ---- WebKit asks ----

  func webView(_ view: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler decide: @escaping (WKNavigationActionPolicy) -> Void) {
    let url = action.request.url!
    guard url.scheme == Files.scheme else {
      decide(.cancel)
      return leave(to: url)
    }
    // What the page is told before it begins is not the same each time it loads.
    var facts: [String: Any] = ["kept": store.all ?? NSNull(), "way": trail, "insets": shell?.insets ?? ""]
    #if os(visionOS)
    facts["spatial"] = true
    #endif
    let json = String(decoding: try! JSONSerialization.data(withJSONObject: facts), as: UTF8.self)
    let scripts = view.configuration.userContentController
    scripts.removeAllUserScripts()
    scripts.addUserScript(WKUserScript(source: "(\(Self.bridge))(\(json))", injectionTime: .atDocumentStart, forMainFrameOnly: true))
    trail = ""
    decide(.allow)
  }

  /// Links that lead out of the game open in the browser.
  private func leave(to url: URL) {
    if ["https", "http", "mailto"].contains(url.scheme) { shell?.open(url) }
  }
  func webView(_ view: WKWebView, createWebViewWith c: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
    if let url = action.request.url { leave(to: url) }
    return nil
  }

  /// WebKit has lost the process of the page, mostly because its memory was needed. The game goes on where it was.
  func webViewWebContentProcessDidTerminate(_ view: WKWebView) {
    shell?.cover(true)
    view.reload()
  }

  /// In online play the camera reads the code on the other screen. That is all that is ever granted, and the system asks the player by itself.
  func webView(_ view: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler decide: @escaping (WKPermissionDecision) -> Void) {
    decide(type == .camera ? .grant : .deny)
  }

  #if os(macOS)
  func webView(_ view: WKWebView, runOpenPanelWith wanted: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler done: @escaping ([URL]?) -> Void) {
    let panel = NSOpenPanel()
    panel.beginSheetModal(for: view.window!) { done($0 == .OK ? panel.urls : nil) }
  }
  #endif
}
