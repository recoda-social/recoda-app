import MusicKit
import NitroModules

/// `PlayParameters`.
final class HybridPlayParameters: HybridPlayParametersSpec {
  let value: PlayParameters

  init(_ value: PlayParameters) {
    self.value = value
    super.init()
  }

  func encodeTo() throws -> String { try encodeJSON(value) }
}

/// The static members of `PlayParameters`.
final class HybridPlayParameters_Static: HybridPlayParameters_StaticSpec {
  func initFrom(json: String) throws -> any HybridPlayParametersSpec {
    HybridPlayParameters(try decodeJSON(PlayParameters.self, from: json))
  }
}
