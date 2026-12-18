import { stripeClient } from "@better-auth/stripe/client";
import type { Auth } from "api";
import { inferAdditionalFields } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

// SPA と API は同じオリジンで配信するので、baseURL は指定しない（/api/auth/* に送られる）。
export const authClient = createAuthClient({
  // 月額プランの契約と管理（docs/adr/0030-premium-plan-with-better-auth-stripe.md）
  plugins: [inferAdditionalFields<Auth>(), stripeClient({ subscription: true })],
});
