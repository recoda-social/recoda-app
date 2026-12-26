import { NativeTabs } from "expo-router/native-tabs";
import { NowPlayingAccessory } from "@/components/mini-player-bar.tsx";
import { usePreviewAudio } from "@/providers/PreviewAudioProvider.tsx";

export default function TabsLayout() {
  const { state } = usePreviewAudio();

  // アクセサリーの要素は置いたままにし、曲がないときは bottomAccessoryHidden でアニメーションをつけて隠す。
  // Android と iOS 26 より前にはアクセサリーがなく、この指定は使われない（画面の MiniPlayerBar が代わりに出る）。
  return (
    <NativeTabs unstable_nativeProps={{ ios: { bottomAccessoryHidden: state.track === null } }}>
      <NativeTabs.BottomAccessory>
        <NowPlayingAccessory />
      </NativeTabs.BottomAccessory>
      <NativeTabs.Trigger name="(home)">
        <NativeTabs.Trigger.Icon sf="bubble.left.and.text.bubble.right" md="chat_bubble" />
        <NativeTabs.Trigger.Label>投稿</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(discover)">
        <NativeTabs.Trigger.Icon sf="opticaldisc" md="album" />
        <NativeTabs.Trigger.Label>CD</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(history)">
        <NativeTabs.Trigger.Icon sf="clock" md="history" />
        <NativeTabs.Trigger.Label>履歴</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(profile)">
        <NativeTabs.Trigger.Icon sf="person.circle" md="person" />
        <NativeTabs.Trigger.Label>プロフィール</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
