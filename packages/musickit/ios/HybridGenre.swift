import MusicKit
import NitroModules

/// `Genre`.
final class HybridGenre: HybridGenreSpec {
  let value: Genre

  init(_ value: Genre) {
    self.value = value
    super.init()
  }

  var id: String { value.id.rawValue }
  var name_: String { value.name }
  var parent: (any HybridGenreSpec)? { value.parent.map { HybridGenre($0) } }
  var libraryAddedDate: Date? { value.libraryAddedDate }
  var description: String { value.description }

  func encodeTo() throws -> String { try encodeJSON(value) }
}

/// The static members of `Genre`.
final class HybridGenre_Static: HybridGenre_StaticSpec {
  func initFrom(json: String) throws -> any HybridGenreSpec {
    HybridGenre(try decodeJSON(Genre.self, from: json))
  }
}
