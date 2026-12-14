import { useMutation, useQueryClient } from "@tanstack/react-query";
import { meQuery } from "#/lib/auth";
import { updateProfileMutation } from "#/lib/profile";
import { errorOf } from "#/lib/query";

// 登録後に表示名を決める hook である。
// 成功したら me のキャッシュを新しくする。nameSetAt が入るので、DisplayNameGate が元の画面を出す。
export function useSetDisplayName() {
  const queryClient = useQueryClient();
  const saveMutation = useMutation({
    ...updateProfileMutation,
    onSuccess: (updatedMe) => {
      queryClient.setQueryData(meQuery.queryKey, updatedMe);
    },
  });

  return {
    isSaving: saveMutation.isPending,
    /** 失敗したときは Error を返す。 */
    setDisplayName: (name: string) => errorOf(saveMutation.mutateAsync({ name })),
  };
}
