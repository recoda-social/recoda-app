import MusicKit
import NitroModules

/// `RecordLabel`.
final class HybridRecordLabel: HybridRecordLabelSpec {
  let value: RecordLabel

  init(_ value: RecordLabel) {
    self.value = value
    super.init()
  }

  var id: String { value.id.rawValue }
  var artwork: (any HybridArtworkSpec)? { value.artwork.map { HybridArtwork($0) } }
  var shortDescription: String? { value.shortDescription }
  var standardDescription: String? { value.standardDescription }
  var name_: String { value.name }
  var url: String? { value.url?.absoluteString }
  var latestReleases: (any HybridMusicItemCollection_AlbumSpec)? {
    value.latestReleases.map { HybridMusicItemCollection_Album($0) }
  }
  var topReleases: (any HybridMusicItemCollection_AlbumSpec)? {
    value.topReleases.map { HybridMusicItemCollection_Album($0) }
  }
  var description: String { value.description }

  func with(properties: [PartialMusicAsyncProperty_RecordLabel]) throws -> Promise<any HybridRecordLabelSpec> {
    let value = self.value
    let properties = properties.map(\.musicKit)
    return musicKitPromise { HybridRecordLabel(try await value.with(properties)) }
  }

  func withPreferredSource(
    properties: [PartialMusicAsyncProperty_RecordLabel], preferredSource: MusicPropertySource
  ) throws -> Promise<any HybridRecordLabelSpec> {
    let value = self.value
    let properties = properties.map(\.musicKit)
    return musicKitPromise {
      HybridRecordLabel(try await value.with(properties, preferredSource: preferredSource.musicKit))
    }
  }

  func encodeTo() throws -> String { try encodeJSON(value) }
}

/// The static members of `RecordLabel`.
final class HybridRecordLabel_Static: HybridRecordLabel_StaticSpec {
  func initFrom(json: String) throws -> any HybridRecordLabelSpec {
    HybridRecordLabel(try decodeJSON(RecordLabel.self, from: json))
  }
}

extension PartialMusicAsyncProperty_RecordLabel {
  var musicKit: PartialMusicAsyncProperty<RecordLabel> {
    switch self {
    case .latestreleases: return .latestReleases
    case .topreleases: return .topReleases
    }
  }
}
