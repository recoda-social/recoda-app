import MusicKit
import NitroModules

/// `RadioShow`.
final class HybridRadioShow: HybridRadioShowSpec {
  let value: RadioShow

  init(_ value: RadioShow) {
    self.value = value
    super.init()
  }

  var id: String { value.id.rawValue }
  var artwork: (any HybridArtworkSpec)? { value.artwork.map { HybridArtwork($0) } }
  var editorialNotes: EditorialNotes? { value.editorialNotes.map { EditorialNotes($0) } }
  var hostName: String? { value.hostName }
  var name_: String { value.name }
  var url: String? { value.url?.absoluteString }
  var playlists: (any HybridMusicItemCollection_PlaylistSpec)? {
    value.playlists.map { HybridMusicItemCollection_Playlist($0) }
  }
  var description: String { value.description }

  func with(properties: [any HybridPartialMusicAsyncProperty_RadioShowSpec]) throws -> Promise<any HybridRadioShowSpec> {
    let value = self.value
    let properties = properties.compactMap { ($0 as? HybridPartialMusicAsyncProperty_RadioShow)?.value }
    return musicKitPromise { HybridRadioShow(try await value.with(properties)) }
  }

  func withPreferredSource(
    properties: [any HybridPartialMusicAsyncProperty_RadioShowSpec], preferredSource: MusicPropertySource
  ) throws -> Promise<any HybridRadioShowSpec> {
    let value = self.value
    let properties = properties.compactMap { ($0 as? HybridPartialMusicAsyncProperty_RadioShow)?.value }
    return musicKitPromise {
      HybridRadioShow(try await value.with(properties, preferredSource: preferredSource.musicKit))
    }
  }

  func encodeTo() throws -> String { try encodeJSON(value) }
}

/// The static members of `RadioShow`.
final class HybridRadioShow_Static: HybridRadioShow_StaticSpec {
  func initFrom(json: String) throws -> any HybridRadioShowSpec {
    HybridRadioShow(try decodeJSON(RadioShow.self, from: json))
  }
}

/// `PartialMusicAsyncProperty<RadioShow>`.
final class HybridPartialMusicAsyncProperty_RadioShow: HybridPartialMusicAsyncProperty_RadioShowSpec {
  let value: PartialMusicAsyncProperty<RadioShow>

  init(_ value: PartialMusicAsyncProperty<RadioShow>) {
    self.value = value
    super.init()
  }

  var description: String { String(describing: value) }
}

/// The static members of `PartialMusicAsyncProperty<RadioShow>`.
final class HybridPartialMusicAsyncProperty_RadioShow_Static:
  HybridPartialMusicAsyncProperty_RadioShow_StaticSpec
{
  var playlists: any HybridPartialMusicAsyncProperty_RadioShowSpec {
    HybridPartialMusicAsyncProperty_RadioShow(.playlists)
  }
}
