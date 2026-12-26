import { useLocalSearchParams } from "expo-router";
import { PostDetailScreen } from "@/screens/post-detail/index.tsx";

export default function PostDetailRoute() {
  const { postId } = useLocalSearchParams<{ postId: string }>();
  return <PostDetailScreen postId={postId ?? ""} />;
}
