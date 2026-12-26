import MusicKit
import NitroModules

// `MusicItemCollection<MusicItemType>`, made concrete for each item type (docs/adr/0032).

/// `MusicItemCollection<Song>`.
final class HybridMusicItemCollection_Song: HybridMusicItemCollection_SongSpec {
  let value: MusicItemCollection<Song>

  init(_ value: MusicItemCollection<Song>) {
    self.value = value
    super.init()
  }

  var title: String? { value.title }
  var hasNextBatch: Bool { value.hasNextBatch }
  var description: String { value.description }

  func nextBatch(limit: Double?) throws -> Promise<(any HybridMusicItemCollection_SongSpec)?> {
    let value = self.value
    return musicKitPromise {
      try await value.nextBatch(limit: limit.map { Int($0) }).map {
        HybridMusicItemCollection_Song($0)
      }
    }
  }

  func toArray() throws -> [any HybridSongSpec] { value.map { HybridSong($0) } }
}

/// `MusicItemCollection<Album>`.
final class HybridMusicItemCollection_Album: HybridMusicItemCollection_AlbumSpec {
  let value: MusicItemCollection<Album>

  init(_ value: MusicItemCollection<Album>) {
    self.value = value
    super.init()
  }

  var title: String? { value.title }
  var hasNextBatch: Bool { value.hasNextBatch }
  var description: String { value.description }

  func nextBatch(limit: Double?) throws -> Promise<(any HybridMusicItemCollection_AlbumSpec)?> {
    let value = self.value
    return musicKitPromise {
      try await value.nextBatch(limit: limit.map { Int($0) }).map {
        HybridMusicItemCollection_Album($0)
      }
    }
  }

  func toArray() throws -> [any HybridAlbumSpec] { value.map { HybridAlbum($0) } }
}

/// `MusicItemCollection<Artist>`.
final class HybridMusicItemCollection_Artist: HybridMusicItemCollection_ArtistSpec {
  let value: MusicItemCollection<Artist>

  init(_ value: MusicItemCollection<Artist>) {
    self.value = value
    super.init()
  }

  var title: String? { value.title }
  var hasNextBatch: Bool { value.hasNextBatch }
  var description: String { value.description }

  func nextBatch(limit: Double?) throws -> Promise<(any HybridMusicItemCollection_ArtistSpec)?> {
    let value = self.value
    return musicKitPromise {
      try await value.nextBatch(limit: limit.map { Int($0) }).map {
        HybridMusicItemCollection_Artist($0)
      }
    }
  }

  func toArray() throws -> [any HybridArtistSpec] { value.map { HybridArtist($0) } }
}

/// `MusicItemCollection<Playlist>`.
final class HybridMusicItemCollection_Playlist: HybridMusicItemCollection_PlaylistSpec {
  let value: MusicItemCollection<Playlist>

  init(_ value: MusicItemCollection<Playlist>) {
    self.value = value
    super.init()
  }

  var title: String? { value.title }
  var hasNextBatch: Bool { value.hasNextBatch }
  var description: String { value.description }

  func nextBatch(limit: Double?) throws -> Promise<(any HybridMusicItemCollection_PlaylistSpec)?> {
    let value = self.value
    return musicKitPromise {
      try await value.nextBatch(limit: limit.map { Int($0) }).map {
        HybridMusicItemCollection_Playlist($0)
      }
    }
  }

  func toArray() throws -> [any HybridPlaylistSpec] { value.map { HybridPlaylist($0) } }
}

/// `MusicItemCollection<Genre>`.
final class HybridMusicItemCollection_Genre: HybridMusicItemCollection_GenreSpec {
  let value: MusicItemCollection<Genre>

  init(_ value: MusicItemCollection<Genre>) {
    self.value = value
    super.init()
  }

  var title: String? { value.title }
  var hasNextBatch: Bool { value.hasNextBatch }
  var description: String { value.description }

  func nextBatch(limit: Double?) throws -> Promise<(any HybridMusicItemCollection_GenreSpec)?> {
    let value = self.value
    return musicKitPromise {
      try await value.nextBatch(limit: limit.map { Int($0) }).map {
        HybridMusicItemCollection_Genre($0)
      }
    }
  }

  func toArray() throws -> [any HybridGenreSpec] { value.map { HybridGenre($0) } }
}

/// `MusicItemCollection<Station>`.
final class HybridMusicItemCollection_Station: HybridMusicItemCollection_StationSpec {
  let value: MusicItemCollection<Station>

  init(_ value: MusicItemCollection<Station>) {
    self.value = value
    super.init()
  }

  var title: String? { value.title }
  var hasNextBatch: Bool { value.hasNextBatch }
  var description: String { value.description }

  func nextBatch(limit: Double?) throws -> Promise<(any HybridMusicItemCollection_StationSpec)?> {
    let value = self.value
    return musicKitPromise {
      try await value.nextBatch(limit: limit.map { Int($0) }).map {
        HybridMusicItemCollection_Station($0)
      }
    }
  }

  func toArray() throws -> [any HybridStationSpec] { value.map { HybridStation($0) } }
}

/// `MusicItemCollection<MusicVideo>`.
final class HybridMusicItemCollection_MusicVideo: HybridMusicItemCollection_MusicVideoSpec {
  let value: MusicItemCollection<MusicVideo>

  init(_ value: MusicItemCollection<MusicVideo>) {
    self.value = value
    super.init()
  }

  var title: String? { value.title }
  var hasNextBatch: Bool { value.hasNextBatch }
  var description: String { value.description }

  func nextBatch(limit: Double?) throws -> Promise<(any HybridMusicItemCollection_MusicVideoSpec)?> {
    let value = self.value
    return musicKitPromise {
      try await value.nextBatch(limit: limit.map { Int($0) }).map {
        HybridMusicItemCollection_MusicVideo($0)
      }
    }
  }

  func toArray() throws -> [any HybridMusicVideoSpec] { value.map { HybridMusicVideo($0) } }
}

/// `MusicItemCollection<Track>`.
final class HybridMusicItemCollection_Track: HybridMusicItemCollection_TrackSpec {
  let value: MusicItemCollection<Track>

  init(_ value: MusicItemCollection<Track>) {
    self.value = value
    super.init()
  }

  var title: String? { value.title }
  var hasNextBatch: Bool { value.hasNextBatch }
  var description: String { value.description }

  func nextBatch(limit: Double?) throws -> Promise<(any HybridMusicItemCollection_TrackSpec)?> {
    let value = self.value
    return musicKitPromise {
      try await value.nextBatch(limit: limit.map { Int($0) }).map {
        HybridMusicItemCollection_Track($0)
      }
    }
  }

  func toArray() throws -> [any HybridTrackSpec] { value.map { HybridTrack($0) } }
}

/// `MusicItemCollection<RecordLabel>`.
final class HybridMusicItemCollection_RecordLabel: HybridMusicItemCollection_RecordLabelSpec {
  let value: MusicItemCollection<RecordLabel>

  init(_ value: MusicItemCollection<RecordLabel>) {
    self.value = value
    super.init()
  }

  var title: String? { value.title }
  var hasNextBatch: Bool { value.hasNextBatch }
  var description: String { value.description }

  func nextBatch(limit: Double?) throws -> Promise<(any HybridMusicItemCollection_RecordLabelSpec)?> {
    let value = self.value
    return musicKitPromise {
      try await value.nextBatch(limit: limit.map { Int($0) }).map {
        HybridMusicItemCollection_RecordLabel($0)
      }
    }
  }

  func toArray() throws -> [any HybridRecordLabelSpec] { value.map { HybridRecordLabel($0) } }
}

/// `MusicItemCollection<Curator>`.
final class HybridMusicItemCollection_Curator: HybridMusicItemCollection_CuratorSpec {
  let value: MusicItemCollection<Curator>

  init(_ value: MusicItemCollection<Curator>) {
    self.value = value
    super.init()
  }

  var title: String? { value.title }
  var hasNextBatch: Bool { value.hasNextBatch }
  var description: String { value.description }

  func nextBatch(limit: Double?) throws -> Promise<(any HybridMusicItemCollection_CuratorSpec)?> {
    let value = self.value
    return musicKitPromise {
      try await value.nextBatch(limit: limit.map { Int($0) }).map {
        HybridMusicItemCollection_Curator($0)
      }
    }
  }

  func toArray() throws -> [any HybridCuratorSpec] { value.map { HybridCurator($0) } }
}

/// `MusicItemCollection<RadioShow>`.
final class HybridMusicItemCollection_RadioShow: HybridMusicItemCollection_RadioShowSpec {
  let value: MusicItemCollection<RadioShow>

  init(_ value: MusicItemCollection<RadioShow>) {
    self.value = value
    super.init()
  }

  var title: String? { value.title }
  var hasNextBatch: Bool { value.hasNextBatch }
  var description: String { value.description }

  func nextBatch(limit: Double?) throws -> Promise<(any HybridMusicItemCollection_RadioShowSpec)?> {
    let value = self.value
    return musicKitPromise {
      try await value.nextBatch(limit: limit.map { Int($0) }).map {
        HybridMusicItemCollection_RadioShow($0)
      }
    }
  }

  func toArray() throws -> [any HybridRadioShowSpec] { value.map { HybridRadioShow($0) } }
}

/// `MusicItemCollection<Playlist.Entry>`.
final class HybridMusicItemCollection_Playlist_Entry: HybridMusicItemCollection_Playlist_EntrySpec {
  let value: MusicItemCollection<Playlist.Entry>

  init(_ value: MusicItemCollection<Playlist.Entry>) {
    self.value = value
    super.init()
  }

  var title: String? { value.title }
  var hasNextBatch: Bool { value.hasNextBatch }
  var description: String { value.description }

  func nextBatch(limit: Double?) throws -> Promise<(any HybridMusicItemCollection_Playlist_EntrySpec)?> {
    let value = self.value
    return musicKitPromise {
      try await value.nextBatch(limit: limit.map { Int($0) }).map {
        HybridMusicItemCollection_Playlist_Entry($0)
      }
    }
  }

  func toArray() throws -> [any HybridPlaylist_EntrySpec] { value.map { HybridPlaylist_Entry($0) } }
}

/// `MusicItemCollection<RecentlyPlayedMusicItem>`.
final class HybridMusicItemCollection_RecentlyPlayedMusicItem: HybridMusicItemCollection_RecentlyPlayedMusicItemSpec {
  let value: MusicItemCollection<RecentlyPlayedMusicItem>

  init(_ value: MusicItemCollection<RecentlyPlayedMusicItem>) {
    self.value = value
    super.init()
  }

  var title: String? { value.title }
  var hasNextBatch: Bool { value.hasNextBatch }
  var description: String { value.description }

  func nextBatch(limit: Double?) throws -> Promise<(any HybridMusicItemCollection_RecentlyPlayedMusicItemSpec)?> {
    let value = self.value
    return musicKitPromise {
      try await value.nextBatch(limit: limit.map { Int($0) }).map {
        HybridMusicItemCollection_RecentlyPlayedMusicItem($0)
      }
    }
  }

  func toArray() throws -> [any HybridRecentlyPlayedMusicItemSpec] { value.map { HybridRecentlyPlayedMusicItem($0) } }
}

/// `MusicItemCollection<MusicPersonalRecommendation>`.
final class HybridMusicItemCollection_MusicPersonalRecommendation: HybridMusicItemCollection_MusicPersonalRecommendationSpec {
  let value: MusicItemCollection<MusicPersonalRecommendation>

  init(_ value: MusicItemCollection<MusicPersonalRecommendation>) {
    self.value = value
    super.init()
  }

  var title: String? { value.title }
  var hasNextBatch: Bool { value.hasNextBatch }
  var description: String { value.description }

  func nextBatch(limit: Double?) throws -> Promise<(any HybridMusicItemCollection_MusicPersonalRecommendationSpec)?> {
    let value = self.value
    return musicKitPromise {
      try await value.nextBatch(limit: limit.map { Int($0) }).map {
        HybridMusicItemCollection_MusicPersonalRecommendation($0)
      }
    }
  }

  func toArray() throws -> [any HybridMusicPersonalRecommendationSpec] { value.map { HybridMusicPersonalRecommendation($0) } }
}

/// `MusicItemCollection<MusicPersonalRecommendation.Item>`.
final class HybridMusicItemCollection_MusicPersonalRecommendation_Item: HybridMusicItemCollection_MusicPersonalRecommendation_ItemSpec {
  let value: MusicItemCollection<MusicPersonalRecommendation.Item>

  init(_ value: MusicItemCollection<MusicPersonalRecommendation.Item>) {
    self.value = value
    super.init()
  }

  var title: String? { value.title }
  var hasNextBatch: Bool { value.hasNextBatch }
  var description: String { value.description }

  func nextBatch(limit: Double?) throws -> Promise<(any HybridMusicItemCollection_MusicPersonalRecommendation_ItemSpec)?> {
    let value = self.value
    return musicKitPromise {
      try await value.nextBatch(limit: limit.map { Int($0) }).map {
        HybridMusicItemCollection_MusicPersonalRecommendation_Item($0)
      }
    }
  }

  func toArray() throws -> [any HybridMusicPersonalRecommendation_ItemSpec] { value.map { HybridMusicPersonalRecommendation_Item($0) } }
}
