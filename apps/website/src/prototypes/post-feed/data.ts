// プロトタイプ用の固定データ。packages/db/data/official-reviews.json から抜き出した実在の曲と感想。
type FeedSong = {
  title: string;
  artistName: string;
  /** {w}x{h} を含む Apple Music のジャケット画像のテンプレート */
  artworkUrl: string;
  url: string;
  /** iTunes の試聴音源（約 30 秒）。本番では MusicKit の previews を使う */
  previewUrl: string;
};

export type FeedPost = {
  id: string;
  song: FeedSong;
  content: string;
  author: string;
  /** 0〜1 の近さ */
  similarity: number;
};

export const myPost: FeedPost = {
  id: "mine",
  song: {
    title: "勇者",
    artistName: "YOASOBI",
    artworkUrl:
      "https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/d5/fb/70/d5fb7086-9fbe-feca-215e-da448bcf4596/197189862939.jpg/{w}x{h}bb.jpg",
    url: "https://music.apple.com/jp/album/%E5%8B%87%E8%80%85/1707001460?i=1707001466",
    previewUrl:
      "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/61/86/50/618650a6-af0f-600a-95ef-e1dcfbf00408/mzaf_8571805456869798591.plus.aac.p.m4a",
  },
  content:
    "サビ前で一瞬だけ音が抜けるところ、毎回息を止めて聴いてしまう。千年を生きる側の時間の流れと、人間の一瞬が同じ曲の中で重なっていく感じがたまらない。",
  author: "あなた",
  similarity: 1,
};

export const similarPosts: Array<FeedPost> = [
  {
    id: "song_reviews_resolved:2:1",
    song: {
      title: "KILLA",
      artistName: "YOASOBI",
      artworkUrl:
        "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/ee/6d/6e/ee6d6e99-ffc6-d4b6-9b20-58dc7a092072/711641064473.jpg/{w}x{h}bb.jpg",
      url: "https://music.apple.com/jp/album/killa/6831510043?i=6831510081",
      previewUrl:
        "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/5d/72/28/5d7228bb-5d28-e123-d409-44864a1df82e/mzaf_2951321653395234896.plus.aac.p.m4a",
    },
    content:
      "名古屋ライブ2日目の「まだ世に出してない新曲、やっちゃっていいんですか！？」というikuraちゃんの煽りが、まさかそのまま歌詞の一文だった衝撃！さらにAyase×ツミキのタッグによる緩急の効いた踊れるサウンドが最高に気持ちよく、何度でも聴き返したくなる痺れる一曲。",
    author: "みお",
    similarity: 0.91,
  },
  {
    // 検証用に足した 1 件（実際の感想データにはない）。白が主体のジャケットで、光の見え方を確かめるため。
    id: "proto:evergreen",
    song: {
      title: "エバーグリーン",
      artistName: "Official髭男dism",
      artworkUrl:
        "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/eb/67/47/eb674797-06be-54cd-76d4-1221575c54be/29859.jpg/{w}x{h}bb.jpg",
      url: "https://music.apple.com/jp/album/%E3%82%A8%E3%83%90%E3%83%BC%E3%82%B0%E3%83%AA%E3%83%BC%E3%83%B3/6834199101?i=6834199103",
      previewUrl:
        "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/ec/52/78/ec5278fc-2ace-dfe6-6002-d9239d0754b3/mzaf_17562572375465023886.plus.aac.p.m4a",
    },
    content:
      "イントロが鳴った瞬間に景色がぱっと明るくなる。サビで声がまっすぐ高く抜けていくところで、毎回背筋が伸びる。朝の通学路で聴くと、同じ道なのに少しだけ新しく見える。",
    author: "ゆずき",
    similarity: 0.89,
  },
  {
    id: "song_reviews_resolved:34:1:2",
    song: {
      title: "空も飛べるはず",
      artistName: "スピッツ",
      artworkUrl:
        "https://is1-ssl.mzstatic.com/image/thumb/Music124/v4/9a/26/3b/9a263bc6-cebd-04df-c362-2a0868d277dd/00602557728743.rgb.jpg/{w}x{h}bb.jpg",
      url: "https://music.apple.com/jp/album/%E7%A9%BA%E3%82%82%E9%A3%9B%E3%81%B9%E3%82%8B%E3%81%AF%E3%81%9A/1440863443?i=1440863470",
      previewUrl:
        "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/cb/3f/5c/cb3f5c9f-90e9-18a7-a989-47e9731e402e/mzaf_14109893469787793891.plus.aac.p.m4a",
    },
    content:
      "「君と出会った奇跡が この胸にあふれてる」という普遍的で美しい歌詞に何度も励まされ、﨑山さんの無事を祈りながらスピッツの音楽の尊さを再確認するファンたち！人生のどんな時でもそっと寄り添い、心を軽くして大空へ解き放ってくれるような優しさに満ちた不朽の名曲。",
    author: "tsubasa_k",
    similarity: 0.88,
  },
  {
    id: "song_reviews_part3_resolved:60:1",
    song: {
      title: "キセキ",
      artistName: "GReeeeN",
      artworkUrl:
        "https://is1-ssl.mzstatic.com/image/thumb/Music124/v4/59/71/a5/5971a58d-9b81-1c64-195e-9e896c804d06/00044002897312.rgb.jpg/{w}x{h}bb.jpg",
      url: "https://music.apple.com/jp/album/%E3%82%AD%E3%82%BB%E3%82%AD/1440780919?i=1440780922",
      previewUrl:
        "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/a0/5f/f0/a05ff0df-cb6f-24ef-9463-0277e67762d8/mzaf_15748417024147230469.plus.aac.p.m4a",
    },
    content:
      "プロポーズされていなかったと愚痴っていた私に、結婚20年目の記念日のカラオケで普段演歌しか歌わない夫が「歌詞を聴いてや」と歌ってくれた思い出の曲。そして出産時に妻を亡くした42歳の父が、妻そっくりの10歳の娘と共に生きる希望をくれた奇跡の歌でもある。",
    author: "夜更かしの犬",
    similarity: 0.86,
  },
  {
    id: "song_reviews_part4_resolved:19:1",
    song: {
      title: "ブルーアンバー (Live at NISSAN STADIUM, 2026)",
      artistName: "back number",
      artworkUrl:
        "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/47/e4/c7/47e4c7c5-e01d-8cca-d5ec-5eaf8fff0ddd/26UM1IM26511.rgb.jpg/{w}x{h}bb.jpg",
      url: "https://music.apple.com/jp/album/%E3%83%96%E3%83%AB%E3%83%BC%E3%82%A2%E3%83%B3%E3%83%90%E3%83%BC-live-at-nissan-stadium-2026/6817232832?i=6817233108",
      previewUrl:
        "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/9d/61/ab/9d61ab68-cb34-730f-4296-40916c6c21eb/mzaf_16272575978324910933.plus.aac.p.m4a",
    },
    content:
      "「私の中で誰にも見付けられずに こんな色になるまで泣いていたんだね 綺麗よ」――多様性の都会でドラァグクイーンとして空虚さを抱えていた主人公が、認知症の母にありのままの自分を愛され、親孝行できなかった後悔と母の死期を悟ってタクシーで涙する物語が胸を締め付けて離れない。",
    author: "haru",
    similarity: 0.83,
  },
  {
    id: "song_reviews_part5_resolved:114:1",
    song: {
      title: "共犯革命",
      artistName: "REIRIE",
      artworkUrl:
        "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/7e/35/a6/7e35a6b6-4a37-a372-0295-0309325f896e/4540774751082.jpg/{w}x{h}bb.jpg",
      url: "https://music.apple.com/jp/album/%E5%85%B1%E7%8A%AF%E9%9D%A9%E5%91%BD/6823024435?i=6823024443",
      previewUrl:
        "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/12/c3/95/12c39594-f36e-f4e3-97be-a547da1a8e32/mzaf_1052293328047559093.plus.aac.p.m4a",
    },
    content:
      "ドラマ『ライフトレード』のエンディングで流れてきてからというもの、この曲の世界観が大好きすぎて頭から離れない！普段はほとんどドラマを観ない私だったのに、この魅力的な歌に惹き込まれたおかげでドラマまで毎週夢中になってハマってしまったよ。",
    author: "ことり",
    similarity: 0.81,
  },
  {
    id: "song_reviews_part6_resolved:233:1",
    song: {
      title: "だから僕は音楽を辞めた",
      artistName: "ヨルシカ",
      artworkUrl:
        "https://is1-ssl.mzstatic.com/image/thumb/Music112/v4/64/ab/ba/64abba45-d080-0e8a-c24b-313e597c63cb/PA00076158_0_91679_jacket.jpg/{w}x{h}bb.jpg",
      url: "https://music.apple.com/jp/album/%E3%81%A0%E3%81%8B%E3%82%89%E5%83%95%E3%81%AF%E9%9F%B3%E6%A5%BD%E3%82%92%E8%BE%9E%E3%82%81%E3%81%9F/1648876058?i=1648877323",
      previewUrl:
        "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/9d/af/c7/9dafc7cc-f128-3eeb-ecf1-856c8a1710ef/mzaf_5355670438520538794.plus.aac.p.m4a",
    },
    content:
      "「間違ってるんだよ わかってないよ、あんたら人間も」と叫ぶ切実な本音！テストの答え合わせで「間違ってないよな？」と不安になる学生の日常から、人生の正解が分からず防衛本能で「あんたのせいだ」と叫ぶ苦しみまで、心の奥の劣等感を容赦なく抉り出す名曲だ。",
    author: "Ren",
    similarity: 0.79,
  },
  {
    id: "song_reviews_part8_resolved:421:1",
    song: {
      title: "I'm Here",
      artistName: "吉田沙保里",
      artworkUrl:
        "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/3e/35/66/3e3566f3-bf63-3194-7e09-53cfeaabfa13/TKCA-75369.jpg/{w}x{h}bb.jpg",
      url: "https://music.apple.com/jp/album/im-here/6819123510?i=6819123511",
      previewUrl:
        "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/7e/1a/ee/7e1aeed7-0333-1849-1db0-146776b7a843/mzaf_6941726145807177303.plus.aac.p.m4a",
    },
    content:
      "人生を左右する試験を数時間後に控え眠れない夜、ふとこの曲に出会った。白いワンピースで草原に立つ姿は意外で、レスリングに打ち込む映像の方が似合う気もしたが、新分野へ挑み楽しむ吉田さんがかっこいい。自分もこの壁を乗り越え変わろうと勇気が湧いた。",
    author: "さく",
    similarity: 0.76,
  },
  {
    id: "song_reviews_part10_resolved:621:1",
    song: {
      title: "幕が上がる",
      artistName: "back number",
      artworkUrl:
        "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/65/3c/f6/653cf60b-47f3-dc1f-dd8a-7fb3fab12d82/25UMGIM63830.rgb.jpg/{w}x{h}bb.jpg",
      url: "https://music.apple.com/jp/album/%E5%B9%95%E3%81%8C%E4%B8%8A%E3%81%8C%E3%82%8B/1827223175?i=1827223176",
      previewUrl:
        "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/7e/93/d6/7e93d67d-aace-26cc-7f1b-19d033b6bb26/mzaf_11879996787299477333.plus.aac.p.m4a",
    },
    content:
      "医療ドラマに憧れて三次救急の看護師になったものの、命の重さと無力さに怯えて仕事が怖くなっていた。「失くすのが怖いものをちゃんと持ってるってことだろう」という歌詞と映画に背中を押され、自分が憧れたかっこいい世界にいるのだと再認識し明日も頑張れる。",
    author: "mizuki",
    similarity: 0.74,
  },
  {
    id: "song_reviews_part11_resolved:721:1",
    song: {
      title: "君は1000%",
      artistName: "1986 OMEGA TRIBE",
      artworkUrl:
        "https://is1-ssl.mzstatic.com/image/thumb/Music112/v4/f3/7c/8d/f37c8d3b-aa93-bbd9-d2df-71f230e0639c/dj.tigkikqb.jpg/{w}x{h}bb.jpg",
      url: "https://music.apple.com/jp/album/%E5%90%9B%E3%81%AF1000/387682990?i=387682995",
      previewUrl:
        "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/a6/47/76/a64776c9-3081-769c-35c5-ae44546f3ac2/mzaf_627543192685134271.plus.aac.p.m4a",
    },
    content:
      "シティポップの美しさとカルロス・トシキさんの音楽性に誇りを感じる一方、聴くたび三十八年前に妻との結婚の承諾を得に鹿児島へ行った夏の記憶が蘇る。六十三歳になった今も妻と仲良く暮らしている幸せを噛みしめ、涙が出るほど懐かしく心が温まった。",
    author: "コウ",
    similarity: 0.71,
  },
];

export const artwork = (template: string, size: number) =>
  template.replace("{w}", String(size)).replace("{h}", String(size));
