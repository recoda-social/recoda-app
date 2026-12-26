import { useLocalSearchParams } from "expo-router";
import { ReelScreen } from "@/screens/reel/index.tsx";

export default function ReelRoute() {
  const { postId } = useLocalSearchParams<{ postId: string }>();
  return <ReelScreen postId={postId ?? ""} />;
}
