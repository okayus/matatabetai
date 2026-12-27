import { defineConfig, lazyPlugins } from "vite-plus";
import react from "@vitejs/plugin-react";
import { cloudflare } from "@cloudflare/vite-plugin";

export default defineConfig({
  // ユニットテストは純粋関数だけ（IO / D1 / HTTP なし）。配線は e2e（Playwright）が見る。
  test: {
    include: ["worker/**/*.test.ts", "src/**/*.test.ts"],
    environment: "node",
  },
  plugins: lazyPlugins(() => [
    react(),
    cloudflare({
      configPath: "./wrangler.jsonc",
      // AI binding は常にリモートで動き、資格情報の無いコンテナでは remote proxy が立たない。
      // 切っておけば dev は起動し、チャットは「AI が使えない」経路になる（ADR-015 §8）
      remoteBindings: false,
    }),
  ]),
  server: {
    port: 5173,
  },
});
