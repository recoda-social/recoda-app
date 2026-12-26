import MusicKit
import NitroModules

/// `Artwork`.
final class HybridArtwork: HybridArtworkSpec {
  let value: Artwork

  init(_ value: Artwork) {
    self.value = value
    super.init()
  }

  var maximumWidth: Double { Double(value.maximumWidth) }
  var maximumHeight: Double { Double(value.maximumHeight) }
  var alternateText: String? { value.alternateText }
  var backgroundColor: String? { hexColor(value.backgroundColor) }
  var primaryTextColor: String? { hexColor(value.primaryTextColor) }
  var secondaryTextColor: String? { hexColor(value.secondaryTextColor) }
  var tertiaryTextColor: String? { hexColor(value.tertiaryTextColor) }
  var quaternaryTextColor: String? { hexColor(value.quaternaryTextColor) }

  func url(width: Double, height: Double) throws -> String? {
    value.url(width: Int(width), height: Int(height))?.absoluteString
  }
}
