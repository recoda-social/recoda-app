import MusicKit
import NitroModules

/// `MusicSubscription`: holds the Swift value and reads its members.
final class HybridMusicSubscription: HybridMusicSubscriptionSpec {
  let value: MusicSubscription

  init(_ value: MusicSubscription) {
    self.value = value
    super.init()
  }

  var canPlayCatalogContent: Bool { value.canPlayCatalogContent }
  var canBecomeSubscriber: Bool { value.canBecomeSubscriber }
  var hasCloudLibraryEnabled: Bool { value.hasCloudLibraryEnabled }
  var description: String { value.description }
}

/// `MusicSubscription.Updates.Iterator`.
final class HybridMusicSubscription_Updates_Iterator: HybridMusicSubscription_Updates_IteratorSpec {
  private var iterator: MusicSubscription.Updates.Iterator

  init(_ iterator: MusicSubscription.Updates.Iterator) {
    self.iterator = iterator
    super.init()
  }

  func next() throws -> Promise<(any HybridMusicSubscriptionSpec)?> {
    // `next()` is mutating: run it on the main actor so calls do not overlap, and
    // store the advanced iterator back.
    Promise.async { @MainActor in
      var iterator = self.iterator
      let value = await iterator.next()
      self.iterator = iterator
      return value.map { HybridMusicSubscription($0) }
    }
  }
}

/// `MusicSubscription.Updates`.
final class HybridMusicSubscription_Updates: HybridMusicSubscription_UpdatesSpec {
  let value: MusicSubscription.Updates

  init(_ value: MusicSubscription.Updates) {
    self.value = value
    super.init()
  }

  func makeAsyncIterator() throws -> any HybridMusicSubscription_Updates_IteratorSpec {
    HybridMusicSubscription_Updates_Iterator(value.makeAsyncIterator())
  }
}

/// The static members of `MusicSubscription`.
final class HybridMusicSubscription_Static: HybridMusicSubscription_StaticSpec {
  var current: Promise<any HybridMusicSubscriptionSpec> {
    Promise.async {
      do {
        return HybridMusicSubscription(try await MusicSubscription.current)
      } catch {
        throw musicKitError(error)
      }
    }
  }

  var subscriptionUpdates: any HybridMusicSubscription_UpdatesSpec {
    HybridMusicSubscription_Updates(MusicSubscription.subscriptionUpdates)
  }
}
