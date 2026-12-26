import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useEffectEvent } from "react";
import { meQuery } from "@/lib/queries.ts";
import { usePreviewAudio } from "./PreviewAudioProvider.tsx";

/** ログアウトでログイン中の画面が外れるとき、再生を止め、前のユーザーのキャッシュを消す。 */
export function useLeaveSignedIn() {
  const { actions: audioActions } = usePreviewAudio();
  const queryClient = useQueryClient();

  const leave = useEffectEvent(() => {
    audioActions.stop();
    queryClient.removeQueries({
      predicate: (query) => query.queryKey[0] !== meQuery.queryKey[0],
    });
  });
  useEffect(() => () => leave(), []);
}
