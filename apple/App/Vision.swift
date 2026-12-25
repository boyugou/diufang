#if os(visionOS)
import Photos
import SwiftUI
import WebKit

@main
struct DiufangVision: App {
  var body: some Scene {
    WindowGroup {
      GameRoom()
    }
    .windowStyle(.volumetric)
    .defaultSize(width: 1.05, height: 0.88, depth: 0.82, in: .meters)
  }
}

/// A read-only view of the current turn. Only Table, backed by the Rust engine, can change the game.
struct Turn: Decodable, Equatable {
  let cols, rows, revision, side, palace: Int
  let cells, available, tip: [Int]
  let picked, aimed, last: Int?
  let name, big, small: String
  let english, ready, undo, hint, thinking, taking: Bool

  func words(_ zh: String, _ en: String) -> String { english ? en : zh }
}

final class Room: ObservableObject, Shell {
  let game = Game(way: "")
  let insets = ""
  @Published var turn: Turn?
  @Published var loading = true

  init() {
    game.shell = self
    // Round the web surface itself. A SwiftUI clip around the composited WebKit
    // layer can retain the previous mask when returning from the volume.
    game.web.layer.cornerRadius = 30
    game.web.layer.cornerCurve = .continuous
    game.web.clipsToBounds = true
    game.web.scrollView.isScrollEnabled = false
    game.web.scrollView.contentInsetAdjustmentBehavior = .never
    game.load()
  }

  func spatial(_ json: String) {
    let state = try? JSONDecoder().decode(Turn.self, from: Data(json.utf8))
    guard let state, (2...15).contains(state.cols), (2...15).contains(state.rows),
      state.cells.count == state.cols * state.rows, [0, 1].contains(state.side)
    else { turn = nil; return }
    turn = state
  }

  func play(_ point: Int, in state: Turn) {
    guard state.revision == turn?.revision else { return }
    game.web.evaluateJavaScript("window.spatialInput?.(\(state.revision),\(point))")
  }

  func cover(_ on: Bool) {
    if on { turn = nil }
    loading = on
  }

  func at(deep: Bool, full: Bool, scene: String) {}
  func translated() {}
  func awake(_ on: Bool) { UIApplication.shared.isIdleTimerDisabled = on }
  func open(_ url: URL) { UIApplication.shared.open(url) }

  func share(_ text: String, _ file: URL?, at: CGPoint) {
    let items: [Any] = [file as Any?, text.isEmpty ? nil : text].compactMap { $0 }
    guard !items.isEmpty else { return }
    let sheet = UIActivityViewController(activityItems: items, applicationActivities: nil)
    sheet.popoverPresentationController?.sourceView = game.web
    sheet.popoverPresentationController?.sourceRect = CGRect(origin: at, size: .zero).insetBy(dx: -20, dy: -20)
    game.web.window?.rootViewController?.present(sheet, animated: true)
  }

  func keep(_ picture: Data, _ done: @escaping (Bool) -> Void) {
    PHPhotoLibrary.requestAuthorization(for: .addOnly) { _ in
      PHPhotoLibrary.shared().performChanges({ PHAssetCreationRequest.forAsset().addResource(with: .photo, data: picture, options: nil) }) { ok, _ in
        DispatchQueue.main.async { done(ok) }
      }
    }
  }
}

private struct GamePage: UIViewRepresentable {
  let game: Game
  func makeUIView(context: Context) -> WKWebView { game.web }
  func updateUIView(_ web: WKWebView, context: Context) {}
}

private struct GameRoom: View {
  @StateObject private var room = Room()
  @State private var flat = false
  @State private var level = false
  @Environment(\.scenePhase) private var phase
  @Environment(\.accessibilityVoiceOverEnabled) private var voiceOver

  var body: some View {
    let spatial = room.turn != nil && !flat && !voiceOver
    GeometryReader3D { proxy in
      ZStack {
        // A single, persistent page keeps its workers, clock, and save file across changes of view.
        ZStack(alignment: .bottom) {
          GamePage(game: room.game)
            .frame(width: proxy.size.width * 0.96, height: proxy.size.height * 0.80)
            .overlay { if room.loading { ProgressView().controlSize(.large) } }
            .padding(.vertical, proxy.size.height * 0.095)
            .padding(.horizontal, proxy.size.width * 0.02)
          if let turn = room.turn, !voiceOver {
            Button { flat = false } label: {
              Label(turn.words("空间棋盘", "Spatial board"), systemImage: "cube")
            }.glassBackgroundEffect(in: Capsule())
          }
        }
        .opacity(spatial ? 0.001 : 1)
        .allowsHitTesting(!spatial)
        .accessibilityHidden(spatial)
        if let turn = room.turn, spatial {
          Tabletop(turn: turn, level: level, play: { room.play($0, in: turn) }, headline: {
            HStack(spacing: 16) {
              Circle().fill(turn.side == 0 ? Color(red: 0.16, green: 0.32, blue: 0.34) : Color(red: 1, green: 0.91, blue: 0.72))
                .frame(width: 30, height: 30).overlay(Circle().stroke(.white.opacity(0.55)))
              VStack(alignment: .leading, spacing: 3) {
                Text(turn.big).font(.title3.bold())
                if !turn.small.isEmpty { Text(turn.small).font(.body).foregroundStyle(.secondary) }
              }.lineLimit(2).minimumScaleFactor(0.75)
            }
            .padding(.horizontal, 28).padding(.vertical, 14)
            .glassBackgroundEffect(in: RoundedRectangle(cornerRadius: 30))
            .frame(maxWidth: 760)
          }, tools: {
            HStack(spacing: 10) {
              Button { flat = true } label: { Label(turn.words("平面", "Flat board"), systemImage: "rectangle") }
              Button { level.toggle() } label: {
                Label(level ? turn.words("斜放", "Tilt") : turn.words("平放", "Lay flat"), systemImage: "move.3d")
              }
              Divider().frame(height: 32)
              Button { room.play(-1, in: turn) } label: { Label(turn.words("悔棋", "Undo"), systemImage: "arrow.uturn.backward") }
                .disabled(!turn.undo)
              Button { room.play(-2, in: turn) } label: {
                if turn.thinking { ProgressView() } else { Label(turn.words("支招", "Hint"), systemImage: "lightbulb") }
              }.disabled(!turn.hint)
            }
            .buttonStyle(.bordered)
            .padding(12).glassBackgroundEffect(in: Capsule())
          })
          .frame(width: proxy.size.width, height: proxy.size.height)
          .frame(depth: proxy.size.depth)
        }
      }
      .frame(width: proxy.size.width, height: proxy.size.height)
      .frame(depth: proxy.size.depth)
    }
    .onChange(of: phase) { _, next in if next == .background { room.game.store.finish() } }
  }
}
#endif
