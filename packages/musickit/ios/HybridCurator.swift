import MusicKit
import NitroModules

extension Curator_Kind {
  init?(_ kind: Curator.Kind) {
    switch kind {
    case .editorial: self = .editorial
    case .external: self = .external
    @unknown default: return nil
    }
  }
}

/// `Curator`.
final class HybridCurator: HybridCuratorSpec {
  let value: Curator

  init(_ value: Curator) {
    self.value = value
    super.init()
  }

  var id: String { value.id.rawValue }
  var artwork: (any HybridArtworkSpec)? { value.artwork.map { HybridArtwork($0) } }
  var editorialNotes: EditorialNotes? { value.editorialNotes.map { EditorialNotes($0) } }
  var kind: Curator_Kind? { Curator_Kind(value.kind) }
  var name_: String { value.name }
  var url: String? { value.url?.absoluteString }
  var playlists: (any HybridMusicItemCollection_PlaylistSpec)? {
    value.playlists.map { HybridMusicItemCollection_Playlist($0) }
  }
  var description: String { value.description }

  func with(properties: [any HybridPartialMusicAsyncProperty_CuratorSpec]) throws -> Promise<any HybridCuratorSpec> {
    let value = self.value
    let properties = properties.compactMap { ($0 as? HybridPartialMusicAsyncProperty_Curator)?.value }
    return musicKitPromise { HybridCurator(try await value.with(properties)) }
  }

  func withPreferredSource(
    properties: [any HybridPartialMusicAsyncProperty_CuratorSpec], preferredSource: MusicPropertySource
  ) throws -> Promise<any HybridCuratorSpec> {
    let value = self.value
    let properties = properties.compactMap { ($0 as? HybridPartialMusicAsyncProperty_Curator)?.value }
    return musicKitPromise {
      HybridCurator(try await value.with(properties, preferredSource: preferredSource.musicKit))
    }
  }

  func encodeTo() throws -> String { try encodeJSON(value) }
}

/// The static members of `Curator`.
final class HybridCurator_Static: HybridCurator_StaticSpec {
  func initFrom(json: String) throws -> any HybridCuratorSpec {
    HybridCurator(try decodeJSON(Curator.self, from: json))
  }
}

/// `PartialMusicAsyncProperty<Curator>`.
final class HybridPartialMusicAsyncProperty_Curator: HybridPartialMusicAsyncProperty_CuratorSpec {
  let value: PartialMusicAsyncProperty<Curator>

  init(_ value: PartialMusicAsyncProperty<Curator>) {
    self.value = value
    super.init()
  }

  var description: String { String(describing: value) }
}

/// The static members of `PartialMusicAsyncProperty<Curator>`.
final class HybridPartialMusicAsyncProperty_Curator_Static:
  HybridPartialMusicAsyncProperty_Curator_StaticSpec
{
  var playlists: any HybridPartialMusicAsyncProperty_CuratorSpec {
    HybridPartialMusicAsyncProperty_Curator(.playlists)
  }
}
