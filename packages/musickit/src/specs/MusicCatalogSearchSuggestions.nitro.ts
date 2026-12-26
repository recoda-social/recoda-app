import type { HybridObject } from "react-native-nitro-modules";
import type { MusicCatalogSearchable_Type } from "./MusicCatalog.nitro.ts";
import type { MusicItemCollection_MusicCatalogSearchResponse_TopResult } from "./MusicItemCollection.nitro.ts";

/**
 * struct MusicCatalogSearchSuggestionsResponse.Suggestion
 * @availability iOS 16.0+
 */
export interface MusicCatalogSearchSuggestionsResponse_Suggestion extends HybridObject<{
  ios: "swift";
}> {
  /** var id: String { get } */
  readonly id: string;
  /** let displayTerm: String */
  readonly displayTerm: string;
  /** let searchTerm: String */
  readonly searchTerm: string;
  /** var description: String { get } */
  readonly description: string;
}

/**
 * struct MusicCatalogSearchSuggestionsResponse
 * @availability iOS 16.0+
 */
export interface MusicCatalogSearchSuggestionsResponse extends HybridObject<{ ios: "swift" }> {
  /** let suggestions: [MusicCatalogSearchSuggestionsResponse.Suggestion] */
  readonly suggestions: Array<MusicCatalogSearchSuggestionsResponse_Suggestion>;
  /** let topResults: MusicItemCollection<MusicCatalogSearchSuggestionsResponse.TopResult> (TopResult = MusicCatalogSearchResponse.TopResult) */
  readonly topResults: MusicItemCollection_MusicCatalogSearchResponse_TopResult;
  /** var description: String { get } */
  readonly description: string;
}

/**
 * struct MusicCatalogSearchSuggestionsRequest
 * @availability iOS 16.0+
 */
export interface MusicCatalogSearchSuggestionsRequest extends HybridObject<{ ios: "swift" }> {
  /** let term: String */
  readonly term: string;
  /** var typesForTopResults: [any MusicCatalogSearchable.Type] { get } */
  readonly typesForTopResults: Array<MusicCatalogSearchable_Type>;
  /** var limit: Int? */
  limit?: number;
  /** func response() async throws -> MusicCatalogSearchSuggestionsResponse */
  response(): Promise<MusicCatalogSearchSuggestionsResponse>;
}

/** The initializer of struct MusicCatalogSearchSuggestionsRequest. */
export interface MusicCatalogSearchSuggestionsRequest_Static extends HybridObject<{
  ios: "swift";
}> {
  /** init(term: String, includingTopResultsOfTypes types: [any MusicCatalogSearchable.Type] = []) */
  init_(
    term: string,
    includingTopResultsOfTypes: Array<MusicCatalogSearchable_Type>,
  ): MusicCatalogSearchSuggestionsRequest;
}
