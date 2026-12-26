import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { haptics } from "@/lib/haptics.ts";
import { authorPostsInfiniteQuery, profileQuery, updateProfileMutation } from "@/lib/queries.ts";
import { fromMutateAsync } from "@/lib/query.ts";

export function useProfile(publicId: string | null) {
  const queryClient = useQueryClient();
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const profile = useQuery({
    ...profileQuery(publicId ?? ""),
    enabled: Boolean(publicId),
  });

  const postsQuery = useInfiniteQuery({
    ...authorPostsInfiniteQuery(publicId ?? ""),
    enabled: Boolean(publicId),
  });

  const updateProfile = useMutation(updateProfileMutation);

  const saveProfile = async ({ name, bio }: { name: string; bio: string }) => {
    setSaveMessage(null);
    const trimmedName = name.trim();
    if (!trimmedName) {
      setSaveMessage("表示名を入力してください");
      return false;
    }
    const res = await fromMutateAsync(
      updateProfile.mutateAsync({
        name: trimmedName,
        bio: bio.trim() || null,
      }),
    );
    if (res instanceof Error) {
      setSaveMessage(res.message);
      haptics.error();
      return false;
    }
    haptics.success();
    await queryClient.invalidateQueries({ queryKey: ["me"] });
    if (publicId) {
      await queryClient.invalidateQueries({ queryKey: ["users", "profile", publicId] });
    }
    return true;
  };

  return {
    profile: profile.data ?? null,
    isLoading: profile.isLoading,
    posts: postsQuery.data?.pages.flatMap((page) => page.posts) ?? [],
    saveMessage,
    isSaving: updateProfile.isPending,
    saveProfile,
  };
}
