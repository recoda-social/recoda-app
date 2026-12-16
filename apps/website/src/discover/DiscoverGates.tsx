import { create, props as stylexProps } from "@stylexjs/stylex";
import { Link } from "@tanstack/react-router";
import { useDiscover } from "./DiscoverContext";

/** 未ログインユーザーが 2 枚目を開封しようとした時に表示するアカウント登録モーダル。 */
export function SignupGateModal() {
  const { activeGate } = useDiscover().state;
  const { signInFromGate, closeGate } = useDiscover().actions;
  if (activeGate !== "signup") {
    return null;
  }
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="blind-signup-gate-title"
      onClick={closeGate}
      {...stylexProps(styles.gateBackdrop)}
    >
      <div onClick={(e) => e.stopPropagation()} {...stylexProps(styles.gateCard)}>
        <p {...stylexProps(styles.gateEyebrow)}>FREE ACCOUNT</p>
        <h2 id="blind-signup-gate-title" {...stylexProps(styles.gateTitle)}>
          続きを聴くにはアカウント登録
        </h2>
        <p {...stylexProps(styles.gateBody)}>
          未登録で開封できるブラインド CD は 1 枚までです。無料登録すると毎日 1
          枚開封でき、感想を投稿するたびに 3 回追加されます。
        </p>
        <div {...stylexProps(styles.gateActions)}>
          <button type="button" onClick={signInFromGate} {...stylexProps(styles.gatePrimaryButton)}>
            Google で無料登録 / ログイン
          </button>
          <button type="button" onClick={closeGate} {...stylexProps(styles.gateSecondaryButton)}>
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}

/** ログインユーザーが当日枠を使い切った時に表示する感想投稿案内モーダル。 */
export function ReviewGateModal() {
  const { activeGate } = useDiscover().state;
  const { closeGate } = useDiscover().actions;
  if (activeGate !== "review") {
    return null;
  }
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="blind-review-gate-title"
      onClick={closeGate}
      {...stylexProps(styles.gateBackdrop)}
    >
      <div onClick={(e) => e.stopPropagation()} {...stylexProps(styles.gateCard)}>
        <p {...stylexProps(styles.gateEyebrow)}>DAILY LIMIT</p>
        <h2 id="blind-review-gate-title" {...stylexProps(styles.gateTitle)}>
          今日の開封回数を使い切りました
        </h2>
        <p {...stylexProps(styles.gateBody)}>
          毎日 1 回開封できるほか、曲の感想を 1 件投稿するごとに開封回数が 3 回追加されます。
        </p>
        <div {...stylexProps(styles.gateActions)}>
          <Link to="/" {...stylexProps(styles.gatePrimaryButton)}>
            感想を書いて +3 回もらう
          </Link>
          <button type="button" onClick={closeGate} {...stylexProps(styles.gateSecondaryButton)}>
            閉じる
          </button>
        </div>
      </div>
    </div>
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
