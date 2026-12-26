import { DefaultTheme, ThemeProvider } from "expo-router/react-navigation";
import { Stack } from "expo-router/stack";

export default function OnboardingLayout() {
  // オンボーディングは紙色の地で固定のため、端末がダークモードでもネイティブヘッダーはライトで描く。
  return (
    <ThemeProvider value={DefaultTheme}>
      <Stack
        screenOptions={{
          headerTransparent: true,
          headerShadowVisible: false,
          headerTitle: "",
          scrollEdgeEffects: { top: "soft" },
          contentStyle: { backgroundColor: "#f3f2ee" },
        }}
      />
    </ThemeProvider>
  );
}
