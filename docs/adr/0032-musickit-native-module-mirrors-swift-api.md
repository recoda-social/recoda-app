# MusicKit のネイティブモジュールは、Swift の MusicKit の API と 1 対 1 に対応させ、Nitro で作る

モバイルアプリ（`apps/mobile`）から Apple の MusicKit（Swift）を使うために、ネイティブモジュール `packages/musickit` を作る。TypeScript の API は、Swift の MusicKit の型・メンバーの名前と形に 1 対 1 で対応させる。MusicKit の公式のドキュメントをそのまま TypeScript の使い方として読めるようにし、対応の規則を機械的に当てはめるだけで新しい API を足せるようにするためである。実装には Nitro Modules（`react-native-nitro-modules`）を使う。

## 前提

- モバイルアプリは Expo SDK 59、React Native 0.89 で動き、iOS のビルドには CocoaPods を使う。`react-native-nitro-modules` 0.37.2 は、すでに依存に入っている。
- MusicKit（Swift）は iOS 15 以降で使える。アプリの deployment target は iOS 16.4 である。それより新しい iOS で入った MusicKit の API は、Swift の実装で `#available` で可用性を確かめてから使う。Bundle ID で MusicKit の App Service を有効にすると、MusicKit が developer token を自動で用意する。そのため、ネイティブでは ADR 0010 の API が署名するトークンを使わない。
- 対象は MusicKit の全体（認可・購読の状態・カタログ・再生・ライブラリ）である。MusicKit は iOS にだけあるので、Android では使えない。
- `Song` などの曲の型は `Codable` に準拠している（iOS SDK の `MusicKit.swiftinterface` に `extension MusicKit::Song : Swift::Codable` がある。2026-12-20 に確かめた）。そのため、Apple Music API が返す JSON から、通信せずに `Song` を作れる。

## 参考にした one.js の、Swift と TypeScript の型の対応表の仕組み

one.js（https://github.com/onejs/one 、コミット `81f81764`、2026-12-19 に調べた）は、Apple の SDK のフレームワークごとに、TypeScript から呼べる型とネイティブのコードを自動で生成する（`source/packages/one-v3/native/apple/sdk-generator`）。仕組みは次の 3 段である。

1. **Swift の公開 API を読む**：`xcrun swift-symbolgraph-extract` で、SDK のモジュールごとの symbol graph（型・メンバー・宣言・引数ラベル・可用性を並べた JSON）を取り出す（`graph.ts`）。
2. **メンバーに番号を振り、Swift の呼び出し表を作る**：橋渡しできるメンバー（init、メソッド、static、プロパティの get と set）に番号を振り、番号から Swift のメンバーを呼ぶ `switch` の表を Swift で書き出す（`emit.ts`）。JavaScript からは、1 つの Nitro のオブジェクト `OneSDK` の `call(module, id, receiver, arg0, arg1)`・`callAsync`・`observe`・`subscribe` に、番号と引数を渡して呼ぶ。
3. **TypeScript の型を書き出す**：同じ番号の表から `.d.ts` を書き出す（`emit-ts.ts`）。各メンバーの上には、元の Swift の宣言を JSDoc として書く。

この対応表は、次の規則で Swift の宣言を TypeScript に写す（`native/apple/sdk/ios-types/MusicKit.d.ts` で確かめた）。

| Swift                                   | TypeScript                                                                                       |
| --------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `struct`・`class`                       | `SDKHandle` を継承した class。中身は Swift の値への参照（ハンドル）で、JavaScript には複製しない |
| 入れ子の型 `MusicPlayer.Queue`          | `_` でつないだ名前 `MusicPlayer_Queue`                                                           |
| `var x: T { get }`・`{ get set }`       | getter、または getter と setter                                                                  |
| `static` のメンバー                     | class の `static` のメンバー                                                                     |
| `init(album:startingAt:)`               | 引数ラベルをつないだ static メソッド `initAlbumStartingAt(album, startTrack)`                    |
| `async`                                 | `Promise` を返す                                                                                 |
| 値を持たない `enum`                     | case の名前の文字列の共用体型（`"notDetermined" \| "denied" \| ...`）                            |
| `T?`                                    | `T \| null`                                                                                      |
| 型の同一性                              | 各 class の `$type` に、Swift の USR（シンボルの一意な識別子）を入れる                           |
| KVO・Observation で監視できるプロパティ | `$observable` に並べ、`useSDKProperty(object, "prop")` で React の state にする                  |
| `AsyncSequence`・Combine の publisher   | `useSDKSequence(handle)` で最新の要素を React の state にする                                    |

この自動生成は、MusicKit の 97 の宣言を生成できていない。その中には、MusicKit の主な入口が入っている。

- `MusicCatalogResourceRequest<Song>(matching: \.id, equalTo: id)`：generic の型引数（`Song`）と key path が必要である。
- `MusicCatalogSearchRequest(term:types:)`：型そのもの（`[Song.self]`）を引数に取る。
- `ApplicationMusicPlayer.Queue(for:startingAt:)`：generic の `Sequence` を引数に取る。

## 決定

### 1. 対応の規則

one.js の命名の規則を引き継ぎ、one.js が自動で生成できない形（generic、型そのもの、key path）にも規則を足す。

#### 引数のラベルを object のキーにする理由

Swift の呼び出しの規則は、「`_` の引数は位置で渡し、ラベル付きの引数は名前で渡す」である。JavaScript で名前で渡す手段は object のキーなので、ラベルをキーにすると、この規則をそのまま写せる。次の 5 つの基準で比べて、この形に決めた（2026-12-20）。

| 基準                           | ラベルを名前につなぐ（one.js：`filterMatchingContains("title", "Love")`） | ラベルを捨てる（`filter("title", "Love")`）        | ラベルを object のキーにする（`filter({ matching: "title", contains: "Love" })`） |
| ------------------------------ | ------------------------------------------------------------------------- | -------------------------------------------------- | --------------------------------------------------------------------------------- |
| 宣言から機械的に写せる         | できる                                                                    | できる                                             | できる                                                                            |
| Swift の overload を区別できる | できる                                                                    | できない（`contains:` と `equalTo:` が同じになる） | できる（キーと型で区別する）                                                      |
| Swift の呼び出しと見た目が近い | 遠い                                                                      | 近い                                               | 近い（ラベルが同じ位置に残る）                                                    |
| 型が付く                       | 付く                                                                      | 弱い                                               | 付く                                                                              |
| 途中の既定値を省ける           | できない（`createPlaylist("x", undefined, undefined, items)`）            | できない                                           | できる（`createPlaylist({ name: "x", items })`）                                  |

one.js がラベルを名前につなぐのは、symbol graph から全部の宣言を自動で生成するので、型を見ずに名前の衝突をなくせる形が要るからである。この module は facade を型ごとに設計するので、その制約を受けない。Nitro の spec は名前が一意でなければならないので、spec だけはラベルをつないだ名前のままにする。

| Swift                                             | TypeScript（`packages/musickit` が公開する形）                                                                                                                                                                                                                                                  | Nitro の spec                                                                        |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `struct`・`class` の型 `T`                        | 型 `T`（インスタンスのメンバー）と、同じ名前の値 `T`（static のメンバーと init）                                                                                                                                                                                                                | インスタンスは `HybridObject` の `T`、static と init は `HybridObject` の `T_Static` |
| 入れ子の型 `A.B`                                  | `A_B`                                                                                                                                                                                                                                                                                           | `A_B`                                                                                |
| `var x: T { get }`                                | `readonly x: T`                                                                                                                                                                                                                                                                                 | `readonly x: T`                                                                      |
| `var x: T { get set }`                            | `x: T`                                                                                                                                                                                                                                                                                          | `x: T`                                                                               |
| `func f(_ a: A, label b: B)`・`init(label:)`      | `_` の引数は位置引数にし、ラベル付きの引数は最後の 1 つの object のキーにする：`f(a, { label: b })`・`init({ label: b })`。ラベルが 1 つでも object にする（`item({ for: id })`）。既定値のある引数は、省けるキーにする。ラベルや型が違う overload は、同じ名前の TypeScript の overload にする | 名前を一意にするため、ラベルをつないだ名前（`fLabel(a, b)`・`initLabel(b)`）にする   |
| `async`                                           | `Promise<T>`                                                                                                                                                                                                                                                                                    | `Promise<T>`                                                                         |
| `throws`                                          | 失敗を値で返す：`T \| MusicKitError`（`async throws` は `Promise<T \| MusicKitError>`）                                                                                                                                                                                                         | 拒否する（`throw`）。facade が値に変える                                             |
| 値を持たない `enum`                               | case の名前の文字列の共用体型                                                                                                                                                                                                                                                                   | 同じ（Nitro の enum）                                                                |
| 値を持つ `enum`                                   | `type` を判別子にし、case の名前のプロパティに値を持つ object の共用体型。どの case にもあるメンバー（`Track.title` など）は、共用体型のどの型にも付く。Swift の `@unknown default` は `type: "unknown"` にする。static のメンバーは、型と同じ名前の object に置く                              | case の名前（`case_`）と、case ごとの値を optional で持つ `HybridObject`             |
| `T?`                                              | `T \| undefined`                                                                                                                                                                                                                                                                                | `T \| undefined`（Nitro の optional）                                                |
| `[T]`・`[K: V]`                                   | `T[]`・`Record<K, V>`                                                                                                                                                                                                                                                                           | 同じ                                                                                 |
| `String`・`Bool`・`Int`・`Double`・`TimeInterval` | `string`・`boolean`・`number`                                                                                                                                                                                                                                                                   | 同じ                                                                                 |
| `Date`・`Data`・`URL`                             | `Date`・`ArrayBuffer`・`string`                                                                                                                                                                                                                                                                 | 同じ                                                                                 |
| `MusicItemID`                                     | `MusicItemID`（`string` の別名）                                                                                                                                                                                                                                                                | `string`                                                                             |
| generic の型 `R<Song>`                            | generic の型 `R<Song>`                                                                                                                                                                                                                                                                          | 型引数ごとに具体化した `R_Song`                                                      |
| 型そのもの `Song.self`                            | 値の `Song`（facade が型の名前を持つ）                                                                                                                                                                                                                                                          | 型の名前の文字列の enum                                                              |
| key path `\.id`                                   | プロパティの名前の文字列 `"id"`                                                                                                                                                                                                                                                                 | 同じ                                                                                 |
| `Codable` の `init(from:)`・`encode(to:)`         | Swift で書く呼び出しの形：`new JSONDecoder().decode(Song, { from: json })`・`new JSONEncoder().encode(song)`。Data は JSON の文字列にする                                                                                                                                                       | `initFrom(json)`・`encodeTo()`                                                       |
| `AsyncSequence`                                   | `AsyncIterable<Element>`（`for await` で読める）                                                                                                                                                                                                                                                | `makeAsyncIterator()` が返す Iterator の `next(): Promise<Element \| undefined>`     |
| Combine の publisher                              | `sink(receiveValue)` が `AnyCancellable` を返す                                                                                                                                                                                                                                                 | 同じ                                                                                 |
| `Sequence`・`Collection`                          | `Iterable<Element>` と、型が持つ他のメンバー                                                                                                                                                                                                                                                    | 要素の配列を返すメソッドと、型が持つ他のメンバー                                     |

- facade（`packages/musickit/src`）は、Nitro の spec の上に置く薄い層である。static と init の結合、generic と型そのものの対応、`AsyncIterable` と `Iterable` への変換、例外から errore の値への変換だけを行う。
- facade は、Swift の型ごとに同じ名前の JavaScript の class を作り、Nitro のオブジェクトを包む。Nitro のオブジェクトをそのまま渡すと、インスタンスの `throws` のメンバー（`with(_:)` など）が例外を投げ、`Collection` を `Iterable` にできないからである。包んだ Nitro のオブジェクトは、パッケージの外に公開しない symbol の `NATIVE` のキーに置き、ネイティブに値を戻すとき（曲をプレーヤーに渡すときなど）に使う。
- 各 class は、`$type` に Swift の型の名前を持つ。generic の型 `PartialMusicAsyncProperty<Song>` は、この `$type` から型ごとの具体化（`PartialMusicAsyncProperty_Song`）を選ぶ。
- 次の 4 つは、上の表に加える規則である。
  - Nitro の `HybridObject` が持つメンバー（`name`、`toString`、`equals`、`dispose`）と同じ名前の Swift のメンバー、および Swift の予約語（`init`、`case`）と同じ名前は、spec では名前の後ろに `_` を付ける（`Artist.name` は spec では `name_`、`init(term:types:)` は `init_`）。facade は Swift の名前で公開する。
  - generic の型の init（`MusicCatalogResourceRequest<Song>(matching:equalTo:)`）は、spec では 1 つの `HybridObject` に、型引数の名前を後ろに付けたメソッド（`initMatchingEqualTo_Song`）として並べる。facade は、最初の位置引数に型そのもの（`Song`）を、2 つ目にラベルの object を取り（`MusicCatalogResourceRequest.init(Song, { matching: "id", equalTo: id })`）、TypeScript のオーバーロードで、型引数ごとに戻り値の型と使える key path を決める。key path は、その型の filter の protocol（`SongFilter`）が持つプロパティの名前に限る。
  - static の定数だけで値を作る struct（`MusicCatalogResourceRequestOption.findEquivalents`）は、文字列ではなく `HybridObject` にする。Nitro は、リテラルが 1 つだけの文字列の共用体型を表せないからである。
  - 同じ理由で、`PartialMusicAsyncProperty` が 1 つしかない型（`Curator`・`RadioShow` の `playlists`）は、その property を `HybridObject` にし、static のメンバーから得る。facade では、ほかの型と同じく名前の文字列で渡す。`PartialMusicAsyncProperty` が 1 つもない型（`Genre`・`Station`）は、spec から `properties` と `with(_:)` を外し、facade の `properties` は常に空の配列にする。
  - 値を持たない `enum` に、のちの SDK で case が足されたとき（Swift の `@unknown default`）は、`undefined` にする（`Curator.kind`）。
  - protocol の existential（`any PlayableMusicItem`）は、その protocol の名前の spec（`PlayableMusicItem`）にし、準拠する型の spec がそれを継承する（`interface Song extends PlayableMusicItem`）。facade では、準拠する型の union にする。ネイティブから返る existential は、`HybridObject.name` で型を見分けて包む。
  - class の継承（`ApplicationMusicPlayer: MusicPlayer`）は、spec の継承と facade の class の継承にする。facade の親の class は、ネイティブの spec の型を型引数に取る（`MusicPlayer<Native>`）。Swift の実装は、nitrogen が作る基底の class を継承するので、親の実装を継承せず、それぞれに書く。
  - Combine の `objectWillChange`（`AnyPublisher<Void, Never>`）は、`sink(receiveValue:)` と、`cancel()` を持つ `AnyCancellable` にする。Swift と同じく、`AnyCancellable` を手放すと購読が終わる。
  - 引数のラベルが同じで、型だけが違う overload（`Queue.insert(_:position:)` の 4 つ）は、spec では型の名前で分け（`insertItems`・`insertEntries`・`insertItem`・`insertEntry`）、facade では 1 つのメソッドの TypeScript の overload にする。
  - 書き換えられる collection の struct（`ApplicationMusicPlayer.Queue.Entries`）は、配列にする。Swift と同じく値なので、取り出した配列を変えても queue は変わらず、配列を代入し直して変える。
  - `Queue(for:startingAt:)` などの、1 つの具体的な型の要素を取る generic のメソッドに `any PlayableMusicItem` の配列を渡すとき、Swift の実装は、要素がすべて同じ型ならそのメソッドを呼び、型が混ざるなら `Queue.Entry(_:)` に包んで entry を取るメソッドを呼ぶ。
  - Nitro の Swift は、spec の継承を 1 段しか扱えない（`Song → PlayableMusicItem → MusicItem` は作れない）。そのため、`MusicItem` のように全部の型が準拠する protocol は spec にせず、メンバーを持たない protocol（`MusicLibraryAddable` など）を引数に取るメソッドは、spec では準拠する型の spec の共用体型（Nitro の variant。`PlayableMusicItem | MusicVideo`）を取る。facade では、準拠する型の union にする。
  - 型の引数を 2 つ持つ generic（`MusicLibrarySectionedRequest<SectionType, MusicItemType>`）や、key path で絞り込む generic（`MusicLibraryRequest<MusicItemType>`）は、型ごとに spec を分けず、型の名前を受け取る 1 つの spec にする。分けると、組み合わせの数（5 × 8）だけ spec が要るからである。Swift の実装は generic の class で、型ごとの key path は protocol の static のメソッドが名前から引く。値の型が key path ごとに違うもの（`sort(by:)`）は、key path を受け取る visitor に渡す。応答の `items` は、spec では型ごとの optional のプロパティ（`songs`・`albums` など）にし、facade の generic の class が型に合うものを読む。
  - key path を受け取るメソッドは、spec では、全部の型の key path の名前の共用体型を取る。facade では、型ごとに使える key path に限る（`LibraryFilters<Song>["contains"]`）。key path の型だけが違う overload（`String` と `String?`）は 1 つのメソッドにまとめ、Swift の実装が key path の型で呼び分ける。
  - `@dynamicMemberLookup` の `subscript(dynamicMember:)`（`MusicLibrarySection`）は、読み先の値そのものを返す `sectionValue` にする。Swift の `section.title` は `section.sectionValue?.title` になる。
  - Foundation の型（`URLRequest`・`HTTPURLResponse`）は、MusicKit が使うメンバーだけを持つ Nitro の struct にして、値を写す。`Data` は `ArrayBuffer` にする。Nitro の struct は、この module の中で Foundation や MusicKit の同じ名前の型を隠すので、Swift の実装は `Foundation.URLRequest` のように module の名前を付けて書く。
  - `OptionSet`（`MusicTokenRequestOptions`）は `{ rawValue }` の struct にし、static の値（`ignoreCache`）は Swift から読む。
  - JavaScript が実装する protocol（`MusicDeveloperTokenProvider`）は、Nitro が JavaScript の HybridObject を扱えないので、JavaScript の関数を受け取る Swift の class にする（`MusicTokenProvider.initDeveloperToken(fn)`）。関数が返す Promise の拒否は、Swift のメソッドの throw になる。
  - Swift の 1 つの名前が、値と関数の両方を表すもの（`MusicPlayer.Transition` の `static let crossfade`・`case crossfade(options:)`・`static func crossfade(duration:)`）は、TypeScript の 1 つの名前を両方にはできないので、関数にする。引数のない `crossfade()` が値を返す。
  - `@unknown default` などで、名前が C++ の予約語と重なるメンバー（`EditorialNotes.short`）は、spec では `_` を付け（`short_`）、facade で元の名前に戻す。
  - struct の `var` は、facade の setter で書き換える。facade の object は参照なので、Swift と違い、代入しても値はコピーされない。
  - `let` の値だけを持ち、メソッドを持たない struct（`EditorialNotes`、`PreviewAsset`）は、Nitro の struct（JavaScript の object）にする。ネイティブに戻す必要がなく、参照にする利点がないからである。
  - `CGColor` は `"#RRGGBB"`（不透明でないときは `"#RRGGBBAA"`）の文字列にする。
  - 既定の値を持つ引数（`nextBatch(limit: Int? = nil)`）は、省略できる引数にする。`Collection` の `subscript(position:)` は `at(position)` にし、範囲の外では `undefined` を返す。
- 曲などの値は、Swift の値への参照（Nitro の `HybridObject`）として JavaScript に渡す。JavaScript が持つ `Song` をそのまま `SystemMusicPlayer.shared.queue` に渡すと、ネイティブは参照先の `Song` をそのまま使うので、曲を取り直す通信が起きない。

### 2. 失敗の扱い

- Swift の `throws` は、Nitro の境目で JavaScript の拒否（例外）になる。facade は、それを `createTaggedError` で定義したエラーの値に変える（ADR 0009）。
- ネイティブは、エラーを `"<domain>#<code>: <message>"` という形の文字列で渡す。Nitro は、エラーのメッセージしか運べないからである。facade は、この文字列から `NSError` の `domain` と `code` を取り出し、エラーの属性にする。`MusicSubscription.Error` など、MusicKit の enum のエラーは case の名前を `code` にする。
- Android と、モジュールを含まない古いバイナリでは、facade は `MusicKitUnavailableError` を返す。

### 3. パッケージの構成

- `packages/musickit/src/specs/*.nitro.ts`：Nitro の spec。nitrogen が `nitrogen/generated` に C++ と Swift の protocol を生成する。
- `packages/musickit/ios/*.swift`：spec の protocol を実装する。各クラスは MusicKit の値を 1 つ持ち、メンバーをそのまま呼ぶ。
- `packages/musickit/src/*.ts`：facade。MusicKit の型ごとにファイルを分ける。ただし、互いを参照する型（`Song`、`Album`、`Artist`、`Playlist`）は 1 つのファイル（`MusicItems.ts`）にまとめる。ファイルを分けると require の循環ができ、Metro が警告するからである。
- iOS のモジュール名は `NitroMusicKit` にする。Apple の `MusicKit` と同じ名前にすると、Swift の `import MusicKit` が衝突するからである。

### 4. 作る順番

1. 認可と購読の状態：`MusicAuthorization`、`MusicSubscription`（`subscriptionUpdates`）
2. 曲などの値：`Song`、`Album`、`Artist`、`Playlist`、`Genre`、`Station`、`MusicVideo`、`Track`、`RecordLabel`、`Curator`、`RadioShow`、`Playlist.Entry`、`PlayParameters`、`MusicItemCollection`（`JSONDecoder`・`JSONEncoder` を含む）
3. カタログ：`MusicCatalogSearchRequest`、`MusicCatalogResourceRequest` とその応答
4. 再生：`ApplicationMusicPlayer`、`SystemMusicPlayer`、`Queue`、`State`（`objectWillChange`）
5. ライブラリ：`MusicLibraryRequest`、`MusicLibrary`
6. 残りの request：`MusicDataRequest`（`tokenProvider` を含む）、`MusicCatalogChartsRequest`、`MusicRecentlyPlayedRequest`、`MusicPersonalRecommendationsRequest`、`MusicCatalogSearchSuggestionsRequest`

## 検討した他の案

- **one.js の自動生成の仕組みを持ち込む**：one.js の生成器は One のビルド（`one build`・`one prebuild`）に組み込まれていて、Expo のビルドでは動かない。また、MusicKit の主な入口（generic、型そのもの、key path を使う API）を生成できないので、採用しない。命名の規則だけを引き継ぐ。
- **使う機能だけを、扱いやすい形の関数にまとめる（one.js の `One.Purchases` の方式）**：StoreKit の型を平たい object に詰め替える方式である。Swift の API と形が変わるので、MusicKit のドキュメントを TypeScript の使い方として読めず、機能を足すたびに形を設計し直す必要がある。また、曲を JSON に詰め替えると、再生のときにネイティブで曲を取り直す必要がある。そのため、採用しない。
- **Expo Modules を使う**：`SharedObject` で Swift の値への参照を JavaScript に渡せるので、同じ設計を作れる。Nitro がすでに依存に入っていて、spec から Swift の protocol を生成するので型の食い違いをビルドで見つけられるため、Nitro を選ぶ。

## この決定による影響

- MusicKit の API を足すときは、この ADR の規則に従って spec・Swift の実装・facade の 3 つを書く。
- generic の型は型引数ごとに具体化するので、対応する曲の型（`Song`、`Album` など）が増えるたびに、具体化した spec が増える。
- `app.config.ts` に `NSAppleMusicUsageDescription` を加える必要がある。また、Apple Developer で Bundle ID の MusicKit の App Service を有効にする必要がある。
