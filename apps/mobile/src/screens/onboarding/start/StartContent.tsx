import {
  AppleAuthenticationButton,
  AppleAuthenticationButtonStyle,
  AppleAuthenticationButtonType,
} from "expo-apple-authentication";
import { Image } from "expo-image";
import { ActivityIndicator, Pressable, Text, View, useWindowDimensions } from "react-native";
import { Canvas, Path, RadialGradient, Rect, vec } from "react-native-skia";
import { StyleSheet } from "react-native-unistyles";
import { useAuth } from "@/providers/AuthProvider.tsx";
import recodaIcon from "../../../../assets/images/recoda-icon.png";

const INK = "#15171b";
const MUTED = "#6b6f76";
const BUTTON_HEIGHT = 56;
const GLOW_HEIGHT = 320;

/** 画面下部に敷く暖色のやわらかな光。ボタンの背後にだけ色が乗るように、上に向かって透明に抜く。 */
export function StartGlow() {
  const { width } = useWindowDimensions();

  return (
    <View style={styles.glowWrap} pointerEvents="none">
      <Canvas style={styles.glowCanvas}>
        <Rect x={0} y={0} width={width} height={GLOW_HEIGHT}>
          <RadialGradient
            c={vec(width * 0.22, GLOW_HEIGHT * 0.96)}
            r={width * 0.72}
            colors={["rgba(242, 179, 134, 0.52)", "rgba(242, 179, 134, 0)"]}
          />
        </Rect>
        <Rect x={0} y={0} width={width} height={GLOW_HEIGHT}>
          <RadialGradient
            c={vec(width * 0.8, GLOW_HEIGHT * 0.94)}
            r={width * 0.72}
            colors={["rgba(236, 152, 176, 0.56)", "rgba(236, 152, 176, 0)"]}
          />
        </Rect>
      </Canvas>
    </View>
  );
}

/** Google の 4 色「G」マーク（20×20 pt）。SVG ライブラリを増やさず Skia で描く。 */
function GoogleMark() {
  const s = 20 / 24;
  return (
    <Canvas style={styles.googleMark}>
      <Path
        path="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
        color="#4285F4"
        transform={[{ scale: s }]}
      />
      <Path
        path="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        color="#34A853"
        transform={[{ scale: s }]}
      />
      <Path
        path="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
        color="#FBBC05"
        transform={[{ scale: s }]}
      />
      <Path
        path="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
        color="#EA4335"
        transform={[{ scale: s }]}
      />
    </Canvas>
  );
}

/** 3 ページ目の本文とログイン操作。 */
export function StartContent() {
  const { state: authState, actions: authActions } = useAuth();

  return (
    <View style={styles.container}>
      <View style={styles.hero}>
        <View style={styles.brandRow}>
          <Image source={recodaIcon} style={styles.brandIcon} contentFit="cover" />
          <Text style={styles.brandName}>Recoda</Text>
        </View>

        <Text style={styles.headline} accessibilityRole="header">
          <Text style={styles.headlineSoft}>ログインして、</Text>
          {"\n"}
          Recodaを始める。
        </Text>

        <View style={styles.bodyGroup}>
          <Text style={styles.body}>
            登録後はすぐに、曲の感想を書いたり、他の人の感想から曲を探したりできます。
          </Text>
          <Text style={styles.body}>
            公開せずに、自分だけの音楽の記録として残すこともできます。
          </Text>
        </View>
      </View>

      <View style={styles.bottom}>
        {authState.error ? (
          <Text selectable style={styles.error}>
            {authState.error}
          </Text>
        ) : null}

        <View style={styles.buttons}>
          {authState.appleSignInAvailable ? (
            <AppleAuthenticationButton
              buttonType={AppleAuthenticationButtonType.SIGN_IN}
              buttonStyle={AppleAuthenticationButtonStyle.BLACK}
              cornerRadius={BUTTON_HEIGHT / 2}
              style={styles.appleButton}
              onPress={authActions.signInWithApple}
            />
          ) : null}

          <Pressable
            accessibilityRole="button"
            disabled={authState.isSigningIn}
            onPress={authActions.signInWithGoogle}
            style={({ pressed }) => [styles.googleButton, pressed ? styles.pressed : null]}
          >
            {authState.isSigningIn ? (
              <ActivityIndicator color={INK} />
            ) : (
              <>
                <GoogleMark />
                <Text style={styles.googleLabel}>Google でログイン</Text>
              </>
            )}
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  glowWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: GLOW_HEIGHT,
  },
  glowCanvas: {
    flex: 1,
  },
  container: {
    flex: 1,
    justifyContent: "space-between",
    paddingTop: theme.space.px48,
  },
  hero: {
    gap: theme.space.px20,
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.space.px8,
  },
  brandIcon: {
    width: 30,
    height: 30,
    borderRadius: 8,
    borderCurve: "continuous",
  },
  brandName: {
    color: INK,
    ...theme.typography.text.headline,
    fontWeight: "700",
  },
  headline: {
    color: INK,
    ...theme.typography.text.largeTitle,
    fontWeight: "800",
    letterSpacing: -0.6,
  },
  headlineSoft: {
    color: MUTED,
  },
  bodyGroup: {
    gap: theme.space.px12,
  },
  body: {
    color: MUTED,
    ...theme.typography.text.body,
  },
  bottom: {
    gap: theme.space.px16,
  },
  error: {
    color: theme.colors.danger,
    ...theme.typography.text.subheadline,
    textAlign: "center",
  },
  buttons: {
    gap: theme.space.px12,
  },
  appleButton: {
    width: "100%",
    height: BUTTON_HEIGHT,
  },
  googleButton: {
    height: BUTTON_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: theme.space.px8,
    borderRadius: theme.corner.full,
    borderCurve: "continuous",
    backgroundColor: "#ffffff",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(21, 23, 27, 0.08)",
  },
  googleMark: {
    width: 20,
    height: 20,
  },
  googleLabel: {
    color: INK,
    ...theme.typography.text.headline,
    fontWeight: "700",
  },
  pressed: {
    transform: [{ scale: 0.98 }],
    opacity: 0.9,
  },
}));
