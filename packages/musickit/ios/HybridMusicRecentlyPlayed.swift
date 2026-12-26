import MusicKit
import NitroModules

/// The items of a recently played response, by item type.
enum RecentlyPlayedItems {
  case musicVideos(MusicItemCollection<MusicVideo>)
  case recentlyPlayedMusicItems(MusicItemCollection<RecentlyPlayedMusicItem>)
  case songs(MusicItemCollection<Song>)
  case stations(MusicItemCollection<Station>)
  case tracks(MusicItemCollection<Track>)
}

/// An item type MusicRecentlyPlayedRequest can be specialized with.
protocol RecentlyPlayedKind: MusicRecentlyPlayedRequestable, Decodable {
  static func recentlyPlayedItems(_ items: MusicItemCollection<Self>) -> RecentlyPlayedItems
}

extension MusicVideo: RecentlyPlayedKind {
  static func recentlyPlayedItems(_ items: MusicItemCollection<Self>) -> RecentlyPlayedItems {
    .musicVideos(items)
  }
}

extension RecentlyPlayedMusicItem: RecentlyPlayedKind {
  static func recentlyPlayedItems(_ items: MusicItemCollection<Self>) -> RecentlyPlayedItems {
    .recentlyPlayedMusicItems(items)
  }
}

extension Song: RecentlyPlayedKind {
  static func recentlyPlayedItems(_ items: MusicItemCollection<Self>) -> RecentlyPlayedItems {
    .songs(items)
  }
}

extension Station: RecentlyPlayedKind {
  static func recentlyPlayedItems(_ items: MusicItemCollection<Self>) -> RecentlyPlayedItems {
    .stations(items)
  }
}

extension Track: RecentlyPlayedKind {
  static func recentlyPlayedItems(_ items: MusicItemCollection<Self>) -> RecentlyPlayedItems {
    .tracks(items)
  }
}

/// `MusicRecentlyPlayedResponse<MusicItemType>`.
final class HybridMusicRecentlyPlayedResponse: HybridMusicRecentlyPlayedResponseSpec {
  let items: RecentlyPlayedItems
  let description: String

  init<I: RecentlyPlayedKind>(_ response: MusicRecentlyPlayedResponse<I>) {
    self.items = I.recentlyPlayedItems(response.items)
    self.description = response.description
    super.init()
  }

  var musicVideos: (any HybridMusicItemCollection_MusicVideoSpec)? {
    if case .musicVideos(let items) = items { return HybridMusicItemCollection_MusicVideo(items) }
    return nil
  }

  var recentlyPlayedMusicItems: (any HybridMusicItemCollection_RecentlyPlayedMusicItemSpec)? {
    if case .recentlyPlayedMusicItems(let items) = items { return HybridMusicItemCollection_RecentlyPlayedMusicItem(items) }
    return nil
  }

  var songs: (any HybridMusicItemCollection_SongSpec)? {
    if case .songs(let items) = items { return HybridMusicItemCollection_Song(items) }
    return nil
  }

  var stations: (any HybridMusicItemCollection_StationSpec)? {
    if case .stations(let items) = items { return HybridMusicItemCollection_Station(items) }
    return nil
  }

  var tracks: (any HybridMusicItemCollection_TrackSpec)? {
    if case .tracks(let items) = items { return HybridMusicItemCollection_Track(items) }
    return nil
  }
}

/// `MusicRecentlyPlayedRequest<MusicItemType>`.
final class HybridMusicRecentlyPlayedRequest_Of<I: RecentlyPlayedKind>:
  HybridMusicRecentlyPlayedRequestSpec
{
  private var value = MusicRecentlyPlayedRequest<I>()

  override init() {
    super.init()
  }

  var limit: Double? {
    get { number(value.limit) }
    set { value.limit = newValue.map { Int($0) } }
  }

  var offset: Double? {
    get { number(value.offset) }
    set { value.offset = newValue.map { Int($0) } }
  }

  func response() throws -> Promise<any HybridMusicRecentlyPlayedResponseSpec> {
    let value = self.value
    return musicKitPromise { HybridMusicRecentlyPlayedResponse(try await value.response()) }
  }
}

/// The initializer of `MusicRecentlyPlayedRequest<MusicItemType>`.
final class HybridMusicRecentlyPlayedRequest_Static: HybridMusicRecentlyPlayedRequest_StaticSpec {
  func init_(musicItemType: MusicRecentlyPlayedRequestable_Type) throws
    -> any HybridMusicRecentlyPlayedRequestSpec
  {
    switch musicItemType {
    case .musicvideo: return HybridMusicRecentlyPlayedRequest_Of<MusicVideo>()
    case .recentlyplayedmusicitem: return HybridMusicRecentlyPlayedRequest_Of<RecentlyPlayedMusicItem>()
    case .song: return HybridMusicRecentlyPlayedRequest_Of<Song>()
    case .station: return HybridMusicRecentlyPlayedRequest_Of<Station>()
    case .track: return HybridMusicRecentlyPlayedRequest_Of<Track>()
    }
  }
}
