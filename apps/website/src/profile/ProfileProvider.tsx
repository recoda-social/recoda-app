import { FAVORITE_COMMENT_MAX, FAVORITE_LIMIT, USER_BIO_MAX, USER_NAME_MAX } from "db/constants";
import type { ReactNode } from "react";
import { useRecordTodayListeningLog } from "#/chat/listening/use-record-today-listening-log";
import type { Me } from "#/lib/auth";
import { AppToasts } from "#/shell/AppToasts";
import { ProfileContext } from "./ProfileContext";
import { useFavoriteArtists, useFavoriteSongs } from "./use-favorites";
import { usePostActions } from "./use-post-actions";
import { useProfileData } from "./use-profile-data";
import { useUpdateProfile } from "./use-update-profile";

function ProfileProviderContent({ user, children }: { user: Me; children: ReactNode }) {
  const {
    profileRes,
    postsRes,
    posts,
    favoriteSongs,
    favoriteArtists,
    catalogSongs,
    artistTopSongs,
  } = useProfileData(user.publicId);
  const { isUpdatingProfile, updateProfile } = useUpdateProfile(user.publicId);
  const { isSavingSongs, ...songActions } = useFavoriteSongs(user.publicId, favoriteSongs);
  const { isSavingArtists, ...artistActions } = useFavoriteArtists(user.publicId, favoriteArtists);
  const { deletingPostId, likingPostId, deletePost, toggleLike } = usePostActions(user.publicId);
  const recordPlayedSong = useRecordTodayListeningLog();

  return (
    <ProfileContext
      value={{
        state: {
          user,
          profile: profileRes.data ?? null,
          isProfilePending: profileRes.isPending,
          profileError: profileRes.isError ? profileRes.error.message : null,
          posts,
          isPostsPending: postsRes.isPending,
          postsError: postsRes.isError ? postsRes.error.message : null,
          hasNextPosts: Boolean(postsRes.hasNextPage),
          isFetchingNextPosts: postsRes.isFetchingNextPage,
          favoriteSongs,
          favoriteArtists,
          catalogSongs,
          artistTopSongs,
          isUpdatingProfile,
          isSavingSongs,
          isSavingArtists,
          deletingPostId,
          likingPostId,
        },
        actions: {
          updateProfile,
          ...songActions,
          ...artistActions,
          deletePost,
          toggleLike,
          fetchMorePosts: () => {
            if (postsRes.hasNextPage && !postsRes.isFetchingNextPage) {
              void postsRes.fetchNextPage();
            }
          },
          recordPlayedSong,
        },
        meta: {
          favoriteLimit: FAVORITE_LIMIT,
          favoriteCommentMax: FAVORITE_COMMENT_MAX,
          userNameMax: USER_NAME_MAX,
          userBioMax: USER_BIO_MAX,
        },
      }}
    >
      {children}
    </ProfileContext>
  );
}

export function ProfileProvider({ user, children }: { user: Me; children: ReactNode }) {
  return (
    <AppToasts.Provider>
      <ProfileProviderContent user={user}>{children}</ProfileProviderContent>
    </AppToasts.Provider>
  );
}
