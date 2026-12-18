// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { AuthContext } from "#/auth/AuthContext";
import { ProfileSwitchContext } from "#/profile-switch/ProfileSwitchContext";
import { AdminScreen } from "./AdminScreen";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, ...rest }: { children: ReactNode; to?: string }) => (
    <a href={to ?? "#"} {...rest}>
      {children}
    </a>
  ),
}));

/** 代理のプロフィールを 1 つ作った管理者の、プロフィールの切り替え。 */
const adminProfileSwitch = {
  state: {
    isAvailable: true,
    isActing: false,
    currentPublicId: "admin0000001",
    operator: { publicId: "admin0000001", name: "管理者" },
    profiles: [
      {
        publicId: "managed00001",
        name: "代理 1",
        bio: null,
        createdAt: "2026-12-19T00:00:00.000Z",
        suspendedAt: null,
      },
    ],
    isPending: false,
    error: null,
  },
  actions: { switchTo: vi.fn() },
  meta: {},
};

describe("AdminScreen", () => {
  it("画面に要る Provider を自分で用意し、本人と代理のプロフィールを並べる", () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AuthContext
          value={{
            state: { user: null, isPending: false, signOutError: null },
            actions: { signInWithGoogle: vi.fn(), signOut: vi.fn(async () => undefined) },
            meta: {},
          }}
        >
          <ProfileSwitchContext value={adminProfileSwitch}>
            <AdminScreen />
          </ProfileSwitchContext>
        </AuthContext>
      </QueryClientProvider>,
    );

    expect(screen.getByRole("heading", { name: "代理のプロフィール" })).not.toBeNull();
    expect(screen.getByText("管理者")).not.toBeNull();
    expect(screen.getByText("代理 1")).not.toBeNull();
    expect(screen.getByRole("button", { name: "作る" })).not.toBeNull();
  });
});
