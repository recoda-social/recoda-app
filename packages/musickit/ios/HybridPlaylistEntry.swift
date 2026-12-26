import MusicKit
import NitroModules

/// `Playlist.Entry`.
final class HybridPlaylist_Entry: HybridPlaylist_EntrySpec {
  let value: Playlist.Entry

  init(_ value: Playlist.Entry) {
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
  var genreNames: [String] { value.genreNames }
  var lastPlayedDate: Date? { value.lastPlayedDate }
  var libraryAddedDate: Date? { value.libraryAddedDate }
  var playCount: Double? { number(value.playCount) }
  var isrc: String? { value.isrc }
  var item: (any HybridPlaylist_Entry_ItemSpec)? {
    value.item.map { HybridPlaylist_Entry_Item($0) }
  }
  var playParameters: (any HybridPlayParametersSpec)? {
    value.playParameters.map { HybridPlayParameters($0) }
  }
  var position: Double { Double(value.position) }
  var previewAssets: [PreviewAsset]? { value.previewAssets?.map { PreviewAsset($0) } }
  var releaseDate: Date? { value.releaseDate }
  var title: String { value.title }
  var url: String? { value.url?.absoluteString }
  var description: String { value.description }

  func encodeTo() throws -> String { try encodeJSON(value) }
}

/// The static members of `Playlist.Entry`.
final class HybridPlaylist_Entry_Static: HybridPlaylist_Entry_StaticSpec {
  func initFrom(json: String) throws -> any HybridPlaylist_EntrySpec {
    HybridPlaylist_Entry(try decodeJSON(Playlist.Entry.self, from: json))
  }
}

/// `Playlist.Entry.Item`.
final class HybridPlaylist_Entry_Item: HybridPlaylist_Entry_ItemSpec {
  let value: Playlist.Entry.Item

  init(_ value: Playlist.Entry.Item) {
    self.value = value
    super.init()
  }

  var case_: Playlist_Entry_Item_Case {
    switch value {
    case .musicVideo: return .musicvideo
    case .song: return .song
    @unknown default: return .unknown
    }
  }

  var musicVideo: (any HybridMusicVideoSpec)? {
    if case .musicVideo(let item) = value { return HybridMusicVideo(item) }
    return nil
  }

  var song: (any HybridSongSpec)? {
    if case .song(let item) = value { return HybridSong(item) }
    return nil
  }

  var id: String { value.id.rawValue }
  var artwork: (any HybridArtworkSpec)? { value.artwork.map { HybridArtwork($0) } }
  var albumTitle: String? { value.albumTitle }
  var artistName: String { value.artistName }
  var artistURL: String? { value.artistURL?.absoluteString }
  var contentRating: ContentRating? { value.contentRating.flatMap { ContentRating($0) } }
  var duration: Double? { value.duration }
  var editorialNotes: EditorialNotes? { value.editorialNotes.map { EditorialNotes($0) } }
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
  var title: String { value.title }
  var url: String? { value.url?.absoluteString }
  var description: String { value.description }

  func encodeTo() throws -> String { try encodeJSON(value) }
}

/// The static members of `Playlist.Entry.Item`.
final class HybridPlaylist_Entry_Item_Static: HybridPlaylist_Entry_Item_StaticSpec {
  func initFrom(json: String) throws -> any HybridPlaylist_Entry_ItemSpec {
    HybridPlaylist_Entry_Item(try decodeJSON(Playlist.Entry.Item.self, from: json))
  }
}
