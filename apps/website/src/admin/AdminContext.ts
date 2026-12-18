import type { ManagedProfile } from "#/lib/admin";
import { createCompoundContext } from "compound";

type AdminState = {
  operator: { publicId: string; name: string } | null;
  profiles: Array<ManagedProfile>;
  currentPublicId: string | null;
  isListPending: boolean;
  listError: string | null;
  /** 新しい代理のプロフィールの、入力中の表示名と自己紹介。 */
  draftName: string;
  draftBio: string;
  draftNameLength: number;
  draftBioLength: number;
  canCreate: boolean;
  isCreating: boolean;
  createError: string | null;
};

type AdminActions = {
  updateDraftName: (value: string) => void;
  updateDraftBio: (value: string) => void;
  /** 入力した表示名と自己紹介で、代理のプロフィールを作る。 */
  createProfile: () => void;
  switchTo: (publicId: string) => void;
};

type AdminMeta = {
  userNameMax: number;
  userBioMax: number;
};

export type AdminContextValue = {
  state: AdminState;
  actions: AdminActions;
  meta: AdminMeta;
};

export const [AdminContext, useAdmin] = createCompoundContext<AdminContextValue>(
  "useAdmin は AdminProvider の中で使う",
);
