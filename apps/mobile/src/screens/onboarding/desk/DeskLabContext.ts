import { createCompoundContext } from "compound";
import type { RefObject } from "react";
import type { LayoutChangeEvent } from "react-native";
import type { ComposedGesture } from "react-native-gesture-handler";
import type { CanvasRef } from "react-native-webgpu";
import type { DeskStatus } from "./desk-renderer.ts";
import type { DeskModelKind } from "./materials.ts";

export type DragMode = "move" | "rotate";

type DeskLabContextState = {
  status: DeskStatus;
  kind: DeskModelKind;
  mode: DragMode;
  pose: string | null;
  hasSize: boolean;
};

type DeskLabContextActions = {
  close: () => void;
  chooseKind: (kind: DeskModelKind) => void;
  chooseMode: (mode: DragMode) => void;
  resetPose: () => void;
  onLayout: (event: LayoutChangeEvent) => void;
};

type DeskLabContextMeta = {
  canvasRef: RefObject<CanvasRef | null>;
  gesture: ComposedGesture;
};

export type DeskLabContextValue = {
  state: DeskLabContextState;
  actions: DeskLabContextActions;
  meta: DeskLabContextMeta;
};

export const [DeskLabContext, useDeskLabContext] = createCompoundContext<DeskLabContextValue>(
  "DeskLab のパーツは DeskLab.Provider の中で使ってください",
);
