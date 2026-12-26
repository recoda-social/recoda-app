import MusicKit
import NitroModules

/// `MusicVideo`.
final class HybridMusicVideo: HybridMusicVideoSpec {
  let value: MusicVideo

  init(_ value: MusicVideo) {
    self.value = value
    super.init()
  }

  var id: String { value.id.rawValue }
  var artwork: (any HybridArtworkSpec)? { value.artwork.map { HybridArtwork($0) } }
  var albumTitle: String? { value.albumTitle }
  var artistName: String { value.artistName }
  var artistURL: String? { value.artistURL?.absoluteString }
  var contentRating: ContentRating? { value.contentRating.flatMap { ContentRating($0) } }
  var duration: Double? { value.duration }
  var editorialNotes: EditorialNotes? { value.editorialNotes.map { EditorialNotes($0) } }
  var endTime: Double? {
    guard #available(iOS 26.4, *) else { return nil }
    return value.endTime
  }
  var genreNames: [String] { value.genreNames }
  var has4K: Bool? { value.has4K }
  var hasHDR: Bool? { value.hasHDR }
  var isPreview: Bool { value.isPreview }
  var isrc: String? { value.isrc }
  var lastPlayedDate: Date? { value.lastPlayedDate }
  var libraryAddedDate: Date? { value.libraryAddedDate }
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
  var songs: (any HybridMusicItemCollection_SongSpec)? {
    value.songs.map { HybridMusicItemCollection_Song($0) }
  }
  var moreByArtist: (any HybridMusicItemCollection_MusicVideoSpec)? {
    value.moreByArtist.map { HybridMusicItemCollection_MusicVideo($0) }
  }
  var moreInGenre: (any HybridMusicItemCollection_MusicVideoSpec)? {
    value.moreInGenre.map { HybridMusicItemCollection_MusicVideo($0) }
  }
  var description: String { value.description }

  func with(properties: [PartialMusicAsyncProperty_MusicVideo]) throws -> Promise<any HybridMusicVideoSpec> {
    let value = self.value
    let properties = properties.map(\.musicKit)
    return musicKitPromise { HybridMusicVideo(try await value.with(properties)) }
  }

  func withPreferredSource(
    properties: [PartialMusicAsyncProperty_MusicVideo], preferredSource: MusicPropertySource
  ) throws -> Promise<any HybridMusicVideoSpec> {
    let value = self.value
    let properties = properties.map(\.musicKit)
    return musicKitPromise {
      HybridMusicVideo(try await value.with(properties, preferredSource: preferredSource.musicKit))
    }
  }

  func encodeTo() throws -> String { try encodeJSON(value) }
}

/// The static members of `MusicVideo`.
final class HybridMusicVideo_Static: HybridMusicVideo_StaticSpec {
  func initFrom(json: String) throws -> any HybridMusicVideoSpec {
    HybridMusicVideo(try decodeJSON(MusicVideo.self, from: json))
  }
}

extension PartialMusicAsyncProperty_MusicVideo {
  var musicKit: PartialMusicAsyncProperty<MusicVideo> {
    switch self {
    case .artisturl: return .artistURL
    case .albums: return .albums
    case .artists: return .artists
    case .genres: return .genres
    case .songs: return .songs
    case .morebyartist: return .moreByArtist
    case .moreingenre: return .moreInGenre
    }
  }
}
