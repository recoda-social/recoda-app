import { Stack } from "expo-router/stack";
import { DisplayNameOnboarding } from "@/components/auth-gate.tsx";
import { useAuth } from "@/providers/AuthProvider.tsx";
import { SignedInUserContext } from "@/providers/SignedInUser.ts";
import { useLeaveSignedIn } from "@/providers/use-leave-signed-in.ts";

export default function SignedInLayout() {
  const { state } = useAuth();
  useLeaveSignedIn();

  // ルートの guard がログインしていない間はこの画面を出さないので、描くものはない。
  if (!state.user) {
    return null;
  }

  return (
    <SignedInUserContext value={{ state: { user: state.user }, actions: {}, meta: {} }}>
      {state.user.nameSetAt === null ? (
        <DisplayNameOnboarding />
      ) : (
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="posts/[postId]" />
          <Stack.Screen name="reel/[postId]" options={{ presentation: "fullScreenModal" }} />
        </Stack>
      )}
    </SignedInUserContext>
  );
}
