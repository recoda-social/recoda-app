import { MusicKitUnavailableError, toMusicKitError } from "./errors.ts";
import type { MusicKitError } from "./errors.ts";
import { callThrowing, NATIVE, staticMembers } from "./native.ts";
import type {
  HTTPURLResponse,
  MusicDataRequest as MusicDataRequestSpec,
  MusicDataRequest_Static,
  MusicDataResponse as MusicDataResponseSpec,
  MusicTokenProvider as MusicTokenProviderSpec,
  MusicTokenProvider_Static,
  MusicTokenRequestOptions as MusicTokenRequestOptionsSpec,
  MusicTokenRequestOptions_Static,
  URLRequest,
} from "./specs/MusicDataRequest.nitro.ts";

export type { HTTPURLResponse, URLRequest } from "./specs/MusicDataRequest.nitro.ts";

const requestStatics = staticMembers<MusicDataRequest_Static>("MusicDataRequest_Static");
const tokenProviderStatics = staticMembers<MusicTokenProvider_Static>("MusicTokenProvider_Static");
const optionsStatics = staticMembers<MusicTokenRequestOptions_Static>(
  "MusicTokenRequestOptions_Static",
);

/**
 * struct MusicTokenRequestOptions: OptionSet. Combine options by OR-ing their rawValue.
 * @availability iOS 15.0+
 */
export type MusicTokenRequestOptions = MusicTokenRequestOptionsSpec;

/** The static members of struct MusicTokenRequestOptions. */
export const MusicTokenRequestOptions = {
  /** init(rawValue: Int) */
  init(arguments_: { rawValue: number }): MusicTokenRequestOptions {
    return { rawValue: arguments_.rawValue };
  },

  /** static let ignoreCache: MusicTokenRequestOptions */
  get ignoreCache(): MusicTokenRequestOptions | MusicKitUnavailableError {
    const members = optionsStatics();
    return members instanceof MusicKitUnavailableError ? members : members.ignoreCache;
  },
};

/**
 * typealias MusicTokenProvider = MusicUserTokenProvider & MusicDeveloperTokenProvider
 * @availability iOS 15.0+
 */
export class MusicTokenProvider {
  static readonly $type = "MusicTokenProvider";
  readonly $type = "MusicTokenProvider";
  readonly [NATIVE]: MusicTokenProviderSpec;

  /** Wraps a native provider. Get one from `MusicDataRequest.tokenProvider` or the initializers. */
  constructor(native: MusicTokenProviderSpec) {
    this[NATIVE] = native;
  }

  /**
   * A subclass of MusicUserTokenProvider that conforms to MusicDeveloperTokenProvider: Swift's
   * `func developerToken(options:) async throws -> String` is the `developerToken` function, which
   * takes its arguments by label like the other methods. A rejection of its Promise is the Swift
   * method's throw. MusicUserTokenProvider's userToken(for:options:) is not open, so the user token
   * still comes from MusicKit.
   */
  static init(arguments_: {
    developerToken: (arguments_: { options: MusicTokenRequestOptions }) => Promise<string>;
  }): MusicTokenProvider | MusicKitError | MusicKitUnavailableError {
    const members = tokenProviderStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    const developerToken = arguments_.developerToken;
    return callThrowing(
      () =>
        new MusicTokenProvider(
          members.initDeveloperToken((options) => developerToken({ options })),
        ),
    );
  }

  /** func developerToken(options: MusicTokenRequestOptions) async throws -> String (MusicDeveloperTokenProvider) */
  developerToken(arguments_: {
    options: MusicTokenRequestOptions;
  }): Promise<string | MusicKitError> {
    const native = this[NATIVE];
    const called = callThrowing(() => native.developerToken(arguments_.options));
    return called instanceof Error ? Promise.resolve(called) : called.catch(toMusicKitError);
  }

  /** func userToken(for developerToken: String, options: MusicTokenRequestOptions) async throws -> String (MusicUserTokenProvider) */
  userToken(arguments_: {
    for: string;
    options: MusicTokenRequestOptions;
  }): Promise<string | MusicKitError> {
    const native = this[NATIVE];
    const called = callThrowing(() => native.userTokenFor(arguments_.for, arguments_.options));
    return called instanceof Error ? Promise.resolve(called) : called.catch(toMusicKitError);
  }
}

/**
 * class DefaultMusicTokenProvider: MusicTokenProvider
 * @availability iOS 15.0+
 */
export class DefaultMusicTokenProvider extends MusicTokenProvider {
  /** init() */
  static override init(): DefaultMusicTokenProvider | MusicKitError | MusicKitUnavailableError {
    const members = tokenProviderStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    return callThrowing(
      () => new DefaultMusicTokenProvider(members.initDefaultMusicTokenProvider()),
    );
  }
}

/**
 * struct MusicDataResponse
 * @availability iOS 15.0+
 */
export class MusicDataResponse {
  static readonly $type = "MusicDataResponse";
  readonly $type = "MusicDataResponse";
  readonly [NATIVE]: MusicDataResponseSpec;

  constructor(native: MusicDataResponseSpec) {
    this[NATIVE] = native;
  }

  /** let data: Data */
  get data(): ArrayBuffer {
    return this[NATIVE].data;
  }

  /** let urlResponse: HTTPURLResponse */
  get urlResponse(): HTTPURLResponse {
    return this[NATIVE].urlResponse;
  }

  /** var description: String { get } */
  get description(): string {
    return this[NATIVE].description;
  }

  /** var debugDescription: String { get } */
  get debugDescription(): string {
    return this[NATIVE].debugDescription;
  }
}

/**
 * struct MusicDataRequest. A failed Apple Music API call is a MusicKitError whose domain is
 * "MusicDataRequest.Error" and whose code is the API error's code.
 * @availability iOS 15.0+
 */
export class MusicDataRequest {
  static readonly $type = "MusicDataRequest";
  readonly $type = "MusicDataRequest";
  readonly [NATIVE]: MusicDataRequestSpec;

  private constructor(native: MusicDataRequestSpec) {
    this[NATIVE] = native;
  }

  /** init(urlRequest: URLRequest) */
  static init(arguments_: {
    urlRequest: URLRequest;
  }): MusicDataRequest | MusicKitError | MusicKitUnavailableError {
    const members = requestStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    return callThrowing(() => new MusicDataRequest(members.init_(arguments_.urlRequest)));
  }

  /** static var currentCountryCode: String { get async throws } */
  static get currentCountryCode(): Promise<string | MusicKitError | MusicKitUnavailableError> {
    const members = requestStatics();
    if (members instanceof MusicKitUnavailableError) {
      return Promise.resolve(members);
    }
    const called = callThrowing(() => members.currentCountryCode);
    return called instanceof Error ? Promise.resolve(called) : called.catch(toMusicKitError);
  }

  /** static var tokenProvider: any MusicUserTokenProvider & MusicDeveloperTokenProvider */
  static get tokenProvider(): MusicTokenProvider | MusicKitUnavailableError {
    const members = requestStatics();
    return members instanceof MusicKitUnavailableError
      ? members
      : new MusicTokenProvider(members.tokenProvider);
  }

  static set tokenProvider(provider: MusicTokenProvider) {
    // A MusicTokenProvider exists only where MusicKit does, so the statics are there.
    const members = requestStatics();
    if (!(members instanceof MusicKitUnavailableError)) {
      members.tokenProvider = provider[NATIVE];
    }
  }

  /** let urlRequest: URLRequest */
  get urlRequest(): URLRequest {
    return this[NATIVE].urlRequest;
  }

  /** var description: String { get } */
  get description(): string {
    return this[NATIVE].description;
  }

  /** func response() async throws -> MusicDataResponse */
  response(): Promise<MusicDataResponse | MusicKitError> {
    return this[NATIVE].response().then((native) => new MusicDataResponse(native), toMusicKitError);
  }
}
