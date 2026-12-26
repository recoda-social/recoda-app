import MusicKit
import NitroModules

extension MusicCatalogChartKind {
  init?(_ kind: MusicKit.MusicCatalogChartKind) {
    switch kind {
    case .mostPlayed: self = .mostplayed
    case .cityTop: self = .citytop
    case .dailyGlobalTop: self = .dailyglobaltop
    @unknown default: return nil
    }
  }

  var musicKit: MusicKit.MusicCatalogChartKind {
    switch self {
    case .mostplayed: return .mostPlayed
    case .citytop: return .cityTop
    case .dailyglobaltop: return .dailyGlobalTop
    }
  }
}

extension MusicCatalogChartRequestable_Type {
  init?(_ type: any MusicCatalogChartRequestable.Type) {
    switch ObjectIdentifier(type) {
    case ObjectIdentifier(Album.self): self = .album
    case ObjectIdentifier(MusicVideo.self): self = .musicvideo
    case ObjectIdentifier(Playlist.self): self = .playlist
    case ObjectIdentifier(Song.self): self = .song
    default: return nil
    }
  }

  var musicKit: any MusicCatalogChartRequestable.Type {
    switch self {
    case .album: return Album.self
    case .musicvideo: return MusicVideo.self
    case .playlist: return Playlist.self
    case .song: return Song.self
    }
  }
}

/// `MusicCatalogChart<Album>`.
final class HybridMusicCatalogChart_Album: HybridMusicCatalogChart_AlbumSpec {
  let value: MusicCatalogChart<Album>

  init(_ value: MusicCatalogChart<Album>) {
    self.value = value
    super.init()
  }

  var id: String { value.id }
  var kind: MusicCatalogChartKind? { MusicCatalogChartKind(value.kind) }
  var title: String { value.title }
  var items: any HybridMusicItemCollection_AlbumSpec { HybridMusicItemCollection_Album(value.items) }
  var description: String { value.description }
}

/// `MusicCatalogChart<MusicVideo>`.
final class HybridMusicCatalogChart_MusicVideo: HybridMusicCatalogChart_MusicVideoSpec {
  let value: MusicCatalogChart<MusicVideo>

  init(_ value: MusicCatalogChart<MusicVideo>) {
    self.value = value
    super.init()
  }

  var id: String { value.id }
  var kind: MusicCatalogChartKind? { MusicCatalogChartKind(value.kind) }
  var title: String { value.title }
  var items: any HybridMusicItemCollection_MusicVideoSpec { HybridMusicItemCollection_MusicVideo(value.items) }
  var description: String { value.description }
}

/// `MusicCatalogChart<Playlist>`.
final class HybridMusicCatalogChart_Playlist: HybridMusicCatalogChart_PlaylistSpec {
  let value: MusicCatalogChart<Playlist>

  init(_ value: MusicCatalogChart<Playlist>) {
    self.value = value
    super.init()
  }

  var id: String { value.id }
  var kind: MusicCatalogChartKind? { MusicCatalogChartKind(value.kind) }
  var title: String { value.title }
  var items: any HybridMusicItemCollection_PlaylistSpec { HybridMusicItemCollection_Playlist(value.items) }
  var description: String { value.description }
}

/// `MusicCatalogChart<Song>`.
final class HybridMusicCatalogChart_Song: HybridMusicCatalogChart_SongSpec {
  let value: MusicCatalogChart<Song>

  init(_ value: MusicCatalogChart<Song>) {
    self.value = value
    super.init()
  }

  var id: String { value.id }
  var kind: MusicCatalogChartKind? { MusicCatalogChartKind(value.kind) }
  var title: String { value.title }
  var items: any HybridMusicItemCollection_SongSpec { HybridMusicItemCollection_Song(value.items) }
  var description: String { value.description }
}

/// `MusicCatalogChartsResponse`.
final class HybridMusicCatalogChartsResponse: HybridMusicCatalogChartsResponseSpec {
  let value: MusicCatalogChartsResponse

  init(_ value: MusicCatalogChartsResponse) {
    self.value = value
    super.init()
  }

  var albumCharts: [any HybridMusicCatalogChart_AlbumSpec] {
    value.albumCharts.map { HybridMusicCatalogChart_Album($0) }
  }
  var musicVideoCharts: [any HybridMusicCatalogChart_MusicVideoSpec] {
    value.musicVideoCharts.map { HybridMusicCatalogChart_MusicVideo($0) }
  }
  var playlistCharts: [any HybridMusicCatalogChart_PlaylistSpec] {
    value.playlistCharts.map { HybridMusicCatalogChart_Playlist($0) }
  }
  var songCharts: [any HybridMusicCatalogChart_SongSpec] {
    value.songCharts.map { HybridMusicCatalogChart_Song($0) }
  }
  var description: String { value.description }
}

/// `MusicCatalogChartsRequest`.
final class HybridMusicCatalogChartsRequest: HybridMusicCatalogChartsRequestSpec {
  private var value: MusicCatalogChartsRequest

  init(_ value: MusicCatalogChartsRequest) {
    self.value = value
    super.init()
  }

  var genre: (any HybridGenreSpec)? { value.genre.map { HybridGenre($0) } }
  var kinds: [MusicCatalogChartKind] { value.kinds.compactMap { MusicCatalogChartKind($0) } }
  var types: [MusicCatalogChartRequestable_Type] {
    value.types.compactMap { MusicCatalogChartRequestable_Type($0) }
  }

  var limit: Double? {
    get { number(value.limit) }
    set { value.limit = newValue.map { Int($0) } }
  }

  var offset: Double? {
    get { number(value.offset) }
    set { value.offset = newValue.map { Int($0) } }
  }

  func response() throws -> Promise<any HybridMusicCatalogChartsResponseSpec> {
    let value = self.value
    return musicKitPromise { HybridMusicCatalogChartsResponse(try await value.response()) }
  }
}

/// The initializer of `MusicCatalogChartsRequest`.
final class HybridMusicCatalogChartsRequest_Static: HybridMusicCatalogChartsRequest_StaticSpec {
  func init_(
    genre: (any HybridGenreSpec)?, kinds: [MusicCatalogChartKind],
    types: [MusicCatalogChartRequestable_Type]
  ) throws -> any HybridMusicCatalogChartsRequestSpec {
    var genreValue: Genre?
    if let genre {
      guard let value = (genre as? HybridGenre)?.value else {
        throw unsupportedArgument("MusicCatalogChartsRequest.init(genre:)")
      }
      genreValue = value
    }
    return HybridMusicCatalogChartsRequest(
      MusicCatalogChartsRequest(
        genre: genreValue, kinds: kinds.map(\.musicKit), types: types.map(\.musicKit)))
  }
}
