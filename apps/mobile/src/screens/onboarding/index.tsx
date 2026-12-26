import { defineCompound } from "compound";
import { Stack } from "expo-router/stack";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { haptics } from "@/lib/haptics.ts";
import { BlindCdScene } from "./blind-cd/BlindCdScene.tsx";
import { DeskScene } from "./desk/DeskScene.tsx";
import { OnboardingContext, useOnboardingContext } from "./OnboardingContext.ts";
import { StartContent, StartGlow } from "./start/StartContent.tsx";

/** オンボーディングは 3 ページ。1: 机の場面、2: ブラインド CD の開封、3: ログインして開始。 */
const PAGE_COUNT = 3;
const SEGMENT_WIDTH = 44;

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const EASE_SHEET = Easing.bezier(0.32, 0.72, 0, 1);
const REDUCED_FADE_MS = 200;
/** 1 ページ目の机を見せてから、2 ページ目の WebGPU を裏で先行初期化するまでの間（机が現れるフェード 420 ms を邪魔しない）。 */
const BLIND_CD_PRELOAD_DELAY_MS = 600;

function OnboardingProvider({ children }: { children: ReactNode }) {
  const [page, setPage] = useState(0);
  const [deskSettled, setDeskSettled] = useState(false);
  const lastPage = PAGE_COUNT - 1;

  return (
    <OnboardingContext
      value={{
        state: { page, deskSettled },
        actions: {
          next: () => {
            haptics.selection();
            setPage(Math.min(page + 1, lastPage));
          },
          back: () => {
            if (page === 0) {
              return;
            }
            haptics.selection();
            setPage(page - 1);
          },
          // ログインするまで閉じられないので、スキップはログインのページへ進む。
          skip: () => setPage(lastPage),
          settleDesk: () => setDeskSettled(true),
        },
        meta: { pageCount: PAGE_COUNT },
      }}
    >
      {children}
    </OnboardingContext>
  );
}

/** 進み具合のバーの 1 セグメント。現在ページに合わせて左から滑らかに塗る。 */
function ProgressSegment({ filled }: { filled: boolean }) {
  const reducedMotion = useReducedMotion();
  const fillWidth = useSharedValue(filled ? SEGMENT_WIDTH : 0);

  useEffect(() => {
    fillWidth.set(
      withTiming(filled ? SEGMENT_WIDTH : 0, {
        duration: reducedMotion ? REDUCED_FADE_MS : 520,
        easing: EASE_OUT,
      }),
    );
  }, [fillWidth, filled, reducedMotion]);

  const fillStyle = useAnimatedStyle(() => ({
    width: fillWidth.get(),
  }));

  return (
    <View style={styles.progressSegment}>
      <Animated.View style={[styles.progressFill, fillStyle]} />
    </View>
  );
}

/** ネイティブヘッダーの中央に置く、ページ数ぶんの進み具合のバー。ヘッダーは Provider の外で描画されるため props で受け取る。 */
function ProgressBar({ page, pageCount }: { page: number; pageCount: number }) {
  return (
    <View
      style={styles.progress}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`${pageCount} ページ中 ${page + 1} ページ目`}
    >
      {Array.from({ length: pageCount }, (_, index) => (
        <ProgressSegment key={index} filled={index <= page} />
      ))}
    </View>
  );
}

/** ネイティブヘッダー。左に戻る（2 ページ目から）、中央に進み具合、右にスキップ（最終ページ以外）を置く。 */
function HeaderChrome() {
  const { state, actions, meta } = useOnboardingContext();
  return (
    <>
      <Stack.Screen
        options={{
          headerTransparent: true,
          headerShadowVisible: false,
          headerBackVisible: false,
          scrollEdgeEffects: { top: "soft" },
          headerTitle: () => <ProgressBar page={state.page} pageCount={meta.pageCount} />,
        }}
      />
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.Button
          icon="chevron.left"
          hidden={state.page === 0}
          accessibilityLabel="前のページへ戻る"
          onPress={actions.back}
        />
      </Stack.Toolbar>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button hidden={state.page >= meta.pageCount - 1} onPress={actions.skip}>
          スキップ
        </Stack.Toolbar.Button>
      </Stack.Toolbar>
    </>
  );
}

/** 1 ページ目の文字。見出しと、説明。2 ページ目へ移るときに静かに退く。 */
function IntroCopy() {
  const { state } = useOnboardingContext();
  const reducedMotion = useReducedMotion();
  const active = state.page === 0;
  const opacity = useSharedValue(active ? 1 : 0);
  const scale = useSharedValue(active ? 1 : 0.94);

  useEffect(() => {
    if (reducedMotion) {
      scale.set(1);
      opacity.set(withTiming(active ? 1 : 0, { duration: REDUCED_FADE_MS, easing: EASE_OUT }));
      return;
    }
    if (active) {
      opacity.set(withDelay(420, withTiming(1, { duration: 360, easing: EASE_OUT })));
      scale.set(withDelay(420, withTiming(1, { duration: 380, easing: EASE_OUT })));
    } else {
      opacity.set(withTiming(0, { duration: 340, easing: EASE_OUT }));
      scale.set(withTiming(0.94, { duration: 380, easing: EASE_OUT }));
    }
  }, [active, opacity, reducedMotion, scale]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [{ scale: scale.get() }],
  }));

  return (
    <Animated.View style={[styles.copy, animatedStyle]} pointerEvents="none">
      <Text style={styles.headline} accessibilityRole="header">
        <Text style={styles.headlineSoft}>好きな1曲に、</Text>
        {"\n"}
        <Text style={styles.accent}>あなたの言葉</Text>を添える。
      </Text>
      <Text style={styles.body}>
        曲の紹介も、出会った記憶も、{"\n"}
        短い言葉で残せます。
      </Text>
    </Animated.View>
  );
}

/** 2 ページ目の文字。見出しと、説明。 */
function UnsealCopy() {
  return (
    <View style={styles.unsealCopy}>
      <Text style={styles.unsealHeadline} accessibilityRole="header">
        <Text style={styles.headlineSoft}>まだ知らない1曲に、</Text>
        {"\n"}
        <Text style={styles.accent}>誰かの言葉</Text>
        で出会う。
      </Text>
      <Text style={styles.unsealBody}>感想を読んで、聴きたいと思った曲を開封してみましょう。</Text>
    </View>
  );
}

function NextButton() {
  const { actions } = useOnboardingContext();
  const reducedMotion = useReducedMotion();
  const pressScale = useSharedValue(1);
  const pressOpacity = useSharedValue(1);

  const pressStyle = useAnimatedStyle(() => ({
    opacity: pressOpacity.get(),
    transform: [{ scale: pressScale.get() }],
  }));

  const onPressIn = () => {
    pressOpacity.set(withTiming(0.9, { duration: 120, easing: EASE_OUT }));
    if (!reducedMotion) {
      pressScale.set(withTiming(0.97, { duration: 140, easing: EASE_OUT }));
    }
  };

  const onPressOut = () => {
    pressOpacity.set(withTiming(1, { duration: 150, easing: EASE_OUT }));
    if (!reducedMotion) {
      pressScale.set(withTiming(1, { duration: 160, easing: EASE_OUT }));
    }
  };

  return (
    <Pressable
      accessibilityRole="button"
      onPress={actions.next}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
    >
      <Animated.View style={[styles.next, pressStyle]}>
        <Text style={styles.nextLabel}>次へ</Text>
      </Animated.View>
    </Pressable>
  );
}

const Onboarding = defineCompound({
  Provider: OnboardingProvider,
  Desk: DeskScene,
  BlindCd: BlindCdScene,
  StartGlow,
  StartContent,
  HeaderChrome,
  IntroCopy,
  UnsealCopy,
  NextButton,
});

/**
 * 2 ページ目のレイヤー。1 ページ目の物が上下左右へ退避したあと、
 * 上からブラインド CD、下から言葉が入ってくる。
 */
function UnsealLayerInner({ screenHeight = 852 }: { screenHeight?: number }) {
  const { state } = useOnboardingContext();
  const reducedMotion = useReducedMotion();
  const active = state.page >= 1;
  const cdHiddenY = -Math.round(screenHeight * 0.45);

  const cdY = useSharedValue(reducedMotion ? 0 : cdHiddenY);
  const cdOpacity = useSharedValue(0);
  const copyY = useSharedValue(reducedMotion ? 0 : 48);
  const copyOpacity = useSharedValue(0);

  useEffect(() => {
    if (reducedMotion) {
      cdY.set(0);
      copyY.set(0);
      cdOpacity.set(withTiming(active ? 1 : 0, { duration: REDUCED_FADE_MS, easing: EASE_OUT }));
      copyOpacity.set(withTiming(active ? 1 : 0, { duration: REDUCED_FADE_MS, easing: EASE_OUT }));
      return;
    }
    if (active) {
      // 1 ページ目の退避（800ms）が画面端へ抜ける 440ms からブラインド、+60ms の stagger で言葉を入れる
      cdY.set(withDelay(440, withTiming(0, { duration: 520, easing: EASE_OUT })));
      cdOpacity.set(withDelay(440, withTiming(1, { duration: 360, easing: EASE_OUT })));
      copyY.set(withDelay(500, withTiming(0, { duration: 480, easing: EASE_OUT })));
      copyOpacity.set(withDelay(500, withTiming(1, { duration: 340, easing: EASE_OUT })));
    } else {
      cdY.set(withTiming(cdHiddenY, { duration: 320, easing: EASE_OUT }));
      cdOpacity.set(withTiming(0, { duration: 240, easing: EASE_OUT }));
      copyY.set(withTiming(40, { duration: 280, easing: EASE_OUT }));
      copyOpacity.set(withTiming(0, { duration: 220, easing: EASE_OUT }));
    }
  }, [active, cdHiddenY, cdOpacity, cdY, copyOpacity, copyY, reducedMotion]);

  const cdStyle = useAnimatedStyle(() => ({
    opacity: cdOpacity.get(),
    transform: [{ translateY: cdY.get() }],
  }));

  const copyStyle = useAnimatedStyle(() => ({
    opacity: copyOpacity.get(),
    transform: [{ translateY: copyY.get() }],
  }));

  return (
    <View
      style={[styles.overlay, styles.unsealLayer]}
      pointerEvents={state.page === 1 ? "box-none" : "none"}
    >
      <Animated.View style={[styles.unsealCdSlot, cdStyle]}>
        <Onboarding.BlindCd />
      </Animated.View>
      <Animated.View style={copyStyle} pointerEvents="none">
        <Onboarding.UnsealCopy />
      </Animated.View>
    </View>
  );
}

const UnsealLayer = withUnistyles(UnsealLayerInner, (_theme, rt) => ({
  screenHeight: rt.screen.height,
}));

/**
 * 1・2 ページ目を同じ舞台に重ね、共通の「次へ」ボタンを固定したまま遷移させる。
 * 1 ページ目の物が揃った直後に 2 ページ目の WebGPU を裏で先行初期化し（同時に進めると、1 ページ目の物が出るのが遅れる）、
 * 1→2 の初回遷移でもブラインド CD が途切れず上から入るようにする。
 */
function Stage12() {
  const { state } = useOnboardingContext();
  const [unsealMounted, setUnsealMounted] = useState(state.page >= 1);

  if (state.page >= 1 && !unsealMounted) {
    setUnsealMounted(true);
  }

  useEffect(() => {
    if (unsealMounted || !state.deskSettled) {
      return;
    }
    const timer = setTimeout(() => setUnsealMounted(true), BLIND_CD_PRELOAD_DELAY_MS);
    return () => clearTimeout(timer);
  }, [state.deskSettled, unsealMounted]);

  return (
    <View style={[styles.pane, styles.paper]}>
      <View style={styles.overlay} pointerEvents={state.page === 0 ? "auto" : "none"}>
        <Onboarding.Desk />
      </View>

      {unsealMounted ? <UnsealLayer /> : null}

      <View style={[styles.overlay, styles.page]} pointerEvents="box-none">
        <Onboarding.IntroCopy />
        <Onboarding.NextButton />
      </View>
    </View>
  );
}

/** 3 ページ目。Apple / Google アカウントでログインして Recoda を始める画面。 */
function StartPage() {
  return (
    <View style={[styles.pane, styles.paper]}>
      <Onboarding.StartGlow />
      <View style={[styles.screen, styles.page]}>
        <Onboarding.StartContent />
      </View>
    </View>
  );
}

/** 1・2 ページ目（左ペイン）と 3 ページ目（右ペイン）を横に並べ、2↔3 は単純に横スクロールする。 */
function HorizontalTrackInner({ screenWidth = 390 }: { screenWidth?: number }) {
  const { state } = useOnboardingContext();
  const reducedMotion = useReducedMotion();
  const translateX = useSharedValue(state.page === 2 ? -screenWidth : 0);

  useEffect(() => {
    const target = state.page === 2 ? -screenWidth : 0;
    translateX.set(
      reducedMotion ? target : withTiming(target, { duration: 420, easing: EASE_SHEET }),
    );
  }, [reducedMotion, screenWidth, state.page, translateX]);

  const trackStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.get() }],
  }));

  return (
    <View style={styles.trackViewport}>
      <Animated.View style={[styles.track, trackStyle]}>
        <Stage12 />
        <StartPage />
      </Animated.View>
    </View>
  );
}

const HorizontalTrack = withUnistyles(HorizontalTrackInner, (_theme, rt) => ({
  screenWidth: rt.screen.width,
}));

const OnboardingScrollView = withUnistyles(ScrollView);

/**
 * オンボーディング。
 * iOS 26 のネイティブ .soft scrollEdgeEffect は画面直下の UIScrollView に連動するため、
 * スクロール無効の ScrollView を最初の子として常時マウントし、1pt だけ上端下に潜らせて常時 .soft を効かせる。
 */
export function OnboardingScreen() {
  return (
    <Onboarding.Provider>
      <OnboardingScrollView
        style={styles.screen}
        contentContainerStyle={styles.scrollContent}
        contentOffset={{ x: 0, y: 1 }}
        contentInsetAdjustmentBehavior="never"
        scrollEnabled={false}
        bounces={false}
        showsVerticalScrollIndicator={false}
      >
        <HorizontalTrack />
      </OnboardingScrollView>
      <Onboarding.HeaderChrome />
      <StatusBar style="dark" />
    </Onboarding.Provider>
  );
}

const INK = "#15171b";
/** 2・3 ページ目の地の色。3D の背景は透明なので、この色がそのまま見える。 */
const PAPER = "#f3f2ee";
/** 見出しで強める語の色。 */
const ACCENT = "#e2553a";
/** 共通「次へ」ボタンの高さ（pt）。2 ページ目の言葉の下余白に使う。 */
const NEXT_BUTTON_HEIGHT = 56;

const styles = StyleSheet.create((theme, rt) => ({
  screen: {
    flex: 1,
  },
  scrollContent: {
    height: rt.screen.height + 1,
    paddingTop: 1,
  },
  trackViewport: {
    flex: 1,
    overflow: "hidden",
  },
  track: {
    flex: 1,
    flexDirection: "row",
    width: rt.screen.width * 2,
  },
  pane: {
    width: rt.screen.width,
    height: "100%",
  },
  paper: {
    backgroundColor: PAPER,
  },
  page: {
    // 透過ネイティブヘッダー（約 44pt）の下から本文を始める
    paddingTop: rt.insets.top + 44 + theme.space.px8,
    paddingBottom: rt.insets.bottom + theme.space.px12,
    paddingHorizontal: theme.space.px24,
  },
  unsealLayer: {
    // 下の共通「次へ」ボタンの領域を空けて、CD と言葉をその上に収める
    paddingBottom: rt.insets.bottom + theme.space.px12 + NEXT_BUTTON_HEIGHT,
    paddingHorizontal: theme.space.px24,
  },
  unsealCdSlot: {
    flex: 1,
  },
  overlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  progress: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  progressSegment: {
    width: SEGMENT_WIDTH,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: "rgba(21, 23, 27, 0.14)",
    overflow: "hidden",
  },
  progressFill: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: 1.5,
    backgroundColor: INK,
  },
  // 文字は画面の中ほど（上下の物のあいだ）に置く
  copy: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: theme.space.px16,
    paddingBottom: theme.space.px48,
  },
  headline: {
    color: INK,
    ...theme.typography.text.title1,
    fontWeight: "800",
    textAlign: "center",
  },
  headlineSoft: {
    color: "black",
  },
  body: {
    color: "black",
    ...theme.typography.text.body,
    textAlign: "center",
  },
  // 2 ページ目の文字は左に揃え、3D と次へのあいだに置く
  unsealCopy: {
    gap: theme.space.px12,
    paddingTop: theme.space.px16,
    paddingBottom: theme.space.px24,
  },
  unsealHeadline: {
    color: INK,
    ...theme.typography.text.title1,
    fontWeight: "800",
  },
  accent: {
    color: ACCENT,
  },
  unsealBody: {
    color: "#6b6f76",
    ...theme.typography.text.body,
  },
  next: {
    height: NEXT_BUTTON_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.corner.full,
    borderCurve: "continuous",
    backgroundColor: INK,
  },
  nextLabel: {
    color: "#ffffff",
    ...theme.typography.text.headline,
    fontWeight: "700",
  },
}));
