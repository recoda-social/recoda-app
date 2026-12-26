import MusicKit
import NitroModules

/// `Artist`.
final class HybridArtist: HybridArtistSpec {
  let value: Artist

  init(_ value: Artist) {
    self.value = value
    super.init()
  }

  var id: String { value.id.rawValue }
  var artwork: (any HybridArtworkSpec)? { value.artwork.map { HybridArtwork($0) } }
  var editorialNotes: EditorialNotes? { value.editorialNotes.map { EditorialNotes($0) } }
  var genreNames: [String]? { value.genreNames }
  var libraryAddedDate: Date? { value.libraryAddedDate }
  /// `name` (HybridObject has its own `name`, docs/adr/0032).
  var name_: String { value.name }
  var url: String? { value.url?.absoluteString }
  var albums: (any HybridMusicItemCollection_AlbumSpec)? {
    value.albums.map { HybridMusicItemCollection_Album($0) }
  }
  var playlists: (any HybridMusicItemCollection_PlaylistSpec)? {
    value.playlists.map { HybridMusicItemCollection_Playlist($0) }
  }
  var appearsOnAlbums: (any HybridMusicItemCollection_AlbumSpec)? {
    value.appearsOnAlbums.map { HybridMusicItemCollection_Album($0) }
  }
  var compilationAlbums: (any HybridMusicItemCollection_AlbumSpec)? {
    value.compilationAlbums.map { HybridMusicItemCollection_Album($0) }
  }
  var featuredAlbums: (any HybridMusicItemCollection_AlbumSpec)? {
    value.featuredAlbums.map { HybridMusicItemCollection_Album($0) }
  }
  var featuredPlaylists: (any HybridMusicItemCollection_PlaylistSpec)? {
    value.featuredPlaylists.map { HybridMusicItemCollection_Playlist($0) }
  }
  var fullAlbums: (any HybridMusicItemCollection_AlbumSpec)? {
    value.fullAlbums.map { HybridMusicItemCollection_Album($0) }
  }
  var latestRelease: (any HybridAlbumSpec)? { value.latestRelease.map { HybridAlbum($0) } }
  var liveAlbums: (any HybridMusicItemCollection_AlbumSpec)? {
    value.liveAlbums.map { HybridMusicItemCollection_Album($0) }
  }
  var similarArtists: (any HybridMusicItemCollection_ArtistSpec)? {
    value.similarArtists.map { HybridMusicItemCollection_Artist($0) }
  }
  var singles: (any HybridMusicItemCollection_AlbumSpec)? {
    value.singles.map { HybridMusicItemCollection_Album($0) }
  }
  var topSongs: (any HybridMusicItemCollection_SongSpec)? {
    value.topSongs.map { HybridMusicItemCollection_Song($0) }
  }
  var genres: (any HybridMusicItemCollection_GenreSpec)? {
    value.genres.map { HybridMusicItemCollection_Genre($0) }
  }
  var musicVideos: (any HybridMusicItemCollection_MusicVideoSpec)? {
    value.musicVideos.map { HybridMusicItemCollection_MusicVideo($0) }
  }
  var station: (any HybridStationSpec)? { value.station.map { HybridStation($0) } }
  var topMusicVideos: (any HybridMusicItemCollection_MusicVideoSpec)? {
    value.topMusicVideos.map { HybridMusicItemCollection_MusicVideo($0) }
  }
  var description: String { value.description }

  func with(properties: [PartialMusicAsyncProperty_Artist]) throws -> Promise<any HybridArtistSpec> {
    let value = self.value
    return musicKitPromise { HybridArtist(try await value.with(properties.map(\.musicKit))) }
  }

  func withPreferredSource(
    properties: [PartialMusicAsyncProperty_Artist], preferredSource: MusicPropertySource
  ) throws -> Promise<any HybridArtistSpec> {
    let value = self.value
    return musicKitPromise {
      HybridArtist(
        try await value.with(properties.map(\.musicKit), preferredSource: preferredSource.musicKit))
    }
  }

  func encodeTo() throws -> String { try encodeJSON(value) }
}

/// The static members of `Artist`.
final class HybridArtist_Static: HybridArtist_StaticSpec {
  func initFrom(json: String) throws -> any HybridArtistSpec {
    HybridArtist(try decodeJSON(Artist.self, from: json))
  }
}

extension PartialMusicAsyncProperty_Artist {
  var musicKit: PartialMusicAsyncProperty<Artist> {
    switch self {
    case .albums: return .albums
    case .genres: return .genres
    case .musicvideos: return .musicVideos
    case .playlists: return .playlists
    case .station: return .station
    case .appearsonalbums: return .appearsOnAlbums
    case .compilationalbums: return .compilationAlbums
    case .featuredalbums: return .featuredAlbums
    case .featuredplaylists: return .featuredPlaylists
    case .fullalbums: return .fullAlbums
    case .latestrelease: return .latestRelease
    case .livealbums: return .liveAlbums
    case .similarartists: return .similarArtists
    case .singles: return .singles
    case .topmusicvideos: return .topMusicVideos
    case .topsongs: return .topSongs
    }
  }
}
