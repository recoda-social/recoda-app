import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Dimensions, Pressable, Text, View } from "react-native";
import type { LayoutChangeEvent } from "react-native";
import {
  GestureDetector,
  usePanGesture,
  useSimultaneousGestures,
  useTapGesture,
} from "react-native-gesture-handler";
import Animated, {
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { StyleSheet } from "react-native-unistyles";
import { Canvas } from "react-native-webgpu";
import type { CanvasRef } from "react-native-webgpu";
import { scheduleOnRuntimeWithId } from "react-native-worklets";
import { GlassSurface } from "@/components/liquid-glass/GlassSurface.tsx";
import { haptics } from "@/lib/haptics.ts";
import { useOnboardingContext } from "../OnboardingContext.ts";
import { nextDeskId, openDesk } from "./desk-preparation.ts";
import type { DeskSize, DeskStatus } from "./desk-renderer.ts";
import { DESK_ON_THREAD, attachDesk, deskThreadId } from "./desk-thread.ts";
import type { DeskInputKind } from "./desk-thread.ts";
import { DESK_LIGHT } from "./studio.ts";

/** 持ち上げたときと、タップで物が動いたときの振動（机のスレッドから、JS スレッドで呼ぶ）。 */
function deskFeedback(): void {
  haptics.impactLight();
}

/** 机のスレッドで、場面へ指の操作を渡す。 */
function deliverDeskInput(id: number, kind: DeskInputKind, x: number, y: number): void {
  "worklet";
  globalThis.__deskInput?.(id, kind, x, y);
}

/**
 * 机の場面へ、指の操作と知らせを送る。UI スレッドのジェスチャーからも、JS スレッドからも呼ぶ。
 * 机のスレッドがあれば、そこへ送る（JS スレッドを通らない）。無ければ、JS スレッドの場面へそのまま渡す。
 * UI スレッドに three.js を読み込ませないよう、机のモジュールは参照しない（desk-thread.ts の __deskInput だけを使う）。
 */
function sendDeskInput(
  threadId: number | null,
  id: number,
  kind: DeskInputKind,
  x: number,
  y: number,
): void {
  "worklet";
  if (threadId === null) {
    deliverDeskInput(id, kind, x, y);
    return;
  }
  scheduleOnRuntimeWithId(threadId, deliverDeskInput, id, kind, x, y);
}

/**
 * 机の物を指で動かし、タップで動きを起こす。パン（触れた瞬間から受け取り、8 pt 動いたら持ち上げる）と
 * タップ（8 pt 以内で離す）を同時に見分ける。
 * 机のスレッドがあれば、ジェスチャーは UI スレッドで受け、そのまま机のスレッドへ送る。
 * 無ければ（場面が JS スレッドにあるとき）、runOnJS で JS スレッドから渡す。
 */
function useDeskGesture(threadId: number | null, sceneId: number) {
  const pan = usePanGesture({
    runOnJS: !DESK_ON_THREAD,
    minDistance: 0,
    shouldCancelWhenOutside: false,
    onBegin: (event) => {
      "worklet";
      sendDeskInput(threadId, sceneId, "grab", event.x, event.y);
    },
    onUpdate: (event) => {
      "worklet";
      sendDeskInput(threadId, sceneId, "drag", event.x, event.y);
    },
    // 指を動かさずに離すと、パンは失敗として終わる（canceled が true）。どちらでも、持っていた物を落とすだけにする
    onFinalize: () => {
      "worklet";
      sendDeskInput(threadId, sceneId, "release", 0, 0);
    },
  });
  // タップはパンと並べて見分ける。指が場面の「持ち上げる」閾値（8 pt）より動くと、タップは失敗する
  const tap = useTapGesture({
    runOnJS: !DESK_ON_THREAD,
    maxDistance: 8,
    onDeactivate: (event) => {
      "worklet";
      if (!event.canceled) {
        sendDeskInput(threadId, sceneId, "tap", event.x, event.y);
      }
    },
  });
  return useSimultaneousGestures(pan, tap);
}

/**
 * オンボーディングの背景になる机の 3D（three.js の WebGPURenderer と、テクスチャを描く Skia）。
 * 光とカメラは固定で、置いてある物だけを指で動かせる。
 * 3D は机のスレッド（desk-thread.ts）で動かす。準備は desk-preparation.ts が始め、ここでは画面の Canvas をつなぐ。
 * 3D が出せない端末では、机の色だけを見せる（文字とボタンはその上にあるので、案内は続けられる）。
 * 6 つの物を置き終えたら、context の settleDesk で画面のほかの部分に知らせる。
 */
export function DeskScene() {
  const { state, actions } = useOnboardingContext();
  const retreated = state.page > 0;
  const canvasRef = useRef<CanvasRef>(null);
  const reducedMotion = useReducedMotion();
  // 机の大きさ。準備は画面の大きさで始めているので、違ったときだけ resize が効く
  const [size, setSize] = useState<DeskSize>(() => {
    const { width, height } = Dimensions.get("window");
    return { width, height };
  });
  const [status, setStatus] = useState<DeskStatus>("loading");
  const [threadId] = useState(deskThreadId);
  const [sceneId] = useState(nextDeskId);
  const [changed, setChanged] = useState(false);
  const gesture = useDeskGesture(threadId, sceneId);
  // 6 つの物が揃った絵を、フェードで見せる。フェードは UI スレッドで動くので、机のスレッドが忙しくても止まらない
  const opacity = useSharedValue(0);
  const fadeStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));
  useEffect(() => {
    opacity.set(status === "ready" ? withTiming(1, { duration: reducedMotion ? 0 : 420 }) : 0);
  }, [opacity, reducedMotion, status]);

  // 場面をつなぐときの値を読む。大きさが変わっても作り直さず、resize で合わせる。
  // 動きを減らす設定は、作るときのものを使う。
  const attachScene = useEffectEvent(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("webgpu");
    if (!canvas || !context) {
      return false;
    }
    openDesk(sceneId);
    attachDesk(
      sceneId,
      {
        context,
        reducedMotion,
        onStatus: setStatus,
        onSettled: actions.settleDesk,
        onChanged: setChanged,
      },
      deskFeedback,
    );
    return true;
  });

  useEffect(() => {
    if (!attachScene()) {
      return;
    }
    return () => {
      sendDeskInput(threadId, sceneId, "dispose", 0, 0);
    };
  }, [sceneId, threadId]);

  useEffect(() => {
    sendDeskInput(threadId, sceneId, "resize", size.width, size.height);
  }, [sceneId, size, threadId]);

  // 2 ページ目へ移るときは机の上の物を上下左右へ退避させ、1 ページ目へ戻ったら復帰させる（遅延も机スレッド側で管理して割り込みを保つ）
  const retreatedBefore = useRef(false);
  useEffect(() => {
    if (retreated === retreatedBefore.current) {
      return;
    }
    retreatedBefore.current = retreated;
    if (retreated) {
      sendDeskInput(threadId, sceneId, "retreat", 0, 0);
      return;
    }
    sendDeskInput(threadId, sceneId, "restore", 200, 0);
  }, [retreated, sceneId, threadId]);

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width !== size.width || height !== size.height) {
      setSize({ width, height });
    }
  };

  return (
    <>
      <GestureDetector gesture={gesture}>
        <View
          style={styles.desk}
          onLayout={onLayout}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Animated.View style={[styles.fill, fadeStyle]}>
            <Canvas ref={canvasRef} style={styles.fill} />
          </Animated.View>
        </View>
      </GestureDetector>
      {changed && !retreated ? (
        // 指で動かすパンの外に置き、ボタンの押下がパンに奪われないようにする
        <Animated.View
          style={styles.resetRow}
          pointerEvents="box-none"
          entering={reducedMotion ? undefined : FadeIn.duration(180)}
          exiting={reducedMotion ? undefined : FadeOut.duration(160)}
        >
          <GlassSurface.ClearInteractive style={styles.reset}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="机の上を元に戻す"
              hitSlop={8}
              onPress={() => {
                haptics.selection();
                sendDeskInput(threadId, sceneId, "reset", 0, 0);
              }}
              style={styles.resetPress}
            >
              <Text style={styles.resetLabel}>元に戻す</Text>
            </Pressable>
          </GlassSurface.ClearInteractive>
        </Animated.View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create((theme, rt) => ({
  desk: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: DESK_LIGHT.background,
  },
  fill: {
    flex: 1,
  },
  // 「次へ」（高さ 56、画面の下から余白 12）のすぐ上に置く
  resetRow: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: rt.insets.bottom + theme.space.px12 + 56 + theme.space.px16,
    alignItems: "center",
  },
  reset: {
    borderRadius: theme.corner.full,
  },
  resetPress: {
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  resetLabel: {
    color: "#2a2c31",
    ...theme.typography.text.subheadline,
    fontWeight: "600",
  },
}));
