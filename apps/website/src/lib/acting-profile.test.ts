// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  ACTING_PROFILE_HEADER,
  ACTING_PROFILE_REJECTED_HEADER,
  readActingProfile,
  subscribeActingProfile,
  writeActingProfile,
} from "./acting-profile";
import { fetchApi } from "./api";

afterEach(() => {
  writeActingProfile(null);
  vi.unstubAllGlobals();
});

/** fetch を差し替え、送ったヘッダーを記録する。 */
function stubFetch(response: () => Response) {
  const sent: Array<Headers> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      sent.push(new Headers(init?.headers));
      return response();
    }),
  );
  return sent;
}

describe("fetchApi と代理のプロフィール", () => {
  it("切り替えていなければ、ヘッダーを付けない", async () => {
    const sent = stubFetch(() => Response.json({ ok: true }));
    await fetchApi("/api/me");
    expect(sent[0]?.has(ACTING_PROFILE_HEADER)).toBe(false);
  });

  it("切り替えたら、公開 ID をヘッダーで送り、元のヘッダーも残す", async () => {
    writeActingProfile("profile00001");
    const sent = stubFetch(() => Response.json({ ok: true }));
    await fetchApi("/api/posts", { headers: { "content-type": "application/json" } });
    expect(sent[0]?.get(ACTING_PROFILE_HEADER)).toBe("profile00001");
    expect(sent[0]?.get("content-type")).toBe("application/json");
  });

  it("API が切り替えを断ったら、切り替えを解いて知らせる", async () => {
    writeActingProfile("profile00001");
    const listener = vi.fn();
    const unsubscribe = subscribeActingProfile(listener);
    stubFetch(() =>
      Response.json(
        { error: "選んだプロフィールに切り替えられません" },
        { status: 403, headers: { [ACTING_PROFILE_REJECTED_HEADER]: "1" } },
      ),
    );
    await fetchApi("/api/me");
    unsubscribe();
    expect(readActingProfile()).toBeNull();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
