import { defineConfig } from "vite-plus";
import { configDefaults } from "vite-plus/test/config";

/** ブラウザテスト（*.browser.test.*）を除くユニット・オラクルテスト用の設定。 */
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    exclude: [...configDefaults.exclude, "**/*.browser.test.*"],
  },
});
