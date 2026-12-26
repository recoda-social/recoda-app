import { MusicKitUnavailableError, toMusicKitError } from "./errors.ts";
import type { MusicKitError } from "./errors.ts";
import { wrapTopResult } from "./MusicCatalog.ts";
import type {
  MusicCatalogSearchable,
  MusicCatalogSearchResponse_TopResult,
} from "./MusicCatalog.ts";
import { MusicItemCollection } from "./MusicItemCollection.ts";
import {
  Album,
  Artist,
  Curator,
  MusicVideo,
  Playlist,
  RadioShow,
  RecordLabel,
  Song,
  Station,
} from "./MusicItems.ts";
import { callThrowing, NATIVE, staticMembers } from "./native.ts";
import type { MusicCatalogSearchable_Type } from "./specs/MusicCatalog.nitro.ts";
import type {
  MusicCatalogSearchSuggestionsRequest as MusicCatalogSearchSuggestionsRequestSpec,
  MusicCatalogSearchSuggestionsRequest_Static,
  MusicCatalogSearchSuggestionsResponse as MusicCatalogSearchSuggestionsResponseSpec,
  MusicCatalogSearchSuggestionsResponse_Suggestion as SuggestionSpec,
} from "./specs/MusicCatalogSearchSuggestions.nitro.ts";

const requestStatics = staticMembers<MusicCatalogSearchSuggestionsRequest_Static>(
  "MusicCatalogSearchSuggestionsRequest_Static",
);

const SEARCHABLE_TYPES: Record<MusicCatalogSearchable_Type, MusicCatalogSearchable> = {
  Song,
  Album,
  Artist,
  Playlist,
  Curator,
  MusicVideo,
  RadioShow,
  RecordLabel,
  Station,
};

/**
 * struct MusicCatalogSearchSuggestionsResponse.Suggestion
 * @availability iOS 16.0+
 */
export class MusicCatalogSearchSuggestionsResponse_Suggestion {
  static readonly $type = "MusicCatalogSearchSuggestionsResponse_Suggestion";
  readonly $type = "MusicCatalogSearchSuggestionsResponse_Suggestion";
  readonly [NATIVE]: SuggestionSpec;

  constructor(native: SuggestionSpec) {
    this[NATIVE] = native;
  }

  /** var id: String { get } */
  get id(): string {
    return this[NATIVE].id;
  }

  /** let displayTerm: String */
  get displayTerm(): string {
    return this[NATIVE].displayTerm;
  }

  /** let searchTerm: String */
  get searchTerm(): string {
    return this[NATIVE].searchTerm;
  }

  /** var description: String { get } */
  get description(): string {
    return this[NATIVE].description;
  }
}

/**
 * typealias MusicCatalogSearchSuggestionsResponse.TopResult = MusicCatalogSearchResponse.TopResult
 * @availability iOS 16.0+
 */
export type MusicCatalogSearchSuggestionsResponse_TopResult = MusicCatalogSearchResponse_TopResult;

/**
 * struct MusicCatalogSearchSuggestionsResponse
 * @availability iOS 16.0+
 */
export class MusicCatalogSearchSuggestionsResponse {
  static readonly $type = "MusicCatalogSearchSuggestionsResponse";
  readonly $type = "MusicCatalogSearchSuggestionsResponse";
  readonly [NATIVE]: MusicCatalogSearchSuggestionsResponseSpec;

  constructor(native: MusicCatalogSearchSuggestionsResponseSpec) {
    this[NATIVE] = native;
  }

  /** let suggestions: [MusicCatalogSearchSuggestionsResponse.Suggestion] */
  get suggestions(): Array<MusicCatalogSearchSuggestionsResponse_Suggestion> {
    return this[NATIVE].suggestions.map(
      (native) => new MusicCatalogSearchSuggestionsResponse_Suggestion(native),
    );
  }

  /** let topResults: MusicItemCollection<MusicCatalogSearchSuggestionsResponse.TopResult> */
  get topResults(): MusicItemCollection<MusicCatalogSearchSuggestionsResponse_TopResult> {
    return MusicItemCollection.of(this[NATIVE].topResults, wrapTopResult);
  }

  /** var description: String { get } */
  get description(): string {
    return this[NATIVE].description;
  }
}

/**
 * struct MusicCatalogSearchSuggestionsRequest
 * @availability iOS 16.0+
 */
export class MusicCatalogSearchSuggestionsRequest {
  static readonly $type = "MusicCatalogSearchSuggestionsRequest";
  readonly $type = "MusicCatalogSearchSuggestionsRequest";
  readonly [NATIVE]: MusicCatalogSearchSuggestionsRequestSpec;

  private constructor(native: MusicCatalogSearchSuggestionsRequestSpec) {
    this[NATIVE] = native;
  }

  /** init(term: String, includingTopResultsOfTypes types: [any MusicCatalogSearchable.Type] = []) */
  static init(arguments_: {
    term: string;
    includingTopResultsOfTypes?: ReadonlyArray<MusicCatalogSearchable>;
  }): MusicCatalogSearchSuggestionsRequest | MusicKitError | MusicKitUnavailableError {
    const members = requestStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    const { term, includingTopResultsOfTypes = [] } = arguments_;
    return callThrowing(
      () =>
        new MusicCatalogSearchSuggestionsRequest(
          members.init_(
            term,
            includingTopResultsOfTypes.map((type) => type.$type),
          ),
        ),
    );
  }

  /** let term: String */
  get term(): string {
    return this[NATIVE].term;
  }

  /** var typesForTopResults: [any MusicCatalogSearchable.Type] { get } */
  get typesForTopResults(): Array<MusicCatalogSearchable> {
    return this[NATIVE].typesForTopResults.map((type) => SEARCHABLE_TYPES[type]);
  }

  /** var limit: Int? */
  get limit(): number | undefined {
    return this[NATIVE].limit;
  }

  set limit(value: number | undefined) {
    this[NATIVE].limit = value;
  }

  /** func response() async throws -> MusicCatalogSearchSuggestionsResponse */
  response(): Promise<MusicCatalogSearchSuggestionsResponse | MusicKitError> {
    return this[NATIVE]
      .response()
      .then((native) => new MusicCatalogSearchSuggestionsResponse(native), toMusicKitError);
  }
}
