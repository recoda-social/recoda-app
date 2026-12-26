import { Hono } from "hono";

const IOS_BUNDLE_ID = "social.recoda.app";
const ANDROID_PACKAGE = "social.recoda.app";

export type WellKnownConfig = {
  appleTeamId?: string;
  androidSha256Fingerprints?: ReadonlyArray<string>;
};

export function createWellKnownRoutes(config: WellKnownConfig = {}) {
  const teamId = config.appleTeamId?.trim() ?? "";
  const appId = teamId ? `${teamId}.${IOS_BUNDLE_ID}` : IOS_BUNDLE_ID;
  const fingerprints = (config.androidSha256Fingerprints ?? [])
    .map((fp) => fp.trim())
    .filter(Boolean);

  return new Hono()
    .get("/apple-app-site-association", (c) => {
      c.header("Cache-Control", "public, max-age=3600");
      return c.json({
        applinks: {
          details: [
            {
              appIDs: [appId],
              components: [
                {
                  "/": "/posts/*",
                  comment: "共有済みの投稿をモバイルアプリで開く",
                },
              ],
            },
          ],
        },
      });
    })
    .get("/assetlinks.json", (c) => {
      c.header("Cache-Control", "public, max-age=3600");
      return c.json([
        {
          relation: ["delegate_permission/common.handle_all_urls"],
          target: {
            namespace: "android_app",
            package_name: ANDROID_PACKAGE,
            sha256_cert_fingerprints: fingerprints,
          },
        },
      ]);
    });
}
