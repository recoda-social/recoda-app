import MusicKit
import NitroModules

/// `Album`.
final class HybridAlbum: HybridAlbumSpec {
  let value: Album

  init(_ value: Album) {
    self.value = value
    super.init()
  }

  var id: String { value.id.rawValue }
  var artwork: (any HybridArtworkSpec)? { value.artwork.map { HybridArtwork($0) } }
  var artistName: String { value.artistName }
  var artistURL: String? { value.artistURL?.absoluteString }
  var audioVariants: [AudioVariant]? { bridgedAudioVariants(value.audioVariants) }
  var contentRating: ContentRating? { value.contentRating.flatMap { ContentRating($0) } }
  var copyright: String? { value.copyright }
  var editorialNotes: EditorialNotes? { value.editorialNotes.map { EditorialNotes($0) } }
  var genreNames: [String] { value.genreNames }
  var isAppleDigitalMaster: Bool? { value.isAppleDigitalMaster }
  var isCompilation: Bool? { value.isCompilation }
  var isComplete: Bool? { value.isComplete }
  var isSingle: Bool? { value.isSingle }
  var lastPlayedDate: Date? { value.lastPlayedDate }
  var libraryAddedDate: Date? { value.libraryAddedDate }
  var recordLabelName: String? { value.recordLabelName }
  var releaseDate: Date? { value.releaseDate }
  var title: String { value.title }
  var trackCount: Double { Double(value.trackCount) }
  var upc: String? { value.upc }
  var url: String? { value.url?.absoluteString }
  var artists: (any HybridMusicItemCollection_ArtistSpec)? {
    value.artists.map { HybridMusicItemCollection_Artist($0) }
  }
  var appearsOn: (any HybridMusicItemCollection_PlaylistSpec)? {
    value.appearsOn.map { HybridMusicItemCollection_Playlist($0) }
  }
  var otherVersions: (any HybridMusicItemCollection_AlbumSpec)? {
    value.otherVersions.map { HybridMusicItemCollection_Album($0) }
  }
  var relatedAlbums: (any HybridMusicItemCollection_AlbumSpec)? {
    value.relatedAlbums.map { HybridMusicItemCollection_Album($0) }
  }
  var playParameters: (any HybridPlayParametersSpec)? {
    value.playParameters.map { HybridPlayParameters($0) }
  }
  var genres: (any HybridMusicItemCollection_GenreSpec)? {
    value.genres.map { HybridMusicItemCollection_Genre($0) }
  }
  var tracks: (any HybridMusicItemCollection_TrackSpec)? {
    value.tracks.map { HybridMusicItemCollection_Track($0) }
  }
  var recordLabels: (any HybridMusicItemCollection_RecordLabelSpec)? {
    value.recordLabels.map { HybridMusicItemCollection_RecordLabel($0) }
  }
  var relatedVideos: (any HybridMusicItemCollection_MusicVideoSpec)? {
    value.relatedVideos.map { HybridMusicItemCollection_MusicVideo($0) }
  }
  var description: String { value.description }

  func with(properties: [PartialMusicAsyncProperty_Album]) throws -> Promise<any HybridAlbumSpec> {
    let value = self.value
    return musicKitPromise { HybridAlbum(try await value.with(properties.map(\.musicKit))) }
  }

  func withPreferredSource(
    properties: [PartialMusicAsyncProperty_Album], preferredSource: MusicPropertySource
  ) throws -> Promise<any HybridAlbumSpec> {
    let value = self.value
    return musicKitPromise {
      HybridAlbum(
        try await value.with(properties.map(\.musicKit), preferredSource: preferredSource.musicKit))
    }
  }

  func encodeTo() throws -> String { try encodeJSON(value) }
}

/// The static members of `Album`.
final class HybridAlbum_Static: HybridAlbum_StaticSpec {
  func initFrom(json: String) throws -> any HybridAlbumSpec {
    HybridAlbum(try decodeJSON(Album.self, from: json))
  }
}

extension PartialMusicAsyncProperty_Album {
  var musicKit: PartialMusicAsyncProperty<Album> {
    switch self {
    case .artisturl: return .artistURL
    case .artists: return .artists
    case .genres: return .genres
    case .tracks: return .tracks
    case .recordlabels: return .recordLabels
    case .appearson: return .appearsOn
    case .otherversions: return .otherVersions
    case .relatedalbums: return .relatedAlbums
    case .relatedvideos: return .relatedVideos
    case .audiovariants: return .audioVariants
    }
  }
}
