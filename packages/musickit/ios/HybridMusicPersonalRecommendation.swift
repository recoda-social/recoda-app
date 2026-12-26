import MusicKit
import NitroModules

extension MusicPersonalRecommendationItem_Type {
  init?(_ type: any MusicPersonalRecommendationItem.Type) {
    switch ObjectIdentifier(type) {
    case ObjectIdentifier(Album.self): self = .album
    case ObjectIdentifier(Playlist.self): self = .playlist
    case ObjectIdentifier(Station.self): self = .station
    default: return nil
    }
  }
}

/// `MusicPersonalRecommendation`.
final class HybridMusicPersonalRecommendation: HybridMusicPersonalRecommendationSpec {
  let value: MusicPersonalRecommendation

  init(_ value: MusicPersonalRecommendation) {
    self.value = value
    super.init()
  }

  var id: String { value.id.rawValue }
  var title: String? { value.title }
  var reason: String? { value.reason }
  var nextRefreshDate: Date? { value.nextRefreshDate }
  var types: [MusicPersonalRecommendationItem_Type] {
    value.types.compactMap { MusicPersonalRecommendationItem_Type($0) }
  }
  var albums: any HybridMusicItemCollection_AlbumSpec { HybridMusicItemCollection_Album(value.albums) }
  var playlists: any HybridMusicItemCollection_PlaylistSpec {
    HybridMusicItemCollection_Playlist(value.playlists)
  }
  var stations: any HybridMusicItemCollection_StationSpec {
    HybridMusicItemCollection_Station(value.stations)
  }
  var items: any HybridMusicItemCollection_MusicPersonalRecommendation_ItemSpec {
    HybridMusicItemCollection_MusicPersonalRecommendation_Item(value.items)
  }
  var description: String { value.description }

  func encodeTo() throws -> String { try encodeJSON(value) }
}

/// The static members of `MusicPersonalRecommendation`.
final class HybridMusicPersonalRecommendation_Static: HybridMusicPersonalRecommendation_StaticSpec {
  func initFrom(json: String) throws -> any HybridMusicPersonalRecommendationSpec {
    HybridMusicPersonalRecommendation(try decodeJSON(MusicPersonalRecommendation.self, from: json))
  }
}

/// `MusicPersonalRecommendation.Item`.
final class HybridMusicPersonalRecommendation_Item: HybridMusicPersonalRecommendation_ItemSpec {
  let value: MusicPersonalRecommendation.Item

  init(_ value: MusicPersonalRecommendation.Item) {
    self.value = value
    super.init()
  }

  var case_: MusicPersonalRecommendation_Item_Case {
    switch value {
    case .album: return .album
    case .playlist: return .playlist
    case .station: return .station
    @unknown default: return .unknown
    }
  }

  var album: (any HybridAlbumSpec)? {
    if case .album(let item) = value { return HybridAlbum(item) }
    return nil
  }

  var playlist: (any HybridPlaylistSpec)? {
    if case .playlist(let item) = value { return HybridPlaylist(item) }
    return nil
  }

  var station: (any HybridStationSpec)? {
    if case .station(let item) = value { return HybridStation(item) }
    return nil
  }

  var id: String { value.id.rawValue }
  var artwork: (any HybridArtworkSpec)? { value.artwork.map { HybridArtwork($0) } }
  var title: String { value.title }
  var subtitle: String? { value.subtitle }
  var description: String { value.description }

  func encodeTo() throws -> String { try encodeJSON(value) }
}

/// The static members of `MusicPersonalRecommendation.Item`.
final class HybridMusicPersonalRecommendation_Item_Static: HybridMusicPersonalRecommendation_Item_StaticSpec {
  func initFrom(json: String) throws -> any HybridMusicPersonalRecommendation_ItemSpec {
    HybridMusicPersonalRecommendation_Item(try decodeJSON(MusicPersonalRecommendation.Item.self, from: json))
  }
}

/// `MusicPersonalRecommendationsResponse`.
final class HybridMusicPersonalRecommendationsResponse: HybridMusicPersonalRecommendationsResponseSpec {
  let value: MusicPersonalRecommendationsResponse

  init(_ value: MusicPersonalRecommendationsResponse) {
    self.value = value
    super.init()
  }

  var recommendations: any HybridMusicItemCollection_MusicPersonalRecommendationSpec {
    HybridMusicItemCollection_MusicPersonalRecommendation(value.recommendations)
  }
  var description: String { value.description }
}

/// `MusicPersonalRecommendationsRequest`.
final class HybridMusicPersonalRecommendationsRequest: HybridMusicPersonalRecommendationsRequestSpec {
  private var value: MusicPersonalRecommendationsRequest

  init(_ value: MusicPersonalRecommendationsRequest) {
    self.value = value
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

  func response() throws -> Promise<any HybridMusicPersonalRecommendationsResponseSpec> {
    let value = self.value
    return musicKitPromise { HybridMusicPersonalRecommendationsResponse(try await value.response()) }
  }
}

/// The initializers of `MusicPersonalRecommendationsRequest`.
final class HybridMusicPersonalRecommendationsRequest_Static:
  HybridMusicPersonalRecommendationsRequest_StaticSpec
{
  func init_() throws -> any HybridMusicPersonalRecommendationsRequestSpec {
    HybridMusicPersonalRecommendationsRequest(MusicPersonalRecommendationsRequest())
  }

  func initRefreshing(recommendations: [any HybridMusicPersonalRecommendationSpec]) throws
    -> any HybridMusicPersonalRecommendationsRequestSpec
  {
    let values = try recommendations.map { recommendation in
      guard let value = (recommendation as? HybridMusicPersonalRecommendation)?.value else {
        throw unsupportedArgument("MusicPersonalRecommendationsRequest.init(refreshing:)")
      }
      return value
    }
    return HybridMusicPersonalRecommendationsRequest(
      MusicPersonalRecommendationsRequest(refreshing: values))
  }
}
