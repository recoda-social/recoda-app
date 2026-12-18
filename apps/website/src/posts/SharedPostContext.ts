import { createCompoundContext } from "compound";
import type { CompoundContextValue } from "compound";
import type { SharedPostView } from "#/lib/posts";

type SharedPostState = {
  post: SharedPostView["post"] | null;
  /** 似た感想の件数。閲覧期限を過ぎた、またはまだ探していないときは null。 */
  similarCount: number | null;
  isPending: boolean;
  /** 通信の失敗の文言。通信に失敗したときだけ入る。 */
  networkError: string | null;
  /** 共有していない投稿か、見つからない投稿である。どちらかは明かさない。 */
  isUnavailable: boolean;
};

type SharedPostActions = {
  /** ログインする。ログインの後は、この投稿のページに戻る。 */
  signIn: () => void;
};

type SharedPostMeta = {
  postId: string;
};

export type SharedPostContextValue = CompoundContextValue<
  SharedPostState,
  SharedPostActions,
  SharedPostMeta
>;

export const [SharedPostContext, useSharedPostScreen] =
  createCompoundContext<SharedPostContextValue>(
    "useSharedPostScreen は SharedPostProvider の中で使う",
  );
