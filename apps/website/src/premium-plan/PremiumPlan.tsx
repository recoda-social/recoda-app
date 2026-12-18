import { create, props } from "@stylexjs/stylex";
import { defineCompound } from "compound";
import { usePremiumPlan } from "./PremiumPlanContext";
import { PremiumPlanProvider } from "./PremiumPlanProvider";

/** 申し込みか管理の画面を開けなかったときの文言。 */
function ErrorMessage() {
  const { state } = usePremiumPlan();
  if (!state.error) {
    return null;
  }
  return (
    <p role="alert" {...props(styles.error)}>
      {state.error}
    </p>
  );
}

/** まだ契約していない人に見せる、申し込みのボタン。 */
function SubscribeButton() {
  const { state, actions } = usePremiumPlan();
  return (
    <button
      type="button"
      onClick={actions.subscribe}
      disabled={state.isPending}
      {...props(styles.button)}
    >
      月額プランで毎日 +5 回
    </button>
  );
}

/** 契約中の人に見せる、管理の画面を開くボタン。 */
function ManageButton() {
  const { state, actions } = usePremiumPlan();
  return (
    <button
      type="button"
      onClick={actions.manage}
      disabled={state.isPending}
      {...props(styles.button)}
    >
      月額プランを管理する
    </button>
  );
}

/** 月額プランの申し込みと管理の部品。PremiumPlan.Provider の中で使う。 */
export const PremiumPlan = defineCompound({
  Provider: PremiumPlanProvider,
  ErrorMessage,
  SubscribeButton,
  ManageButton,
});

const styles = create({
  button: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
    paddingBlock: 12,
    paddingInline: 18,
    fontSize: 14,
    fontWeight: 700,
    color: "#f5f1ea",
    cursor: { default: "pointer", ":disabled": "progress" },
    backgroundColor: "transparent",
    borderColor: "rgba(245, 241, 234, 0.4)",
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: 9999,
    opacity: { default: 1, ":disabled": 0.6 },
  },
  error: {
    margin: 0,
    fontSize: 13,
    lineHeight: 1.6,
    color: "#f3a6a0",
  },
});
