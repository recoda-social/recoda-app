import { defineConfig } from "vite-plus";

/** オラクル（*.oracle.test.ts）を Node で動かす設定。描画（WebGPU）は使わず、物理だけを確かめる。 */
export default defineConfig({
  test: {
    include: ["src/**/*.oracle.test.ts"],
    environment: "node",
  },
});
