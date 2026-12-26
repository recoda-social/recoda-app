import MusicKit
import NitroModules

// MARK: - Helpers

extension MusicPlayer_Queue_EntryInsertionPosition {
  var musicKit: MusicPlayer.Queue.EntryInsertionPosition {
    switch self {
    case .aftercurrententry: return .afterCurrentEntry
    case .tail: return .tail
    }
  }
}

func queueEntryValues(_ entries: [any HybridMusicPlayer_Queue_EntrySpec]) -> [MusicPlayer.Queue.Entry] {
  entries.compactMap { ($0 as? HybridMusicPlayer_Queue_Entry)?.value }
}

func unsupportedArgument(_ member: String) -> any Error {
  RuntimeError.error(withMessage: "\(member)#unsupported: an argument is not a MusicKit value")
}

/// `Queue(for:startingAt:)` takes items of one concrete type. Items of one type go to it, and
/// mixed items become entries (`Queue.Entry(_:)` takes `any PlayableMusicItem`).
func makeQueue<Q: MusicPlayer.Queue>(
  _ type: Q.Type, _ items: [any HybridPlayableMusicItemSpec],
  startingAt start: (any HybridPlayableMusicItemSpec)?
) throws -> Q {
  let values = try playableValues(items)
  let startIndex = start.flatMap { start in items.firstIndex { $0.id == start.id } }
  if let first = values.first, let queue = sameTypeQueue(type, first, values, startIndex) {
    return queue
  }
  let entries = values.map { MusicPlayer.Queue.Entry($0) }
  return Q(entries, startingAt: startIndex.map { entries[$0] })
}

private func sameTypeQueue<Q: MusicPlayer.Queue, P: PlayableMusicItem>(
  _ type: Q.Type, _ first: P, _ values: [any PlayableMusicItem], _ startIndex: Int?
) -> Q? {
  let all = values.compactMap { $0 as? P }
  guard all.count == values.count else { return nil }
  return Q(for: all, startingAt: startIndex.map { all[$0] })
}

func insertPlayables(
  into queue: MusicPlayer.Queue, _ items: [any PlayableMusicItem],
  position: MusicPlayer.Queue.EntryInsertionPosition
) async throws {
  if let first = items.first, try await insertSameType(into: queue, first, items, position: position) {
    return
  }
  try await queue.insert(items.map { MusicPlayer.Queue.Entry($0) }, position: position)
}

private func insertSameType<P: PlayableMusicItem>(
  into queue: MusicPlayer.Queue, _ first: P, _ items: [any PlayableMusicItem],
  position: MusicPlayer.Queue.EntryInsertionPosition
) async throws -> Bool {
  let all = items.compactMap { $0 as? P }
  guard all.count == items.count else { return false }
  try await queue.insert(all, position: position)
  return true
}

/// Opens `any PlayableMusicItem` for `insert<PlayableMusicItemType>(_:position:)`.
func insertPlayable<P: PlayableMusicItem>(
  into queue: MusicPlayer.Queue, _ item: P, position: MusicPlayer.Queue.EntryInsertionPosition
) async throws {
  try await queue.insert(item, position: position)
}

// MARK: - MusicPlayer.Queue.Entry

/// `MusicPlayer.Queue.Entry`.
final class HybridMusicPlayer_Queue_Entry: HybridMusicPlayer_Queue_EntrySpec {
  let value: MusicPlayer.Queue.Entry

  init(_ value: MusicPlayer.Queue.Entry) {
    self.value = value
    super.init()
  }

  var id: String { value.id }
  var title: String { value.title }
  var subtitle: String? { value.subtitle }
  var artwork: (any HybridArtworkSpec)? { value.artwork.map { HybridArtwork($0) } }
  var item: (any HybridMusicPlayer_Queue_Entry_ItemSpec)? {
    value.item.map { HybridMusicPlayer_Queue_Entry_Item($0) }
  }
  var transientItem: (any HybridPlayableMusicItemSpec)? { value.transientItem.flatMap(hybridPlayable) }
  var isTransient: Bool { value.isTransient }
  var startTime: Double? { value.startTime }
  var endTime: Double? { value.endTime }
  var description: String { value.description }
}

/// The static members of `MusicPlayer.Queue.Entry`.
final class HybridMusicPlayer_Queue_Entry_Static: HybridMusicPlayer_Queue_Entry_StaticSpec {
  func init_(playableMusicItem: any HybridPlayableMusicItemSpec, startTime: Double?, endTime: Double?)
    throws -> any HybridMusicPlayer_Queue_EntrySpec
  {
    HybridMusicPlayer_Queue_Entry(
      MusicPlayer.Queue.Entry(
        try playableValue(playableMusicItem), startTime: startTime, endTime: endTime))
  }
}

/// `MusicPlayer.Queue.Entry.Item`.
final class HybridMusicPlayer_Queue_Entry_Item: HybridMusicPlayer_Queue_Entry_ItemSpec {
  let value: MusicPlayer.Queue.Entry.Item

  init(_ value: MusicPlayer.Queue.Entry.Item) {
    self.value = value
    super.init()
  }

  var case_: MusicPlayer_Queue_Entry_Item_Case {
    switch value {
    case .song: return .song
    case .musicVideo: return .musicvideo
    @unknown default: return .unknown
    }
  }

  var song: (any HybridSongSpec)? {
    if case .song(let item) = value { return HybridSong(item) }
    return nil
  }

  var musicVideo: (any HybridMusicVideoSpec)? {
    if case .musicVideo(let item) = value { return HybridMusicVideo(item) }
    return nil
  }

  var id: String { value.id.rawValue }
  var playParameters: (any HybridPlayParametersSpec)? {
    value.playParameters.map { HybridPlayParameters($0) }
  }
  var description: String { value.description }

  func encodeTo() throws -> String { try encodeJSON(value) }
}

/// The static members of `MusicPlayer.Queue.Entry.Item`.
final class HybridMusicPlayer_Queue_Entry_Item_Static: HybridMusicPlayer_Queue_Entry_Item_StaticSpec {
  func initFrom(json: String) throws -> any HybridMusicPlayer_Queue_Entry_ItemSpec {
    HybridMusicPlayer_Queue_Entry_Item(try decodeJSON(MusicPlayer.Queue.Entry.Item.self, from: json))
  }
}

// MARK: - Queues

/// `MusicPlayer.Queue`.
final class HybridMusicPlayer_Queue: HybridMusicPlayer_QueueSpec {
  let value: MusicPlayer.Queue

  init(_ value: MusicPlayer.Queue) {
    self.value = value
    super.init()
  }

  var currentEntry: (any HybridMusicPlayer_Queue_EntrySpec)? {
    get { value.currentEntry.map { HybridMusicPlayer_Queue_Entry($0) } }
    set { value.currentEntry = (newValue as? HybridMusicPlayer_Queue_Entry)?.value }
  }

  var affectsListeningHistory: Bool? {
    get {
      guard #available(iOS 26.4, *) else { return nil }
      return value.affectsListeningHistory
    }
    set {
      guard #available(iOS 26.4, *), let newValue else { return }
      value.affectsListeningHistory = newValue
    }
  }

  func insertItems(
    playableItems: [any HybridPlayableMusicItemSpec], position: MusicPlayer_Queue_EntryInsertionPosition
  ) throws -> Promise<Void> {
    let queue: MusicPlayer.Queue = value
    let items = try playableValues(playableItems)
    return musicKitPromise { try await insertPlayables(into: queue, items, position: position.musicKit) }
  }

  func insertEntries(
    entries: [any HybridMusicPlayer_Queue_EntrySpec], position: MusicPlayer_Queue_EntryInsertionPosition
  ) throws -> Promise<Void> {
    let queue: MusicPlayer.Queue = value
    let entries = queueEntryValues(entries)
    return musicKitPromise { try await queue.insert(entries, position: position.musicKit) }
  }

  func insertItem(
    playableItem: any HybridPlayableMusicItemSpec, position: MusicPlayer_Queue_EntryInsertionPosition
  ) throws -> Promise<Void> {
    let queue: MusicPlayer.Queue = value
    let item = try playableValue(playableItem)
    return musicKitPromise { try await insertPlayable(into: queue, item, position: position.musicKit) }
  }

  func insertEntry(
    entry: any HybridMusicPlayer_Queue_EntrySpec, position: MusicPlayer_Queue_EntryInsertionPosition
  ) throws -> Promise<Void> {
    let queue: MusicPlayer.Queue = value
    let entries = queueEntryValues([entry])
    return musicKitPromise {
      for entry in entries { try await queue.insert(entry, position: position.musicKit) }
    }
  }

  var objectWillChange: any HybridAnyPublisher_Void_NeverSpec {
    HybridAnyPublisher_Void_Never(value.objectWillChange)
  }
}

/// The required inits of `MusicPlayer.Queue`.
final class HybridMusicPlayer_Queue_Static: HybridMusicPlayer_Queue_StaticSpec {
  func initFor(
    playableItems: [any HybridPlayableMusicItemSpec], startingAt: (any HybridPlayableMusicItemSpec)?
  ) throws -> any HybridMusicPlayer_QueueSpec {
    HybridMusicPlayer_Queue(try makeQueue(MusicPlayer.Queue.self, playableItems, startingAt: startingAt))
  }

  func init_(
    entries: [any HybridMusicPlayer_Queue_EntrySpec], startingAt: (any HybridMusicPlayer_Queue_EntrySpec)?
  ) throws -> any HybridMusicPlayer_QueueSpec {
    HybridMusicPlayer_Queue(
      MusicPlayer.Queue(
        queueEntryValues(entries),
        startingAt: (startingAt as? HybridMusicPlayer_Queue_Entry)?.value))
  }

  func initAlbum(album: any HybridAlbumSpec, startingAt: any HybridTrackSpec) throws
    -> any HybridMusicPlayer_QueueSpec
  {
    guard let album = (album as? HybridAlbum)?.value, let track = (startingAt as? HybridTrack)?.value
    else { throw unsupportedArgument("MusicPlayer_Queue.initAlbum") }
    return HybridMusicPlayer_Queue(MusicPlayer.Queue(album: album, startingAt: track))
  }

  func initPlaylist(playlist: any HybridPlaylistSpec, startingAt: any HybridPlaylist_EntrySpec) throws
    -> any HybridMusicPlayer_QueueSpec
  {
    guard let playlist = (playlist as? HybridPlaylist)?.value,
      let entry = (startingAt as? HybridPlaylist_Entry)?.value
    else { throw unsupportedArgument("MusicPlayer_Queue.initPlaylist") }
    return HybridMusicPlayer_Queue(MusicPlayer.Queue(playlist: playlist, startingAt: entry))
  }
}

/// `ApplicationMusicPlayer.Queue`.
final class HybridApplicationMusicPlayer_Queue: HybridApplicationMusicPlayer_QueueSpec {
  let value: ApplicationMusicPlayer.Queue

  init(_ value: ApplicationMusicPlayer.Queue) {
    self.value = value
    super.init()
  }

  var currentEntry: (any HybridMusicPlayer_Queue_EntrySpec)? {
    get { value.currentEntry.map { HybridMusicPlayer_Queue_Entry($0) } }
    set { value.currentEntry = (newValue as? HybridMusicPlayer_Queue_Entry)?.value }
  }

  var affectsListeningHistory: Bool? {
    get {
      guard #available(iOS 26.4, *) else { return nil }
      return value.affectsListeningHistory
    }
    set {
      guard #available(iOS 26.4, *), let newValue else { return }
      value.affectsListeningHistory = newValue
    }
  }

  var entries: [any HybridMusicPlayer_Queue_EntrySpec] {
    get { value.entries.map { HybridMusicPlayer_Queue_Entry($0) } }
    set { value.entries = ApplicationMusicPlayer.Queue.Entries(queueEntryValues(newValue)) }
  }

  func insertItems(
    playableItems: [any HybridPlayableMusicItemSpec], position: MusicPlayer_Queue_EntryInsertionPosition
  ) throws -> Promise<Void> {
    let queue: MusicPlayer.Queue = value
    let items = try playableValues(playableItems)
    return musicKitPromise { try await insertPlayables(into: queue, items, position: position.musicKit) }
  }

  func insertEntries(
    entries: [any HybridMusicPlayer_Queue_EntrySpec], position: MusicPlayer_Queue_EntryInsertionPosition
  ) throws -> Promise<Void> {
    let queue: MusicPlayer.Queue = value
    let entries = queueEntryValues(entries)
    return musicKitPromise { try await queue.insert(entries, position: position.musicKit) }
  }

  func insertItem(
    playableItem: any HybridPlayableMusicItemSpec, position: MusicPlayer_Queue_EntryInsertionPosition
  ) throws -> Promise<Void> {
    let queue: MusicPlayer.Queue = value
    let item = try playableValue(playableItem)
    return musicKitPromise { try await insertPlayable(into: queue, item, position: position.musicKit) }
  }

  func insertEntry(
    entry: any HybridMusicPlayer_Queue_EntrySpec, position: MusicPlayer_Queue_EntryInsertionPosition
  ) throws -> Promise<Void> {
    let queue: MusicPlayer.Queue = value
    let entries = queueEntryValues([entry])
    return musicKitPromise {
      for entry in entries { try await queue.insert(entry, position: position.musicKit) }
    }
  }

  var objectWillChange: any HybridAnyPublisher_Void_NeverSpec {
    HybridAnyPublisher_Void_Never(value.objectWillChange)
  }
}

/// The required inits of `ApplicationMusicPlayer.Queue`.
final class HybridApplicationMusicPlayer_Queue_Static: HybridApplicationMusicPlayer_Queue_StaticSpec {
  func initFor(
    playableItems: [any HybridPlayableMusicItemSpec], startingAt: (any HybridPlayableMusicItemSpec)?
  ) throws -> any HybridApplicationMusicPlayer_QueueSpec {
    HybridApplicationMusicPlayer_Queue(try makeQueue(ApplicationMusicPlayer.Queue.self, playableItems, startingAt: startingAt))
  }

  func init_(
    entries: [any HybridMusicPlayer_Queue_EntrySpec], startingAt: (any HybridMusicPlayer_Queue_EntrySpec)?
  ) throws -> any HybridApplicationMusicPlayer_QueueSpec {
    HybridApplicationMusicPlayer_Queue(
      ApplicationMusicPlayer.Queue(
        queueEntryValues(entries),
        startingAt: (startingAt as? HybridMusicPlayer_Queue_Entry)?.value))
  }

  func initAlbum(album: any HybridAlbumSpec, startingAt: any HybridTrackSpec) throws
    -> any HybridApplicationMusicPlayer_QueueSpec
  {
    guard let album = (album as? HybridAlbum)?.value, let track = (startingAt as? HybridTrack)?.value
    else { throw unsupportedArgument("ApplicationMusicPlayer_Queue.initAlbum") }
    return HybridApplicationMusicPlayer_Queue(ApplicationMusicPlayer.Queue(album: album, startingAt: track))
  }

  func initPlaylist(playlist: any HybridPlaylistSpec, startingAt: any HybridPlaylist_EntrySpec) throws
    -> any HybridApplicationMusicPlayer_QueueSpec
  {
    guard let playlist = (playlist as? HybridPlaylist)?.value,
      let entry = (startingAt as? HybridPlaylist_Entry)?.value
    else { throw unsupportedArgument("ApplicationMusicPlayer_Queue.initPlaylist") }
    return HybridApplicationMusicPlayer_Queue(ApplicationMusicPlayer.Queue(playlist: playlist, startingAt: entry))
  }
}
