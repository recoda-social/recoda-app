import MusicKit
import NitroModules

/// The static members of `MusicAuthorization`.
final class HybridMusicAuthorization_Static: HybridMusicAuthorization_StaticSpec {
  var currentStatus: MusicAuthorization_Status {
    MusicAuthorization_Status(MusicAuthorization.currentStatus)
  }

  func request() throws -> Promise<MusicAuthorization_Status> {
    Promise.async { MusicAuthorization_Status(await MusicAuthorization.request()) }
  }
}

extension MusicAuthorization_Status {
  /// The TypeScript case names are the Swift raw values (docs/adr/0032), so the cases
  /// convert through the raw value. A case added in a later SDK reads as `notDetermined`
  /// until the spec lists it.
  init(_ status: MusicAuthorization.Status) {
    self = MusicAuthorization_Status(fromString: status.rawValue) ?? .notdetermined
  }
}
