import type { ManagedProfile } from "#/lib/admin";
import { createCompoundContext } from "compound";

type ProfileSwitchState = {
  /** 切り替えを使えるか。管理者本人か、代理のプロフィールに切り替えているときに true。 */
  isAvailable: boolean;
  /** 代理のプロフィールに切り替えているか。 */
  isActing: boolean;
  /** 今操作しているプロフィールの公開 ID。まだ分からなければ null。 */
  currentPublicId: string | null;
  /** ログインしている管理者本人。一覧を読むまでは null。 */
  operator: { publicId: string; name: string } | null;
  /** 管理者が作った代理のプロフィール。 */
  profiles: Array<ManagedProfile>;
  isPending: boolean;
  /** 一覧を読めなかったときの文言。 */
  error: string | null;
};

type ProfileSwitchActions = {
  /** 公開 ID のプロフィールに切り替え、ホームに移る。管理者本人の公開 ID なら、本人に戻る。 */
  switchTo: (publicId: string) => void;
};

export type ProfileSwitchContextValue = {
  state: ProfileSwitchState;
  actions: ProfileSwitchActions;
  meta: Record<string, never>;
};

export const [ProfileSwitchContext, useProfileSwitch] =
  createCompoundContext<ProfileSwitchContextValue>(
    "useProfileSwitch は ProfileSwitchProvider の中で使う",
  );
