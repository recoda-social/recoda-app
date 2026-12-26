import type { Me, PostView, ProfileView } from "app-core";
import { createCompoundContext } from "compound";

export type ProfileTab = "posts" | "songs" | "artists";

type ProfileContextState = {
  user: Me;
  profile: ProfileView | null;
  posts: ReadonlyArray<PostView>;
  activeTab: ProfileTab;
  editing: boolean;
  draftName: string;
  draftBio: string;
  isSaving: boolean;
  saveMessage: string | null;
};

type ProfileContextActions = {
  setActiveTab: (tab: ProfileTab) => void;
  startEditing: () => void;
  cancelEditing: () => void;
  setDraftName: (name: string) => void;
  setDraftBio: (bio: string) => void;
  saveProfile: () => void;
  openPost: (postId: string) => void;
  prefetchPost: (postId: string) => void;
  signOut: () => void;
};

export type ProfileContextValue = {
  state: ProfileContextState;
  actions: ProfileContextActions;
  meta: Record<string, never>;
};

export const [ProfileContext, useProfileContext] = createCompoundContext<ProfileContextValue>(
  "Profile のパーツは ProfileProvider の中で使ってください",
);
