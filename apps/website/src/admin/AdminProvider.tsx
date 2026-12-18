import { useMutation, useQueryClient } from "@tanstack/react-query";
import { USER_BIO_MAX, USER_NAME_MAX } from "db/constants";
import { useCallback, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { createManagedProfileMutation, managedProfilesQuery } from "#/lib/admin";
import { useProfileSwitch } from "#/profile-switch/ProfileSwitchContext";
import { useAppToast } from "#/shell/AppToasts";
import { AdminContext } from "./AdminContext";

const META = { userNameMax: USER_NAME_MAX, userBioMax: USER_BIO_MAX };

function countChars(value: string) {
  return Array.from(value.trim()).length;
}

/** 管理ページの状態と操作。代理のプロフィールの一覧は ProfileSwitchProvider が読んだものを使う。 */
export function AdminProvider({ children }: { children: ReactNode }) {
  const { state: profileSwitch, actions: profileSwitchActions } = useProfileSwitch();
  const queryClient = useQueryClient();
  const { actions: toaster } = useAppToast();

  const [draftName, setDraftName] = useState("");
  const [draftBio, setDraftBio] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);

  const createMutation = useMutation({
    ...createManagedProfileMutation,
    onSuccess: (profile) => {
      setDraftName("");
      setDraftBio("");
      void queryClient.invalidateQueries({ queryKey: managedProfilesQuery.queryKey });
      toaster.success(`「${profile.name}」を作りました`);
    },
    onError: (error) => {
      setCreateError(error.message);
    },
  });

  const draftNameLength = countChars(draftName);
  const draftBioLength = countChars(draftBio);
  const canCreate =
    !createMutation.isPending &&
    draftNameLength > 0 &&
    draftNameLength <= USER_NAME_MAX &&
    draftBioLength <= USER_BIO_MAX;

  const updateDraftName = useCallback((value: string) => {
    setDraftName(value);
    setCreateError(null);
  }, []);

  const updateDraftBio = useCallback((value: string) => {
    setDraftBio(value);
    setCreateError(null);
  }, []);

  const { mutate } = createMutation;
  const createProfile = useCallback(() => {
    const name = draftName.trim();
    if (!name) {
      setCreateError("表示名を入力してください");
      return;
    }
    const bio = draftBio.trim();
    mutate({ name, bio: bio || null });
  }, [draftBio, draftName, mutate]);

  const actions = useMemo(
    () => ({
      updateDraftName,
      updateDraftBio,
      createProfile,
      switchTo: profileSwitchActions.switchTo,
    }),
    [createProfile, profileSwitchActions.switchTo, updateDraftBio, updateDraftName],
  );

  return (
    <AdminContext
      value={{
        state: {
          operator: profileSwitch.operator,
          profiles: profileSwitch.profiles,
          currentPublicId: profileSwitch.currentPublicId,
          isListPending: profileSwitch.isPending,
          listError: profileSwitch.error,
          draftName,
          draftBio,
          draftNameLength,
          draftBioLength,
          canCreate,
          isCreating: createMutation.isPending,
          createError,
        },
        actions,
        meta: META,
      }}
    >
      {children}
    </AdminContext>
  );
}
