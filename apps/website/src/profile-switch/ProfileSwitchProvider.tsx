import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo } from "react";
import type { ReactNode } from "react";
import { useAuth } from "#/auth/AuthContext";
import { subscribeActingProfile, useActingProfile, writeActingProfile } from "#/lib/acting-profile";
import { managedProfilesQuery } from "#/lib/admin";
import { usePreviewPlayer } from "#/songs/preview-player";
import { ProfileSwitchContext } from "./ProfileSwitchContext";

const EMPTY_META: Record<string, never> = {};

/**
 * 管理者が、代理のプロフィールに切り替えるための状態と操作（docs/adr/0029-managed-profiles-for-admins.md）。
 * 切り替えたら、前のプロフィールで読んだデータをすべて捨てて読み直す。
 * 投稿や自分の情報など、ほとんどのデータがプロフィールごとに違うためである。
 */
export function ProfileSwitchProvider({ children }: { children: ReactNode }) {
  const { state: auth } = useAuth();
  const actingProfile = useActingProfile();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { close: closePlayer } = usePreviewPlayer().actions;

  const isActing = actingProfile !== null;
  const isAvailable = auth.user?.isAdmin === true || isActing;
  const profilesQuery = useQuery({ ...managedProfilesQuery, enabled: isAvailable });

  // API が切り替えを断って lib/api.ts が切り替えを解いたときも、ここで読み直す。
  useEffect(
    () =>
      subscribeActingProfile(() => {
        closePlayer();
        void queryClient.resetQueries();
      }),
    [closePlayer, queryClient],
  );

  const operator = profilesQuery.data?.operator ?? null;
  const operatorPublicId = operator?.publicId ?? null;

  const switchTo = useCallback(
    (publicId: string) => {
      writeActingProfile(publicId === operatorPublicId ? null : publicId);
      void navigate({ to: "/" });
    },
    [navigate, operatorPublicId],
  );

  const actions = useMemo(() => ({ switchTo }), [switchTo]);

  return (
    <ProfileSwitchContext
      value={{
        state: {
          isAvailable,
          isActing,
          currentPublicId: actingProfile ?? operatorPublicId,
          operator,
          profiles: profilesQuery.data?.profiles ?? [],
          isPending: isAvailable && profilesQuery.isPending,
          error: profilesQuery.isError ? profilesQuery.error.message : null,
        },
        actions,
        meta: EMPTY_META,
      }}
    >
      {children}
    </ProfileSwitchContext>
  );
}
