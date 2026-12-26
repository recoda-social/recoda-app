import { Stack } from "expo-router/stack";

export default function DiscoverLayout() {
  return (
    <Stack
      screenOptions={{
        headerTransparent: true,
        headerShadowVisible: false,
        headerTitle: "",
        scrollEdgeEffects: { top: "soft" },
        contentStyle: { backgroundColor: "#241d1c" },
      }}
    />
  );
}
