import type { HybridObject } from "react-native-nitro-modules";

/**
 * Foundation's struct URLRequest: the members a MusicDataRequest uses.
 * @availability iOS 15.0+
 */
export interface URLRequest {
  /** var url: URL? */
  url?: string;
  /** var httpMethod: String? */
  httpMethod?: string;
  /** var allHTTPHeaderFields: [String : String]? */
  allHTTPHeaderFields?: Record<string, string>;
  /** var httpBody: Data? */
  httpBody?: ArrayBuffer;
  /** var timeoutInterval: TimeInterval (Foundation's default is 60) */
  timeoutInterval?: number;
}

/**
 * Foundation's class HTTPURLResponse, copied.
 * @availability iOS 15.0+
 */
export interface HTTPURLResponse {
  /** var url: URL? { get } */
  url?: string;
  /** var statusCode: Int { get } */
  statusCode: number;
  /** var allHeaderFields: [AnyHashable : Any] { get }, with the String keys and values */
  allHeaderFields: Record<string, string>;
  /** var mimeType: String? { get } */
  mimeType?: string;
  /** var expectedContentLength: Int64 { get } */
  expectedContentLength: number;
  /** var textEncodingName: String? { get } */
  textEncodingName?: string;
}

/**
 * struct MusicDataResponse
 * @availability iOS 15.0+
 */
export interface MusicDataResponse extends HybridObject<{ ios: "swift" }> {
  /** let data: Data */
  readonly data: ArrayBuffer;
  /** let urlResponse: HTTPURLResponse */
  readonly urlResponse: HTTPURLResponse;
  /** var description: String { get } */
  readonly description: string;
  /** var debugDescription: String { get } */
  readonly debugDescription: string;
}

/**
 * struct MusicDataRequest
 * @availability iOS 15.0+
 */
export interface MusicDataRequest extends HybridObject<{ ios: "swift" }> {
  /** let urlRequest: URLRequest */
  readonly urlRequest: URLRequest;
  /** var description: String { get } */
  readonly description: string;
  /** func response() async throws -> MusicDataResponse */
  response(): Promise<MusicDataResponse>;
}

/**
 * struct MusicTokenRequestOptions: OptionSet
 * @availability iOS 15.0+
 */
export interface MusicTokenRequestOptions {
  /** let rawValue: Int */
  rawValue: number;
}

/** The static members of struct MusicTokenRequestOptions. */
export interface MusicTokenRequestOptions_Static extends HybridObject<{ ios: "swift" }> {
  /** static let ignoreCache: MusicTokenRequestOptions */
  readonly ignoreCache: MusicTokenRequestOptions;
}

/**
 * typealias MusicTokenProvider = MusicUserTokenProvider & MusicDeveloperTokenProvider
 * @availability iOS 15.0+
 */
export interface MusicTokenProvider extends HybridObject<{ ios: "swift" }> {
  /** func developerToken(options: MusicTokenRequestOptions) async throws -> String (MusicDeveloperTokenProvider) */
  developerToken(options: MusicTokenRequestOptions): Promise<string>;
  /** func userToken(for developerToken: String, options: MusicTokenRequestOptions) async throws -> String (MusicUserTokenProvider) */
  userTokenFor(developerToken: string, options: MusicTokenRequestOptions): Promise<string>;
}

/** The initializers of the MusicTokenProvider classes. */
export interface MusicTokenProvider_Static extends HybridObject<{ ios: "swift" }> {
  /** DefaultMusicTokenProvider's init() */
  initDefaultMusicTokenProvider(): MusicTokenProvider;
  /**
   * A subclass of MusicUserTokenProvider that conforms to MusicDeveloperTokenProvider by calling
   * `developerToken`. MusicUserTokenProvider's userToken(for:options:) is not open, so only the
   * developer token can come from JavaScript.
   */
  initDeveloperToken(
    developerToken: (options: MusicTokenRequestOptions) => Promise<string>,
  ): MusicTokenProvider;
}

/** The static members of struct MusicDataRequest. */
export interface MusicDataRequest_Static extends HybridObject<{ ios: "swift" }> {
  /** init(urlRequest: URLRequest) (named init_ because init is a Swift keyword) */
  init_(urlRequest: URLRequest): MusicDataRequest;
  /** static var currentCountryCode: String { get async throws } */
  readonly currentCountryCode: Promise<string>;
  /** static var tokenProvider: any MusicUserTokenProvider & MusicDeveloperTokenProvider */
  tokenProvider: MusicTokenProvider;
}
