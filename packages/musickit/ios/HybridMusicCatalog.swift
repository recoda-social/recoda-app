import MusicKit
import NitroModules

// MARK: - MusicCatalogSearchRequest

extension MusicCatalogSearchable_Type {
  init?(_ type: any MusicCatalogSearchable.Type) {
    switch ObjectIdentifier(type) {
    case ObjectIdentifier(Song.self): self = .song
    case ObjectIdentifier(Album.self): self = .album
    case ObjectIdentifier(Artist.self): self = .artist
    case ObjectIdentifier(Playlist.self): self = .playlist
    case ObjectIdentifier(Curator.self): self = .curator
    case ObjectIdentifier(MusicVideo.self): self = .musicvideo
    case ObjectIdentifier(RadioShow.self): self = .radioshow
    case ObjectIdentifier(RecordLabel.self): self = .recordlabel
    case ObjectIdentifier(Station.self): self = .station
    default: return nil
    }
  }

  var musicKit: any MusicCatalogSearchable.Type {
    switch self {
    case .song: return Song.self
    case .album: return Album.self
    case .artist: return Artist.self
    case .playlist: return Playlist.self
    case .curator: return Curator.self
    case .musicvideo: return MusicVideo.self
    case .radioshow: return RadioShow.self
    case .recordlabel: return RecordLabel.self
    case .station: return Station.self
    }
  }
}

/// `MusicCatalogSearchRequest`.
final class HybridMusicCatalogSearchRequest: HybridMusicCatalogSearchRequestSpec {
  private var value: MusicCatalogSearchRequest

  init(_ value: MusicCatalogSearchRequest) {
    self.value = value
    super.init()
  }

  var term: String { value.term }
  var types: [MusicCatalogSearchable_Type] {
    value.types.compactMap { MusicCatalogSearchable_Type($0) }
  }

  var limit: Double? {
    get { number(value.limit) }
    set { value.limit = newValue.map { Int($0) } }
  }

  var offset: Double? {
    get { number(value.offset) }
    set { value.offset = newValue.map { Int($0) } }
  }

  var includeTopResults: Bool {
    get { value.includeTopResults }
    set { value.includeTopResults = newValue }
  }

  func response() throws -> Promise<any HybridMusicCatalogSearchResponseSpec> {
    let value = self.value
    return musicKitPromise { HybridMusicCatalogSearchResponse(try await value.response()) }
  }
}

/// The static members of `MusicCatalogSearchRequest`.
final class HybridMusicCatalogSearchRequest_Static: HybridMusicCatalogSearchRequest_StaticSpec {
  func init_(term: String, types: [MusicCatalogSearchable_Type]) throws
    -> any HybridMusicCatalogSearchRequestSpec
  {
    HybridMusicCatalogSearchRequest(
      MusicCatalogSearchRequest(term: term, types: types.map(\.musicKit)))
  }
}

// MARK: - MusicCatalogSearchResponse

/// `MusicCatalogSearchResponse`.
final class HybridMusicCatalogSearchResponse: HybridMusicCatalogSearchResponseSpec {
  let value: MusicCatalogSearchResponse

  init(_ value: MusicCatalogSearchResponse) {
    self.value = value
    super.init()
  }

  var albums: any HybridMusicItemCollection_AlbumSpec {
    HybridMusicItemCollection_Album(value.albums)
  }
  var artists: any HybridMusicItemCollection_ArtistSpec {
    HybridMusicItemCollection_Artist(value.artists)
  }
  var curators: any HybridMusicItemCollection_CuratorSpec {
    HybridMusicItemCollection_Curator(value.curators)
  }
  var musicVideos: any HybridMusicItemCollection_MusicVideoSpec {
    HybridMusicItemCollection_MusicVideo(value.musicVideos)
  }
  var playlists: any HybridMusicItemCollection_PlaylistSpec {
    HybridMusicItemCollection_Playlist(value.playlists)
  }
  var radioShows: any HybridMusicItemCollection_RadioShowSpec {
    HybridMusicItemCollection_RadioShow(value.radioShows)
  }
  var recordLabels: any HybridMusicItemCollection_RecordLabelSpec {
    HybridMusicItemCollection_RecordLabel(value.recordLabels)
  }
  var songs: any HybridMusicItemCollection_SongSpec {
    HybridMusicItemCollection_Song(value.songs)
  }
  var stations: any HybridMusicItemCollection_StationSpec {
    HybridMusicItemCollection_Station(value.stations)
  }
  var topResults: any HybridMusicItemCollection_MusicCatalogSearchResponse_TopResultSpec {
    HybridMusicItemCollection_MusicCatalogSearchResponse_TopResult(value.topResults)
  }
  var description: String { value.description }
}

/// `MusicCatalogSearchResponse.TopResult`.
final class HybridMusicCatalogSearchResponse_TopResult:
  HybridMusicCatalogSearchResponse_TopResultSpec
{
  let value: MusicCatalogSearchResponse.TopResult

  init(_ value: MusicCatalogSearchResponse.TopResult) {
    self.value = value
    super.init()
  }

  var case_: MusicCatalogSearchResponse_TopResult_Case {
    switch value {
    case .album: return .album
    case .artist: return .artist
    case .curator: return .curator
    case .musicVideo: return .musicvideo
    case .playlist: return .playlist
    case .radioShow: return .radioshow
    case .recordLabel: return .recordlabel
    case .song: return .song
    case .station: return .station
    @unknown default: return .unknown
    }
  }

  var id: String { value.id.rawValue }
  var title: String { value.title }
  var artwork: (any HybridArtworkSpec)? { value.artwork.map { HybridArtwork($0) } }

  var album: (any HybridAlbumSpec)? {
    if case .album(let item) = value { return HybridAlbum(item) }
    return nil
  }

  var artist: (any HybridArtistSpec)? {
    if case .artist(let item) = value { return HybridArtist(item) }
    return nil
  }

  var curator: (any HybridCuratorSpec)? {
    if case .curator(let item) = value { return HybridCurator(item) }
    return nil
  }

  var musicVideo: (any HybridMusicVideoSpec)? {
    if case .musicVideo(let item) = value { return HybridMusicVideo(item) }
    return nil
  }

  var playlist: (any HybridPlaylistSpec)? {
    if case .playlist(let item) = value { return HybridPlaylist(item) }
    return nil
  }

  var radioShow: (any HybridRadioShowSpec)? {
    if case .radioShow(let item) = value { return HybridRadioShow(item) }
    return nil
  }

  var recordLabel: (any HybridRecordLabelSpec)? {
    if case .recordLabel(let item) = value { return HybridRecordLabel(item) }
    return nil
  }

  var song: (any HybridSongSpec)? {
    if case .song(let item) = value { return HybridSong(item) }
    return nil
  }

  var station: (any HybridStationSpec)? {
    if case .station(let item) = value { return HybridStation(item) }
    return nil
  }
}

/// `MusicItemCollection<MusicCatalogSearchResponse.TopResult>`.
final class HybridMusicItemCollection_MusicCatalogSearchResponse_TopResult:
  HybridMusicItemCollection_MusicCatalogSearchResponse_TopResultSpec
{
  let value: MusicItemCollection<MusicCatalogSearchResponse.TopResult>

  init(_ value: MusicItemCollection<MusicCatalogSearchResponse.TopResult>) {
    self.value = value
    super.init()
  }

  var title: String? { value.title }
  var hasNextBatch: Bool { value.hasNextBatch }
  var description: String { value.description }

  func nextBatch(limit: Double?) throws -> Promise<
    (any HybridMusicItemCollection_MusicCatalogSearchResponse_TopResultSpec)?
  > {
    let value = self.value
    return musicKitPromise {
      try await value.nextBatch(limit: limit.map { Int($0) }).map {
        HybridMusicItemCollection_MusicCatalogSearchResponse_TopResult($0)
      }
    }
  }

  func toArray() throws -> [any HybridMusicCatalogSearchResponse_TopResultSpec] {
    value.map { HybridMusicCatalogSearchResponse_TopResult($0) }
  }
}

// MARK: - MusicCatalogResourceRequest

/// `MusicCatalogResourceRequestOption`.
@available(iOS 26.4, *)
final class HybridMusicCatalogResourceRequestOption: HybridMusicCatalogResourceRequestOptionSpec {
  let value: MusicCatalogResourceRequestOption

  init(_ value: MusicCatalogResourceRequestOption) {
    self.value = value
    super.init()
  }

  var description: String { value.description }
}

/// The static members of `MusicCatalogResourceRequestOption`.
final class HybridMusicCatalogResourceRequestOption_Static:
  HybridMusicCatalogResourceRequestOption_StaticSpec
{
  var findEquivalents: (any HybridMusicCatalogResourceRequestOptionSpec)? {
    guard #available(iOS 26.4, *) else { return nil }
    return HybridMusicCatalogResourceRequestOption(.findEquivalents)
  }
}

/// A key path the item type's filter protocol does not have (the facade's types rule it out).
private func unsupportedKeyPath(_ filter: String, _ keyPath: MusicItemFilter_KeyPath) -> any Error {
  RuntimeError.error(
    withMessage:
      "\(filter)#\(keyPath.stringValue): \(filter) has no key path \(keyPath.stringValue)")
}

/// The static members of `MusicCatalogResourceRequest<MusicItemType>`, made concrete per item type.
final class HybridMusicCatalogResourceRequest_Static: HybridMusicCatalogResourceRequest_StaticSpec {
  func init_Genre() throws -> any HybridMusicCatalogResourceRequest_GenreSpec {
    HybridMusicCatalogResourceRequest_Genre(MusicCatalogResourceRequest<Genre>())
  }

  func initMatchingEqualTo_Song(keyPath: MusicItemFilter_KeyPath, value: String) throws
    -> any HybridMusicCatalogResourceRequest_SongSpec
  {
    switch keyPath {
    case .id:
      return HybridMusicCatalogResourceRequest_Song(
        .init(matching: \.id, equalTo: MusicItemID(value)))
    case .isrc:
      return HybridMusicCatalogResourceRequest_Song(
        .init(matching: \.isrc, equalTo: value))
    case .upc: throw unsupportedKeyPath("SongFilter", keyPath)
    }
  }

  func initMatchingMemberOf_Song(keyPath: MusicItemFilter_KeyPath, values: [String]) throws
    -> any HybridMusicCatalogResourceRequest_SongSpec
  {
    switch keyPath {
    case .id:
      return HybridMusicCatalogResourceRequest_Song(
        .init(matching: \.id, memberOf: values.map { MusicItemID($0) }))
    case .isrc:
      return HybridMusicCatalogResourceRequest_Song(
        .init(matching: \.isrc, memberOf: values.map { Optional($0) }))
    case .upc: throw unsupportedKeyPath("SongFilter", keyPath)
    }
  }

  func initMatchingEqualTo_Album(keyPath: MusicItemFilter_KeyPath, value: String) throws
    -> any HybridMusicCatalogResourceRequest_AlbumSpec
  {
    switch keyPath {
    case .id:
      return HybridMusicCatalogResourceRequest_Album(
        .init(matching: \.id, equalTo: MusicItemID(value)))
    case .upc:
      return HybridMusicCatalogResourceRequest_Album(
        .init(matching: \.upc, equalTo: value))
    case .isrc: throw unsupportedKeyPath("AlbumFilter", keyPath)
    }
  }

  func initMatchingMemberOf_Album(keyPath: MusicItemFilter_KeyPath, values: [String]) throws
    -> any HybridMusicCatalogResourceRequest_AlbumSpec
  {
    switch keyPath {
    case .id:
      return HybridMusicCatalogResourceRequest_Album(
        .init(matching: \.id, memberOf: values.map { MusicItemID($0) }))
    case .upc:
      return HybridMusicCatalogResourceRequest_Album(
        .init(matching: \.upc, memberOf: values.map { Optional($0) }))
    case .isrc: throw unsupportedKeyPath("AlbumFilter", keyPath)
    }
  }

  func initMatchingEqualTo_Artist(keyPath: MusicItemFilter_KeyPath, value: String) throws
    -> any HybridMusicCatalogResourceRequest_ArtistSpec
  {
    switch keyPath {
    case .id:
      return HybridMusicCatalogResourceRequest_Artist(
        .init(matching: \.id, equalTo: MusicItemID(value)))
    case .isrc, .upc: throw unsupportedKeyPath("ArtistFilter", keyPath)
    }
  }

  func initMatchingMemberOf_Artist(keyPath: MusicItemFilter_KeyPath, values: [String]) throws
    -> any HybridMusicCatalogResourceRequest_ArtistSpec
  {
    switch keyPath {
    case .id:
      return HybridMusicCatalogResourceRequest_Artist(
        .init(matching: \.id, memberOf: values.map { MusicItemID($0) }))
    case .isrc, .upc: throw unsupportedKeyPath("ArtistFilter", keyPath)
    }
  }

  func initMatchingEqualTo_Playlist(keyPath: MusicItemFilter_KeyPath, value: String) throws
    -> any HybridMusicCatalogResourceRequest_PlaylistSpec
  {
    switch keyPath {
    case .id:
      return HybridMusicCatalogResourceRequest_Playlist(
        .init(matching: \.id, equalTo: MusicItemID(value)))
    case .isrc, .upc: throw unsupportedKeyPath("PlaylistFilter", keyPath)
    }
  }

  func initMatchingMemberOf_Playlist(keyPath: MusicItemFilter_KeyPath, values: [String]) throws
    -> any HybridMusicCatalogResourceRequest_PlaylistSpec
  {
    switch keyPath {
    case .id:
      return HybridMusicCatalogResourceRequest_Playlist(
        .init(matching: \.id, memberOf: values.map { MusicItemID($0) }))
    case .isrc, .upc: throw unsupportedKeyPath("PlaylistFilter", keyPath)
    }
  }

  func initMatchingEqualTo_Genre(keyPath: MusicItemFilter_KeyPath, value: String) throws
    -> any HybridMusicCatalogResourceRequest_GenreSpec
  {
    switch keyPath {
    case .id:
      return HybridMusicCatalogResourceRequest_Genre(
        .init(matching: \.id, equalTo: MusicItemID(value)))
    case .isrc, .upc: throw unsupportedKeyPath("GenreFilter", keyPath)
    }
  }

  func initMatchingMemberOf_Genre(keyPath: MusicItemFilter_KeyPath, values: [String]) throws
    -> any HybridMusicCatalogResourceRequest_GenreSpec
  {
    switch keyPath {
    case .id:
      return HybridMusicCatalogResourceRequest_Genre(
        .init(matching: \.id, memberOf: values.map { MusicItemID($0) }))
    case .isrc, .upc: throw unsupportedKeyPath("GenreFilter", keyPath)
    }
  }

  func initMatchingEqualTo_Station(keyPath: MusicItemFilter_KeyPath, value: String) throws
    -> any HybridMusicCatalogResourceRequest_StationSpec
  {
    switch keyPath {
    case .id:
      return HybridMusicCatalogResourceRequest_Station(
        .init(matching: \.id, equalTo: MusicItemID(value)))
    case .isrc, .upc: throw unsupportedKeyPath("StationFilter", keyPath)
    }
  }

  func initMatchingMemberOf_Station(keyPath: MusicItemFilter_KeyPath, values: [String]) throws
    -> any HybridMusicCatalogResourceRequest_StationSpec
  {
    switch keyPath {
    case .id:
      return HybridMusicCatalogResourceRequest_Station(
        .init(matching: \.id, memberOf: values.map { MusicItemID($0) }))
    case .isrc, .upc: throw unsupportedKeyPath("StationFilter", keyPath)
    }
  }

  func initMatchingEqualTo_MusicVideo(keyPath: MusicItemFilter_KeyPath, value: String) throws
    -> any HybridMusicCatalogResourceRequest_MusicVideoSpec
  {
    switch keyPath {
    case .id:
      return HybridMusicCatalogResourceRequest_MusicVideo(
        .init(matching: \.id, equalTo: MusicItemID(value)))
    case .isrc:
      return HybridMusicCatalogResourceRequest_MusicVideo(
        .init(matching: \.isrc, equalTo: value))
    case .upc: throw unsupportedKeyPath("MusicVideoFilter", keyPath)
    }
  }

  func initMatchingMemberOf_MusicVideo(keyPath: MusicItemFilter_KeyPath, values: [String]) throws
    -> any HybridMusicCatalogResourceRequest_MusicVideoSpec
  {
    switch keyPath {
    case .id:
      return HybridMusicCatalogResourceRequest_MusicVideo(
        .init(matching: \.id, memberOf: values.map { MusicItemID($0) }))
    case .isrc:
      return HybridMusicCatalogResourceRequest_MusicVideo(
        .init(matching: \.isrc, memberOf: values.map { Optional($0) }))
    case .upc: throw unsupportedKeyPath("MusicVideoFilter", keyPath)
    }
  }

  func initMatchingEqualTo_RecordLabel(keyPath: MusicItemFilter_KeyPath, value: String) throws
    -> any HybridMusicCatalogResourceRequest_RecordLabelSpec
  {
    switch keyPath {
    case .id:
      return HybridMusicCatalogResourceRequest_RecordLabel(
        .init(matching: \.id, equalTo: MusicItemID(value)))
    case .isrc, .upc: throw unsupportedKeyPath("RecordLabelFilter", keyPath)
    }
  }

  func initMatchingMemberOf_RecordLabel(keyPath: MusicItemFilter_KeyPath, values: [String]) throws
    -> any HybridMusicCatalogResourceRequest_RecordLabelSpec
  {
    switch keyPath {
    case .id:
      return HybridMusicCatalogResourceRequest_RecordLabel(
        .init(matching: \.id, memberOf: values.map { MusicItemID($0) }))
    case .isrc, .upc: throw unsupportedKeyPath("RecordLabelFilter", keyPath)
    }
  }

  func initMatchingEqualTo_Curator(keyPath: MusicItemFilter_KeyPath, value: String) throws
    -> any HybridMusicCatalogResourceRequest_CuratorSpec
  {
    switch keyPath {
    case .id:
      return HybridMusicCatalogResourceRequest_Curator(
        .init(matching: \.id, equalTo: MusicItemID(value)))
    case .isrc, .upc: throw unsupportedKeyPath("CuratorFilter", keyPath)
    }
  }

  func initMatchingMemberOf_Curator(keyPath: MusicItemFilter_KeyPath, values: [String]) throws
    -> any HybridMusicCatalogResourceRequest_CuratorSpec
  {
    switch keyPath {
    case .id:
      return HybridMusicCatalogResourceRequest_Curator(
        .init(matching: \.id, memberOf: values.map { MusicItemID($0) }))
    case .isrc, .upc: throw unsupportedKeyPath("CuratorFilter", keyPath)
    }
  }

  func initMatchingEqualTo_RadioShow(keyPath: MusicItemFilter_KeyPath, value: String) throws
    -> any HybridMusicCatalogResourceRequest_RadioShowSpec
  {
    switch keyPath {
    case .id:
      return HybridMusicCatalogResourceRequest_RadioShow(
        .init(matching: \.id, equalTo: MusicItemID(value)))
    case .isrc, .upc: throw unsupportedKeyPath("RadioShowFilter", keyPath)
    }
  }

  func initMatchingMemberOf_RadioShow(keyPath: MusicItemFilter_KeyPath, values: [String]) throws
    -> any HybridMusicCatalogResourceRequest_RadioShowSpec
  {
    switch keyPath {
    case .id:
      return HybridMusicCatalogResourceRequest_RadioShow(
        .init(matching: \.id, memberOf: values.map { MusicItemID($0) }))
    case .isrc, .upc: throw unsupportedKeyPath("RadioShowFilter", keyPath)
    }
  }
}

/// `MusicCatalogResourceRequest<Song>`.
final class HybridMusicCatalogResourceRequest_Song: HybridMusicCatalogResourceRequest_SongSpec {
  private var value: MusicCatalogResourceRequest<Song>
  // The option has no name to read back, so the objects JavaScript set are kept beside the request.
  private var optionObjects: [any HybridMusicCatalogResourceRequestOptionSpec] = []

  init(_ value: MusicCatalogResourceRequest<Song>) {
    self.value = value
    super.init()
  }

  var limit: Double? {
    get { number(value.limit) }
    set { value.limit = newValue.map { Int($0) } }
  }

  // `PartialMusicAsyncProperty` has no name to read back, so the names JavaScript set are
  // kept beside the request.
  private var propertyNames: [PartialMusicAsyncProperty_Song] = []

  var properties: [PartialMusicAsyncProperty_Song] {
    get { propertyNames }
    set {
      propertyNames = newValue
      value.properties = newValue.map(\.musicKit)
    }
  }

  var options: [any HybridMusicCatalogResourceRequestOptionSpec] {
    get { optionObjects }
    set {
      guard #available(iOS 26.4, *) else { return }
      optionObjects = newValue
      value.options = newValue.compactMap {
        ($0 as? HybridMusicCatalogResourceRequestOption)?.value
      }
    }
  }

  func response() throws -> Promise<any HybridMusicCatalogResourceResponse_SongSpec> {
    let value = self.value
    return musicKitPromise { HybridMusicCatalogResourceResponse_Song(try await value.response()) }
  }
}

/// `MusicCatalogResourceResponse<Song>`.
final class HybridMusicCatalogResourceResponse_Song: HybridMusicCatalogResourceResponse_SongSpec {
  let value: MusicCatalogResourceResponse<Song>

  init(_ value: MusicCatalogResourceResponse<Song>) {
    self.value = value
    super.init()
  }

  var items: any HybridMusicItemCollection_SongSpec { HybridMusicItemCollection_Song(value.items) }
  var description: String { value.description }

  func item(id: String) throws -> (any HybridSongSpec)? {
    guard #available(iOS 27.0, *) else {
      throw RuntimeError.error(
        withMessage: "MusicCatalogResourceResponse#unavailable: item(for:) needs iOS 27.0 or newer")
    }
    return value.item(for: MusicItemID(id)).map { HybridSong($0) }
  }
}

/// `MusicCatalogResourceRequest<Album>`.
final class HybridMusicCatalogResourceRequest_Album: HybridMusicCatalogResourceRequest_AlbumSpec {
  private var value: MusicCatalogResourceRequest<Album>
  // The option has no name to read back, so the objects JavaScript set are kept beside the request.
  private var optionObjects: [any HybridMusicCatalogResourceRequestOptionSpec] = []

  init(_ value: MusicCatalogResourceRequest<Album>) {
    self.value = value
    super.init()
  }

  var limit: Double? {
    get { number(value.limit) }
    set { value.limit = newValue.map { Int($0) } }
  }

  // `PartialMusicAsyncProperty` has no name to read back, so the names JavaScript set are
  // kept beside the request.
  private var propertyNames: [PartialMusicAsyncProperty_Album] = []

  var properties: [PartialMusicAsyncProperty_Album] {
    get { propertyNames }
    set {
      propertyNames = newValue
      value.properties = newValue.map(\.musicKit)
    }
  }

  var options: [any HybridMusicCatalogResourceRequestOptionSpec] {
    get { optionObjects }
    set {
      guard #available(iOS 26.4, *) else { return }
      optionObjects = newValue
      value.options = newValue.compactMap {
        ($0 as? HybridMusicCatalogResourceRequestOption)?.value
      }
    }
  }

  func response() throws -> Promise<any HybridMusicCatalogResourceResponse_AlbumSpec> {
    let value = self.value
    return musicKitPromise { HybridMusicCatalogResourceResponse_Album(try await value.response()) }
  }
}

/// `MusicCatalogResourceResponse<Album>`.
final class HybridMusicCatalogResourceResponse_Album: HybridMusicCatalogResourceResponse_AlbumSpec {
  let value: MusicCatalogResourceResponse<Album>

  init(_ value: MusicCatalogResourceResponse<Album>) {
    self.value = value
    super.init()
  }

  var items: any HybridMusicItemCollection_AlbumSpec { HybridMusicItemCollection_Album(value.items) }
  var description: String { value.description }

  func item(id: String) throws -> (any HybridAlbumSpec)? {
    guard #available(iOS 27.0, *) else {
      throw RuntimeError.error(
        withMessage: "MusicCatalogResourceResponse#unavailable: item(for:) needs iOS 27.0 or newer")
    }
    return value.item(for: MusicItemID(id)).map { HybridAlbum($0) }
  }
}

/// `MusicCatalogResourceRequest<Artist>`.
final class HybridMusicCatalogResourceRequest_Artist: HybridMusicCatalogResourceRequest_ArtistSpec {
  private var value: MusicCatalogResourceRequest<Artist>
  // The option has no name to read back, so the objects JavaScript set are kept beside the request.
  private var optionObjects: [any HybridMusicCatalogResourceRequestOptionSpec] = []

  init(_ value: MusicCatalogResourceRequest<Artist>) {
    self.value = value
    super.init()
  }

  var limit: Double? {
    get { number(value.limit) }
    set { value.limit = newValue.map { Int($0) } }
  }

  // `PartialMusicAsyncProperty` has no name to read back, so the names JavaScript set are
  // kept beside the request.
  private var propertyNames: [PartialMusicAsyncProperty_Artist] = []

  var properties: [PartialMusicAsyncProperty_Artist] {
    get { propertyNames }
    set {
      propertyNames = newValue
      value.properties = newValue.map(\.musicKit)
    }
  }

  var options: [any HybridMusicCatalogResourceRequestOptionSpec] {
    get { optionObjects }
    set {
      guard #available(iOS 26.4, *) else { return }
      optionObjects = newValue
      value.options = newValue.compactMap {
        ($0 as? HybridMusicCatalogResourceRequestOption)?.value
      }
    }
  }

  func response() throws -> Promise<any HybridMusicCatalogResourceResponse_ArtistSpec> {
    let value = self.value
    return musicKitPromise { HybridMusicCatalogResourceResponse_Artist(try await value.response()) }
  }
}

/// `MusicCatalogResourceResponse<Artist>`.
final class HybridMusicCatalogResourceResponse_Artist: HybridMusicCatalogResourceResponse_ArtistSpec {
  let value: MusicCatalogResourceResponse<Artist>

  init(_ value: MusicCatalogResourceResponse<Artist>) {
    self.value = value
    super.init()
  }

  var items: any HybridMusicItemCollection_ArtistSpec { HybridMusicItemCollection_Artist(value.items) }
  var description: String { value.description }

  func item(id: String) throws -> (any HybridArtistSpec)? {
    guard #available(iOS 27.0, *) else {
      throw RuntimeError.error(
        withMessage: "MusicCatalogResourceResponse#unavailable: item(for:) needs iOS 27.0 or newer")
    }
    return value.item(for: MusicItemID(id)).map { HybridArtist($0) }
  }
}

/// `MusicCatalogResourceRequest<Playlist>`.
final class HybridMusicCatalogResourceRequest_Playlist: HybridMusicCatalogResourceRequest_PlaylistSpec {
  private var value: MusicCatalogResourceRequest<Playlist>
  // The option has no name to read back, so the objects JavaScript set are kept beside the request.
  private var optionObjects: [any HybridMusicCatalogResourceRequestOptionSpec] = []

  init(_ value: MusicCatalogResourceRequest<Playlist>) {
    self.value = value
    super.init()
  }

  var limit: Double? {
    get { number(value.limit) }
    set { value.limit = newValue.map { Int($0) } }
  }

  // `PartialMusicAsyncProperty` has no name to read back, so the names JavaScript set are
  // kept beside the request.
  private var propertyNames: [PartialMusicAsyncProperty_Playlist] = []

  var properties: [PartialMusicAsyncProperty_Playlist] {
    get { propertyNames }
    set {
      propertyNames = newValue
      value.properties = newValue.map(\.musicKit)
    }
  }

  var options: [any HybridMusicCatalogResourceRequestOptionSpec] {
    get { optionObjects }
    set {
      guard #available(iOS 26.4, *) else { return }
      optionObjects = newValue
      value.options = newValue.compactMap {
        ($0 as? HybridMusicCatalogResourceRequestOption)?.value
      }
    }
  }

  func response() throws -> Promise<any HybridMusicCatalogResourceResponse_PlaylistSpec> {
    let value = self.value
    return musicKitPromise { HybridMusicCatalogResourceResponse_Playlist(try await value.response()) }
  }
}

/// `MusicCatalogResourceResponse<Playlist>`.
final class HybridMusicCatalogResourceResponse_Playlist: HybridMusicCatalogResourceResponse_PlaylistSpec {
  let value: MusicCatalogResourceResponse<Playlist>

  init(_ value: MusicCatalogResourceResponse<Playlist>) {
    self.value = value
    super.init()
  }

  var items: any HybridMusicItemCollection_PlaylistSpec { HybridMusicItemCollection_Playlist(value.items) }
  var description: String { value.description }

  func item(id: String) throws -> (any HybridPlaylistSpec)? {
    guard #available(iOS 27.0, *) else {
      throw RuntimeError.error(
        withMessage: "MusicCatalogResourceResponse#unavailable: item(for:) needs iOS 27.0 or newer")
    }
    return value.item(for: MusicItemID(id)).map { HybridPlaylist($0) }
  }
}

/// `MusicCatalogResourceRequest<Genre>`.
final class HybridMusicCatalogResourceRequest_Genre: HybridMusicCatalogResourceRequest_GenreSpec {
  private var value: MusicCatalogResourceRequest<Genre>
  // The option has no name to read back, so the objects JavaScript set are kept beside the request.
  private var optionObjects: [any HybridMusicCatalogResourceRequestOptionSpec] = []

  init(_ value: MusicCatalogResourceRequest<Genre>) {
    self.value = value
    super.init()
  }

  var limit: Double? {
    get { number(value.limit) }
    set { value.limit = newValue.map { Int($0) } }
  }

  var options: [any HybridMusicCatalogResourceRequestOptionSpec] {
    get { optionObjects }
    set {
      guard #available(iOS 26.4, *) else { return }
      optionObjects = newValue
      value.options = newValue.compactMap {
        ($0 as? HybridMusicCatalogResourceRequestOption)?.value
      }
    }
  }

  func response() throws -> Promise<any HybridMusicCatalogResourceResponse_GenreSpec> {
    let value = self.value
    return musicKitPromise { HybridMusicCatalogResourceResponse_Genre(try await value.response()) }
  }
}

/// `MusicCatalogResourceResponse<Genre>`.
final class HybridMusicCatalogResourceResponse_Genre: HybridMusicCatalogResourceResponse_GenreSpec {
  let value: MusicCatalogResourceResponse<Genre>

  init(_ value: MusicCatalogResourceResponse<Genre>) {
    self.value = value
    super.init()
  }

  var items: any HybridMusicItemCollection_GenreSpec { HybridMusicItemCollection_Genre(value.items) }
  var description: String { value.description }

  func item(id: String) throws -> (any HybridGenreSpec)? {
    guard #available(iOS 27.0, *) else {
      throw RuntimeError.error(
        withMessage: "MusicCatalogResourceResponse#unavailable: item(for:) needs iOS 27.0 or newer")
    }
    return value.item(for: MusicItemID(id)).map { HybridGenre($0) }
  }
}

/// `MusicCatalogResourceRequest<Station>`.
final class HybridMusicCatalogResourceRequest_Station: HybridMusicCatalogResourceRequest_StationSpec {
  private var value: MusicCatalogResourceRequest<Station>
  // The option has no name to read back, so the objects JavaScript set are kept beside the request.
  private var optionObjects: [any HybridMusicCatalogResourceRequestOptionSpec] = []

  init(_ value: MusicCatalogResourceRequest<Station>) {
    self.value = value
    super.init()
  }

  var limit: Double? {
    get { number(value.limit) }
    set { value.limit = newValue.map { Int($0) } }
  }

  var options: [any HybridMusicCatalogResourceRequestOptionSpec] {
    get { optionObjects }
    set {
      guard #available(iOS 26.4, *) else { return }
      optionObjects = newValue
      value.options = newValue.compactMap {
        ($0 as? HybridMusicCatalogResourceRequestOption)?.value
      }
    }
  }

  func response() throws -> Promise<any HybridMusicCatalogResourceResponse_StationSpec> {
    let value = self.value
    return musicKitPromise { HybridMusicCatalogResourceResponse_Station(try await value.response()) }
  }
}

/// `MusicCatalogResourceResponse<Station>`.
final class HybridMusicCatalogResourceResponse_Station: HybridMusicCatalogResourceResponse_StationSpec {
  let value: MusicCatalogResourceResponse<Station>

  init(_ value: MusicCatalogResourceResponse<Station>) {
    self.value = value
    super.init()
  }

  var items: any HybridMusicItemCollection_StationSpec { HybridMusicItemCollection_Station(value.items) }
  var description: String { value.description }

  func item(id: String) throws -> (any HybridStationSpec)? {
    guard #available(iOS 27.0, *) else {
      throw RuntimeError.error(
        withMessage: "MusicCatalogResourceResponse#unavailable: item(for:) needs iOS 27.0 or newer")
    }
    return value.item(for: MusicItemID(id)).map { HybridStation($0) }
  }
}

/// `MusicCatalogResourceRequest<MusicVideo>`.
final class HybridMusicCatalogResourceRequest_MusicVideo: HybridMusicCatalogResourceRequest_MusicVideoSpec {
  private var value: MusicCatalogResourceRequest<MusicVideo>
  // The option has no name to read back, so the objects JavaScript set are kept beside the request.
  private var optionObjects: [any HybridMusicCatalogResourceRequestOptionSpec] = []

  init(_ value: MusicCatalogResourceRequest<MusicVideo>) {
    self.value = value
    super.init()
  }

  var limit: Double? {
    get { number(value.limit) }
    set { value.limit = newValue.map { Int($0) } }
  }

  // `PartialMusicAsyncProperty` has no name to read back, so the names JavaScript set are
  // kept beside the request.
  private var propertyNames: [PartialMusicAsyncProperty_MusicVideo] = []

  var properties: [PartialMusicAsyncProperty_MusicVideo] {
    get { propertyNames }
    set {
      propertyNames = newValue
      value.properties = newValue.map(\.musicKit)
    }
  }

  var options: [any HybridMusicCatalogResourceRequestOptionSpec] {
    get { optionObjects }
    set {
      guard #available(iOS 26.4, *) else { return }
      optionObjects = newValue
      value.options = newValue.compactMap {
        ($0 as? HybridMusicCatalogResourceRequestOption)?.value
      }
    }
  }

  func response() throws -> Promise<any HybridMusicCatalogResourceResponse_MusicVideoSpec> {
    let value = self.value
    return musicKitPromise { HybridMusicCatalogResourceResponse_MusicVideo(try await value.response()) }
  }
}

/// `MusicCatalogResourceResponse<MusicVideo>`.
final class HybridMusicCatalogResourceResponse_MusicVideo: HybridMusicCatalogResourceResponse_MusicVideoSpec {
  let value: MusicCatalogResourceResponse<MusicVideo>

  init(_ value: MusicCatalogResourceResponse<MusicVideo>) {
    self.value = value
    super.init()
  }

  var items: any HybridMusicItemCollection_MusicVideoSpec { HybridMusicItemCollection_MusicVideo(value.items) }
  var description: String { value.description }

  func item(id: String) throws -> (any HybridMusicVideoSpec)? {
    guard #available(iOS 27.0, *) else {
      throw RuntimeError.error(
        withMessage: "MusicCatalogResourceResponse#unavailable: item(for:) needs iOS 27.0 or newer")
    }
    return value.item(for: MusicItemID(id)).map { HybridMusicVideo($0) }
  }
}

/// `MusicCatalogResourceRequest<RecordLabel>`.
final class HybridMusicCatalogResourceRequest_RecordLabel: HybridMusicCatalogResourceRequest_RecordLabelSpec {
  private var value: MusicCatalogResourceRequest<RecordLabel>
  // The option has no name to read back, so the objects JavaScript set are kept beside the request.
  private var optionObjects: [any HybridMusicCatalogResourceRequestOptionSpec] = []

  init(_ value: MusicCatalogResourceRequest<RecordLabel>) {
    self.value = value
    super.init()
  }

  var limit: Double? {
    get { number(value.limit) }
    set { value.limit = newValue.map { Int($0) } }
  }

  // `PartialMusicAsyncProperty` has no name to read back, so the names JavaScript set are
  // kept beside the request.
  private var propertyNames: [PartialMusicAsyncProperty_RecordLabel] = []

  var properties: [PartialMusicAsyncProperty_RecordLabel] {
    get { propertyNames }
    set {
      propertyNames = newValue
      value.properties = newValue.map(\.musicKit)
    }
  }

  var options: [any HybridMusicCatalogResourceRequestOptionSpec] {
    get { optionObjects }
    set {
      guard #available(iOS 26.4, *) else { return }
      optionObjects = newValue
      value.options = newValue.compactMap {
        ($0 as? HybridMusicCatalogResourceRequestOption)?.value
      }
    }
  }

  func response() throws -> Promise<any HybridMusicCatalogResourceResponse_RecordLabelSpec> {
    let value = self.value
    return musicKitPromise { HybridMusicCatalogResourceResponse_RecordLabel(try await value.response()) }
  }
}

/// `MusicCatalogResourceResponse<RecordLabel>`.
final class HybridMusicCatalogResourceResponse_RecordLabel: HybridMusicCatalogResourceResponse_RecordLabelSpec {
  let value: MusicCatalogResourceResponse<RecordLabel>

  init(_ value: MusicCatalogResourceResponse<RecordLabel>) {
    self.value = value
    super.init()
  }

  var items: any HybridMusicItemCollection_RecordLabelSpec { HybridMusicItemCollection_RecordLabel(value.items) }
  var description: String { value.description }

  func item(id: String) throws -> (any HybridRecordLabelSpec)? {
    guard #available(iOS 27.0, *) else {
      throw RuntimeError.error(
        withMessage: "MusicCatalogResourceResponse#unavailable: item(for:) needs iOS 27.0 or newer")
    }
    return value.item(for: MusicItemID(id)).map { HybridRecordLabel($0) }
  }
}

/// `MusicCatalogResourceRequest<Curator>`.
final class HybridMusicCatalogResourceRequest_Curator: HybridMusicCatalogResourceRequest_CuratorSpec {
  private var value: MusicCatalogResourceRequest<Curator>
  // The option has no name to read back, so the objects JavaScript set are kept beside the request.
  private var optionObjects: [any HybridMusicCatalogResourceRequestOptionSpec] = []

  init(_ value: MusicCatalogResourceRequest<Curator>) {
    self.value = value
    super.init()
  }

  var limit: Double? {
    get { number(value.limit) }
    set { value.limit = newValue.map { Int($0) } }
  }

  private var propertyObjects: [any HybridPartialMusicAsyncProperty_CuratorSpec] = []

  var properties: [any HybridPartialMusicAsyncProperty_CuratorSpec] {
    get { propertyObjects }
    set {
      propertyObjects = newValue
      value.properties = newValue.compactMap { ($0 as? HybridPartialMusicAsyncProperty_Curator)?.value }
    }
  }

  var options: [any HybridMusicCatalogResourceRequestOptionSpec] {
    get { optionObjects }
    set {
      guard #available(iOS 26.4, *) else { return }
      optionObjects = newValue
      value.options = newValue.compactMap {
        ($0 as? HybridMusicCatalogResourceRequestOption)?.value
      }
    }
  }

  func response() throws -> Promise<any HybridMusicCatalogResourceResponse_CuratorSpec> {
    let value = self.value
    return musicKitPromise { HybridMusicCatalogResourceResponse_Curator(try await value.response()) }
  }
}

/// `MusicCatalogResourceResponse<Curator>`.
final class HybridMusicCatalogResourceResponse_Curator: HybridMusicCatalogResourceResponse_CuratorSpec {
  let value: MusicCatalogResourceResponse<Curator>

  init(_ value: MusicCatalogResourceResponse<Curator>) {
    self.value = value
    super.init()
  }

  var items: any HybridMusicItemCollection_CuratorSpec { HybridMusicItemCollection_Curator(value.items) }
  var description: String { value.description }

  func item(id: String) throws -> (any HybridCuratorSpec)? {
    guard #available(iOS 27.0, *) else {
      throw RuntimeError.error(
        withMessage: "MusicCatalogResourceResponse#unavailable: item(for:) needs iOS 27.0 or newer")
    }
    return value.item(for: MusicItemID(id)).map { HybridCurator($0) }
  }
}

/// `MusicCatalogResourceRequest<RadioShow>`.
final class HybridMusicCatalogResourceRequest_RadioShow: HybridMusicCatalogResourceRequest_RadioShowSpec {
  private var value: MusicCatalogResourceRequest<RadioShow>
  // The option has no name to read back, so the objects JavaScript set are kept beside the request.
  private var optionObjects: [any HybridMusicCatalogResourceRequestOptionSpec] = []

  init(_ value: MusicCatalogResourceRequest<RadioShow>) {
    self.value = value
    super.init()
  }

  var limit: Double? {
    get { number(value.limit) }
    set { value.limit = newValue.map { Int($0) } }
  }

  private var propertyObjects: [any HybridPartialMusicAsyncProperty_RadioShowSpec] = []

  var properties: [any HybridPartialMusicAsyncProperty_RadioShowSpec] {
    get { propertyObjects }
    set {
      propertyObjects = newValue
      value.properties = newValue.compactMap { ($0 as? HybridPartialMusicAsyncProperty_RadioShow)?.value }
    }
  }

  var options: [any HybridMusicCatalogResourceRequestOptionSpec] {
    get { optionObjects }
    set {
      guard #available(iOS 26.4, *) else { return }
      optionObjects = newValue
      value.options = newValue.compactMap {
        ($0 as? HybridMusicCatalogResourceRequestOption)?.value
      }
    }
  }

  func response() throws -> Promise<any HybridMusicCatalogResourceResponse_RadioShowSpec> {
    let value = self.value
    return musicKitPromise { HybridMusicCatalogResourceResponse_RadioShow(try await value.response()) }
  }
}

/// `MusicCatalogResourceResponse<RadioShow>`.
final class HybridMusicCatalogResourceResponse_RadioShow: HybridMusicCatalogResourceResponse_RadioShowSpec {
  let value: MusicCatalogResourceResponse<RadioShow>

  init(_ value: MusicCatalogResourceResponse<RadioShow>) {
    self.value = value
    super.init()
  }

  var items: any HybridMusicItemCollection_RadioShowSpec { HybridMusicItemCollection_RadioShow(value.items) }
  var description: String { value.description }

  func item(id: String) throws -> (any HybridRadioShowSpec)? {
    guard #available(iOS 27.0, *) else {
      throw RuntimeError.error(
        withMessage: "MusicCatalogResourceResponse#unavailable: item(for:) needs iOS 27.0 or newer")
    }
    return value.item(for: MusicItemID(id)).map { HybridRadioShow($0) }
  }
}
