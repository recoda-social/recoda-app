import { useMutation, useQueryClient } from "@tanstack/react-query";
import { meQuery } from "#/lib/auth";
import { useAppToast } from "#/shell/AppToasts";
import { profileQuery, updateProfileMutation } from "#/lib/profile";
import type { UpdateProfileInput } from "#/lib/profile";
import { errorOf } from "#/lib/query";

// プロフィールを更新し、ログイン中のユーザーとプロフィールのキャッシュを新しくする hook である。
export function useUpdateProfile(publicId: string) {
  const queryClient = useQueryClient();
  const { actions: toaster } = useAppToast();
  const profileKey = profileQuery(publicId).queryKey;

  const updateMutation = useMutation({
    ...updateProfileMutation,
    onSuccess: (updatedMe) => {
      queryClient.setQueryData(meQuery.queryKey, updatedMe);
      void queryClient.invalidateQueries({ queryKey: profileKey });
      toaster.success("プロフィールを更新しました");
    },
    onError: (error) => {
      toaster.error(error.message);
    },
  });

  return {
    isUpdatingProfile: updateMutation.isPending,
    /** 失敗したときは onError がトーストで知らせ、Error を返す。 */
    updateProfile: (input: UpdateProfileInput) => errorOf(updateMutation.mutateAsync(input)),
  };
}
