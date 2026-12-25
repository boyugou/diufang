#if os(macOS)
import WebKit

@main
final class App: NSObject, NSApplicationDelegate, NSWindowDelegate, Shell {
  private static let app = App()
  static func main() {
    NSApplication.shared.delegate = app
    NSApplication.shared.run()
  }

  private let game = Game(way: "")
  private let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1240, height: 780), styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
  private var awake: NSObjectProtocol?

  func applicationDidFinishLaunching(_ note: Notification) {
    game.shell = self
    // The ground goes on up to the edge of the window, and the three buttons lie on it.
    window.titlebarAppearsTransparent = true
    window.titleVisibility = .hidden
    window.contentMinSize = NSSize(width: 480, height: 480)
    window.isReleasedWhenClosed = false
    window.tabbingMode = .disallowed
    window.delegate = self
    window.center()
    window.setFrameAutosaveName("game")
    window.contentView = game.web
    let handle = Handle()
    handle.translatesAutoresizingMaskIntoConstraints = false
    game.web.addSubview(handle)
    NSLayoutConstraint.activate([
      handle.leadingAnchor.constraint(equalTo: game.web.leadingAnchor), handle.trailingAnchor.constraint(equalTo: game.web.trailingAnchor),
      handle.topAnchor.constraint(equalTo: game.web.topAnchor), handle.bottomAnchor.constraint(equalTo: (window.contentLayoutGuide as! NSLayoutGuide).topAnchor),
    ])
    window.backgroundColor = NSColor(srgbRed: 0.804, green: 0.682, blue: 0.518, alpha: 1)
    menus()
    cover(true)
    show()
    game.load()
  }
  /// All that is seen meanwhile is the colour of the ground. A page that is hidden altogether would never paint.
  func cover(_ on: Bool) {
    if on { game.web.alphaValue = 0 } else { game.web.animator().alphaValue = 1 }
  }
  private func show() {
    window.makeKeyAndOrderFront(nil)
    window.makeFirstResponder(game.web)
  }

  /// Closing the window puts the game away. A click on the icon brings it back as it was.
  func applicationShouldHandleReopen(_ app: NSApplication, hasVisibleWindows: Bool) -> Bool {
    show()
    return false
  }
  func applicationWillTerminate(_ note: Notification) {
    game.store.finish()
  }

  // ---- the frame around the page ----

  /// The page keeps its controls out of the strip with the three buttons.
  var insets: String { "\(window.frame.height - window.contentLayoutRect.height) 0 0 0" }
  func windowDidEnterFullScreen(_ note: Notification) { spread() }
  func windowDidExitFullScreen(_ note: Notification) { spread() }
  private func spread() {
    game.web.evaluateJavaScript("window.onInsets?.('\(insets)')")
  }

  // ---- the menu bar, in the language of the game ----

  /// Chinese until the player chooses another language, and for whoever reads it in traditional characters; the menus know no third one.
  private var english: Bool { !["zh", "hant"].contains(game.store.all?["diufang.lang"] ?? "zh") }

  /// What a Mac app cannot do without. The game has everything else on its pages.
  private func menus() {
    let L = { (zh: String, en: String) in self.english ? en : zh }
    let item = { (title: String, action: String, key: String, mask: NSEvent.ModifierFlags) -> NSMenuItem in
      let i = NSMenuItem(title: title, action: Selector((action)), keyEquivalent: key)
      i.keyEquivalentModifierMask = mask
      return i
    }
    let main = NSMenu()
    let add = { (title: String, items: [NSMenuItem]) in
      let i = NSMenuItem()
      i.submenu = NSMenu(title: title)
      i.submenu!.items = items
      main.addItem(i)
    }
    add(L("丢方", "Diufang"), [
      item(L("关于丢方", "About Diufang"), "orderFrontStandardAboutPanel:", "", []), .separator(),
      item(L("隐藏丢方", "Hide Diufang"), "hide:", "h", .command),
      item(L("隐藏其他", "Hide Others"), "hideOtherApplications:", "h", [.command, .option]),
      item(L("全部显示", "Show All"), "unhideAllApplications:", "", []), .separator(),
      item(L("退出丢方", "Quit Diufang"), "terminate:", "q", .command),
    ])
    add(L("编辑", "Edit"), [
      item(L("撤销", "Undo"), "undo:", "z", .command),
      item(L("重做", "Redo"), "redo:", "z", [.command, .shift]), .separator(),
      item(L("剪切", "Cut"), "cut:", "x", .command),
      item(L("拷贝", "Copy"), "copy:", "c", .command),
      item(L("粘贴", "Paste"), "paste:", "v", .command),
      item(L("全选", "Select All"), "selectAll:", "a", .command),
    ])
    add(L("窗口", "Window"), [
      item(L("最小化", "Minimize"), "performMiniaturize:", "m", .command),
      item(L("缩放", "Zoom"), "performZoom:", "", []),
      item(L("全屏幕", "Full Screen"), "toggleFullScreen:", "f", [.command, .control]), .separator(),
      item(L("关闭", "Close"), "performClose:", "w", .command),
    ])
    NSApp.mainMenu = main
    window.title = L("丢方", "Diufang")
  }

  // ---- what the page asks for ----

  func at(deep: Bool, full: Bool, scene: String) {}
  func translated() {
    menus()
  }

  /// While a clock runs or a friend is on the line, the Mac stays awake, and lets the game work behind other windows.
  func awake(_ on: Bool) {
    if let awake { ProcessInfo.processInfo.endActivity(awake) }
    awake = on ? ProcessInfo.processInfo.beginActivity(options: [.userInitiated, .idleDisplaySleepDisabled], reason: "a game with a clock or a friend") : nil
  }

  /// To save a file is what the page shares on a Mac, and a text where it has no other way.
  func share(_ text: String, _ file: URL?, at: CGPoint) {
    guard let file else {
      return NSSharingServicePicker(items: [text]).show(relativeTo: NSRect(origin: at, size: .zero), of: game.web, preferredEdge: .minY)
    }
    let panel = NSSavePanel()
    panel.nameFieldStringValue = file.lastPathComponent
    panel.beginSheetModal(for: window) { answer in
      guard answer == .OK, let place = panel.url else { return }
      try? FileManager.default.removeItem(at: place)
      try? FileManager.default.copyItem(at: file, to: place)
    }
  }
  func keep(_ picture: Data, _ done: @escaping (Bool) -> Void) {
    done(false)
  }

  func open(_ url: URL) {
    NSWorkspace.shared.open(url)
  }
}

/// The strip with the three buttons. Without it, the page would take what is meant for the window.
final class Handle: NSView {
  override func mouseDown(with event: NSEvent) {
    if event.clickCount == 2 { window?.performZoom(nil) } else { window?.performDrag(with: event) }
  }
}
#endif
