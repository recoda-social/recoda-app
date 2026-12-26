import { createCompoundContext } from "compound";

type OnboardingContextState = {
  /** いま見せているページ（0 から）。 */
  page: number;
  /** 1 ページ目の机の物を置き終えたか。重い準備が済んだので、2 ページ目の 3D の準備を始めてよい。 */
  deskSettled: boolean;
};

type OnboardingContextActions = {
  next: () => void;
  /** 1 つ前のページへ戻る。1 ページ目では何もしない。 */
  back: () => void;
  skip: () => void;
  /** 机の物を置き終えたことを知らせる。 */
  settleDesk: () => void;
};

export type OnboardingContextValue = {
  state: OnboardingContextState;
  actions: OnboardingContextActions;
  /** 進み具合のバーに出すページの数。 */
  meta: { pageCount: number };
};

export const [OnboardingContext, useOnboardingContext] =
  createCompoundContext<OnboardingContextValue>(
    "Onboarding のパーツは OnboardingProvider の中で使ってください",
  );
