import Foundation

/// The games, the settings and whatever else a player has done, kept by the app itself.
///
/// The page writes them into its own storage, as in every browser. That one belongs to WebKit, which may clear what it
/// takes for the traces of a website. So every change is told to the app as well, and a page that loads gets back what
/// is written here.
final class Store {
  /// nil as long as nothing is written here: then the page has the only copy, and is asked for it.
  private(set) var all: [String: String]?
  private let file: URL
  private let writer = DispatchQueue(label: "store")

  init() {
    let folder = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent(Bundle.main.bundleIdentifier!)
    try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    file = folder.appendingPathComponent("games.json")
    all = (try? Data(contentsOf: file)).flatMap { try? JSONDecoder().decode([String: String].self, from: $0) }
  }

  func set(_ key: String, to value: String?) {
    var now = all ?? [:]
    now[key] = value
    keep(now)
  }

  func keep(_ now: [String: String]) {
    all = now
    writer.async { [file] in
      do {
        try JSONEncoder().encode(now).write(to: file, options: .atomic)
      } catch {
        // There is no room left. What the page may still have stored is newer than what is written here.
        try? FileManager.default.removeItem(at: file)
      }
    }
  }

  /// Comes back when everything is written.
  func finish() {
    writer.sync {}
  }
}
