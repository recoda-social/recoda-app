import { create, props as stylexProps } from "@stylexjs/stylex";
import type { ReactNode } from "react";
import { corner, gap, inset, radius, space } from "#/design/layout.stylex";
import { defineCompound } from "compound";
import { useDiscover } from "./DiscoverContext";
import { textLeading, textSize } from "#/design/typography.stylex";

/** 未ログインで 2 枚目を開封しようとしたときだけ、children を描く。 */
function Signup({ children }: { children: ReactNode }) {
  const { state } = useDiscover();
  return state.signupGateOpen ? children : null;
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

function CloseButton() {
  const { actions } = useDiscover();
  return (
    <button type="button" onClick={actions.closeGate} {...stylexProps(styles.gateSecondaryButton)}>
      閉じる
    </button>
  );
}

/** 未ログインで開封の上限に達したときの案内の部品。Discover.Provider の中で使う。 */
const Gate = defineCompound({
  Signup,
  Dialog,
  Eyebrow,
  Title,
  Body,
  Actions,
  SignInButton,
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
          未登録で開封できるブラインド CD は 1
          枚までです。無料登録すると、回数の制限なく開封できます。
        </Gate.Body>
        <Gate.Actions>
          <Gate.SignInButton />
          <Gate.CloseButton />
        </Gate.Actions>
      </Gate.Dialog>
    </Gate.Signup>
  );
}

const styles = create({
  gateBackdrop: {
    position: "fixed",
    inset: 0,
    zIndex: 50,
    display: "grid",
    placeItems: "center",
    padding: space.px16,
    backgroundColor: "rgba(18, 13, 14, 0.72)",
    backdropFilter: "blur(10px)",
  },
  gateCard: {
    display: "flex",
    flexDirection: "column",
    gap: gap.stack,
    width: "min(100%, 360px)",
    padding: inset.dialog,
    textAlign: "center",
    backgroundColor: "#2b2123",
    borderColor: "rgba(245, 241, 234, 0.14)",
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: corner.dialog,
    cornerShape: "squircle",
    boxShadow: "0 20px 60px rgba(0, 0, 0, 0.45)",
  },
  gateEyebrow: {
    margin: 0,
    fontSize: textSize.caption2,
    fontWeight: 700,
    lineHeight: textLeading.caption2,
    color: "#f5d7b8",
    letterSpacing: "0.16em",
  },
  gateTitle: {
    margin: 0,
    fontSize: textSize.title3,
    fontWeight: 700,
    lineHeight: textLeading.title3,
    color: "#f8f4ee",
  },
  gateBody: {
    margin: 0,
    fontSize: textSize.subheadline,
    lineHeight: textLeading.subheadline,
    color: "rgba(245, 241, 234, 0.78)",
  },
  gateActions: {
    display: "flex",
    flexDirection: "column",
    gap: gap.inline,
    marginTop: space.px8,
  },
  gatePrimaryButton: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
    height: 44,
    paddingBlock: space.px0,
    paddingInline: space.px16,
    fontSize: textSize.subheadline,
    fontWeight: 700,
    lineHeight: textLeading.subheadline,
    color: "#1b1416",
    textDecoration: "none",
    cursor: "pointer",
    backgroundColor: "#f5f1ea",
    borderStyle: "none",
    borderRadius: radius.full,
  },
  gateSecondaryButton: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
    height: 40,
    paddingBlock: space.px0,
    paddingInline: space.px16,
    fontSize: textSize.footnote,
    fontWeight: 600,
    lineHeight: textLeading.footnote,
    color: "rgba(245, 241, 234, 0.72)",
    cursor: "pointer",
    backgroundColor: "transparent",
    borderStyle: "none",
    borderRadius: radius.full,
  },
});
