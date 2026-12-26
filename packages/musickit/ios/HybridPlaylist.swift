import MusicKit
import NitroModules

/// `Playlist`.
final class HybridPlaylist: HybridPlaylistSpec {
  let value: Playlist

  init(_ value: Playlist) {
    self.value = value
    super.init()
  }

  var id: String { value.id.rawValue }
  var artwork: (any HybridArtworkSpec)? { value.artwork.map { HybridArtwork($0) } }
  var curatorName: String? { value.curatorName }
  var isChart: Bool? { value.isChart }
  var kind: Playlist_Kind? { value.kind.flatMap { Playlist_Kind($0) } }
  var lastModifiedDate: Date? { value.lastModifiedDate }
  var lastPlayedDate: Date? { value.lastPlayedDate }
  var libraryAddedDate: Date? { value.libraryAddedDate }
  /// `name` (HybridObject has its own `name`, docs/adr/0032).
  var name_: String { value.name }
  var shortDescription: String? { value.shortDescription }
  var standardDescription: String? { value.standardDescription }
  var url: String? { value.url?.absoluteString }
  var featuredArtists: (any HybridMusicItemCollection_ArtistSpec)? {
    value.featuredArtists.map { HybridMusicItemCollection_Artist($0) }
  }
  var moreByCurator: (any HybridMusicItemCollection_PlaylistSpec)? {
    value.moreByCurator.map { HybridMusicItemCollection_Playlist($0) }
  }
  var playParameters: (any HybridPlayParametersSpec)? {
    value.playParameters.map { HybridPlayParameters($0) }
  }
  var curator: (any HybridCuratorSpec)? { value.curator.map { HybridCurator($0) } }
  var entries: (any HybridMusicItemCollection_Playlist_EntrySpec)? {
    value.entries.map { HybridMusicItemCollection_Playlist_Entry($0) }
  }
  var radioShow: (any HybridRadioShowSpec)? { value.radioShow.map { HybridRadioShow($0) } }
  var tracks: (any HybridMusicItemCollection_TrackSpec)? {
    value.tracks.map { HybridMusicItemCollection_Track($0) }
  }
  var description: String { value.description }

  func with(properties: [PartialMusicAsyncProperty_Playlist]) throws -> Promise<
    any HybridPlaylistSpec
  > {
    let value = self.value
    return musicKitPromise { HybridPlaylist(try await value.with(properties.map(\.musicKit))) }
  }

  func withPreferredSource(
    properties: [PartialMusicAsyncProperty_Playlist], preferredSource: MusicPropertySource
  ) throws -> Promise<any HybridPlaylistSpec> {
    let value = self.value
    return musicKitPromise {
      HybridPlaylist(
        try await value.with(properties.map(\.musicKit), preferredSource: preferredSource.musicKit))
    }
  }

  func encodeTo() throws -> String { try encodeJSON(value) }
}

/// The static members of `Playlist`.
final class HybridPlaylist_Static: HybridPlaylist_StaticSpec {
  func initFrom(json: String) throws -> any HybridPlaylistSpec {
    HybridPlaylist(try decodeJSON(Playlist.self, from: json))
  }
}

extension PartialMusicAsyncProperty_Playlist {
  var musicKit: PartialMusicAsyncProperty<Playlist> {
    switch self {
    case .tracks: return .tracks
    case .featuredartists: return .featuredArtists
    case .morebycurator: return .moreByCurator
    case .curator: return .curator
    case .entries: return .entries
    case .radioshow: return .radioShow
    }
  }
}
