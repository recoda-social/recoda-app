import MusicKit
import NitroModules

// The library requests are generic over their item types and filter by key path. One Hybrid
// object stands for every specialization: a generic Swift class holds the MusicKit request, and
// each item type maps key path names to its key paths (docs/adr/0032).

typealias LibraryRelatedItem =
  Variant__any_HybridAlbumSpec___any_HybridArtistSpec___any_HybridGenreSpec___any_HybridPlaylistSpec_
typealias LibraryAddableItem = Variant__any_HybridPlayableMusicItemSpec___any_HybridMusicVideoSpec_

func unsupportedLibraryKeyPath(_ type: Any.Type, _ keyPath: String) -> any Error {
  RuntimeError.error(
    withMessage: "\(type)#\(keyPath): \(type) has no library key path \(keyPath) of this kind")
}

func relatedValue(_ item: LibraryRelatedItem) throws -> any MusicItem {
  switch item {
  case .first(let album):
    if let value = (album as? HybridAlbum)?.value { return value }
  case .second(let artist):
    if let value = (artist as? HybridArtist)?.value { return value }
  case .third(let genre):
    if let value = (genre as? HybridGenre)?.value { return value }
  case .fourth(let playlist):
    if let value = (playlist as? HybridPlaylist)?.value { return value }
  }
  throw unsupportedArgument("MusicLibraryRequest.filter")
}

// MARK: - Key paths

/// Receives a relationship key path, whose related item type only the item type knows.
protocol LibraryRelationVisitor {
  associatedtype Root
  mutating func visit<Related: MusicItem>(_ keyPath: KeyPath<Root, MusicItemCollection<Related>?>)
}

/// Receives a sort key path, whose value type only the item type knows.
protocol LibrarySortVisitor {
  associatedtype Root
  mutating func visit<Value>(_ keyPath: KeyPath<Root, Value>)
}

/// The items of a library response, by item type.
enum LibraryItems {
  case albums(MusicItemCollection<Album>)
  case artists(MusicItemCollection<Artist>)
  case genres(MusicItemCollection<Genre>)
  case musicVideos(MusicItemCollection<MusicVideo>)
  case playlists(MusicItemCollection<Playlist>)
  case playlistEntries(MusicItemCollection<Playlist.Entry>)
  case songs(MusicItemCollection<Song>)
  case tracks(MusicItemCollection<Track>)
}

/// An item type's library key paths, by the names JavaScript passes.
protocol LibraryKeyPaths: MusicLibraryRequestable {
  static func stringKeyPath(_ keyPath: MusicLibraryFilter_KeyPath) -> KeyPath<LibraryFilter, String>?
  static func optionalStringKeyPath(_ keyPath: MusicLibraryFilter_KeyPath) -> KeyPath<LibraryFilter, String?>?
  static func idKeyPath(_ keyPath: MusicLibraryFilter_KeyPath) -> KeyPath<LibraryFilter, MusicItemID>?
  static func optionalBoolKeyPath(_ keyPath: MusicLibraryFilter_KeyPath) -> KeyPath<LibraryFilter, Bool?>?
  static func visitRelation<V: LibraryRelationVisitor>(
    _ keyPath: MusicLibraryFilter_KeyPath, _ visitor: inout V
  ) -> Bool where V.Root == LibraryFilter
  static func visitSort<V: LibrarySortVisitor>(
    _ keyPath: MusicLibrarySortProperties_KeyPath, _ visitor: inout V
  ) -> Bool where V.Root == LibrarySortProperties
  static func libraryItems(_ items: MusicItemCollection<Self>) -> LibraryItems
}

extension Album: LibraryKeyPaths {
  static func stringKeyPath(_ keyPath: MusicLibraryFilter_KeyPath) -> KeyPath<LibraryFilter, String>? {
    switch keyPath {
    case .title: return \.title
    case .artistname: return \.artistName
    default: return nil
    }
  }

  static func optionalStringKeyPath(_ keyPath: MusicLibraryFilter_KeyPath) -> KeyPath<LibraryFilter, String?>? {
    nil
  }

  static func idKeyPath(_ keyPath: MusicLibraryFilter_KeyPath) -> KeyPath<LibraryFilter, MusicItemID>? {
    switch keyPath {
    case .id: return \.id
    default: return nil
    }
  }

  static func optionalBoolKeyPath(_ keyPath: MusicLibraryFilter_KeyPath) -> KeyPath<LibraryFilter, Bool?>? {
    switch keyPath {
    case .iscompilation: return \.isCompilation
    default: return nil
    }
  }

  static func visitRelation<V: LibraryRelationVisitor>(
    _ keyPath: MusicLibraryFilter_KeyPath, _ visitor: inout V
  ) -> Bool where V.Root == LibraryFilter {
    switch keyPath {
    case .artists: visitor.visit(\.artists)
    case .genres: visitor.visit(\.genres)
    default: return false
    }
    return true
  }

  static func visitSort<V: LibrarySortVisitor>(
    _ keyPath: MusicLibrarySortProperties_KeyPath, _ visitor: inout V
  ) -> Bool where V.Root == LibrarySortProperties {
    switch keyPath {
    case .artistname: visitor.visit(\.artistName)
    case .releasedate: visitor.visit(\.releaseDate)
    case .title: visitor.visit(\.title)
    case .trackcount: visitor.visit(\.trackCount)
    case .lastplayeddate: visitor.visit(\.lastPlayedDate)
    case .libraryaddeddate: visitor.visit(\.libraryAddedDate)
    default: return false
    }
    return true
  }

  static func libraryItems(_ items: MusicItemCollection<Self>) -> LibraryItems { .albums(items) }
}

extension Artist: LibraryKeyPaths {
  static func stringKeyPath(_ keyPath: MusicLibraryFilter_KeyPath) -> KeyPath<LibraryFilter, String>? {
    switch keyPath {
    case .name: return \.name
    default: return nil
    }
  }

  static func optionalStringKeyPath(_ keyPath: MusicLibraryFilter_KeyPath) -> KeyPath<LibraryFilter, String?>? {
    nil
  }

  static func idKeyPath(_ keyPath: MusicLibraryFilter_KeyPath) -> KeyPath<LibraryFilter, MusicItemID>? {
    switch keyPath {
    case .id: return \.id
    default: return nil
    }
  }

  static func optionalBoolKeyPath(_ keyPath: MusicLibraryFilter_KeyPath) -> KeyPath<LibraryFilter, Bool?>? {
    nil
  }

  static func visitRelation<V: LibraryRelationVisitor>(
    _ keyPath: MusicLibraryFilter_KeyPath, _ visitor: inout V
  ) -> Bool where V.Root == LibraryFilter {
    switch keyPath {
    case .genres: visitor.visit(\.genres)
    case .playlists: visitor.visit(\.playlists)
    default: return false
    }
    return true
  }

  static func visitSort<V: LibrarySortVisitor>(
    _ keyPath: MusicLibrarySortProperties_KeyPath, _ visitor: inout V
  ) -> Bool where V.Root == LibrarySortProperties {
    switch keyPath {
    case .albumcount: visitor.visit(\.albumCount)
    case .libraryaddeddate: visitor.visit(\.libraryAddedDate)
    case .name: visitor.visit(\.name)
    default: return false
    }
    return true
  }

  static func libraryItems(_ items: MusicItemCollection<Self>) -> LibraryItems { .artists(items) }
}

extension Genre: LibraryKeyPaths {
  static func stringKeyPath(_ keyPath: MusicLibraryFilter_KeyPath) -> KeyPath<LibraryFilter, String>? {
    switch keyPath {
    case .name: return \.name
    default: return nil
    }
  }

  static func optionalStringKeyPath(_ keyPath: MusicLibraryFilter_KeyPath) -> KeyPath<LibraryFilter, String?>? {
    nil
  }

  static func idKeyPath(_ keyPath: MusicLibraryFilter_KeyPath) -> KeyPath<LibraryFilter, MusicItemID>? {
    switch keyPath {
    case .id: return \.id
    default: return nil
    }
  }

  static func optionalBoolKeyPath(_ keyPath: MusicLibraryFilter_KeyPath) -> KeyPath<LibraryFilter, Bool?>? {
    nil
  }

  static func visitRelation<V: LibraryRelationVisitor>(
    _ keyPath: MusicLibraryFilter_KeyPath, _ visitor: inout V
  ) -> Bool where V.Root == LibraryFilter {
    false
  }

  static func visitSort<V: LibrarySortVisitor>(
    _ keyPath: MusicLibrarySortProperties_KeyPath, _ visitor: inout V
  ) -> Bool where V.Root == LibrarySortProperties {
    switch keyPath {
    case .libraryaddeddate: visitor.visit(\.libraryAddedDate)
    case .name: visitor.visit(\.name)
    default: return false
    }
    return true
  }

  static func libraryItems(_ items: MusicItemCollection<Self>) -> LibraryItems { .genres(items) }
}

extension MusicVideo: LibraryKeyPaths {
  static func stringKeyPath(_ keyPath: MusicLibraryFilter_KeyPath) -> KeyPath<LibraryFilter, String>? {
    switch keyPath {
    case .title: return \.title
    default: return nil
    }
  }

  static func optionalStringKeyPath(_ keyPath: MusicLibraryFilter_KeyPath) -> KeyPath<LibraryFilter, String?>? {
    switch keyPath {
    case .albumtitle: return \.albumTitle
    case .artistname: return \.artistName
    default: return nil
    }
  }

  static func idKeyPath(_ keyPath: MusicLibraryFilter_KeyPath) -> KeyPath<LibraryFilter, MusicItemID>? {
    switch keyPath {
    case .id: return \.id
    default: return nil
    }
  }

  static func optionalBoolKeyPath(_ keyPath: MusicLibraryFilter_KeyPath) -> KeyPath<LibraryFilter, Bool?>? {
    nil
  }

  static func visitRelation<V: LibraryRelationVisitor>(
    _ keyPath: MusicLibraryFilter_KeyPath, _ visitor: inout V
  ) -> Bool where V.Root == LibraryFilter {
    switch keyPath {
    case .albums: visitor.visit(\.albums)
    case .artists: visitor.visit(\.artists)
    case .genres: visitor.visit(\.genres)
    default: return false
    }
    return true
  }

  static func visitSort<V: LibrarySortVisitor>(
    _ keyPath: MusicLibrarySortProperties_KeyPath, _ visitor: inout V
  ) -> Bool where V.Root == LibrarySortProperties {
    switch keyPath {
    case .albumtitle: visitor.visit(\.albumTitle)
    case .artistname: visitor.visit(\.artistName)
    case .duration: visitor.visit(\.duration)
    case .lastplayeddate: visitor.visit(\.lastPlayedDate)
    case .libraryaddeddate: visitor.visit(\.libraryAddedDate)
    case .playcount: visitor.visit(\.playCount)
    case .title: visitor.visit(\.title)
    case .tracknumber: visitor.visit(\.trackNumber)
    default: return false
    }
    return true
  }

  static func libraryItems(_ items: MusicItemCollection<Self>) -> LibraryItems { .musicVideos(items) }
}

extension Playlist: LibraryKeyPaths {
  static func stringKeyPath(_ keyPath: MusicLibraryFilter_KeyPath) -> KeyPath<LibraryFilter, String>? {
    switch keyPath {
    case .name: return \.name
    default: return nil
    }
  }

  static func optionalStringKeyPath(_ keyPath: MusicLibraryFilter_KeyPath) -> KeyPath<LibraryFilter, String?>? {
    nil
  }

  static func idKeyPath(_ keyPath: MusicLibraryFilter_KeyPath) -> KeyPath<LibraryFilter, MusicItemID>? {
    switch keyPath {
    case .id: return \.id
    default: return nil
    }
  }

  static func optionalBoolKeyPath(_ keyPath: MusicLibraryFilter_KeyPath) -> KeyPath<LibraryFilter, Bool?>? {
    nil
  }

  static func visitRelation<V: LibraryRelationVisitor>(
    _ keyPath: MusicLibraryFilter_KeyPath, _ visitor: inout V
  ) -> Bool where V.Root == LibraryFilter {
    false
  }

  static func visitSort<V: LibrarySortVisitor>(
    _ keyPath: MusicLibrarySortProperties_KeyPath, _ visitor: inout V
  ) -> Bool where V.Root == LibrarySortProperties {
    switch keyPath {
    case .lastplayeddate: visitor.visit(\.lastPlayedDate)
    case .libraryaddeddate: visitor.visit(\.libraryAddedDate)
    case .name: visitor.visit(\.name)
    default: return false
    }
    return true
  }

  static func libraryItems(_ items: MusicItemCollection<Self>) -> LibraryItems { .playlists(items) }
}

extension Playlist.Entry: LibraryKeyPaths {
  static func stringKeyPath(_ keyPath: MusicLibraryFilter_KeyPath) -> KeyPath<LibraryFilter, String>? {
    nil
  }

  static func optionalStringKeyPath(_ keyPath: MusicLibraryFilter_KeyPath) -> KeyPath<LibraryFilter, String?>? {
    nil
  }

  static func idKeyPath(_ keyPath: MusicLibraryFilter_KeyPath) -> KeyPath<LibraryFilter, MusicItemID>? {
    switch keyPath {
    case .id: return \.id
    default: return nil
    }
  }

  static func optionalBoolKeyPath(_ keyPath: MusicLibraryFilter_KeyPath) -> KeyPath<LibraryFilter, Bool?>? {
    nil
  }

  static func visitRelation<V: LibraryRelationVisitor>(
    _ keyPath: MusicLibraryFilter_KeyPath, _ visitor: inout V
  ) -> Bool where V.Root == LibraryFilter {
    false
  }

  static func visitSort<V: LibrarySortVisitor>(
    _ keyPath: MusicLibrarySortProperties_KeyPath, _ visitor: inout V
  ) -> Bool where V.Root == LibrarySortProperties {
    false
  }

  static func libraryItems(_ items: MusicItemCollection<Self>) -> LibraryItems { .playlistEntries(items) }
}

extension Song: LibraryKeyPaths {
  static func stringKeyPath(_ keyPath: MusicLibraryFilter_KeyPath) -> KeyPath<LibraryFilter, String>? {
    switch keyPath {
    case .title: return \.title
    default: return nil
    }
  }

  static func optionalStringKeyPath(_ keyPath: MusicLibraryFilter_KeyPath) -> KeyPath<LibraryFilter, String?>? {
    switch keyPath {
    case .albumtitle: return \.albumTitle
    case .artistname: return \.artistName
    case .composername: return \.composerName
    default: return nil
    }
  }

  static func idKeyPath(_ keyPath: MusicLibraryFilter_KeyPath) -> KeyPath<LibraryFilter, MusicItemID>? {
    switch keyPath {
    case .id: return \.id
    default: return nil
    }
  }

  static func optionalBoolKeyPath(_ keyPath: MusicLibraryFilter_KeyPath) -> KeyPath<LibraryFilter, Bool?>? {
    nil
  }

  static func visitRelation<V: LibraryRelationVisitor>(
    _ keyPath: MusicLibraryFilter_KeyPath, _ visitor: inout V
  ) -> Bool where V.Root == LibraryFilter {
    switch keyPath {
    case .albums: visitor.visit(\.albums)
    case .artists: visitor.visit(\.artists)
    case .genres: visitor.visit(\.genres)
    default: return false
    }
    return true
  }

  static func visitSort<V: LibrarySortVisitor>(
    _ keyPath: MusicLibrarySortProperties_KeyPath, _ visitor: inout V
  ) -> Bool where V.Root == LibrarySortProperties {
    switch keyPath {
    case .albumtitle: visitor.visit(\.albumTitle)
    case .artistname: visitor.visit(\.artistName)
    case .composername: visitor.visit(\.composerName)
    case .discnumber: visitor.visit(\.discNumber)
    case .duration: visitor.visit(\.duration)
    case .lastplayeddate: visitor.visit(\.lastPlayedDate)
    case .libraryaddeddate: visitor.visit(\.libraryAddedDate)
    case .playcount: visitor.visit(\.playCount)
    case .title: visitor.visit(\.title)
    case .tracknumber: visitor.visit(\.trackNumber)
    default: return false
    }
    return true
  }

  static func libraryItems(_ items: MusicItemCollection<Self>) -> LibraryItems { .songs(items) }
}

extension Track: LibraryKeyPaths {
  static func stringKeyPath(_ keyPath: MusicLibraryFilter_KeyPath) -> KeyPath<LibraryFilter, String>? {
    switch keyPath {
    case .title: return \.title
    default: return nil
    }
  }

  static func optionalStringKeyPath(_ keyPath: MusicLibraryFilter_KeyPath) -> KeyPath<LibraryFilter, String?>? {
    switch keyPath {
    case .albumtitle: return \.albumTitle
    case .artistname: return \.artistName
    default: return nil
    }
  }

  static func idKeyPath(_ keyPath: MusicLibraryFilter_KeyPath) -> KeyPath<LibraryFilter, MusicItemID>? {
    switch keyPath {
    case .id: return \.id
    default: return nil
    }
  }

  static func optionalBoolKeyPath(_ keyPath: MusicLibraryFilter_KeyPath) -> KeyPath<LibraryFilter, Bool?>? {
    nil
  }

  static func visitRelation<V: LibraryRelationVisitor>(
    _ keyPath: MusicLibraryFilter_KeyPath, _ visitor: inout V
  ) -> Bool where V.Root == LibraryFilter {
    switch keyPath {
    case .albums: visitor.visit(\.albums)
    case .artists: visitor.visit(\.artists)
    case .genres: visitor.visit(\.genres)
    default: return false
    }
    return true
  }

  static func visitSort<V: LibrarySortVisitor>(
    _ keyPath: MusicLibrarySortProperties_KeyPath, _ visitor: inout V
  ) -> Bool where V.Root == LibrarySortProperties {
    switch keyPath {
    case .albumtitle: visitor.visit(\.albumTitle)
    case .artistname: visitor.visit(\.artistName)
    case .discnumber: visitor.visit(\.discNumber)
    case .duration: visitor.visit(\.duration)
    case .lastplayeddate: visitor.visit(\.lastPlayedDate)
    case .libraryaddeddate: visitor.visit(\.libraryAddedDate)
    case .playcount: visitor.visit(\.playCount)
    case .title: visitor.visit(\.title)
    case .tracknumber: visitor.visit(\.trackNumber)
    default: return false
    }
    return true
  }

  static func libraryItems(_ items: MusicItemCollection<Self>) -> LibraryItems { .tracks(items) }
}

/// The SectionType value of a library section, by section type.
enum LibrarySectionValue {
  case titledSection(TitledSection)
  case album(Album)
  case artist(Artist)
  case genre(Genre)
  case playlist(Playlist)
}

protocol LibrarySectionKind: MusicLibrarySectionRequestable {
  static func librarySectionValue(_ value: Self) -> LibrarySectionValue
}

extension TitledSection: LibrarySectionKind {
  static func librarySectionValue(_ value: Self) -> LibrarySectionValue { .titledSection(value) }
}

extension Album: LibrarySectionKind {
  static func librarySectionValue(_ value: Self) -> LibrarySectionValue { .album(value) }
}

extension Artist: LibrarySectionKind {
  static func librarySectionValue(_ value: Self) -> LibrarySectionValue { .artist(value) }
}

extension Genre: LibrarySectionKind {
  static func librarySectionValue(_ value: Self) -> LibrarySectionValue { .genre(value) }
}

extension Playlist: LibrarySectionKind {
  static func librarySectionValue(_ value: Self) -> LibrarySectionValue { .playlist(value) }
}

// MARK: - Visitors

struct RequestRelationFilter<I: LibraryKeyPaths>: LibraryRelationVisitor {
  typealias Root = I.LibraryFilter
  var request: MusicLibraryRequest<I>
  let related: any MusicItem
  var applied = false

  mutating func visit<Related: MusicItem>(_ keyPath: KeyPath<Root, MusicItemCollection<Related>?>) {
    guard let related = related as? Related else { return }
    request.filter(matching: keyPath, contains: related)
    applied = true
  }
}

struct RequestSort<I: LibraryKeyPaths>: LibrarySortVisitor {
  typealias Root = I.LibrarySortProperties
  var request: MusicLibraryRequest<I>
  let ascending: Bool

  mutating func visit<Value>(_ keyPath: KeyPath<Root, Value>) {
    request.sort(by: keyPath, ascending: ascending)
  }
}

struct SectionedItemRelationFilter<S: LibrarySectionKind, I: LibraryKeyPaths>: LibraryRelationVisitor {
  typealias Root = I.LibraryFilter
  var request: MusicLibrarySectionedRequest<S, I>
  let related: any MusicItem
  var applied = false

  mutating func visit<Related: MusicItem>(_ keyPath: KeyPath<Root, MusicItemCollection<Related>?>) {
    guard let related = related as? Related else { return }
    request.filterItems(matching: keyPath, contains: related)
    applied = true
  }
}

struct SectionedItemSort<S: LibrarySectionKind, I: LibraryKeyPaths>: LibrarySortVisitor {
  typealias Root = I.LibrarySortProperties
  var request: MusicLibrarySectionedRequest<S, I>
  let ascending: Bool

  mutating func visit<Value>(_ keyPath: KeyPath<Root, Value>) {
    request.sortItems(by: keyPath, ascending: ascending)
  }
}

struct SectionedSectionSort<S: LibrarySectionKind & LibraryKeyPaths, I: LibraryKeyPaths>:
  LibrarySortVisitor
{
  typealias Root = S.LibrarySortProperties
  var request: MusicLibrarySectionedRequest<S, I>
  let ascending: Bool

  mutating func visit<Value>(_ keyPath: KeyPath<Root, Value>) {
    request.sortSections(by: keyPath, ascending: ascending)
  }
}

// MARK: - MusicLibraryRequest

/// `MusicLibraryResponse<MusicItemType>`.
final class HybridMusicLibraryResponse: HybridMusicLibraryResponseSpec {
  let items: LibraryItems
  let musicItemType: MusicLibraryRequestable_Type
  let description: String

  init<I: LibraryKeyPaths>(_ response: MusicLibraryResponse<I>, musicItemType: MusicLibraryRequestable_Type) {
    self.items = I.libraryItems(response.items)
    self.musicItemType = musicItemType
    self.description = response.description
    super.init()
  }

  var albums: (any HybridMusicItemCollection_AlbumSpec)? {
    if case .albums(let items) = items { return HybridMusicItemCollection_Album(items) }
    return nil
  }

  var artists: (any HybridMusicItemCollection_ArtistSpec)? {
    if case .artists(let items) = items { return HybridMusicItemCollection_Artist(items) }
    return nil
  }

  var genres: (any HybridMusicItemCollection_GenreSpec)? {
    if case .genres(let items) = items { return HybridMusicItemCollection_Genre(items) }
    return nil
  }

  var musicVideos: (any HybridMusicItemCollection_MusicVideoSpec)? {
    if case .musicVideos(let items) = items { return HybridMusicItemCollection_MusicVideo(items) }
    return nil
  }

  var playlists: (any HybridMusicItemCollection_PlaylistSpec)? {
    if case .playlists(let items) = items { return HybridMusicItemCollection_Playlist(items) }
    return nil
  }

  var playlistEntries: (any HybridMusicItemCollection_Playlist_EntrySpec)? {
    if case .playlistEntries(let items) = items { return HybridMusicItemCollection_Playlist_Entry(items) }
    return nil
  }

  var songs: (any HybridMusicItemCollection_SongSpec)? {
    if case .songs(let items) = items { return HybridMusicItemCollection_Song(items) }
    return nil
  }

  var tracks: (any HybridMusicItemCollection_TrackSpec)? {
    if case .tracks(let items) = items { return HybridMusicItemCollection_Track(items) }
    return nil
  }
}

/// `MusicLibraryRequest<MusicItemType>`.
final class HybridMusicLibraryRequest_Of<I: LibraryKeyPaths>: HybridMusicLibraryRequestSpec {
  private var value = MusicLibraryRequest<I>()
  private let musicItemType: MusicLibraryRequestable_Type

  init(musicItemType: MusicLibraryRequestable_Type) {
    self.musicItemType = musicItemType
    super.init()
  }

  var limit: Double {
    get { Double(value.limit) }
    set { value.limit = Int(newValue) }
  }

  var offset: Double {
    get { Double(value.offset) }
    set { value.offset = Int(newValue) }
  }

  var includeOnlyDownloadedContent: Bool {
    get { value.includeOnlyDownloadedContent }
    set { value.includeOnlyDownloadedContent = newValue }
  }

  func filterMatchingContains(keyPath: MusicLibraryFilter_KeyPath, text: String) throws {
    if let path = I.stringKeyPath(keyPath) {
      value.filter(matching: path, contains: text)
    } else if let path = I.optionalStringKeyPath(keyPath) {
      value.filter(matching: path, contains: text)
    } else {
      throw unsupportedLibraryKeyPath(I.self, keyPath.stringValue)
    }
  }

  func filterMatchingContainsRelatedItem(
    keyPath: MusicLibraryFilter_KeyPath, relatedItem: LibraryRelatedItem
  ) throws {
    var visitor = RequestRelationFilter(request: value, related: try relatedValue(relatedItem))
    guard I.visitRelation(keyPath, &visitor), visitor.applied else {
      throw unsupportedLibraryKeyPath(I.self, keyPath.stringValue)
    }
    value = visitor.request
  }

  func filterMatchingEqualTo(keyPath: MusicLibraryFilter_KeyPath, value text: String?) throws {
    if let path = I.idKeyPath(keyPath), let text {
      value.filter(matching: path, equalTo: MusicItemID(text))
    } else if let path = I.stringKeyPath(keyPath), let text {
      value.filter(matching: path, equalTo: text)
    } else if let path = I.optionalStringKeyPath(keyPath) {
      value.filter(matching: path, equalTo: text)
    } else {
      throw unsupportedLibraryKeyPath(I.self, keyPath.stringValue)
    }
  }

  func filterMatchingEqualToBool(keyPath: MusicLibraryFilter_KeyPath, value flag: Bool?) throws {
    guard let path = I.optionalBoolKeyPath(keyPath) else {
      throw unsupportedLibraryKeyPath(I.self, keyPath.stringValue)
    }
    value.filter(matching: path, equalTo: flag)
  }

  func filterMatchingMemberOf(keyPath: MusicLibraryFilter_KeyPath, values: [String]) throws {
    guard let path = I.idKeyPath(keyPath) else {
      throw unsupportedLibraryKeyPath(I.self, keyPath.stringValue)
    }
    value.filter(matching: path, memberOf: values.map { MusicItemID($0) })
  }

  func filterText(text: String) throws { value.filter(text: text) }

  func sortBy(keyPath: MusicLibrarySortProperties_KeyPath, ascending: Bool) throws {
    var visitor = RequestSort(request: value, ascending: ascending)
    guard I.visitSort(keyPath, &visitor) else {
      throw unsupportedLibraryKeyPath(I.self, keyPath.stringValue)
    }
    value = visitor.request
  }

  func response() throws -> Promise<any HybridMusicLibraryResponseSpec> {
    let request = value
    let musicItemType = musicItemType
    return musicKitPromise {
      HybridMusicLibraryResponse(try await request.response(), musicItemType: musicItemType)
    }
  }
}

/// The initializer of `MusicLibraryRequest<MusicItemType>`.
final class HybridMusicLibraryRequest_Static: HybridMusicLibraryRequest_StaticSpec {
  func init_(musicItemType: MusicLibraryRequestable_Type) throws -> any HybridMusicLibraryRequestSpec {
    switch musicItemType {
    case .album: return HybridMusicLibraryRequest_Of<Album>(musicItemType: musicItemType)
    case .artist: return HybridMusicLibraryRequest_Of<Artist>(musicItemType: musicItemType)
    case .genre: return HybridMusicLibraryRequest_Of<Genre>(musicItemType: musicItemType)
    case .musicvideo: return HybridMusicLibraryRequest_Of<MusicVideo>(musicItemType: musicItemType)
    case .playlist: return HybridMusicLibraryRequest_Of<Playlist>(musicItemType: musicItemType)
    case .playlistEntry: return HybridMusicLibraryRequest_Of<Playlist.Entry>(musicItemType: musicItemType)
    case .song: return HybridMusicLibraryRequest_Of<Song>(musicItemType: musicItemType)
    case .track: return HybridMusicLibraryRequest_Of<Track>(musicItemType: musicItemType)
    }
  }
}

// MARK: - MusicLibrarySectionedRequest

/// `TitledSection`.
final class HybridTitledSection: HybridTitledSectionSpec {
  let value: TitledSection

  init(_ value: TitledSection) {
    self.value = value
    super.init()
  }

  var id: String { value.id.rawValue }
  var title: String { value.title }
}

/// `MusicLibrarySection<SectionType, MusicItemType>`.
final class HybridMusicLibrarySection: HybridMusicLibrarySectionSpec {
  let id: String
  let section: LibrarySectionValue
  let items: LibraryItems
  let description: String

  init<S: LibrarySectionKind, I: LibraryKeyPaths>(_ section: MusicLibrarySection<S, I>) {
    self.id = section.id.rawValue
    // `subscript(dynamicMember:)` with the identity key path reads the SectionType value.
    self.section = S.librarySectionValue(section[dynamicMember: \S.self])
    self.items = I.libraryItems(section.items)
    self.description = section.description
    super.init()
  }

  var titledSection: (any HybridTitledSectionSpec)? {
    if case .titledSection(let value) = section { return HybridTitledSection(value) }
    return nil
  }

  var album: (any HybridAlbumSpec)? {
    if case .album(let value) = section { return HybridAlbum(value) }
    return nil
  }

  var artist: (any HybridArtistSpec)? {
    if case .artist(let value) = section { return HybridArtist(value) }
    return nil
  }

  var genre: (any HybridGenreSpec)? {
    if case .genre(let value) = section { return HybridGenre(value) }
    return nil
  }

  var playlist: (any HybridPlaylistSpec)? {
    if case .playlist(let value) = section { return HybridPlaylist(value) }
    return nil
  }

  var albums: (any HybridMusicItemCollection_AlbumSpec)? {
    if case .albums(let items) = items { return HybridMusicItemCollection_Album(items) }
    return nil
  }

  var artists: (any HybridMusicItemCollection_ArtistSpec)? {
    if case .artists(let items) = items { return HybridMusicItemCollection_Artist(items) }
    return nil
  }

  var genres: (any HybridMusicItemCollection_GenreSpec)? {
    if case .genres(let items) = items { return HybridMusicItemCollection_Genre(items) }
    return nil
  }

  var musicVideos: (any HybridMusicItemCollection_MusicVideoSpec)? {
    if case .musicVideos(let items) = items { return HybridMusicItemCollection_MusicVideo(items) }
    return nil
  }

  var playlists: (any HybridMusicItemCollection_PlaylistSpec)? {
    if case .playlists(let items) = items { return HybridMusicItemCollection_Playlist(items) }
    return nil
  }

  var playlistEntries: (any HybridMusicItemCollection_Playlist_EntrySpec)? {
    if case .playlistEntries(let items) = items { return HybridMusicItemCollection_Playlist_Entry(items) }
    return nil
  }

  var songs: (any HybridMusicItemCollection_SongSpec)? {
    if case .songs(let items) = items { return HybridMusicItemCollection_Song(items) }
    return nil
  }

  var tracks: (any HybridMusicItemCollection_TrackSpec)? {
    if case .tracks(let items) = items { return HybridMusicItemCollection_Track(items) }
    return nil
  }
}

/// `MusicLibrarySectionedResponse<SectionType, MusicItemType>`.
final class HybridMusicLibrarySectionedResponse: HybridMusicLibrarySectionedResponseSpec {
  let sections: [any HybridMusicLibrarySectionSpec]
  let description: String

  init<S: LibrarySectionKind, I: LibraryKeyPaths>(_ response: MusicLibrarySectionedResponse<S, I>) {
    self.sections = response.sections.map { HybridMusicLibrarySection($0) }
    self.description = response.description
    super.init()
  }
}

/// `MusicLibrarySectionedRequest<SectionType, MusicItemType>` for a SectionType that is not
/// MusicLibraryRequestable (TitledSection): its section filters are unavailable, as in Swift.
class HybridMusicLibrarySectionedRequest_Of<S: LibrarySectionKind, I: LibraryKeyPaths>:
  HybridMusicLibrarySectionedRequestSpec
{
  var value = MusicLibrarySectionedRequest<S, I>()

  override init() {
    super.init()
  }

  var limit: Double {
    get { Double(value.limit) }
    set { value.limit = Int(newValue) }
  }

  var offset: Double {
    get { Double(value.offset) }
    set { value.offset = Int(newValue) }
  }

  var includeOnlyDownloadedContent: Bool {
    get { value.includeOnlyDownloadedContent }
    set { value.includeOnlyDownloadedContent = newValue }
  }

  func filterItemsMatchingContains(keyPath: MusicLibraryFilter_KeyPath, text: String) throws {
    if let path = I.stringKeyPath(keyPath) {
      value.filterItems(matching: path, contains: text)
    } else if let path = I.optionalStringKeyPath(keyPath) {
      value.filterItems(matching: path, contains: text)
    } else {
      throw unsupportedLibraryKeyPath(I.self, keyPath.stringValue)
    }
  }

  func filterItemsMatchingContainsRelatedItem(
    keyPath: MusicLibraryFilter_KeyPath, relatedItem: LibraryRelatedItem
  ) throws {
    var visitor = SectionedItemRelationFilter(request: value, related: try relatedValue(relatedItem))
    guard I.visitRelation(keyPath, &visitor), visitor.applied else {
      throw unsupportedLibraryKeyPath(I.self, keyPath.stringValue)
    }
    value = visitor.request
  }

  func filterItemsMatchingEqualTo(keyPath: MusicLibraryFilter_KeyPath, value text: String?) throws {
    if let path = I.idKeyPath(keyPath), let text {
      value.filterItems(matching: path, equalTo: MusicItemID(text))
    } else if let path = I.stringKeyPath(keyPath), let text {
      value.filterItems(matching: path, equalTo: text)
    } else if let path = I.optionalStringKeyPath(keyPath) {
      value.filterItems(matching: path, equalTo: text)
    } else {
      throw unsupportedLibraryKeyPath(I.self, keyPath.stringValue)
    }
  }

  func filterItemsMatchingEqualToBool(keyPath: MusicLibraryFilter_KeyPath, value flag: Bool?) throws {
    guard let path = I.optionalBoolKeyPath(keyPath) else {
      throw unsupportedLibraryKeyPath(I.self, keyPath.stringValue)
    }
    value.filterItems(matching: path, equalTo: flag)
  }

  func filterItemsMatchingMemberOf(keyPath: MusicLibraryFilter_KeyPath, values: [String]) throws {
    guard let path = I.idKeyPath(keyPath) else {
      throw unsupportedLibraryKeyPath(I.self, keyPath.stringValue)
    }
    value.filterItems(matching: path, memberOf: values.map { MusicItemID($0) })
  }

  func filterItemsText(text: String) throws { value.filterItems(text: text) }

  func sortItemsBy(keyPath: MusicLibrarySortProperties_KeyPath, ascending: Bool) throws {
    var visitor = SectionedItemSort(request: value, ascending: ascending)
    guard I.visitSort(keyPath, &visitor) else {
      throw unsupportedLibraryKeyPath(I.self, keyPath.stringValue)
    }
    value = visitor.request
  }

  func filterSectionsMatchingContains(keyPath: MusicLibraryFilter_KeyPath, text: String) throws {
    throw unsupportedLibraryKeyPath(S.self, keyPath.stringValue)
  }

  func filterSectionsMatchingEqualTo(keyPath: MusicLibraryFilter_KeyPath, value text: String?) throws {
    throw unsupportedLibraryKeyPath(S.self, keyPath.stringValue)
  }

  func filterSectionsMatchingEqualToBool(keyPath: MusicLibraryFilter_KeyPath, value flag: Bool?) throws {
    throw unsupportedLibraryKeyPath(S.self, keyPath.stringValue)
  }

  func filterSectionsMatchingMemberOf(keyPath: MusicLibraryFilter_KeyPath, values: [String]) throws {
    throw unsupportedLibraryKeyPath(S.self, keyPath.stringValue)
  }

  func filterSectionsText(text: String) throws {
    throw unsupportedLibraryKeyPath(S.self, "text")
  }

  func sortSectionsBy(keyPath: MusicLibrarySortProperties_KeyPath, ascending: Bool) throws {
    throw unsupportedLibraryKeyPath(S.self, keyPath.stringValue)
  }

  func response() throws -> Promise<any HybridMusicLibrarySectionedResponseSpec> {
    let request = value
    return musicKitPromise { HybridMusicLibrarySectionedResponse(try await request.response()) }
  }
}

/// `MusicLibrarySectionedRequest<SectionType, MusicItemType>` for a MusicLibraryRequestable SectionType.
final class HybridMusicLibrarySectionedRequest_OfRequestable<
  S: LibrarySectionKind & LibraryKeyPaths, I: LibraryKeyPaths
>: HybridMusicLibrarySectionedRequest_Of<S, I> {
  override func filterSectionsMatchingContains(keyPath: MusicLibraryFilter_KeyPath, text: String) throws {
    if let path = S.stringKeyPath(keyPath) {
      value.filterSections(matching: path, contains: text)
    } else if let path = S.optionalStringKeyPath(keyPath) {
      value.filterSections(matching: path, contains: text)
    } else {
      throw unsupportedLibraryKeyPath(S.self, keyPath.stringValue)
    }
  }

  override func filterSectionsMatchingEqualTo(keyPath: MusicLibraryFilter_KeyPath, value text: String?) throws {
    if let path = S.idKeyPath(keyPath), let text {
      value.filterSections(matching: path, equalTo: MusicItemID(text))
    } else if let path = S.stringKeyPath(keyPath), let text {
      value.filterSections(matching: path, equalTo: text)
    } else if let path = S.optionalStringKeyPath(keyPath) {
      value.filterSections(matching: path, equalTo: text)
    } else {
      throw unsupportedLibraryKeyPath(S.self, keyPath.stringValue)
    }
  }

  override func filterSectionsMatchingEqualToBool(keyPath: MusicLibraryFilter_KeyPath, value flag: Bool?) throws {
    guard let path = S.optionalBoolKeyPath(keyPath) else {
      throw unsupportedLibraryKeyPath(S.self, keyPath.stringValue)
    }
    value.filterSections(matching: path, equalTo: flag)
  }

  override func filterSectionsMatchingMemberOf(keyPath: MusicLibraryFilter_KeyPath, values: [String]) throws {
    guard let path = S.idKeyPath(keyPath) else {
      throw unsupportedLibraryKeyPath(S.self, keyPath.stringValue)
    }
    value.filterSections(matching: path, memberOf: values.map { MusicItemID($0) })
  }

  override func filterSectionsText(text: String) throws { value.filterSections(text: text) }

  override func sortSectionsBy(keyPath: MusicLibrarySortProperties_KeyPath, ascending: Bool) throws {
    var visitor = SectionedSectionSort(request: value, ascending: ascending)
    guard S.visitSort(keyPath, &visitor) else {
      throw unsupportedLibraryKeyPath(S.self, keyPath.stringValue)
    }
    value = visitor.request
  }
}

/// The initializer of `MusicLibrarySectionedRequest<SectionType, MusicItemType>`.
final class HybridMusicLibrarySectionedRequest_Static: HybridMusicLibrarySectionedRequest_StaticSpec {
  func init_(
    sectionType: MusicLibrarySectionRequestable_Type, musicItemType: MusicLibraryRequestable_Type
  ) throws -> any HybridMusicLibrarySectionedRequestSpec {
    switch (sectionType, musicItemType) {
    case (.titledsection, .album):
      return HybridMusicLibrarySectionedRequest_Of<TitledSection, Album>()
    case (.titledsection, .artist):
      return HybridMusicLibrarySectionedRequest_Of<TitledSection, Artist>()
    case (.titledsection, .genre):
      return HybridMusicLibrarySectionedRequest_Of<TitledSection, Genre>()
    case (.titledsection, .musicvideo):
      return HybridMusicLibrarySectionedRequest_Of<TitledSection, MusicVideo>()
    case (.titledsection, .playlist):
      return HybridMusicLibrarySectionedRequest_Of<TitledSection, Playlist>()
    case (.titledsection, .playlistEntry):
      return HybridMusicLibrarySectionedRequest_Of<TitledSection, Playlist.Entry>()
    case (.titledsection, .song):
      return HybridMusicLibrarySectionedRequest_Of<TitledSection, Song>()
    case (.titledsection, .track):
      return HybridMusicLibrarySectionedRequest_Of<TitledSection, Track>()
    case (.album, .album):
      return HybridMusicLibrarySectionedRequest_OfRequestable<Album, Album>()
    case (.album, .artist):
      return HybridMusicLibrarySectionedRequest_OfRequestable<Album, Artist>()
    case (.album, .genre):
      return HybridMusicLibrarySectionedRequest_OfRequestable<Album, Genre>()
    case (.album, .musicvideo):
      return HybridMusicLibrarySectionedRequest_OfRequestable<Album, MusicVideo>()
    case (.album, .playlist):
      return HybridMusicLibrarySectionedRequest_OfRequestable<Album, Playlist>()
    case (.album, .playlistEntry):
      return HybridMusicLibrarySectionedRequest_OfRequestable<Album, Playlist.Entry>()
    case (.album, .song):
      return HybridMusicLibrarySectionedRequest_OfRequestable<Album, Song>()
    case (.album, .track):
      return HybridMusicLibrarySectionedRequest_OfRequestable<Album, Track>()
    case (.artist, .album):
      return HybridMusicLibrarySectionedRequest_OfRequestable<Artist, Album>()
    case (.artist, .artist):
      return HybridMusicLibrarySectionedRequest_OfRequestable<Artist, Artist>()
    case (.artist, .genre):
      return HybridMusicLibrarySectionedRequest_OfRequestable<Artist, Genre>()
    case (.artist, .musicvideo):
      return HybridMusicLibrarySectionedRequest_OfRequestable<Artist, MusicVideo>()
    case (.artist, .playlist):
      return HybridMusicLibrarySectionedRequest_OfRequestable<Artist, Playlist>()
    case (.artist, .playlistEntry):
      return HybridMusicLibrarySectionedRequest_OfRequestable<Artist, Playlist.Entry>()
    case (.artist, .song):
      return HybridMusicLibrarySectionedRequest_OfRequestable<Artist, Song>()
    case (.artist, .track):
      return HybridMusicLibrarySectionedRequest_OfRequestable<Artist, Track>()
    case (.genre, .album):
      return HybridMusicLibrarySectionedRequest_OfRequestable<Genre, Album>()
    case (.genre, .artist):
      return HybridMusicLibrarySectionedRequest_OfRequestable<Genre, Artist>()
    case (.genre, .genre):
      return HybridMusicLibrarySectionedRequest_OfRequestable<Genre, Genre>()
    case (.genre, .musicvideo):
      return HybridMusicLibrarySectionedRequest_OfRequestable<Genre, MusicVideo>()
    case (.genre, .playlist):
      return HybridMusicLibrarySectionedRequest_OfRequestable<Genre, Playlist>()
    case (.genre, .playlistEntry):
      return HybridMusicLibrarySectionedRequest_OfRequestable<Genre, Playlist.Entry>()
    case (.genre, .song):
      return HybridMusicLibrarySectionedRequest_OfRequestable<Genre, Song>()
    case (.genre, .track):
      return HybridMusicLibrarySectionedRequest_OfRequestable<Genre, Track>()
    case (.playlist, .album):
      return HybridMusicLibrarySectionedRequest_OfRequestable<Playlist, Album>()
    case (.playlist, .artist):
      return HybridMusicLibrarySectionedRequest_OfRequestable<Playlist, Artist>()
    case (.playlist, .genre):
      return HybridMusicLibrarySectionedRequest_OfRequestable<Playlist, Genre>()
    case (.playlist, .musicvideo):
      return HybridMusicLibrarySectionedRequest_OfRequestable<Playlist, MusicVideo>()
    case (.playlist, .playlist):
      return HybridMusicLibrarySectionedRequest_OfRequestable<Playlist, Playlist>()
    case (.playlist, .playlistEntry):
      return HybridMusicLibrarySectionedRequest_OfRequestable<Playlist, Playlist.Entry>()
    case (.playlist, .song):
      return HybridMusicLibrarySectionedRequest_OfRequestable<Playlist, Song>()
    case (.playlist, .track):
      return HybridMusicLibrarySectionedRequest_OfRequestable<Playlist, Track>()
    }
  }
}

// MARK: - MusicLibrarySearchRequest

extension MusicLibrarySearchable_Type {
  init?(_ type: any MusicLibrarySearchable.Type) {
    switch ObjectIdentifier(type) {
    case ObjectIdentifier(Album.self): self = .album
    case ObjectIdentifier(Artist.self): self = .artist
    case ObjectIdentifier(MusicVideo.self): self = .musicvideo
    case ObjectIdentifier(Playlist.self): self = .playlist
    case ObjectIdentifier(Song.self): self = .song
    default: return nil
    }
  }

  var musicKit: any MusicLibrarySearchable.Type {
    switch self {
    case .album: return Album.self
    case .artist: return Artist.self
    case .musicvideo: return MusicVideo.self
    case .playlist: return Playlist.self
    case .song: return Song.self
    }
  }
}

/// `MusicLibrarySearchRequest`.
final class HybridMusicLibrarySearchRequest: HybridMusicLibrarySearchRequestSpec {
  private var value: MusicLibrarySearchRequest

  init(_ value: MusicLibrarySearchRequest) {
    self.value = value
    super.init()
  }

  var term: String { value.term }
  var types: [MusicLibrarySearchable_Type] {
    value.types.compactMap { MusicLibrarySearchable_Type($0) }
  }

  var includeTopResults: Bool {
    get { value.includeTopResults }
    set { value.includeTopResults = newValue }
  }

  var limit: Double {
    get { Double(value.limit) }
    set { value.limit = Int(newValue) }
  }

  func response() throws -> Promise<any HybridMusicLibrarySearchResponseSpec> {
    let request = value
    return musicKitPromise { HybridMusicLibrarySearchResponse(try await request.response()) }
  }
}

/// The static members of `MusicLibrarySearchRequest`.
final class HybridMusicLibrarySearchRequest_Static: HybridMusicLibrarySearchRequest_StaticSpec {
  func init_(term: String, types: [MusicLibrarySearchable_Type]) throws
    -> any HybridMusicLibrarySearchRequestSpec
  {
    HybridMusicLibrarySearchRequest(MusicLibrarySearchRequest(term: term, types: types.map(\.musicKit)))
  }
}

/// `MusicLibrarySearchResponse`.
final class HybridMusicLibrarySearchResponse: HybridMusicLibrarySearchResponseSpec {
  let value: MusicLibrarySearchResponse

  init(_ value: MusicLibrarySearchResponse) {
    self.value = value
    super.init()
  }

  var albums: any HybridMusicItemCollection_AlbumSpec { HybridMusicItemCollection_Album(value.albums) }
  var artists: any HybridMusicItemCollection_ArtistSpec {
    HybridMusicItemCollection_Artist(value.artists)
  }
  var musicVideos: any HybridMusicItemCollection_MusicVideoSpec {
    HybridMusicItemCollection_MusicVideo(value.musicVideos)
  }
  var playlists: any HybridMusicItemCollection_PlaylistSpec {
    HybridMusicItemCollection_Playlist(value.playlists)
  }
  var songs: any HybridMusicItemCollection_SongSpec { HybridMusicItemCollection_Song(value.songs) }
  var topResults: any HybridMusicItemCollection_MusicLibrarySearchResponse_TopResultSpec {
    HybridMusicItemCollection_MusicLibrarySearchResponse_TopResult(value.topResults)
  }
  var description: String { value.description }
}

/// `MusicLibrarySearchResponse.TopResult`.
final class HybridMusicLibrarySearchResponse_TopResult: HybridMusicLibrarySearchResponse_TopResultSpec {
  let value: MusicLibrarySearchResponse.TopResult

  init(_ value: MusicLibrarySearchResponse.TopResult) {
    self.value = value
    super.init()
  }

  var case_: MusicLibrarySearchResponse_TopResult_Case {
    switch value {
    case .album: return .album
    case .artist: return .artist
    case .musicVideo: return .musicvideo
    case .playlist: return .playlist
    case .song: return .song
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

  var musicVideo: (any HybridMusicVideoSpec)? {
    if case .musicVideo(let item) = value { return HybridMusicVideo(item) }
    return nil
  }

  var playlist: (any HybridPlaylistSpec)? {
    if case .playlist(let item) = value { return HybridPlaylist(item) }
    return nil
  }

  var song: (any HybridSongSpec)? {
    if case .song(let item) = value { return HybridSong(item) }
    return nil
  }
  var description: String { value.description }

  func encodeTo() throws -> String { try encodeJSON(value) }
}

/// `MusicItemCollection<MusicLibrarySearchResponse.TopResult>`.
final class HybridMusicItemCollection_MusicLibrarySearchResponse_TopResult:
  HybridMusicItemCollection_MusicLibrarySearchResponse_TopResultSpec
{
  let value: MusicItemCollection<MusicLibrarySearchResponse.TopResult>

  init(_ value: MusicItemCollection<MusicLibrarySearchResponse.TopResult>) {
    self.value = value
    super.init()
  }

  var title: String? { value.title }
  var hasNextBatch: Bool { value.hasNextBatch }
  var description: String { value.description }

  func nextBatch(limit: Double?) throws -> Promise<
    (any HybridMusicItemCollection_MusicLibrarySearchResponse_TopResultSpec)?
  > {
    let value = self.value
    return musicKitPromise {
      try await value.nextBatch(limit: limit.map { Int($0) }).map {
        HybridMusicItemCollection_MusicLibrarySearchResponse_TopResult($0)
      }
    }
  }

  func toArray() throws -> [any HybridMusicLibrarySearchResponse_TopResultSpec] {
    value.map { HybridMusicLibrarySearchResponse_TopResult($0) }
  }
}

// MARK: - MusicLibrary

private func addableValue(_ item: LibraryAddableItem) throws -> any MusicLibraryAddable {
  switch item {
  case .first(let playable):
    if let value = (playable as? MusicKitPlayable)?.playable as? any MusicLibraryAddable { return value }
  case .second(let video):
    if let value = (video as? HybridMusicVideo)?.value { return value }
  }
  throw unsupportedArgument("MusicLibrary.add")
}

private func playlistAddableValue(_ item: LibraryAddableItem) throws -> any MusicPlaylistAddable {
  switch item {
  case .first(let playable):
    if let value = (playable as? MusicKitPlayable)?.playable as? any MusicPlaylistAddable {
      return value
    }
  case .second(let video):
    if let value = (video as? HybridMusicVideo)?.value { return value }
  }
  throw unsupportedArgument("MusicLibrary.add(_:to:)")
}

private func playlistValue(_ playlist: any HybridPlaylistSpec) throws -> Playlist {
  guard let value = (playlist as? HybridPlaylist)?.value else {
    throw unsupportedArgument("MusicLibrary.playlist")
  }
  return value
}

/// `createPlaylist(items:)` and `edit(items:)` take items of one concrete type, as in Swift.
private func sameType<T: MusicPlaylistAddable>(_ first: T, _ items: [any MusicPlaylistAddable]) throws
  -> [T]
{
  let all = items.compactMap { $0 as? T }
  guard all.count == items.count else {
    throw RuntimeError.error(
      withMessage: "MusicLibrary#mixedItemTypes: the items must all be of one type")
  }
  return all
}

private func NitroMusicKit_add<T: MusicLibraryAddable>(_ library: MusicLibrary, _ item: T) async throws {
  try await library.add(item)
}

private func NitroMusicKit_add<T: MusicPlaylistAddable>(
  _ library: MusicLibrary, _ item: T, to playlist: Playlist
)
  async throws -> Playlist
{
  try await library.add(item, to: playlist)
}

private func NitroMusicKit_createPlaylist<T: MusicPlaylistAddable>(
  _ library: MusicLibrary, name: String, description: String?, authorDisplayName: String?,
  first: T, items: [any MusicPlaylistAddable]
) async throws -> Playlist {
  try await library.createPlaylist(
    name: name, description: description, authorDisplayName: authorDisplayName,
    items: try sameType(first, items))
}

private func NitroMusicKit_edit<T: MusicPlaylistAddable>(
  _ library: MusicLibrary, _ playlist: Playlist, name: String?, description: String?,
  authorDisplayName: String?, first: T, items: [any MusicPlaylistAddable]
) async throws -> Playlist {
  try await library.edit(
    playlist, name: name, description: description, authorDisplayName: authorDisplayName,
    items: try sameType(first, items))
}

/// `MusicLibrary`.
final class HybridMusicLibrary: HybridMusicLibrarySpec {
  let value: MusicLibrary

  init(_ value: MusicLibrary) {
    self.value = value
    super.init()
  }

  func add(item: LibraryAddableItem) throws -> Promise<Void> {
    let library = value
    let item = try addableValue(item)
    return musicKitPromise { try await NitroMusicKit_add(library, item) }
  }

  func addTo(item: LibraryAddableItem, playlist: any HybridPlaylistSpec) throws
    -> Promise<any HybridPlaylistSpec>
  {
    let library = value
    let item = try playlistAddableValue(item)
    let playlist = try playlistValue(playlist)
    return musicKitPromise { HybridPlaylist(try await NitroMusicKit_add(library, item, to: playlist)) }
  }

  func createPlaylist(name: String, description: String?, authorDisplayName: String?) throws
    -> Promise<any HybridPlaylistSpec>
  {
    let library = value
    return musicKitPromise {
      HybridPlaylist(
        try await library.createPlaylist(
          name: name, description: description, authorDisplayName: authorDisplayName))
    }
  }

  func createPlaylistItems(
    name: String, description: String?, authorDisplayName: String?, items: [LibraryAddableItem]
  ) throws -> Promise<any HybridPlaylistSpec> {
    let library = value
    let items = try items.map(playlistAddableValue)
    return musicKitPromise {
      guard let first = items.first else {
        return HybridPlaylist(
          try await library.createPlaylist(
            name: name, description: description, authorDisplayName: authorDisplayName))
      }
      return HybridPlaylist(
        try await NitroMusicKit_createPlaylist(
          library, name: name, description: description, authorDisplayName: authorDisplayName,
          first: first, items: items))
    }
  }

  func edit(
    playlist: any HybridPlaylistSpec, name: String?, description: String?, authorDisplayName: String?
  ) throws -> Promise<any HybridPlaylistSpec> {
    let library = value
    let playlist = try playlistValue(playlist)
    return musicKitPromise {
      HybridPlaylist(
        try await library.edit(
          playlist, name: name, description: description, authorDisplayName: authorDisplayName))
    }
  }

  func editItems(
    playlist: any HybridPlaylistSpec, name: String?, description: String?, authorDisplayName: String?,
    items: [LibraryAddableItem]
  ) throws -> Promise<any HybridPlaylistSpec> {
    let library = value
    let playlist = try playlistValue(playlist)
    let items = try items.map(playlistAddableValue)
    return musicKitPromise {
      guard let first = items.first else {
        return HybridPlaylist(
          try await library.edit(
            playlist, name: name, description: description, authorDisplayName: authorDisplayName,
            items: [Song]()))
      }
      return HybridPlaylist(
        try await NitroMusicKit_edit(
          library, playlist, name: name, description: description,
          authorDisplayName: authorDisplayName, first: first, items: items))
    }
  }
}

/// The static members of `MusicLibrary`.
final class HybridMusicLibrary_Static: HybridMusicLibrary_StaticSpec {
  var shared: any HybridMusicLibrarySpec { HybridMusicLibrary(.shared) }
}
