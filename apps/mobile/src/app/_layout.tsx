import "@/unistyles";
import { QueryClientProvider } from "@tanstack/react-query";
import { DarkTheme, DefaultTheme, ThemeProvider } from "expo-router/react-navigation";
import { SplashScreen } from "expo-router";
import { Stack } from "expo-router/stack";
import { StatusBar } from "expo-status-bar";
import type { ReactNode } from "react";
import { useColorScheme } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StyleSheet } from "react-native-unistyles";
import { AuthLoadError } from "@/components/auth-gate.tsx";
import { muteHapticSound } from "@/lib/haptics.ts";
import { queryClient } from "@/lib/query-client.ts";
import { AuthProvider, useAuth } from "@/providers/AuthProvider.tsx";
import { PreviewAudioProvider } from "@/providers/PreviewAudioProvider.tsx";
import { preloadOnboarding } from "@/screens/onboarding/preload.ts";

muteHapticSound();
// ログインの状態が分かるまで、スプラッシュを出したままにする。
void SplashScreen.preventAutoHideAsync();
void preloadOnboarding();

function AppProviders({ children }: { children: ReactNode }) {
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <KeyboardProvider>
          <QueryClientProvider client={queryClient}>
            <AuthProvider>
              <PreviewAudioProvider>{children}</PreviewAudioProvider>
            </AuthProvider>
          </QueryClientProvider>
        </KeyboardProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function RootNavigator() {
  const { state, actions } = useAuth();

  if (state.isLoading) {
    return null;
  }
  SplashScreen.hide();

  // /me を読めなかったときは、ログインしているかが分からないので、オンボーディングには進めない。
  if (state.loadError) {
    return <AuthLoadError message={state.loadError} onRetry={actions.retryLoad} />;
  }

  const signedIn = state.user !== null;

  return (
    <Stack screenOptions={{ headerShown: false }}>
      {/* 行き先を書かないと、expo-router は名前の短い desk-lab を onboarding より先に選ぶ */}
      <Stack.Protected guard={signedIn} redirectTo="onboarding">
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="onboarding" />
      </Stack.Protected>
      {/* 開発中の確認用。recoda://desk-lab で開く */}
      <Stack.Protected guard={__DEV__}>
        <Stack.Screen
          name="desk-lab"
          options={{ presentation: "fullScreenModal", gestureEnabled: false }}
        />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const colorScheme = useColorScheme();

  return (
    <AppProviders>
      <ThemeProvider value={colorScheme === "dark" ? DarkTheme : DefaultTheme}>
        <StatusBar style="auto" />
        <RootNavigator />
      </ThemeProvider>
    </AppProviders>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
