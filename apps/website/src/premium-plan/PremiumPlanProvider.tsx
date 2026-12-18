import { useCallback, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { openBillingPortal, startPremiumCheckout } from "#/lib/billing";
import { PremiumPlanContext } from "./PremiumPlanContext";

const EMPTY_META: Record<string, never> = {};

const UNAVAILABLE = "今は月額プランを申し込めません。時間をおいて、もう一度試してください";

/**
 * 月額プランの申し込みと管理の画面へ移る操作と、その途中の状態（docs/adr/0030-premium-plan-with-better-auth-stripe.md）。
 * 状態はこの Provider が描かれている間だけ持つ。案内を閉じて開き直すと、前の失敗の文言は消える。
 */
export function PremiumPlanProvider({ children }: { children: ReactNode }) {
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async (go: () => Promise<Error | null>) => {
    setIsPending(true);
    setError(null);
    const failed = await go();
    // 成功すると画面が Stripe へ移るので、失敗したときだけ元に戻す。
    if (failed instanceof Error) {
      setIsPending(false);
      setError(UNAVAILABLE);
    }
  }, []);

  const subscribe = useCallback(() => {
    void run(startPremiumCheckout);
  }, [run]);

  const manage = useCallback(() => {
    void run(openBillingPortal);
  }, [run]);

  const actions = useMemo(() => ({ subscribe, manage }), [subscribe, manage]);

  return (
    <PremiumPlanContext value={{ state: { isPending, error }, actions, meta: EMPTY_META }}>
      {children}
    </PremiumPlanContext>
  );
}
