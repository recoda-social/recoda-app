import type { AssistMessageItem, AssistPopupId, EmptyHintAngle } from "#/lib/draft-assist";
import { createCompoundContext } from "#/lib/compound";
import type { EmptyHintAngleItem } from "./draft-assist-copy";

export interface ActiveAssistPopup {
  id: AssistPopupId;
  messageIndex: number;
  item: AssistMessageItem;
}

type DraftAssistState = {
  activePopup: ActiveAssistPopup | null;
  visible: boolean;
  isLoading: boolean;
  remainingCount: number;
  canRequestAssist: boolean;
  visibleEmptyHintAngles: ReadonlyArray<EmptyHintAngleItem>;
  selectedAngle: EmptyHintAngle | null;
  placeholderText: string;
  showEmptyHints: boolean;
};

type DraftAssistActions = {
  requestAssist: () => void;
  dismiss: (method: "button" | "swipe") => void;
  selectEmptyHintAngle: (angle: EmptyHintAngle) => void;
};

type DraftAssistMeta = {
  maxAssistCount: number;
};

export type DraftAssistContextValue = {
  state: DraftAssistState;
  actions: DraftAssistActions;
  meta: DraftAssistMeta;
};

export const [DraftAssistContext, useDraftAssist] = createCompoundContext<DraftAssistContextValue>(
  "useDraftAssist は DraftAssistProvider の中で使う",
);
