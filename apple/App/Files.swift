import WebKit

/// The address the game lives at. It exists only in this app: its files come out of the bundle, and nothing else is let in.
///
/// WebKit trusts a page from a scheme of the app's own as it trusts https, and lets it fetch its own parts, which it
/// does not let a page do that was opened as a file.
final class Files: NSObject, WKURLSchemeHandler {
  static let scheme = "diufang"
  static let home = "diufang://localhost/"

  private static let types = [
    "html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "css": "text/css; charset=utf-8",
    "wasm": "application/wasm", "woff2": "font/woff2", "webp": "image/webp",
  ]
  private let folder = Bundle.main.resourceURL!.appendingPathComponent("web")

  func webView(_ view: WKWebView, start task: WKURLSchemeTask) {
    let url = task.request.url!
    let path = url.path.isEmpty || url.path == "/" ? "index.html" : url.path
    let bytes = try? Data(contentsOf: folder.appendingPathComponent(path), options: .mappedIfSafe)
    let head = [
      "Content-Type": Self.types[(path as NSString).pathExtension] ?? "application/octet-stream",
      // Whatever a page may be told to load, it comes from here or not at all.
      "Content-Security-Policy": "default-src 'self' data: blob: mediastream: 'unsafe-inline' 'unsafe-eval'",
    ]
    task.didReceive(HTTPURLResponse(url: url, statusCode: bytes == nil ? 404 : 200, httpVersion: "HTTP/1.1", headerFields: head)!)
    task.didReceive(bytes ?? Data())
    task.didFinish()
  }

  func webView(_ view: WKWebView, stop task: WKURLSchemeTask) {}
}
