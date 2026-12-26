import MusicKit
import NitroModules

/// `RecentlyPlayedMusicItem`.
final class HybridRecentlyPlayedMusicItem: HybridRecentlyPlayedMusicItemSpec {
  let value: RecentlyPlayedMusicItem

  init(_ value: RecentlyPlayedMusicItem) {
    self.value = value
    super.init()
  }

  var case_: RecentlyPlayedMusicItem_Case {
    switch value {
    case .album: return .album
    case .playlist: return .playlist
    case .station: return .station
    @unknown default: return .unknown
    }
  }

  var album: (any HybridAlbumSpec)? {
    if case .album(let item) = value { return HybridAlbum(item) }
    return nil
  }

  var playlist: (any HybridPlaylistSpec)? {
    if case .playlist(let item) = value { return HybridPlaylist(item) }
    return nil
  }

  var station: (any HybridStationSpec)? {
    if case .station(let item) = value { return HybridStation(item) }
    return nil
  }

  var id: String { value.id.rawValue }
  var artwork: (any HybridArtworkSpec)? { value.artwork.map { HybridArtwork($0) } }
  var playParameters: (any HybridPlayParametersSpec)? {
    value.playParameters.map { HybridPlayParameters($0) }
  }
  var title: String { value.title }
  var subtitle: String? { value.subtitle }
  var description: String { value.description }

  func encodeTo() throws -> String { try encodeJSON(value) }
}

/// The static members of `RecentlyPlayedMusicItem`.
final class HybridRecentlyPlayedMusicItem_Static: HybridRecentlyPlayedMusicItem_StaticSpec {
  func initFrom(json: String) throws -> any HybridRecentlyPlayedMusicItemSpec {
    HybridRecentlyPlayedMusicItem(try decodeJSON(RecentlyPlayedMusicItem.self, from: json))
  }
}
