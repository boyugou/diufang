#if os(iOS)
import Photos
import WebKit

@main
final class App: UIResponder, UIApplicationDelegate {}

final class Phone: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?
  private var screen: Screen!

  func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
    screen = Screen(way: session.stateRestorationActivity?.userInfo?["way"] as? String ?? "")
    window = UIWindow(windowScene: scene as! UIWindowScene)
    window!.rootViewController = screen
    window!.makeKeyAndVisible()
  }

  /// The system closes what it has no memory left for. Opened again, the app begins on the same page.
  func stateRestorationActivity(for scene: UIScene) -> NSUserActivity? {
    let activity = NSUserActivity(activityType: Bundle.main.bundleIdentifier! + ".way")
    activity.userInfo = ["way": screen.game.way]
    return activity
  }
}

/// The whole screen, or the window on an iPad: the page, and what a phone expects beyond it.
final class Screen: UIViewController, Shell, UIGestureRecognizerDelegate {
  let game: Game
  /// The same picture that the system shows until the app runs, and the page before the game is there.
  private let ground = UIStoryboard(name: "Launch", bundle: nil).instantiateInitialViewController()!.view!
  private var bottom: NSLayoutConstraint!
  private var deep = false
  private var full = true
  private var dark = false

  init(way: String) {
    game = Game(way: way)
    super.init(nibName: nil, bundle: nil)
    game.shell = self
  }
  required init?(coder: NSCoder) { fatalError() }

  override func viewDidLoad() {
    let web = game.web
    web.scrollView.contentInsetAdjustmentBehavior = .never
    web.scrollView.isScrollEnabled = false
    web.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(web)
    bottom = web.bottomAnchor.constraint(equalTo: view.bottomAnchor)
    NSLayoutConstraint.activate([
      web.topAnchor.constraint(equalTo: view.topAnchor), bottom,
      web.leadingAnchor.constraint(equalTo: view.leadingAnchor), web.trailingAnchor.constraint(equalTo: view.trailingAnchor),
    ])
    // It is seen around the keyboard.
    view.backgroundColor = ground.backgroundColor
    ground.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    cover(true)

    let swipe = UIScreenEdgePanGestureRecognizer(target: self, action: #selector(back))
    swipe.edges = .left
    swipe.delegate = self
    web.addGestureRecognizer(swipe)
    NotificationCenter.default.addObserver(self, selector: #selector(keyboard), name: UIResponder.keyboardWillChangeFrameNotification, object: nil)
    game.load()
  }

  func cover(_ on: Bool) {
    guard on else {
      // So that it hears a keyboard without having been touched.
      game.web.becomeFirstResponder()
      return UIView.animate(withDuration: 0.3) { self.ground.alpha = 0 }
    }
    ground.alpha = 1
    ground.frame = view.bounds
    view.addSubview(ground)
  }

  // ---- the frame around the page ----

  let insets = ""
  override var prefersStatusBarHidden: Bool { full }
  override var prefersHomeIndicatorAutoHidden: Bool { full }
  override var preferredStatusBarStyle: UIStatusBarStyle { dark ? .lightContent : .darkContent }
  /// A stone dragged down from the edge must not open the notifications.
  override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge { full ? .top : [] }

  func at(deep: Bool, full: Bool, scene: String) {
    self.deep = deep
    self.full = full
    dark = ["kang", "lamp", "lantern"].contains(scene)  // as in android/res/values/theme.xml
    setNeedsStatusBarAppearanceUpdate()
    setNeedsUpdateOfHomeIndicatorAutoHidden()
    setNeedsUpdateOfScreenEdgesDeferringSystemGestures()
  }

  func translated() {}

  /// A window on an iPad has three buttons, which lie on the page and are not part of the safe area. They are there
  /// when one of the upper corners needs more room than the other; round corners alone need the same.
  override func viewWillLayoutSubviews() {
    guard #available(iOS 26, *), let window = view.window else { return }
    let beside = window.edgeInsets(for: .safeArea(cornerAdaptation: .horizontal))
    let below = window.edgeInsets(for: .safeArea(cornerAdaptation: .vertical))
    additionalSafeAreaInsets.top = beside.left == beside.right ? 0 : below.top - window.safeAreaInsets.top
  }

  /// The keyboard pushes the page up instead of covering it. The small one of an iPad floats, and can be moved away.
  @objc private func keyboard(_ n: Notification) {
    guard let window = view.window, let end = n.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? CGRect else { return }
    let keys = view.convert(window.convert(end, from: window.screen.coordinateSpace), from: window)
    bottom.constant = keys.maxY >= view.bounds.maxY && keys.width >= view.bounds.width ? min(0, keys.minY - view.bounds.maxY) : 0
    view.layoutIfNeeded()
  }

  /// A swipe from the edge does what the back button does on Android.
  @objc private func back(_ swipe: UIGestureRecognizer) {
    if swipe.state == .began { game.web.evaluateJavaScript("window.onBack?.()") }
  }
  func gestureRecognizerShouldBegin(_ g: UIGestureRecognizer) -> Bool { deep }

  // ---- what the page asks for ----

  func awake(_ on: Bool) {
    UIApplication.shared.isIdleTimerDisabled = on
  }

  func share(_ text: String, _ file: URL?, at: CGPoint) {
    let sheet = UIActivityViewController(activityItems: [file as Any?, text.isEmpty ? nil : text].compactMap { $0 }, applicationActivities: nil)
    // An iPad hangs it on what was touched.
    sheet.popoverPresentationController?.sourceView = game.web
    sheet.popoverPresentationController?.sourceRect = CGRect(origin: at, size: .zero).insetBy(dx: -20, dy: -20)
    present(sheet, animated: true)
  }

  func keep(_ picture: Data, _ done: @escaping (Bool) -> Void) {
    PHPhotoLibrary.requestAuthorization(for: .addOnly) { _ in
      PHPhotoLibrary.shared().performChanges({ PHAssetCreationRequest.forAsset().addResource(with: .photo, data: picture, options: nil) }) { ok, _ in
        DispatchQueue.main.async { done(ok) }
      }
    }
  }

  func open(_ url: URL) {
    UIApplication.shared.open(url)
  }
}
#endif
