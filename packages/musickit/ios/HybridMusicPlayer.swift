import Combine
import MusicKit
import NitroModules

// MARK: - Combine

/// `AnyCancellable`. Releasing it cancels the subscription, as in Combine.
final class HybridAnyCancellable: HybridAnyCancellableSpec {
  let value: AnyCancellable

  init(_ value: AnyCancellable) {
    self.value = value
    super.init()
  }

  func cancel() throws { value.cancel() }
}

/// `AnyPublisher<Void, Never>`.
final class HybridAnyPublisher_Void_Never: HybridAnyPublisher_Void_NeverSpec {
  let value: AnyPublisher<Void, Never>

  init(_ value: AnyPublisher<Void, Never>) {
    self.value = value
    super.init()
  }

  func sink(receiveValue: @escaping () -> Void) throws -> any HybridAnyCancellableSpec {
    HybridAnyCancellable(value.sink { receiveValue() })
  }
}

// MARK: - MusicPlayer.State

extension MusicPlayer_PlaybackStatus {
  init?(_ status: MusicPlayer.PlaybackStatus) {
    switch status {
    case .stopped: self = .stopped
    case .playing: self = .playing
    case .paused: self = .paused
    case .interrupted: self = .interrupted
    case .seekingForward: self = .seekingforward
    case .seekingBackward: self = .seekingbackward
    @unknown default: return nil
    }
  }
}

extension MusicPlayer_RepeatMode {
  init?(_ mode: MusicPlayer.RepeatMode) {
    switch mode {
    case .none: self = MusicPlayer_RepeatMode.none
    case .one: self = .one
    case .all: self = .all
    @unknown default: return nil
    }
  }

  var musicKit: MusicPlayer.RepeatMode {
    switch self {
    case .none: return MusicPlayer.RepeatMode.none
    case .one: return .one
    case .all: return .all
    }
  }
}

extension MusicPlayer_ShuffleMode {
  init?(_ mode: MusicPlayer.ShuffleMode) {
    switch mode {
    case .off: self = .off
    case .songs: self = .songs
    @unknown default: return nil
    }
  }

  var musicKit: MusicPlayer.ShuffleMode {
    switch self {
    case .off: return .off
    case .songs: return .songs
    }
  }
}

/// `MusicPlayer.State`.
final class HybridMusicPlayer_State: HybridMusicPlayer_StateSpec {
  let value: MusicPlayer.State

  init(_ value: MusicPlayer.State) {
    self.value = value
    super.init()
  }

  var playbackStatus: MusicPlayer_PlaybackStatus? { MusicPlayer_PlaybackStatus(value.playbackStatus) }

  var playbackRate: Double {
    get { Double(value.playbackRate) }
    set { value.playbackRate = Float(newValue) }
  }

  var repeatMode: MusicPlayer_RepeatMode? {
    get { value.repeatMode.flatMap { MusicPlayer_RepeatMode($0) } }
    set { value.repeatMode = newValue.map(\.musicKit) }
  }

  var shuffleMode: MusicPlayer_ShuffleMode? {
    get { value.shuffleMode.flatMap { MusicPlayer_ShuffleMode($0) } }
    set { value.shuffleMode = newValue.map(\.musicKit) }
  }

  var audioVariant: AudioVariant? { value.audioVariant.flatMap { AudioVariant($0) } }

  var objectWillChange: any HybridAnyPublisher_Void_NeverSpec {
    HybridAnyPublisher_Void_Never(value.objectWillChange)
  }
}

// MARK: - Players

/// `ApplicationMusicPlayer`.
final class HybridApplicationMusicPlayer: HybridApplicationMusicPlayerSpec {
  let value: ApplicationMusicPlayer

  init(_ value: ApplicationMusicPlayer) {
    self.value = value
    super.init()
  }

  var state: any HybridMusicPlayer_StateSpec { HybridMusicPlayer_State(value.state) }
  var isPreparedToPlay: Bool { value.isPreparedToPlay }

  var playbackTime: Double {
    get { value.playbackTime }
    set { value.playbackTime = newValue }
  }

  var queue: any HybridApplicationMusicPlayer_QueueSpec {
    get { HybridApplicationMusicPlayer_Queue(value.queue) }
    set {
      guard let queue = (newValue as? HybridApplicationMusicPlayer_Queue)?.value else { return }
      value.queue = queue
    }
  }

  var transition: (any HybridMusicPlayer_TransitionSpec)? {
    get {
      guard #available(iOS 18.0, *) else { return nil }
      return HybridMusicPlayer_Transition(value.transition)
    }
    set {
      guard #available(iOS 18.0, *), let transition = (newValue as? HybridMusicPlayer_Transition)?.value
      else { return }
      value.transition = transition
    }
  }

  func prepareToPlay() throws -> Promise<Void> {
    let player = value
    return musicKitPromise { try await player.prepareToPlay() }
  }

  func play() throws -> Promise<Void> {
    let player = value
    return musicKitPromise { try await player.play() }
  }

  func pause() throws { value.pause() }
  func stop() throws { value.stop() }
  func beginSeekingForward() throws { value.beginSeekingForward() }
  func beginSeekingBackward() throws { value.beginSeekingBackward() }
  func endSeeking() throws { value.endSeeking() }

  func skipToNextEntry() throws -> Promise<Void> {
    let player = value
    return musicKitPromise { try await player.skipToNextEntry() }
  }

  func restartCurrentEntry() throws { value.restartCurrentEntry() }

  func skipToPreviousEntry() throws -> Promise<Void> {
    let player = value
    return musicKitPromise { try await player.skipToPreviousEntry() }
  }
}

/// The static members of `ApplicationMusicPlayer`.
final class HybridApplicationMusicPlayer_Static: HybridApplicationMusicPlayer_StaticSpec {
  var shared: any HybridApplicationMusicPlayerSpec { HybridApplicationMusicPlayer(.shared) }
}

/// `SystemMusicPlayer`.
final class HybridSystemMusicPlayer: HybridSystemMusicPlayerSpec {
  let value: SystemMusicPlayer

  init(_ value: SystemMusicPlayer) {
    self.value = value
    super.init()
  }

  var state: any HybridMusicPlayer_StateSpec { HybridMusicPlayer_State(value.state) }
  var isPreparedToPlay: Bool { value.isPreparedToPlay }

  var playbackTime: Double {
    get { value.playbackTime }
    set { value.playbackTime = newValue }
  }

  var queue: any HybridMusicPlayer_QueueSpec {
    get { HybridMusicPlayer_Queue(value.queue) }
    set {
      guard let queue = (newValue as? HybridMusicPlayer_Queue)?.value else { return }
      value.queue = queue
    }
  }

  func prepareToPlay() throws -> Promise<Void> {
    let player = value
    return musicKitPromise { try await player.prepareToPlay() }
  }

  func play() throws -> Promise<Void> {
    let player = value
    return musicKitPromise { try await player.play() }
  }

  func pause() throws { value.pause() }
  func stop() throws { value.stop() }
  func beginSeekingForward() throws { value.beginSeekingForward() }
  func beginSeekingBackward() throws { value.beginSeekingBackward() }
  func endSeeking() throws { value.endSeeking() }

  func skipToNextEntry() throws -> Promise<Void> {
    let player = value
    return musicKitPromise { try await player.skipToNextEntry() }
  }

  func restartCurrentEntry() throws { value.restartCurrentEntry() }

  func skipToPreviousEntry() throws -> Promise<Void> {
    let player = value
    return musicKitPromise { try await player.skipToPreviousEntry() }
  }
}

/// The static members of `SystemMusicPlayer`.
final class HybridSystemMusicPlayer_Static: HybridSystemMusicPlayer_StaticSpec {
  var shared: any HybridSystemMusicPlayerSpec { HybridSystemMusicPlayer(.shared) }
}

// MARK: - MusicPlayer.Transition

/// `MusicPlayer.Transition.CrossfadeOptions`.
@available(iOS 18.0, *)
final class HybridMusicPlayer_Transition_CrossfadeOptions:
  HybridMusicPlayer_Transition_CrossfadeOptionsSpec
{
  let value: MusicPlayer.Transition.CrossfadeOptions

  init(_ value: MusicPlayer.Transition.CrossfadeOptions) {
    self.value = value
    super.init()
  }

  var description: String { value.description }
}

/// `MusicPlayer.Transition`.
@available(iOS 18.0, *)
final class HybridMusicPlayer_Transition: HybridMusicPlayer_TransitionSpec {
  let value: MusicPlayer.Transition

  init(_ value: MusicPlayer.Transition) {
    self.value = value
    super.init()
  }

  var case_: MusicPlayer_Transition_Case {
    switch value {
    case .none: return MusicPlayer_Transition_Case.none
    case .crossfade: return .crossfade
    @unknown default: return .unknown
    }
  }

  var crossfade: (any HybridMusicPlayer_Transition_CrossfadeOptionsSpec)? {
    if case .crossfade(let options) = value { return HybridMusicPlayer_Transition_CrossfadeOptions(options) }
    return nil
  }

  var description: String { value.description }
}

/// The static members of `MusicPlayer.Transition` (nil before iOS 18.0).
final class HybridMusicPlayer_Transition_Static: HybridMusicPlayer_Transition_StaticSpec {
  var none: (any HybridMusicPlayer_TransitionSpec)? {
    guard #available(iOS 18.0, *) else { return nil }
    return HybridMusicPlayer_Transition(MusicPlayer.Transition.none)
  }

  var crossfade: (any HybridMusicPlayer_TransitionSpec)? {
    guard #available(iOS 18.0, *) else { return nil }
    return HybridMusicPlayer_Transition(MusicPlayer.Transition.crossfade)
  }

  func crossfadeOptions(options: any HybridMusicPlayer_Transition_CrossfadeOptionsSpec) throws
    -> (any HybridMusicPlayer_TransitionSpec)?
  {
    guard #available(iOS 18.0, *) else { return nil }
    guard let options = (options as? HybridMusicPlayer_Transition_CrossfadeOptions)?.value else {
      throw unsupportedArgument("MusicPlayer_Transition.crossfadeOptions")
    }
    return HybridMusicPlayer_Transition(.crossfade(options: options))
  }

  func crossfadeDuration(duration: Double?) throws -> (any HybridMusicPlayer_TransitionSpec)? {
    guard #available(iOS 18.0, *) else { return nil }
    return HybridMusicPlayer_Transition(.crossfade(duration: duration))
  }

  func crossfadeOptions_init(duration: Double?) throws
    -> (any HybridMusicPlayer_Transition_CrossfadeOptionsSpec)?
  {
    guard #available(iOS 18.0, *) else { return nil }
    return HybridMusicPlayer_Transition_CrossfadeOptions(
      MusicPlayer.Transition.CrossfadeOptions(duration: duration))
  }
}
