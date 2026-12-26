import Foundation
import MusicKit
import NitroModules

// The Nitro structs URLRequest, HTTPURLResponse and MusicTokenRequestOptions shadow the Foundation
// and MusicKit types of the same names in this module, so those are written with their module.

extension URLRequest {
  init(_ request: Foundation.URLRequest) throws {
    self.init(
      url: request.url?.absoluteString,
      httpMethod: request.httpMethod,
      allHTTPHeaderFields: request.allHTTPHeaderFields,
      httpBody: try request.httpBody.map { try ArrayBuffer.copy(data: $0) },
      timeoutInterval: request.timeoutInterval)
  }

  func foundation() throws -> Foundation.URLRequest {
    guard let string = url, let url = URL(string: string) else {
      throw RuntimeError.error(
        withMessage: "URLRequest#invalidURL: \(url ?? "nil") is not a URL")
    }
    var request = Foundation.URLRequest(url: url)
    request.httpMethod = httpMethod
    request.allHTTPHeaderFields = allHTTPHeaderFields
    request.httpBody = httpBody?.toData(copyIfNeeded: true)
    if let timeoutInterval {
      request.timeoutInterval = timeoutInterval
    }
    return request
  }
}

extension HTTPURLResponse {
  init(_ response: Foundation.HTTPURLResponse) {
    var headers: [String: String] = [:]
    for (key, value) in response.allHeaderFields {
      if let key = key.base as? String, let value = value as? String {
        headers[key] = value
      }
    }
    self.init(
      url: response.url?.absoluteString,
      statusCode: Double(response.statusCode),
      allHeaderFields: headers,
      mimeType: response.mimeType,
      expectedContentLength: Double(response.expectedContentLength),
      textEncodingName: response.textEncodingName)
  }
}

extension MusicTokenRequestOptions {
  init(_ options: MusicKit.MusicTokenRequestOptions) {
    self.init(rawValue: Double(options.rawValue))
  }

  var musicKit: MusicKit.MusicTokenRequestOptions {
    MusicKit.MusicTokenRequestOptions(rawValue: Int(rawValue))
  }
}

/// `MusicDataResponse`.
final class HybridMusicDataResponse: HybridMusicDataResponseSpec {
  let value: MusicDataResponse
  let data: ArrayBuffer

  init(_ value: MusicDataResponse) throws {
    self.value = value
    self.data = try ArrayBuffer.copy(data: value.data)
    super.init()
  }

  var urlResponse: HTTPURLResponse { HTTPURLResponse(value.urlResponse) }
  var description: String { value.description }
  var debugDescription: String { value.debugDescription }
}

/// `MusicDataRequest`.
final class HybridMusicDataRequest: HybridMusicDataRequestSpec {
  let value: MusicDataRequest
  let urlRequest: URLRequest

  init(_ value: MusicDataRequest) throws {
    self.value = value
    self.urlRequest = try URLRequest(value.urlRequest)
    super.init()
  }

  var description: String { value.description }

  func response() throws -> Promise<any HybridMusicDataResponseSpec> {
    let value = self.value
    return musicKitPromise { try HybridMusicDataResponse(try await value.response()) }
  }
}

/// `MusicTokenProvider` (`MusicUserTokenProvider & MusicDeveloperTokenProvider`).
final class HybridMusicTokenProvider: HybridMusicTokenProviderSpec {
  let value: any MusicTokenProvider

  init(_ value: any MusicTokenProvider) {
    self.value = value
    super.init()
  }

  func developerToken(options: MusicTokenRequestOptions) throws -> Promise<String> {
    let value = self.value
    let options = options.musicKit
    return musicKitPromise { try await value.developerToken(options: options) }
  }

  func userTokenFor(developerToken: String, options: MusicTokenRequestOptions) throws
    -> Promise<String>
  {
    let value = self.value
    let options = options.musicKit
    return musicKitPromise { try await value.userToken(for: developerToken, options: options) }
  }
}

/// A MusicTokenProvider whose developer token comes from a JavaScript function.
final class CallbackMusicTokenProvider: MusicUserTokenProvider, MusicDeveloperTokenProvider,
  @unchecked Sendable
{
  private let callback: (MusicTokenRequestOptions) -> Promise<Promise<String>>

  init(_ callback: @escaping (MusicTokenRequestOptions) -> Promise<Promise<String>>) {
    self.callback = callback
    super.init()
  }

  func developerToken(options: MusicKit.MusicTokenRequestOptions) async throws -> String {
    try await callback(MusicTokenRequestOptions(options)).await().await()
  }
}

/// The initializers of the MusicTokenProvider classes.
final class HybridMusicTokenProvider_Static: HybridMusicTokenProvider_StaticSpec {
  func initDefaultMusicTokenProvider() throws -> any HybridMusicTokenProviderSpec {
    HybridMusicTokenProvider(DefaultMusicTokenProvider())
  }

  func initDeveloperToken(
    developerToken: @escaping (_ options: MusicTokenRequestOptions) -> Promise<Promise<String>>
  ) throws -> any HybridMusicTokenProviderSpec {
    HybridMusicTokenProvider(CallbackMusicTokenProvider(developerToken))
  }
}

/// The static members of `MusicTokenRequestOptions`.
final class HybridMusicTokenRequestOptions_Static: HybridMusicTokenRequestOptions_StaticSpec {
  var ignoreCache: MusicTokenRequestOptions { MusicTokenRequestOptions(.ignoreCache) }
}

/// The static members of `MusicDataRequest`.
final class HybridMusicDataRequest_Static: HybridMusicDataRequest_StaticSpec {
  func init_(urlRequest: URLRequest) throws -> any HybridMusicDataRequestSpec {
    try HybridMusicDataRequest(MusicDataRequest(urlRequest: try urlRequest.foundation()))
  }

  var currentCountryCode: Promise<String> {
    musicKitPromise { try await MusicDataRequest.currentCountryCode }
  }

  var tokenProvider: any HybridMusicTokenProviderSpec {
    get { HybridMusicTokenProvider(MusicDataRequest.tokenProvider) }
    set {
      if let provider = newValue as? HybridMusicTokenProvider {
        MusicDataRequest.tokenProvider = provider.value
      }
    }
  }
}
