import { create, props } from "@stylexjs/stylex";
import type { StyleXStyles } from "@stylexjs/stylex";
import type { Toaster } from "@ui-sdk/core/toast";
import {
  createToaster,
  Toast,
  ToastAction,
  ToastDescription,
  ToastRegion,
  ToastTitle,
} from "@ui-sdk/react/toast";
import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { chatMedia, chatTokens as t } from "#/chat/tokens.stylex";
import { corner, gap, inset, space } from "#/design/layout.stylex";
import { motion } from "#/motion.stylex";
import { createCompoundContext, defineCompound } from "compound";
import { textLeading, textSize } from "#/design/typography.stylex";

type AppToastState = Record<string, never>;

type AppToastActions = {
  success: (title: string) => void;
  error: (title: string) => void;
  dismiss: () => void;
};

type AppToastMeta = {
  toaster: Toaster<ReactNode>;
};

type AppToastContextValue = {
  state: AppToastState;
  actions: AppToastActions;
  meta: AppToastMeta;
};

const EMPTY_STATE: AppToastState = {};

const [AppToastContext, useAppToast] = createCompoundContext<AppToastContextValue>(
  "useAppToast は AppToasts.Provider の中で使う",
);

export { useAppToast };

function Provider({ duration = 4000, children }: { duration?: number; children: ReactNode }) {
  const [toaster] = useState(() => createToaster({ duration }));

  useEffect(() => () => toaster.dismiss(), [toaster]);

  const actions = useMemo<AppToastActions>(
    () => ({
      success: (title) => toaster.success(title),
      error: (title) => toaster.error(title),
      dismiss: () => toaster.dismiss(),
    }),
    [toaster],
  );

  const meta = useMemo<AppToastMeta>(() => ({ toaster }), [toaster]);

  return (
    <AppToastContext value={{ state: EMPTY_STATE, actions, meta }}>{children}</AppToastContext>
  );
}

type ViewportProps = {
  side?: "top" | "bottom";
  align?: "start" | "center" | "end";
  regionStyle?: StyleXStyles;
};

function Viewport({ side = "bottom", align = "end", regionStyle }: ViewportProps) {
  const { meta } = useAppToast();

  return (
    <ToastRegion
      toaster={meta.toaster}
      data-agent-hidden=""
      side={side}
      align={align}
      {...props(styles.region, regionStyle)}
    >
      {() => (
        <Toast {...props(styles.toast)}>
          <div {...props(styles.toastBody)}>
            <ToastTitle {...props(styles.toastTitle)} />
            <ToastDescription {...props(styles.toastDesc)} />
          </div>
          <ToastAction {...props(styles.toastAction)} />
        </Toast>
      )}
    </ToastRegion>
  );
}

export const AppToasts = defineCompound({ Provider, Viewport });

const styles = create({
  region: {
    paddingRight: `max(${inset.page}, env(safe-area-inset-right, 0px))`,
    paddingBottom: `max(${inset.page}, env(safe-area-inset-bottom, 0px))`,
    paddingLeft: `max(${inset.page}, env(safe-area-inset-left, 0px))`,
  },
  toast: {
    display: "flex",
    gap: gap.group,
    alignItems: "center",
    justifyContent: "space-between",
    padding: inset.compact,
    color: t.text,
    backgroundColor: t.surfaceElevated,
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: corner.card,
    cornerShape: "squircle",
    boxShadow: t.shadow,
    opacity: {
      "@starting-style": 0,
      default: 1,
    },
    transform: {
      "@starting-style": {
        default: "translateY(100%)",
        [chatMedia.reducedMotion]: "none",
      },
      default: "translateY(0)",
    },
    transition: {
      default: "opacity 400ms ease, transform 400ms ease",
      [chatMedia.reducedMotion]: "opacity 150ms ease",
    },
  },
  toastBody: {
    display: "flex",
    flexDirection: "column",
    gap: space.px2,
    minWidth: 0,
  },
  toastTitle: {
    fontSize: textSize.footnote,
    fontWeight: 600,
    lineHeight: textLeading.footnote,
  },
  toastDesc: {
    fontSize: textSize.caption1,
    lineHeight: textLeading.caption1,
    color: t.muted,
  },
  toastAction: {
    flexShrink: 0,
    height: 28,
    paddingBlock: space.px0,
    paddingInline: space.px8,
    fontSize: textSize.caption1,
    fontWeight: 600,
    lineHeight: textLeading.caption1,
    color: t.primaryFg,
    cursor: "pointer",
    backgroundColor: {
      default: t.primary,
      ":hover": {
        default: t.primary,
        [chatMedia.hover]: t.borderStrong,
      },
    },
    borderStyle: "none",
    borderWidth: 0,
    borderRadius: corner.controlSmall,
    cornerShape: "squircle",
    transform: {
      default: null,
      ":active": {
        default: "scale(0.97)",
        [chatMedia.reducedMotion]: "none",
      },
    },
    transition: {
      default: `transform 160ms ${motion.easeOut}, background-color 150ms ease`,
      [chatMedia.reducedMotion]: "background-color 120ms ease",
    },
  },
});
