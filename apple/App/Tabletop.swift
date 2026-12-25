#if os(visionOS)
import RealityKit
import SwiftUI

/// The board is horizontal in its own coordinate system. All pieces, engraving, and targets
/// move together when the player tips the board up to see the far side.
struct Tabletop<Headline: View, Tools: View>: View {
  let turn: Turn
  let level: Bool
  let play: (Int) -> Void
  @ViewBuilder var headline: () -> Headline
  @ViewBuilder var tools: () -> Tools
  @State private var board = BoardModel()
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  var body: some View {
    GeometryReader3D { proxy in
      RealityView { content, _ in
        content.add(board.root)
      } update: { content, attachments in
        let bounds = content.convert(proxy.frame(in: .local), from: .local, to: .scene)
        let size = bounds.extents
        let scale = min(size.x * 0.94, size.y * 0.97, size.z * 0.92)
        board.root.position = [0, bounds.center.y, 0]
        board.root.scale = .init(repeating: scale)
        board.update(turn, level: level, animate: !reduceMotion)
        for (id, y, z) in [("header", Float(0.397), Float(0.075)), ("controls", -0.438, 0.375)] {
          if let item = attachments.entity(for: id) {
            if item.parent == nil { content.add(item) }
            item.position = board.root.position + [0, y * scale, z * scale]
            item.scale = .init(repeating: min(1.55, scale * 1.95))
          }
        }
      } attachments: {
        Attachment(id: "header") { headline() }
        Attachment(id: "controls") { tools() }
      }
      .gesture(SpatialTapGesture().targetedToAnyEntity().onEnded { event in
        if let p = Int(event.entity.name) { play(p) }
      })
    }
  }
}

@MainActor
private final class BoardModel {
  let root = Entity()
  private let tray = Entity()
  private let top = ModelEntity()
  private let pebble = MeshResource.generateSphere(radius: 1)
  private var pieces = [Int: ModelEntity]()
  private var targets = [Entity]()
  private var previous: Turn?
  private var flat = false

  init() {
    root.addChild(tray)
    for (width, height, y, color) in [
      (Float(1), Float(0.052), Float(-0.034), 0x542d22),
      (0.997, 0.005, -0.016, 0xd8a765),
      (0.987, 0.019, -0.010, 0x96613b),
    ] {
      let slab = ModelEntity(mesh: .generateBox(width: width, height: height, depth: width, cornerRadius: 0.009),
                             materials: [SimpleMaterial(color: ink(color), roughness: 0.6, isMetallic: false)])
      slab.position.y = y
      tray.addChild(slab)
    }
    tray.addChild(top)
  }

  func update(_ t: Turn, level: Bool, animate: Bool) {
    if level != flat || previous == nil {
      var pose = tray.transform
      pose.rotation = simd_quatf(angle: level ? 0 : .pi * 0.205, axis: [1, 0, 0])
      pose.translation.y = level ? -0.19 : -0.012
      if previous == nil || !animate { tray.transform = pose }
      else { tray.move(to: pose, relativeTo: root, duration: 0.36, timingFunction: .easeInOut) }
      flat = level
    }
    guard previous != t else { return }
    let grid = Layout(t)
    if previous?.cols != t.cols || previous?.rows != t.rows {
      for e in targets { e.removeFromParent() }
      for e in pieces.values { e.removeFromParent() }
      pieces.removeAll()
      let hit = ShapeResource.generateBox(size: [grid.pitch * 0.94, 0.018, grid.pitch * 0.94])
      let dot = MeshResource.generateCylinder(height: 0.001, radius: grid.pitch * 0.125)
      let material = SimpleMaterial(color: ink(0x704125), roughness: 0.7, isMetallic: false)
      targets = t.cells.indices.map { index in
        let cell = ModelEntity(mesh: dot, materials: [material])
        cell.position = grid.point(index, 0.001)
        cell.name = String(index)
        cell.components.set(CollisionComponent(shapes: [hit]))
        cell.components.set(InputTargetComponent())
        cell.components.set(HoverEffectComponent())
        tray.addChild(cell)
        return cell
      }
    }
    let legal = Set(t.available)
    for (index, target) in targets.enumerated() {
      target.isEnabled = t.ready && t.cells[index] == 0 && legal.contains(index)
    }
    var finish = SimpleMaterial(color: ink(0xeac185), roughness: 0.85, isMetallic: false)
    if let texture = try? TextureResource(image: grid.draw(t), options: .init(semantic: .color)) {
      finish.color = .init(tint: .white, texture: .init(texture))
    }
    top.model = ModelComponent(mesh: .generatePlane(width: 0.964, depth: 0.964), materials: [finish])
    for (index, cell) in t.cells.enumerated() {
      let old = pieces[index]
      guard cell != 0 else {
        old?.removeFromParent()
        pieces[index] = nil
        continue
      }
      let stone = old ?? ModelEntity()
      let dark = cell % 2 == 1
      let radius = grid.pitch * (dark ? 0.34 : 0.36)
      let height = radius * (cell > 2 ? 0.16 : 0.49)
      let raised = index == t.picked
      if old == nil || previous?.cells[index] != cell {
        let material = SimpleMaterial(color: ink(cell > 2 ? (dark ? 0x73675c : 0xb19c85) : (dark ? 0x244850 : 0xffebbf)),
                                      roughness: 0.38, isMetallic: false)
        stone.model = ModelComponent(mesh: pebble, materials: [material])
        stone.name = String(index)
        stone.scale = [radius, height, radius * (dark ? 0.97 : 0.80)]
        stone.components.set(CollisionComponent(shapes: [.generateSphere(radius: 1.25)]))
        stone.orientation = simd_quatf(angle: dark ? 0 : 0.52, axis: [0, 1, 0])
        stone.position = grid.point(index, height + 0.04)
        stone.components.set(GroundingShadowComponent(castsShadow: true))
        tray.addChild(stone)
        pieces[index] = stone
      }
      if t.ready && (legal.contains(index) || raised || t.picked != nil) {
        stone.components.set(InputTargetComponent())
        stone.components.set(HoverEffectComponent())
      } else {
        stone.components.remove(InputTargetComponent.self)
        stone.components.remove(HoverEffectComponent.self)
      }
      let y = height + (raised ? grid.pitch * 0.21 : 0.001)
      var destination = stone.transform
      destination.translation = grid.point(index, y)
      if previous != nil && animate && abs(stone.position.y - y) > 0.0001 {
        stone.move(to: destination, relativeTo: tray, duration: 0.16, timingFunction: .easeOut)
      } else { stone.transform = destination }
    }
    previous = t
  }
}

private func ink(_ hex: Int) -> UIColor {
  UIColor(red: CGFloat(hex >> 16) / 255, green: CGFloat((hex >> 8) & 255) / 255, blue: CGFloat(hex & 255) / 255, alpha: 1)
}

private struct Layout {
  let cols, rows: Int
  let pitch: Float
  init(_ turn: Turn) {
    cols = turn.cols
    rows = turn.rows
    pitch = 0.862 / Float(max(cols, rows))
  }

  func point(_ p: Int, _ y: Float) -> SIMD3<Float> {
    [(Float(p % cols) - Float(cols - 1) / 2) * pitch, y, (Float(p / cols) - Float(rows - 1) / 2) * pitch]
  }

  /// The inlay is one texture regardless of how many lines the player chose.
  func draw(_ t: Turn) -> CGImage {
    let format = UIGraphicsImageRendererFormat()
    format.scale = 1
    format.opaque = true
    return UIGraphicsImageRenderer(size: CGSize(width: 1024, height: 1024), format: format).image { image in
      let c = image.cgContext
      let factor = CGFloat(1024 / 0.964)
      let spacing = CGFloat(pitch) * factor
      func xy(_ p: Int) -> CGPoint {
        let v = point(p, 0)
        return CGPoint(x: 512 + CGFloat(v.x) * factor, y: 512 + CGFloat(v.z) * factor)
      }
      c.setFillColor(ink(0xeac186).cgColor)
      c.fill(CGRect(x: 0, y: 0, width: 1024, height: 1024))
      c.setLineCap(.round)
      for n in 0..<370 {
        let y = CGFloat(n) * 2.85
        let drift = cos(y * 0.019) * 8
        c.setStrokeColor(ink(n % 3 == 0 ? 0xffffff : 0x743b1f).withAlphaComponent(0.06).cgColor)
        c.setLineWidth(CGFloat(n % 4) * 0.6 + 0.4)
        c.move(to: CGPoint(x: 0, y: y))
        c.addCurve(to: CGPoint(x: 1024, y: y + drift), control1: CGPoint(x: 336, y: y + drift * 2),
                   control2: CGPoint(x: 780, y: y - drift))
        c.strokePath()
      }
      c.setStrokeColor(ink(0x653923).cgColor)
      for rim in [14, 21] {
        c.setLineWidth(rim == 14 ? 4 : 1.5)
        c.stroke(CGRect(x: rim, y: rim, width: 1024 - 2 * rim, height: 1024 - 2 * rim))
      }
      c.setLineWidth(max(2.3, spacing * 0.022))
      func line(_ a: Int, _ b: Int) {
        c.move(to: xy(a))
        c.addLine(to: xy(b))
        c.strokePath()
      }
      for x in 0..<cols { line(x, x + cols * (rows - 1)) }
      for y in 0..<rows { line(y * cols, y * cols + cols - 1) }
      if t.palace != 0 {
        let m = rows * cols / 2
        line(m - cols - 1, m + cols + 1)
        line(m - cols + 1, m + cols - 1)
      }
      for (p, cell) in t.cells.enumerated() {
        let at = xy(p)
        func box(_ r: CGFloat) -> CGRect {
          CGRect(x: at.x - r * spacing, y: at.y - r * spacing, width: r * spacing * 2, height: r * spacing * 2)
        }
        if cell > 0 {
          c.setFillColor(ink(0x402212).withAlphaComponent(0.22).cgColor)
          c.fillEllipse(in: box(0.35).offsetBy(dx: 0, dy: spacing * 0.04))
        }
        let focus = t.picked == p || t.aimed == p
        let ring = t.available.contains(p) && (t.taking || t.picked != nil)
        if focus || ring || t.tip.contains(p) || t.last == p {
          c.setStrokeColor(ink(focus ? 0xfffaf0 : t.tip.contains(p) ? 0x006560 : 0xb01448).cgColor)
          c.setLineWidth(spacing * (focus || ring || t.tip.contains(p) ? 0.060 : 0.028))
          c.strokeEllipse(in: box(cell == 0 ? 0.22 : 0.421))
        }
      }
    }.cgImage!
  }
}
#endif
