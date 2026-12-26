import { defineVariants } from "compound";
import { Image } from "expo-image";
import { SymbolView } from "expo-symbols";
import { PixelRatio, View } from "react-native";
import { StyleSheet, useUnistyles } from "react-native-unistyles";

type ArtworkProps = {
  uri: string | null | undefined;
};

function ArtworkBox({
  uri,
  size,
  corner,
}: {
  uri: string | null | undefined;
  size: number;
  corner: "artSmall" | "art" | "card";
}) {
  const { theme } = useUnistyles();
  const radius = theme.corner[corner];

  if (uri) {
    // Apple Music のアートワークの URL はひな形（{w}x{h}）で届く。大きさを入れないと、CDN は 400 を返す。
    const px = String(Math.round(size * PixelRatio.get()));
    return (
      <Image
        source={{ uri: uri.replaceAll("{w}", px).replaceAll("{h}", px) }}
        style={[styles.image, { width: size, height: size, borderRadius: radius }]}
        contentFit="cover"
        transition={150}
      />
    );
  }

  return (
    <View style={[styles.fallback, { width: size, height: size, borderRadius: radius }]}>
      <SymbolView name="music.note" tintColor={theme.colors.muted} size={Math.round(size * 0.42)} />
    </View>
  );
}

/** タブバーのアクセサリー（高さはおよそ 48）に収まる大きさ。 */
function Accessory({ uri }: ArtworkProps) {
  return <ArtworkBox uri={uri} size={32} corner="artSmall" />;
}

function Thumb({ uri }: ArtworkProps) {
  return <ArtworkBox uri={uri} size={44} corner="art" />;
}

function Card({ uri }: ArtworkProps) {
  return <ArtworkBox uri={uri} size={56} corner="art" />;
}

function Hero({ uri }: ArtworkProps) {
  return <ArtworkBox uri={uri} size={180} corner="card" />;
}

export const SongArtwork = defineVariants({ Accessory, Thumb, Card, Hero });

const styles = StyleSheet.create((theme) => ({
  image: {
    borderCurve: "continuous",
    backgroundColor: theme.colors.surface,
  },
  fallback: {
    borderCurve: "continuous",
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
}));
