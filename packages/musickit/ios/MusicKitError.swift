import Foundation
import MusicKit
import NitroModules

/// Nitro carries only an error's message across JSI, so a MusicKit failure crosses as
/// "<domain>#<code>: <message>" and the TypeScript facade reads the domain and code back
/// out (docs/adr/0032). A MusicKit enum error uses its case name as the code.
func musicKitError(_ error: any Error) -> any Error {
  // Errors this module throws itself are already coded.
  if let error = error as? RuntimeError {
    return error
  }
  if let error = error as? MusicLibrary.Error {
    return RuntimeError.error(
      withMessage: "MusicLibrary.Error#\(error.rawValue): \(error.localizedDescription)")
  }
  if let error = error as? MusicDataRequest.Error {
    return RuntimeError.error(
      withMessage: "MusicDataRequest.Error#\(error.code): \(error.description)")
  }
  if let error = error as? MusicTokenRequestError {
    return RuntimeError.error(
      withMessage: "MusicTokenRequestError#\(error.rawValue): \(error.localizedDescription)")
  }
  if let error = error as? MusicSubscription.Error {
    return RuntimeError.error(
      withMessage: "MusicSubscription.Error#\(error.rawValue): \(error.localizedDescription)")
  }
  let nsError = error as NSError
  return RuntimeError.error(
    withMessage: "\(nsError.domain)#\(nsError.code): \(nsError.localizedDescription)")
}
