import MusicKit
import NitroModules

/// A Hybrid object that holds a MusicKit `PlayableMusicItem`, so `any HybridPlayableMusicItemSpec`
/// from JavaScript can be turned back into the MusicKit value (docs/adr/0032).
protocol MusicKitPlayable {
  var playable: any PlayableMusicItem { get }
}

extension HybridSong: MusicKitPlayable {
  var playable: any PlayableMusicItem { value }
}

extension HybridAlbum: MusicKitPlayable {
  var playable: any PlayableMusicItem { value }
}

extension HybridPlaylist: MusicKitPlayable {
  var playable: any PlayableMusicItem { value }
}

extension HybridStation: MusicKitPlayable {
  var playable: any PlayableMusicItem { value }
}

extension HybridTrack: MusicKitPlayable {
  var playable: any PlayableMusicItem { value }
}

extension HybridPlaylist_Entry: MusicKitPlayable {
  var playable: any PlayableMusicItem { value }
}

extension HybridPlaylist_Entry_Item: MusicKitPlayable {
  var playable: any PlayableMusicItem { value }
}

extension HybridRecentlyPlayedMusicItem: MusicKitPlayable {
  var playable: any PlayableMusicItem { value }
}

extension HybridMusicPlayer_Queue_Entry_Item: MusicKitPlayable {
  var playable: any PlayableMusicItem { value }
}

/// The MusicKit values of items JavaScript passed as `any PlayableMusicItem`.
func playableValues(_ items: [any HybridPlayableMusicItemSpec]) throws -> [any PlayableMusicItem] {
  try items.map { try playableValue($0) }
}

func playableValue(_ item: any HybridPlayableMusicItemSpec) throws -> any PlayableMusicItem {
  guard let playable = (item as? MusicKitPlayable)?.playable else {
    throw RuntimeError.error(
      withMessage: "PlayableMusicItem#unsupported: \(item.toString()) is not a MusicKit item")
  }
  return playable
}

/// The Hybrid object for a MusicKit `any PlayableMusicItem`, or nil for a type not made yet.
func hybridPlayable(_ item: any PlayableMusicItem) -> (any HybridPlayableMusicItemSpec)? {
  switch item {
  case let item as Song: return HybridSong(item)
  case let item as Album: return HybridAlbum(item)
  case let item as Playlist: return HybridPlaylist(item)
  case let item as Station: return HybridStation(item)
  case let item as Track: return HybridTrack(item)
  case let item as Playlist.Entry: return HybridPlaylist_Entry(item)
  case let item as Playlist.Entry.Item: return HybridPlaylist_Entry_Item(item)
  case let item as RecentlyPlayedMusicItem: return HybridRecentlyPlayedMusicItem(item)
  case let item as MusicPlayer.Queue.Entry.Item: return HybridMusicPlayer_Queue_Entry_Item(item)
  default: return nil
  }
}
