import { focusManager, onlineManager, QueryClient } from "@tanstack/react-query";
import { addNetworkStateListener } from "expo-network";
import { AppState } from "react-native";

// React Native には window のイベントがないため、アプリの状態とネットワークの状態を TanStack Query に伝える。
// https://tanstack.com/query/latest/docs/framework/react/react-native
focusManager.setEventListener((setFocused) => {
  const subscription = AppState.addEventListener("change", (status) => {
    setFocused(status === "active");
  });
  return () => subscription.remove();
});

onlineManager.setEventListener((setOnline) => {
  const subscription = addNetworkStateListener((state) => {
    setOnline(state.isConnected !== false);
  });
  return () => subscription.remove();
});

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
      // オフラインでも通信を試し、失敗を画面に出す。待たせると、起動時はスプラッシュが消えない。
      // 通信が回復したら、古いか取得できていないクエリを取り直す。
      networkMode: "always",
      refetchOnReconnect: true,
    },
    // 投稿やいいねを端末にためて後から送らず、その場で失敗を伝える。
    mutations: { networkMode: "always" },
  },
});
