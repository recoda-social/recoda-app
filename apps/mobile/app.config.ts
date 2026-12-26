import type { ConfigContext, ExpoConfig } from "expo/config";

const readEnv = (key: string): string | undefined => {
  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process
    ?.env;
  return env?.[key];
};

const API_HOST = readEnv("EXPO_PUBLIC_API_HOST") ?? "app.recoda-social.workers.dev";
const EAS_PROJECT_ID =
  readEnv("EXPO_PUBLIC_EAS_PROJECT_ID") ?? "da71a17a-d7ad-4aab-a83b-b6efe00539f1";

export default ({ config }: ConfigContext): ExpoConfig => {
  const updates: ExpoConfig["updates"] = {
    enabled: Boolean(EAS_PROJECT_ID),
  };
  if (EAS_PROJECT_ID) {
    updates.url = `https://u.expo.dev/${EAS_PROJECT_ID}`;
  }

  const extra: NonNullable<ExpoConfig["extra"]> = {};
  if (EAS_PROJECT_ID) {
    extra.eas = { projectId: EAS_PROJECT_ID };
  }

  return {
    ...config,
    name: "Recoda",
    slug: "recoda-mobile",
    version: "1.0.0",
    orientation: "portrait",
    icon: "./assets/images/icon.png",
    scheme: "recoda",
    userInterfaceStyle: "automatic",
    ios: {
      bundleIdentifier: "social.recoda.app",
      icon: "./assets/expo.icon",
      // react-native-nitro-modules / react-native-unistyles (Swift+ObjC 混在) と
      // react-native-nitro-fetch / react-native-pulsar / react-native-webgpu (Package.swift 未提供) のため
      // SwiftPM ではなく CocoaPods を使用する。
      useCocoaPods: true,
      supportsTablet: false,
      usesAppleSignIn: true,
      associatedDomains: [`applinks:${API_HOST}`],
      infoPlist: {
        CADisableMinimumFrameDurationOnPhone: true,
        ITSAppUsesNonExemptEncryption: false,
      },
    },
    android: {
      package: "social.recoda.app",
      predictiveBackGestureEnabled: false,
      adaptiveIcon: {
        backgroundColor: "#171717",
        foregroundImage: "./assets/images/android-icon-foreground.png",
        backgroundImage: "./assets/images/android-icon-background.png",
        monochromeImage: "./assets/images/android-icon-monochrome.png",
      },
      intentFilters: [
        {
          action: "VIEW",
          autoVerify: true,
          data: [
            {
              scheme: "https",
              host: API_HOST,
              pathPrefix: "/posts/",
            },
          ],
          category: ["BROWSABLE", "DEFAULT"],
        },
      ],
    },
    plugins: [
      "@rnrepo/expo-config-plugin",
      // Info.plist に NSAppleMusicUsageDescription と UIBackgroundModes の audio を書く。
      // 前者がないと、Apple Music の認可を求めた時点で iOS がアプリを終了する（ADR 0032）。
      [
        "musickit",
        {
          appleMusicUsageDescription:
            "Apple Music の曲を検索・再生し、ライブラリに追加するために使います。",
          // アプリを閉じても、画面をロックしても、フル再生を続ける（UIBackgroundModes の audio）。
          backgroundPlayback: true,
        },
      ],
      "expo-router",
      [
        "expo-splash-screen",
        {
          backgroundColor: "#ffffff",
          image: "./assets/images/splash-icon.png",
          imageWidth: 76,
          dark: {
            backgroundColor: "#171717",
            image: "./assets/images/splash-icon.png",
          },
        },
      ],
      "expo-asset",
      "expo-font",
      "expo-secure-store",
      "expo-sqlite",
      "expo-apple-authentication",
      "expo-audio",
      "expo-sharing",
      "expo-observe",
      "react-native-nitro-fetch",
      "react-native-audio-api",
      "react-native-webgpu",
      [
        "expo-build-properties",
        {
          ios: {
            deploymentTarget: "16.4",
          },
          android: {
            minSdkVersion: 26,
          },
        },
      ],
    ],
    experiments: {
      typedRoutes: true,
      reactCompiler: true,
    },
    runtimeVersion: {
      policy: "appVersion",
    },
    updates,
    extra,
  };
};
