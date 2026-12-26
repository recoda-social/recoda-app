import MusicKit
import NitroModules

/// `MusicCatalogSearchSuggestionsResponse.Suggestion`.
final class HybridMusicCatalogSearchSuggestionsResponse_Suggestion:
  HybridMusicCatalogSearchSuggestionsResponse_SuggestionSpec
{
  let value: MusicCatalogSearchSuggestionsResponse.Suggestion

  init(_ value: MusicCatalogSearchSuggestionsResponse.Suggestion) {
    self.value = value
    super.init()
  }

  var id: String { value.id }
  var displayTerm: String { value.displayTerm }
  var searchTerm: String { value.searchTerm }
  var description: String { value.description }
}

/// `MusicCatalogSearchSuggestionsResponse`.
final class HybridMusicCatalogSearchSuggestionsResponse: HybridMusicCatalogSearchSuggestionsResponseSpec {
  let value: MusicCatalogSearchSuggestionsResponse

  init(_ value: MusicCatalogSearchSuggestionsResponse) {
    self.value = value
    super.init()
  }

  var suggestions: [any HybridMusicCatalogSearchSuggestionsResponse_SuggestionSpec] {
    value.suggestions.map { HybridMusicCatalogSearchSuggestionsResponse_Suggestion($0) }
  }
  var topResults: any HybridMusicItemCollection_MusicCatalogSearchResponse_TopResultSpec {
    HybridMusicItemCollection_MusicCatalogSearchResponse_TopResult(value.topResults)
  }
  var description: String { value.description }
}

/// `MusicCatalogSearchSuggestionsRequest`.
final class HybridMusicCatalogSearchSuggestionsRequest: HybridMusicCatalogSearchSuggestionsRequestSpec {
  private var value: MusicCatalogSearchSuggestionsRequest

  init(_ value: MusicCatalogSearchSuggestionsRequest) {
    self.value = value
    super.init()
  }

  var term: String { value.term }
  var typesForTopResults: [MusicCatalogSearchable_Type] {
    value.typesForTopResults.compactMap { MusicCatalogSearchable_Type($0) }
  }

  var limit: Double? {
    get { number(value.limit) }
    set { value.limit = newValue.map { Int($0) } }
  }

  func response() throws -> Promise<any HybridMusicCatalogSearchSuggestionsResponseSpec> {
    let value = self.value
    return musicKitPromise { HybridMusicCatalogSearchSuggestionsResponse(try await value.response()) }
  }
}

/// The initializer of `MusicCatalogSearchSuggestionsRequest`.
final class HybridMusicCatalogSearchSuggestionsRequest_Static:
  HybridMusicCatalogSearchSuggestionsRequest_StaticSpec
{
  func init_(term: String, includingTopResultsOfTypes: [MusicCatalogSearchable_Type]) throws
    -> any HybridMusicCatalogSearchSuggestionsRequestSpec
  {
    HybridMusicCatalogSearchSuggestionsRequest(
      MusicCatalogSearchSuggestionsRequest(
        term: term, includingTopResultsOfTypes: includingTopResultsOfTypes.map(\.musicKit)))
  }
}
