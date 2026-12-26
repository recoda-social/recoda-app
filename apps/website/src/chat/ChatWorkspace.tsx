import { create, props } from "@stylexjs/stylex";
import { inset } from "#/design/layout.stylex";
import { useEffect } from "react";
import type { Me } from "#/lib/auth";
import { ReelProvider } from "#/reel/ReelProvider";
import { TopbarProfileSwitch } from "#/profile-switch/ProfileSwitch";
import { usePreviewPlayer } from "#/songs/preview-player";
import { ChatComposer } from "./ChatComposer";
import { useChat } from "./ChatContext";
import { ChatProvider } from "./ChatProvider";
import { ChatThread } from "./ChatThread";
import { ChatTopChrome } from "./ChatTopChrome";
import { ComposerDock } from "./ComposerDock";
import { DraftAssistProvider } from "./DraftAssistProvider";
import { ListeningCalendarStrip } from "./listening/ListeningCalendarStrip";
import { ListeningDayShelf } from "./listening/ListeningDayShelf";
import { ListeningComposer } from "./listening/ListeningLogComposer";
import { ListeningLogProvider } from "./listening/ListeningLogProvider";
import { chatMedia, chatTokens as t } from "./tokens.stylex";
import { useChatViewportLock } from "./use-chat-viewport-lock";
import { useWritingReview } from "./use-writing-review";

/** 感想を書く入力欄。曲の選択・下書きの補助・送信をまとめる。 */
function ReviewComposerForm() {
  return (
    <ChatComposer.Form>
      <ChatComposer.DraftAssist />
      <ChatComposer.SongPicker />
      <ChatComposer.Attachment />
      <ChatComposer.Input />
      <ChatComposer.EmptyHints />
      <ChatComposer.Toolbar>
        <ChatComposer.ToolGroup>
          <ChatComposer.PickSongButton />
          <ChatComposer.AssistButton />
        </ChatComposer.ToolGroup>
        <ChatComposer.Submit />
      </ChatComposer.Toolbar>
    </ChatComposer.Form>
  );
}

function ChatShell() {
  const { setKeyboardOpen } = useChat().actions;
  const { preloadAppleMusic } = usePreviewPlayer().actions;

  useEffect(() => {
    preloadAppleMusic();
  }, [preloadAppleMusic]);

  useChatViewportLock(setKeyboardOpen);
  // 感想を書いているあいだは、カレンダーと聴いた曲を隠して入力に集中させる。
  const writingReview = useWritingReview();

  return (
    <div data-chat-shell="" {...props(styles.shell)}>
      <div {...props(styles.workspace)}>
        <div {...props(styles.upperStage)}>
          <ChatTopChrome.Root>
            <ChatTopChrome.Bar>
              <ChatTopChrome.Topbar>
                <ChatTopChrome.Brand />
                <TopbarProfileSwitch />
                <ChatTopChrome.Account />
              </ChatTopChrome.Topbar>
              <ChatTopChrome.Player />
            </ChatTopChrome.Bar>

            {writingReview ? null : <ListeningCalendarStrip />}
          </ChatTopChrome.Root>

          <main {...props(styles.main)}>
            <div {...props(styles.mainInner)}>
              {writingReview ? null : <ListeningDayShelf />}
              <ChatThread />
            </div>
          </main>
        </div>

        <ComposerDock.Root>
          <ComposerDock.Header>
            <ListeningComposer.ModeSwitch />
            <ComposerDock.Panel mode="log">
              <ListeningComposer.TargetDatePicker />
            </ComposerDock.Panel>
            <ComposerDock.Panel mode="review">
              <ChatComposer.VisibilitySwitch />
            </ComposerDock.Panel>
          </ComposerDock.Header>

          <ComposerDock.Surface>
            <ComposerDock.Panel mode="review">
              <ReviewComposerForm />
            </ComposerDock.Panel>

            <ComposerDock.Panel mode="log">
              <ListeningComposer.SearchCombobox />
            </ComposerDock.Panel>
          </ComposerDock.Surface>
        </ComposerDock.Root>
      </div>
    </div>
  );
}

export function ChatWorkspace({ user }: { user: Me }) {
  return (
    <ReelProvider>
      <ChatProvider userPublicId={user.publicId}>
        <ListeningLogProvider>
          <DraftAssistProvider>
            <ChatTopChrome.Provider>
              <ChatShell />
            </ChatTopChrome.Provider>
          </DraftAssistProvider>
        </ListeningLogProvider>
      </ChatProvider>
    </ReelProvider>
  );
}

const styles = create({
  shell: {
    position: "relative",
    display: "flex",
    flexDirection: "row",
    width: "100%",
    height: "100%",
    overflow: "clip",
    color: t.text,
    colorScheme: "light dark",
    backgroundColor: t.bg,
  },
  workspace: {
    display: "flex",
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: "0%",
    flexDirection: "column",
    minWidth: 0,
    height: "100%",
    minHeight: 0,
  },
  // Topbar・MiniPlayerBar・カレンダーストリップとメイン領域を単一の合成レイヤーへまとめることで、
  // 感想入力中に Topbar を非表示にしても上部レイヤーがオフスクリーン破棄されず、
  // blur 時にカレンダー全体がチラつく WebKit の挙動を防ぐ（#114 / #115）。
  // ComposerDock（入力欄）は兄弟要素に置くため、入力要素の祖先に transform は付かない（ADR 0024）。
  upperStage: {
    display: "flex",
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: "0%",
    flexDirection: "column",
    minHeight: 0,
    backgroundColor: t.bg,
    transform: "translateZ(0)",
    backfaceVisibility: "hidden",
    willChange: "transform",
  },
  main: {
    flexGrow: "1",
    flexShrink: "1",
    flexBasis: "0%",
    width: "100%",
    minHeight: 0,
    // ChatThread の最新の組が、この高さ（100cqh）を基準に最小の高さを決める。
    containerType: "size",
    overflowY: "auto",
    overscrollBehaviorY: "contain",
  },
  mainInner: {
    display: "flex",
    flexDirection: "column",
    width: "min(100%, 760px)",
    minHeight: "100%",
    // 画面の端からの余白は、上と左右で inset.page にそろえる（ComposerDock の左右と同じ）。
    paddingTop: inset.page,
    paddingRight: inset.page,
    // 下は、上に重なる入力欄（ComposerDock の marginTop -56 / -50）の分を足した値にする。
    // 値を変えたら ChatThread の exchangeLatest の minHeight も合わせる。
    paddingBottom: {
      default: 88,
      [chatMedia.compact]: 66,
    },
    paddingLeft: inset.page,
    marginBlock: 0,
    marginInline: "auto",
  },
});
