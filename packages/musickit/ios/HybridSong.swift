import MusicKit
import NitroModules

/// `Song`.
final class HybridSong: HybridSongSpec {
  let value: Song

  init(_ value: Song) {
    self.value = value
    super.init()
  }

  var id: String { value.id.rawValue }
  var artwork: (any HybridArtworkSpec)? { value.artwork.map { HybridArtwork($0) } }
  var albumTitle: String? { value.albumTitle }
  var artistName: String { value.artistName }
  var artistURL: String? { value.artistURL?.absoluteString }
  var attribution: String? { value.attribution }
  var audioVariants: [AudioVariant]? { bridgedAudioVariants(value.audioVariants) }
  var composerName: String? { value.composerName }
  var contentRating: ContentRating? { value.contentRating.flatMap { ContentRating($0) } }
  var discNumber: Double? { number(value.discNumber) }
  var duration: Double? { value.duration }
  var editorialNotes: EditorialNotes? { value.editorialNotes.map { EditorialNotes($0) } }
  var endTime: Double? {
    guard #available(iOS 26.4, *) else { return nil }
    return value.endTime
  }
  var genreNames: [String] { value.genreNames }
  var hasLyrics: Bool { value.hasLyrics }
  var isAppleDigitalMaster: Bool? { value.isAppleDigitalMaster }
  var isrc: String? { value.isrc }
  var lastPlayedDate: Date? { value.lastPlayedDate }
  var libraryAddedDate: Date? { value.libraryAddedDate }
  var movementCount: Double? { number(value.movementCount) }
  var movementName: String? { value.movementName }
  var movementNumber: Double? { number(value.movementNumber) }
  var playCount: Double? { number(value.playCount) }
  var previewAssets: [PreviewAsset]? { value.previewAssets?.map { PreviewAsset($0) } }
  var releaseDate: Date? { value.releaseDate }
  var startTime: Double? {
    guard #available(iOS 26.4, *) else { return nil }
    return value.startTime
  }
  var title: String { value.title }
  var trackNumber: Double? { number(value.trackNumber) }
  var url: String? { value.url?.absoluteString }
  var workName: String? { value.workName }
  var albums: (any HybridMusicItemCollection_AlbumSpec)? {
    value.albums.map { HybridMusicItemCollection_Album($0) }
  }
  var artists: (any HybridMusicItemCollection_ArtistSpec)? {
    value.artists.map { HybridMusicItemCollection_Artist($0) }
  }
  var composers: (any HybridMusicItemCollection_ArtistSpec)? {
    value.composers.map { HybridMusicItemCollection_Artist($0) }
  }
  var playParameters: (any HybridPlayParametersSpec)? {
    value.playParameters.map { HybridPlayParameters($0) }
  }
  var genres: (any HybridMusicItemCollection_GenreSpec)? {
    value.genres.map { HybridMusicItemCollection_Genre($0) }
  }
  var station: (any HybridStationSpec)? { value.station.map { HybridStation($0) } }
  var musicVideos: (any HybridMusicItemCollection_MusicVideoSpec)? {
    value.musicVideos.map { HybridMusicItemCollection_MusicVideo($0) }
  }
  var description: String { value.description }

  func with(properties: [PartialMusicAsyncProperty_Song]) throws -> Promise<any HybridSongSpec> {
    let value = self.value
    return musicKitPromise { HybridSong(try await value.with(properties.map(\.musicKit))) }
  }

  func withPreferredSource(
    properties: [PartialMusicAsyncProperty_Song], preferredSource: MusicPropertySource
  ) throws -> Promise<any HybridSongSpec> {
    let value = self.value
    return musicKitPromise {
      HybridSong(
        try await value.with(properties.map(\.musicKit), preferredSource: preferredSource.musicKit))
    }
  }

  func encodeTo() throws -> String { try encodeJSON(value) }
}

/// The static members of `Song`.
final class HybridSong_Static: HybridSong_StaticSpec {
  func initFrom(json: String) throws -> any HybridSongSpec {
    HybridSong(try decodeJSON(Song.self, from: json))
  }
}

extension PartialMusicAsyncProperty_Song {
  var musicKit: PartialMusicAsyncProperty<Song> {
    switch self {
    case .artisturl: return .artistURL
    case .albums: return .albums
    case .artists: return .artists
    case .genres: return .genres
    case .station: return .station
    case .composers: return .composers
    case .musicvideos: return .musicVideos
    case .audiovariants: return .audioVariants
    }
  }
}
