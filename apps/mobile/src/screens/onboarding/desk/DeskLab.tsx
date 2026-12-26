import { defineCompound } from "compound";
import { useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ActivityIndicator, PixelRatio, Pressable, ScrollView, Text, View } from "react-native";
import type { LayoutChangeEvent } from "react-native";
import {
  GestureDetector,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
} from "react-native-gesture-handler";
import { StyleSheet } from "react-native-unistyles";
import { Canvas } from "react-native-webgpu";
import type { CanvasRef } from "react-native-webgpu";
import type { DeskSize, DeskStatus } from "./desk-renderer.ts";
import { DeskLabContext, useDeskLabContext } from "./DeskLabContext.ts";
import type { DragMode } from "./DeskLabContext.ts";
import { mountLabScene } from "./lab-scene.ts";
import type { LabScene } from "./lab-scene.ts";
import type { DeskModelKind } from "./materials.ts";
import { DESK_LIGHT } from "./studio.ts";

/** 描く解像度の上限（画面の pt に対する倍率）。 */
const MAX_PIXEL_RATIO = 2;

type LabEntry = { kind: DeskModelKind; label: string; reference: string };

/** 見比べる物と、その見本の HTML。 */
const LAB_ENTRIES: ReadonlyArray<LabEntry> = [
  { kind: "cd", label: "CD", reference: "recoda_cd_iso_iec_60908.html" },
  { kind: "headphone", label: "ヘッドホン", reference: "recoda_3d_headhone.html" },
  {
    kind: "pen",
    label: "万年筆",
    reference: "recoda_3d_master_luxury_matte_black_fountain_pen.html",
  },
  {
    kind: "cassette",
    label: "カセット",
    reference: "recoda_3d_master_dual_zone_frosted_clear_cassette_tape.html",
  },
  {
    kind: "notebook",
    label: "ノート",
    reference: "recoda_3d_master_luxury_cream_linen_hardcover_notebook.html",
  },
  {
    kind: "memo",
    label: "メモカード",
    reference: "recoda_3d_master_heavyweight_cotton_memo_card_coral_seal.html",
  },
];

type LabTouches = {
  attach: (scene: LabScene | null) => void;
  /** 指を離したときに呼ぶ関数を登録する（向きの表示を更新する）。 */
  listen: (onEnd: (() => void) | null) => void;
  current: () => LabScene | null;
  setMode: (mode: DragMode) => void;
  begin: (x: number, y: number) => void;
  update: (x: number, y: number, pointers: number) => void;
  end: () => void;
  beginZoom: () => void;
  zoom: (scale: number) => void;
};

/**
 * 指の操作を、いま描いている場面へ渡す。1 本指のドラッグは、選んだ手の動き（動かす・回す）にする。
 * つまむと大きさが変わる。
 * ジェスチャーの関数は worklet に変換され、クラスのインスタンスは関数を失って写される。
 * そのため、ブラインド CD のステージと同じく、関数だけを持つ素のオブジェクトにして、状態は閉包に持つ。
 */
function createLabTouches(): LabTouches {
  let scene: LabScene | null = null;
  let mode: DragMode = "move";
  let last: { x: number; y: number } | null = null;
  let onEndListener: (() => void) | null = null;
  return {
    attach: (next) => {
      scene = next;
    },
    listen: (next) => {
      onEndListener = next;
    },
    current: () => scene,
    setMode: (next) => {
      mode = next;
    },
    begin: (x, y) => {
      last = { x, y };
    },
    update: (x, y, pointers) => {
      const previous = last;
      last = { x, y };
      if (!previous) {
        return;
      }
      const dx = x - previous.x;
      const dy = y - previous.y;
      // 2 本指のときは、いつも動かす（つまみながら位置も合わせられる）
      if (mode === "rotate" && pointers < 2) {
        scene?.rotate(dx, dy);
      } else {
        scene?.move(dx, dy);
      }
    },
    end: () => {
      last = null;
      onEndListener?.();
    },
    beginZoom: () => scene?.beginZoom(),
    zoom: (scale) => scene?.zoom(scale),
  };
}

/**
 * 1 本の指のドラッグと、つまむ操作を同時に受ける。
 * three.js の場面は JS スレッドにあるので、runOnJS で JS スレッドから呼ぶ（既定は UI スレッドの worklet）。
 */
function useLabGesture(touches: LabTouches) {
  const drag = usePanGesture({
    runOnJS: true,
    minDistance: 0,
    shouldCancelWhenOutside: false,
    onBegin: (event) => touches.begin(event.x, event.y),
    onUpdate: (event) => touches.update(event.x, event.y, event.numberOfPointers),
    onFinalize: () => touches.end(),
  });
  const pinch = usePinchGesture({
    runOnJS: true,
    onBegin: () => touches.beginZoom(),
    onUpdate: (event) => touches.zoom(event.scale),
  });
  return useSimultaneousGestures(drag, pinch);
}

function formatPose(value: ReadonlyArray<number> | null | undefined): string | null {
  return value ? `pose: [${value.join(", ")}]` : null;
}

/** いまの向きを、layout.ts の pose にそのまま貼れる形で見せる。指を離したときと、物を出したときに更新する。 */
function usePoseReadout(touches: LabTouches, status: DeskStatus) {
  const [pose, setPose] = useState<string | null>(null);
  useEffect(() => {
    const refresh = () => setPose(formatPose(touches.current()?.pose()));
    touches.listen(refresh);
    if (status === "ready") {
      refresh();
    }
    return () => touches.listen(null);
  }, [status, touches]);

  const resetPose = () => {
    const scene = touches.current();
    scene?.reset();
    setPose(formatPose(scene?.pose()));
  };
  return { pose, resetPose };
}

function DeskLabProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const canvasRef = useRef<CanvasRef>(null);
  const [size, setSize] = useState<DeskSize | null>(null);
  const [status, setStatus] = useState<DeskStatus>("loading");
  const [kind, setKind] = useState<DeskModelKind>("cd");
  const [mode, setMode] = useState<DragMode>("move");
  const [touches] = useState(createLabTouches);
  const gesture = useLabGesture(touches);
  const { pose, resetPose } = usePoseReadout(touches, status);

  const hasSize = size !== null;
  // 場面を作るときの大きさと物を読む。変わっても作り直さず、resize と show で合わせる。
  const mountScene = useEffectEvent(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("webgpu");
    if (!canvas || !context || !size) {
      return;
    }
    // 3 倍で描くと、MSAA と影・透過の画面のコピーで GPU のメモリが大きくなる。2 倍でも見分けはつかない
    const pixelRatio = Math.min(PixelRatio.get(), MAX_PIXEL_RATIO);
    context.canvas.width = Math.max(1, Math.floor(size.width * pixelRatio));
    context.canvas.height = Math.max(1, Math.floor(size.height * pixelRatio));
    const scene = mountLabScene({
      context,
      size,
      pixelRatio,
      initialKind: kind,
      onStatus: setStatus,
    });
    touches.attach(scene);
    return () => {
      touches.attach(null);
      scene.dispose();
    };
  });

  useEffect(() => (hasSize ? mountScene() : undefined), [hasSize, touches]);

  useEffect(() => {
    if (size) {
      touches.current()?.resize(size);
    }
  }, [size, touches]);

  const chooseKind = (next: DeskModelKind) => {
    setKind(next);
    touches.current()?.show(next);
  };

  const chooseMode = (next: DragMode) => {
    setMode(next);
    touches.setMode(next);
  };

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width !== size?.width || height !== size?.height) {
      setSize({ width, height });
    }
  };

  return (
    <DeskLabContext
      value={{
        state: { status, kind, mode, pose, hasSize },
        actions: {
          close: () => router.back(),
          chooseKind,
          chooseMode,
          resetPose,
          onLayout,
        },
        meta: { canvasRef, gesture },
      }}
    >
      {children}
    </DeskLabContext>
  );
}

function Stage() {
  const { state, actions, meta } = useDeskLabContext();
  return (
    <GestureDetector gesture={meta.gesture}>
      <View style={styles.stage} onLayout={actions.onLayout}>
        {state.hasSize ? <Canvas ref={meta.canvasRef} style={styles.fill} /> : null}
      </View>
    </GestureDetector>
  );
}

type PillProps = { children: string; onPress: () => void };

/** 押すと 1 回だけ働く、丸いボタン。 */
function ActionPill({ children, onPress }: PillProps) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.pill, pressed ? styles.pressed : null]}
    >
      <Text style={styles.pillText}>{children}</Text>
    </Pressable>
  );
}

/** いくつかから 1 つを選ぶ、丸いボタン。選んでいるものを濃く塗る。 */
function ChoicePill({ children, onPress, selected }: PillProps & { selected: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.pill, selected ? styles.pillActive : null]}
    >
      <Text style={[styles.pillText, selected ? styles.pillTextActive : null]}>{children}</Text>
    </Pressable>
  );
}

function TopBar() {
  const { state, actions } = useDeskLabContext();
  const entry = LAB_ENTRIES.find((item) => item.kind === state.kind);

  return (
    <View style={styles.top} pointerEvents="box-none">
      <View style={styles.header}>
        <Text style={styles.title}>3D の見本合わせ</Text>
        <ActionPill onPress={actions.close}>閉じる</ActionPill>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}
      >
        {LAB_ENTRIES.map((item) => (
          <ChoicePill
            key={item.kind}
            selected={item.kind === state.kind}
            onPress={() => actions.chooseKind(item.kind)}
          >
            {item.label}
          </ChoicePill>
        ))}
      </ScrollView>
      {entry ? (
        <Text selectable style={styles.reference}>
          見本: {entry.reference}
        </Text>
      ) : null}
    </View>
  );
}

function BottomControls() {
  const { state, actions } = useDeskLabContext();

  return (
    <View style={styles.bottom} pointerEvents="box-none">
      {state.status === "loading" ? <ActivityIndicator color="#15171b" /> : null}
      {state.status === "error" ? <Text style={styles.hint}>読み込めませんでした</Text> : null}
      <View style={styles.modes}>
        {MODES.map((item) => (
          <ChoicePill
            key={item.mode}
            selected={item.mode === state.mode}
            onPress={() => actions.chooseMode(item.mode)}
          >
            {item.label}
          </ChoicePill>
        ))}
      </View>
      {state.pose ? (
        <Text selectable style={styles.pose}>
          {state.pose}
        </Text>
      ) : null}
      <Text style={styles.hint}>
        ドラッグで{state.mode === "move" ? "動かす" : "回す"}・つまんで拡大
      </Text>
      <ActionPill onPress={actions.resetPose}>向きと位置を戻す</ActionPill>
    </View>
  );
}

const DeskLabParts = defineCompound({
  Provider: DeskLabProvider,
  Stage,
  TopBar,
  BottomControls,
});

/**
 * 机の 3D を、見本の HTML と 1 つずつ見比べる試作の画面（開発用）。
 * 光・環境・カメラはオンボーディングの机と同じで固定し、物だけを回して動かす。
 */
export function DeskLab() {
  return (
    <DeskLabParts.Provider>
      <View style={styles.screen}>
        <StatusBar style="dark" />
        <DeskLabParts.Stage />
        <DeskLabParts.TopBar />
        <DeskLabParts.BottomControls />
      </View>
    </DeskLabParts.Provider>
  );
}

const INK = "#15171b";

const MODES: ReadonlyArray<{ mode: DragMode; label: string }> = [
  { mode: "move", label: "動かす" },
  { mode: "rotate", label: "回す" },
];

const styles = StyleSheet.create((theme, rt) => ({
  screen: {
    flex: 1,
    backgroundColor: DESK_LIGHT.background,
  },
  stage: {
    backgroundColor: DESK_LIGHT.background,
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  fill: {
    flex: 1,
  },
  top: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    paddingTop: rt.insets.top + 8,
    gap: theme.gap.inline,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: theme.space.px16,
  },
  title: {
    color: INK,
    ...theme.typography.text.subheadline,
    fontWeight: "700",
  },
  chips: {
    gap: 8,
    paddingHorizontal: theme.space.px16,
  },
  pill: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.82)",
    alignItems: "center",
    justifyContent: "center",
  },
  pillActive: {
    backgroundColor: INK,
  },
  pillText: {
    color: INK,
    ...theme.typography.text.subheadline,
    fontWeight: "600",
  },
  pillTextActive: {
    color: "#ffffff",
  },
  reference: {
    color: "#6b6f76",
    ...theme.typography.text.caption1,
    paddingHorizontal: theme.space.px16,
  },
  bottom: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: rt.insets.bottom + 16,
    alignItems: "center",
    gap: theme.gap.inline,
  },
  modes: {
    flexDirection: "row",
    gap: 8,
  },
  pose: {
    color: INK,
    ...theme.typography.text.caption1,
    fontVariant: ["tabular-nums"],
    backgroundColor: "rgba(255,255,255,0.82)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  hint: {
    color: "#6b6f76",
    ...theme.typography.text.caption1,
  },
  pressed: {
    opacity: 0.8,
  },
}));
