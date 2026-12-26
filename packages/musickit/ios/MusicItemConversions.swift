import CoreGraphics
import Foundation
import MusicKit
import NitroModules

// Conversions between MusicKit's value types and the Nitro spec's (docs/adr/0032).
// Where a name exists in both modules, MusicKit's is written `MusicKit.X`; the bare
// name is the spec's.

extension ContentRating {
  init?(_ rating: MusicKit.ContentRating) {
    switch rating {
    case .clean: self = .clean
    case .explicit: self = .explicit
    @unknown default: return nil
    }
  }
}

extension AudioVariant {
  init?(_ variant: MusicKit.AudioVariant) {
    // `spatialAudio` is iOS 17.2+, above the deployment target (16.4).
    if #available(iOS 17.2, *), variant == .spatialAudio {
      self = .spatialaudio
      return
    }
    switch variant {
    case .dolbyAtmos: self = .dolbyatmos
    case .dolbyAudio: self = .dolbyaudio
    case .lossless: self = .lossless
    case .highResolutionLossless: self = .highresolutionlossless
    case .lossyStereo: self = .lossystereo
    default: return nil
    }
  }
}

extension MusicPropertySource {
  var musicKit: MusicKit.MusicPropertySource {
    switch self {
    case .catalog: return .catalog
    case .library: return .library
    }
  }
}

extension Playlist_Kind {
  init?(_ kind: Playlist.Kind) {
    switch kind {
    case .editorial: self = .editorial
    case .external: self = .external
    case .personalMix: self = .personalmix
    case .replay: self = .replay
    case .userShared: self = .usershared
    @unknown default: return nil
    }
  }
}

extension EditorialNotes {
  init(_ notes: MusicKit.EditorialNotes) {
    self.init(short_: notes.short, standard: notes.standard, name: notes.name, tagline: notes.tagline)
  }
}

extension PreviewAsset {
  init(_ asset: MusicKit.PreviewAsset) {
    self.init(
      artwork: asset.artwork.map { HybridArtwork($0) },
      url: asset.url?.absoluteString,
      hlsURL: asset.hlsURL?.absoluteString)
  }
}

/// `Int` crosses as a JavaScript number.
func number(_ value: Int?) -> Double? {
  value.map(Double.init)
}

/// Applies `audioVariants` the same way for every item type: a case added in a later SDK is left out.
func bridgedAudioVariants(_ variants: [MusicKit.AudioVariant]?) -> [AudioVariant]? {
  variants?.compactMap { AudioVariant($0) }
}

/// `CGColor` crosses as "#RRGGBB", or "#RRGGBBAA" when it is not opaque.
func hexColor(_ color: CGColor?) -> String? {
  guard let color,
    let sRGB = CGColorSpace(name: CGColorSpace.sRGB),
    let converted = color.converted(to: sRGB, intent: .defaultIntent, options: nil),
    let components = converted.components, components.count >= 3
  else { return nil }
  let channel = { (value: CGFloat) in Int((min(max(value, 0), 1) * 255).rounded()) }
  let alpha = components.count >= 4 ? components[3] : 1
  let rgb = String(
    format: "#%02X%02X%02X", channel(components[0]), channel(components[1]), channel(components[2]))
  return alpha < 1 ? rgb + String(format: "%02X", channel(alpha)) : rgb
}

/// `init(from:)` with a `JSONDecoder`, reading the JSON as UTF-8.
func decodeJSON<T: Decodable>(_ type: T.Type, from json: String) throws -> T {
  do {
    return try JSONDecoder().decode(type, from: Data(json.utf8))
  } catch {
    throw musicKitError(error)
  }
}

/// `encode(to:)` with a `JSONEncoder`, returning the JSON as UTF-8 text.
func encodeJSON<T: Encodable>(_ value: T) throws -> String {
  do {
    return String(decoding: try JSONEncoder().encode(value), as: UTF8.self)
  } catch {
    throw musicKitError(error)
  }
}

/// Runs an `async throws` MusicKit call as a Nitro promise, coding its failure (docs/adr/0032).
func musicKitPromise<T>(_ run: @escaping () async throws -> T) -> Promise<T> {
  Promise.async {
    do {
      return try await run()
    } catch {
      throw musicKitError(error)
    }
  }
}
