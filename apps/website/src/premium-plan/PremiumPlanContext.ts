import { createCompoundContext } from "compound";

type PremiumPlanState = {
  /** 申し込みか管理の画面へ移る途中か。 */
  isPending: boolean;
  /** 画面を開けなかったときの文言。 */
  error: string | null;
};

type PremiumPlanActions = {
  /** Stripe Checkout へ移り、月額プランを申し込む。 */
  subscribe: () => void;
  /** Stripe の Customer Portal へ移る。解約やカードの変更はそこで行う。 */
  manage: () => void;
};

export type PremiumPlanContextValue = {
  state: PremiumPlanState;
  actions: PremiumPlanActions;
  meta: Record<string, never>;
};

export const [PremiumPlanContext, usePremiumPlan] = createCompoundContext<PremiumPlanContextValue>(
  "usePremiumPlan は PremiumPlan.Provider の中で使う",
);
