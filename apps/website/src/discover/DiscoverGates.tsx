import { create, props as stylexProps } from "@stylexjs/stylex";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { PremiumPlan } from "#/premium-plan/PremiumPlan";
import { defineCompound } from "compound";
import { useDiscover } from "./DiscoverContext";

/** 未ログインで 2 枚目を開封しようとしたときだけ、children を描く。 */
function Signup({ children }: { children: ReactNode }) {
  const { state } = useDiscover();
  return state.activeGate === "signup" ? children : null;
}

/** ログインしていて、当日の開封回数を使い切ったときだけ、children を描く。 */
function Review({ children }: { children: ReactNode }) {
  const { state } = useDiscover();
  return state.activeGate === "review" ? children : null;
}

/** 月額プランを契約していないときだけ、children を描く。 */
function ForFreePlan({ children }: { children: ReactNode }) {
  const { state } = useDiscover();
  return state.premium ? null : children;
}

/** 月額プランを契約中のときだけ、children を描く（ADR 0030）。 */
function ForPremiumPlan({ children }: { children: ReactNode }) {
  const { state } = useDiscover();
  return state.premium ? children : null;
}

/** 画面を覆うダイアログ。外側を押すと閉じる。 */
function Dialog({ titleId, children }: { titleId: string; children: ReactNode }) {
  const { actions } = useDiscover();
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={actions.closeGate}
      {...stylexProps(styles.gateBackdrop)}
    >
      <div onClick={(e) => e.stopPropagation()} {...stylexProps(styles.gateCard)}>
        {children}
      </div>
    </div>
  );
}

function Eyebrow({ children }: { children: ReactNode }) {
  return <p {...stylexProps(styles.gateEyebrow)}>{children}</p>;
}

function Title({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2 id={id} {...stylexProps(styles.gateTitle)}>
      {children}
    </h2>
  );
}

function Body({ children }: { children: ReactNode }) {
  return <p {...stylexProps(styles.gateBody)}>{children}</p>;
}

function Actions({ children }: { children: ReactNode }) {
  return <div {...stylexProps(styles.gateActions)}>{children}</div>;
}

function SignInButton() {
  const { actions } = useDiscover();
  return (
    <button
      type="button"
      onClick={actions.signInFromGate}
      {...stylexProps(styles.gatePrimaryButton)}
    >
      Google で無料登録 / ログイン
    </button>
  );
}

function WriteReviewLink() {
  return (
    <Link to="/" {...stylexProps(styles.gatePrimaryButton)}>
      感想を書いて +3 回もらう
    </Link>
  );
}

function CloseButton() {
  const { actions } = useDiscover();
  return (
    <button type="button" onClick={actions.closeGate} {...stylexProps(styles.gateSecondaryButton)}>
      閉じる
    </button>
  );
}

/** 開封の回数の上限に達したときの案内の部品。Discover.Provider の中で使う。 */
const Gate = defineCompound({
  Signup,
  Review,
  ForFreePlan,
  ForPremiumPlan,
  Dialog,
  Eyebrow,
  Title,
  Body,
  Actions,
  SignInButton,
  WriteReviewLink,
  CloseButton,
});

/** 未ログインユーザーが 2 枚目を開封しようとした時に表示するアカウント登録モーダル。 */
export function SignupGateModal() {
  return (
    <Gate.Signup>
      <Gate.Dialog titleId="blind-signup-gate-title">
        <Gate.Eyebrow>FREE ACCOUNT</Gate.Eyebrow>
        <Gate.Title id="blind-signup-gate-title">続きを聴くにはアカウント登録</Gate.Title>
        <Gate.Body>
          未登録で開封できるブラインド CD は 1 枚までです。無料登録すると毎日 1
          枚開封でき、感想を投稿するたびに 3 回追加されます。
        </Gate.Body>
        <Gate.Actions>
          <Gate.SignInButton />
          <Gate.CloseButton />
        </Gate.Actions>
      </Gate.Dialog>
    </Gate.Signup>
  );
}

/** ログインユーザーが当日枠を使い切った時に表示するモーダル。感想の投稿と、月額プランを案内する。 */
export function ReviewGateModal() {
  return (
    <Gate.Review>
      <PremiumPlan.Provider>
        <Gate.Dialog titleId="blind-review-gate-title">
          <Gate.Eyebrow>DAILY LIMIT</Gate.Eyebrow>
          <Gate.Title id="blind-review-gate-title">今日の開封回数を使い切りました</Gate.Title>
          <Gate.ForFreePlan>
            <Gate.Body>
              毎日 1 回開封できるほか、曲の感想を 1 件投稿するごとに開封回数が 3
              回追加されます。月額プランなら、毎日 5 回多く開封できます。
            </Gate.Body>
          </Gate.ForFreePlan>
          <Gate.ForPremiumPlan>
            <Gate.Body>
              月額プランの 1 日 6 回に加えて、曲の感想を 1 件投稿するごとに開封回数が 3
              回追加されます。
            </Gate.Body>
          </Gate.ForPremiumPlan>
          <PremiumPlan.ErrorMessage />
          <Gate.Actions>
            <Gate.WriteReviewLink />
            <Gate.ForFreePlan>
              <PremiumPlan.SubscribeButton />
            </Gate.ForFreePlan>
            <Gate.ForPremiumPlan>
              <PremiumPlan.ManageButton />
            </Gate.ForPremiumPlan>
            <Gate.CloseButton />
          </Gate.Actions>
        </Gate.Dialog>
      </PremiumPlan.Provider>
    </Gate.Review>
  );
}

const styles = create({
  gateBackdrop: {
    position: "fixed",
    inset: 0,
    zIndex: 50,
    display: "grid",
    placeItems: "center",
    padding: 20,
    backgroundColor: "rgba(18, 13, 14, 0.72)",
    backdropFilter: "blur(10px)",
  },
  gateCard: {
    display: "flex",
    flexDirection: "column",
    gap: 12,
    width: "min(100%, 360px)",
    paddingBlock: 26,
    paddingInline: 24,
    textAlign: "center",
    backgroundColor: "#2b2123",
    borderColor: "rgba(245, 241, 234, 0.14)",
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: 20,
    boxShadow: "0 20px 60px rgba(0, 0, 0, 0.45)",
  },
  gateEyebrow: {
    margin: 0,
    fontSize: 11,
    fontWeight: 700,
    color: "#f5d7b8",
    letterSpacing: "0.16em",
  },
  gateTitle: {
    margin: 0,
    fontSize: 19,
    fontWeight: 700,
    lineHeight: 1.4,
    color: "#f8f4ee",
  },
  gateBody: {
    margin: 0,
    fontSize: 14,
    lineHeight: 1.7,
    color: "rgba(245, 241, 234, 0.78)",
  },
  gateActions: {
    display: "flex",
    flexDirection: "column",
    gap: 10,
    marginTop: 8,
  },
  gatePrimaryButton: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
    paddingBlock: 13,
    paddingInline: 18,
    fontSize: 14,
    fontWeight: 700,
    color: "#1b1416",
    textDecoration: "none",
    cursor: "pointer",
    backgroundColor: "#f5f1ea",
    borderStyle: "none",
    borderRadius: 9999,
  },
  gateSecondaryButton: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
    paddingBlock: 11,
    paddingInline: 18,
    fontSize: 13,
    fontWeight: 600,
    color: "rgba(245, 241, 234, 0.72)",
    cursor: "pointer",
    backgroundColor: "transparent",
    borderStyle: "none",
    borderRadius: 9999,
  },
});
