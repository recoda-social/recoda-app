import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { StyleSheet, useUnistyles } from "react-native-unistyles";
import { useAuth } from "@/providers/AuthProvider.tsx";

export function AuthLoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View style={styles.container}>
      <Text selectable style={styles.error}>
        {message}
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={onRetry}
        style={({ pressed }) => [styles.primaryButton, pressed ? styles.pressed : null]}
      >
        <Text style={styles.primaryButtonText}>再読み込み</Text>
      </Pressable>
    </View>
  );
}

export function DisplayNameOnboarding() {
  const { state, actions } = useAuth();
  const { theme } = useUnistyles();
  const [name, setName] = useState("");
  const canSubmit = name.trim().length > 0;

  return (
    <View style={styles.container}>
      <View style={styles.hero}>
        <Text style={styles.heading}>表示名を決める</Text>
        <Text style={styles.lead}>
          投稿に添えられる名前です。あとからプロフィールで変更できます。
        </Text>
      </View>

      <TextInput
        value={name}
        onChangeText={setName}
        placeholder="表示名"
        placeholderTextColor={theme.colors.muted}
        maxLength={40}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={() => {
          if (canSubmit) {
            actions.setDisplayName(name);
          }
        }}
        style={styles.input}
      />

      {state.error ? (
        <Text selectable style={styles.error}>
          {state.error}
        </Text>
      ) : null}

      <Pressable
        accessibilityRole="button"
        disabled={!canSubmit}
        onPress={() => actions.setDisplayName(name)}
        style={({ pressed }) => [
          styles.primaryButton,
          !canSubmit ? styles.disabled : null,
          pressed ? styles.pressed : null,
        ]}
      >
        <Text style={styles.primaryButtonText}>はじめる</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create((theme, rt) => ({
  container: {
    flex: 1,
    backgroundColor: theme.colors.bg,
    paddingHorizontal: theme.space.px24,
    justifyContent: "center",
    gap: theme.gap.section,
    paddingTop: rt.insets.top + 32,
    paddingBottom: rt.insets.bottom + 24,
  },
  hero: {
    gap: theme.gap.inline,
  },
  heading: {
    color: theme.colors.text,
    ...theme.typography.text.title1,
    fontWeight: "700",
  },
  lead: {
    color: theme.colors.muted,
    ...theme.typography.text.subheadline,
  },
  primaryButton: {
    height: 52,
    borderRadius: theme.corner.control,
    borderCurve: "continuous",
    backgroundColor: theme.colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryButtonText: {
    color: theme.colors.primaryFg,
    ...theme.typography.text.subheadline,
    fontWeight: "600",
  },
  input: {
    height: 52,
    borderRadius: theme.corner.control,
    borderCurve: "continuous",
    borderWidth: 1,
    borderColor: theme.colors.borderStrong,
    backgroundColor: theme.colors.surface,
    color: theme.colors.text,
    paddingHorizontal: theme.space.px16,
    ...theme.typography.text.subheadline,
  },
  error: {
    color: theme.colors.danger,
    ...theme.typography.text.subheadline,
  },
  pressed: {
    opacity: 0.85,
  },
  disabled: {
    opacity: 0.4,
  },
}));
