import MusicKit
import NitroModules

/// `Track`.
final class HybridTrack: HybridTrackSpec {
  let value: Track

  init(_ value: Track) {
    self.value = value
    super.init()
  }

  var case_: Track_Case {
    switch value {
    case .song: return .song
    case .musicVideo: return .musicvideo
    @unknown default: return .unknown
    }
  }

  var song: (any HybridSongSpec)? {
    if case .song(let item) = value { return HybridSong(item) }
    return nil
  }

  var musicVideo: (any HybridMusicVideoSpec)? {
    if case .musicVideo(let item) = value { return HybridMusicVideo(item) }
    return nil
  }

  var id: String { value.id.rawValue }
  var artwork: (any HybridArtworkSpec)? { value.artwork.map { HybridArtwork($0) } }
  var albumTitle: String? { value.albumTitle }
  var artistName: String { value.artistName }
  var artistURL: String? { value.artistURL?.absoluteString }
  var contentRating: ContentRating? { value.contentRating.flatMap { ContentRating($0) } }
  var discNumber: Double? { number(value.discNumber) }
  var duration: Double? { value.duration }
  var editorialNotes: EditorialNotes? { value.editorialNotes.map { EditorialNotes($0) } }
  var endTime: Double? {
    guard #available(iOS 26.4, *) else { return nil }
    return value.endTime
  }
  var genreNames: [String] { value.genreNames }
  var lastPlayedDate: Date? { value.lastPlayedDate }
  var libraryAddedDate: Date? { value.libraryAddedDate }
  var isrc: String? { value.isrc }
  var playCount: Double? { number(value.playCount) }
  var playParameters: (any HybridPlayParametersSpec)? {
    value.playParameters.map { HybridPlayParameters($0) }
  }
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
  var genres: (any HybridMusicItemCollection_GenreSpec)? {
    value.genres.map { HybridMusicItemCollection_Genre($0) }
  }
  var description: String { value.description }

  func encodeTo() throws -> String { try encodeJSON(value) }
}

/// The static members of `Track`.
final class HybridTrack_Static: HybridTrack_StaticSpec {
  func initFrom(json: String) throws -> any HybridTrackSpec {
    HybridTrack(try decodeJSON(Track.self, from: json))
  }
}
