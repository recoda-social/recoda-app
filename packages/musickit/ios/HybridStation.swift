import MusicKit
import NitroModules

/// `Station`.
final class HybridStation: HybridStationSpec {
  let value: Station

  init(_ value: Station) {
    self.value = value
    super.init()
  }

  var id: String { value.id.rawValue }
  var artwork: (any HybridArtworkSpec)? { value.artwork.map { HybridArtwork($0) } }
  var contentRating: ContentRating? { value.contentRating.flatMap { ContentRating($0) } }
  var duration: Double? { value.duration }
  var editorialNotes: EditorialNotes? { value.editorialNotes.map { EditorialNotes($0) } }
  var episodeNumber: Double? { number(value.episodeNumber) }
  var isLive: Bool { value.isLive }
  var name_: String { value.name }
  var playParameters: (any HybridPlayParametersSpec)? {
    value.playParameters.map { HybridPlayParameters($0) }
  }
  var stationProviderName: String? { value.stationProviderName }
  var url: String? { value.url?.absoluteString }
  var description: String { value.description }

  func encodeTo() throws -> String { try encodeJSON(value) }
}

/// The static members of `Station`.
final class HybridStation_Static: HybridStation_StaticSpec {
  func initFrom(json: String) throws -> any HybridStationSpec {
    HybridStation(try decodeJSON(Station.self, from: json))
  }
}
