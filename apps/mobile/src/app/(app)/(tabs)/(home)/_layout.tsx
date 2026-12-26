import { Stack } from "expo-router/stack";

export default function HomeLayout() {
  return (
    <Stack
      screenOptions={{
        headerTransparent: true,
        headerShadowVisible: false,
        headerTitle: "",
        scrollEdgeEffects: { top: "soft" },
      }}
    />
  );
}
