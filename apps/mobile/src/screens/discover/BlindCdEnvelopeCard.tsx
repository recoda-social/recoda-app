import type { PostView } from "app-core";
import { postToBlindCDMetadata } from "app-core/blind-cd";
import { Image } from "expo-image";
import { useMemo, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { gap, radius, space } from "tokens";
import envelopeBlankAsset from "../../../assets/blind-cd/envelope_blank_sticker.jpg";
import { useBlindCdSnapshot } from "./blind-cd-snapshot.ts";

function generateBarcodeBars(digits: string): Array<{ width: number; gap: number }> {
  let seed = 0;
  for (let i = 0; i < digits.length; i += 1) {
    seed = (seed * 31 + digits.charCodeAt(i)) >>> 0;
  }
  const nextRand = () => {
    seed = (seed * 1_664_525 + 1_013_904_223) >>> 0;
    return seed / 4_294_967_296;
  };
  const bars: Array<{ width: number; gap: number }> = [];
  for (let i = 0; i < 24; i += 1) {
    bars.push({
      width: 1.2 + Math.floor(nextRand() * 2.4),
      gap: 1.2 + Math.floor(nextRand() * 2.2),
    });
  }
  return bars;
}

const SERIF_FONT = Platform.OS === "ios" ? "Hiragino Mincho ProN" : "serif";
const CATALOG_FONT = Platform.OS === "ios" ? "Georgia" : "serif";
const MONO_FONT = Platform.OS === "ios" ? "Menlo" : "monospace";

/**
 * 一覧の 1 枚。Web の一覧と同じく、共有の 3D アセットで撮ったスナップショットを見せる。
 * スナップショットが出るまでは、同じ位置と大きさの 2D の封筒を見せる。
 */
export function BlindCdEnvelopeCard({ post, onPress }: { post: PostView; onPress: () => void }) {
  const snapshot = useBlindCdSnapshot(post);
  // 一覧はセルを使い回すので、今の投稿のスナップショットが読み込み終わるまで 2D の封筒を残す
  const [loadedSnapshot, setLoadedSnapshot] = useState<string | null>(null);
  const showFallback = snapshot === null || loadedSnapshot !== snapshot;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="タップしてこのブラインド CD を中央に表示"
      onPress={onPress}
      style={({ pressed }) => [styles.cardWrap, pressed ? styles.pressed : null]}
    >
      <View style={styles.square}>
        {showFallback ? <FallbackEnvelope post={post} /> : null}
        {snapshot ? (
          <Image
            source={{ uri: snapshot }}
            style={styles.snapshot}
            contentFit="contain"
            transition={showFallback ? 160 : 0}
            onLoad={() => setLoadedSnapshot(snapshot)}
          />
        ) : null}
      </View>
    </Pressable>
  );
}

/** 3D のスナップショットが出るまでの 2D の封筒。スナップショットの封筒と同じ位置と大きさに置く。 */
function FallbackEnvelope({ post }: { post: PostView }) {
  const metadata = useMemo(() => postToBlindCDMetadata(post), [post]);
  const bars = useMemo(() => generateBarcodeBars(metadata.barcodeDigits), [metadata.barcodeDigits]);

  return (
    <View style={styles.envelopeBox}>
      <View style={styles.envelopeClip}>
        <Image source={envelopeBlankAsset} style={styles.envelopeImage} contentFit="cover" />
      </View>

      {/* 上部中央の SEALED 封緘タブ（封筒の上端から少しはみ出す） */}
      <View style={styles.sealTab}>
        <View style={styles.sealInnerBorder}>
          <Text style={styles.sealTitle}>SEALED</Text>
          <Text style={styles.sealSub}>▲ PEEL TO OPEN</Text>
        </View>
      </View>

      {/* クラフト封筒の中央に貼られた白い感想ステッカー */}
      <View style={styles.sticker}>
        <Text style={styles.catalogNo}>{metadata.catalogNo}</Text>

        <View style={styles.reviewBody}>
          <Text numberOfLines={9} style={styles.reviewText}>
            {metadata.review}
          </Text>
        </View>

        <View style={styles.stickerFooter}>
          <View style={styles.barcodeWrap}>
            <View style={styles.barcodeBars}>
              <View style={styles.guardBar} />
              <View style={styles.guardBar} />
              {bars.map((bar, idx) => (
                <View
                  key={`${metadata.barcodeDigits}-${idx}`}
                  style={[styles.bar, { width: bar.width, marginRight: bar.gap }]}
                />
              ))}
              <View style={styles.guardBar} />
              <View style={styles.guardBar} />
            </View>
            <Text style={styles.barcodeDigits}>{metadata.barcodeDigits}</Text>
          </View>

          <View style={styles.durationBadge}>
            <Text style={styles.durationText}>{metadata.duration} (TRACK)</Text>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cardWrap: {
    width: "100%",
    paddingHorizontal: space.px16,
  },
  pressed: {
    opacity: 0.92,
    transform: [{ scale: 0.985 }],
  },
  // スナップショットは正方形で、封筒（3.6 × 3.48）を幅の約 95.5%、高さの約 92.3% に、中心から 1.6% 下に写す
  square: {
    width: "100%",
    aspectRatio: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  snapshot: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  envelopeBox: {
    width: "95.5%",
    aspectRatio: 3.6 / 3.48,
    marginTop: "3.2%",
    // 影の形を角丸の四角形として計算させるため、子の envelopeClip と同じ背景色と角丸を付ける
    backgroundColor: "#5c3638",
    borderRadius: radius.r8,
    borderCurve: "continuous",
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.42,
    shadowRadius: 20,
    elevation: 10,
  },
  envelopeClip: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: radius.r8,
    borderCurve: "continuous",
    overflow: "hidden",
    backgroundColor: "#5c3638",
  },
  envelopeImage: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  sealTab: {
    position: "absolute",
    top: -6,
    alignSelf: "center",
    width: "16%",
    height: "16.5%",
    backgroundColor: "#efede6",
    borderRadius: 2,
    borderCurve: "continuous",
    padding: 3,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.28,
    shadowRadius: 4,
  },
  sealInnerBorder: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#c9c2b6",
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
  },
  sealTitle: {
    color: "#3d2f2b",
    fontSize: 8,
    fontWeight: "700",
    letterSpacing: 1,
  },
  sealSub: {
    color: "#7a5248",
    fontSize: 5.5,
    fontWeight: "600",
    letterSpacing: 0.4,
  },
  sticker: {
    position: "absolute",
    left: "12.5%",
    top: "14%",
    width: "75%",
    height: "74%",
    backgroundColor: "#f5f4ee",
    padding: space.px16,
    justifyContent: "space-between",
    shadowColor: "#140808",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.34,
    shadowRadius: 14,
  },
  catalogNo: {
    color: "#090707",
    fontFamily: CATALOG_FONT,
    fontSize: 17,
    fontWeight: "700",
  },
  reviewBody: {
    flex: 1,
    justifyContent: "center",
    paddingVertical: space.px8,
  },
  reviewText: {
    color: "#070505",
    fontFamily: SERIF_FONT,
    fontSize: 15,
    lineHeight: 23,
    fontWeight: "600",
  },
  stickerFooter: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: gap.inline.compact,
  },
  barcodeWrap: {
    alignItems: "center",
    gap: 2,
  },
  barcodeBars: {
    flexDirection: "row",
    alignItems: "flex-start",
    height: 16,
  },
  guardBar: {
    width: 1.4,
    height: 18,
    backgroundColor: "#090707",
    marginRight: 1.5,
  },
  bar: {
    height: 15,
    backgroundColor: "#090707",
  },
  barcodeDigits: {
    color: "#090707",
    fontFamily: MONO_FONT,
    fontSize: 6.5,
    letterSpacing: 0.4,
  },
  durationBadge: {
    backgroundColor: "#090707",
    paddingHorizontal: space.px8,
    paddingVertical: space.px4,
  },
  durationText: {
    color: "#f5f4ee",
    fontFamily: MONO_FONT,
    fontSize: 9.5,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
});
