import cloudflare from "@cloudflare/oxlint-config/vite-plus";
import { defineConfig } from "vite-plus";

// `vp check` は workspace のどこで走らせても、このファイルの fmt / lint を使う。
export default defineConfig({
  fmt: {
    // 文書は整形しない。drizzle/ は生成物で、適用済みの migration を書き換えない。.claude/ と .github/ は関門のパス
    ignorePatterns: [".claude/**", ".github/**", "packages/web/drizzle/**", "**/*.md"],
  },
  lint: {
    extends: [cloudflare],
    env: cloudflare.env,
    ignorePatterns: [...cloudflare.ignorePatterns, ".claude/**"],
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    options: { typeAware: true, typeCheck: true },
    rules: {
      "vite-plus/prefer-vite-plus-imports": "error",
      "vite-plus/vitest-matcher-types": "error",

      // `!= null` で null と undefined をまとめて見る書き方は残す
      eqeqeq: ["error", "always", { null: "ignore" }],
      // JSX の onX に async 関数を渡すのは許す（失敗は Result で受けていて reject しない）
      "@typescript-eslint/no-misused-promises": [
        "error",
        { checksVoidReturn: { attributes: false } },
      ],

      // Branded Type は検証の直後の `as` で作る
      "typescript/no-unsafe-type-assertion": "off",
      // 外から来た値は unknown のまま Zod に渡す
      "quality/no-unknown-returns": "off",
      "quality/no-unsafe-dictionary-type": "off",
      // effect の中の読み込みを書き直すと振る舞いが変わる。直すなら画面ごとに別の PR で
      "react/set-state-in-effect": "off",

      // 書き方の好みだけのもの
      curly: "off",
      "import/consistent-type-specifier-style": "off",
      "quality/no-array-filter-map": "off",
      "quality/no-conditional-empty-object-spread": "off",
      "typescript/array-type": "off",
      "unicorn/catch-error-name": "off",
      "unicorn/consistent-function-scoping": "off",
      "unicorn/no-hex-escape": "off",
      "unicorn/numeric-separators-style": "off",
      "unicorn/prefer-at": "off",
      "unicorn/prefer-string-raw": "off",
      "unicorn/prefer-string-replace-all": "off",
    },
    overrides: [
      {
        // Hono の Context と workers-types の ReadableStream が持つ any に当たる
        files: ["packages/web/worker/index.ts", "packages/web/worker/meals/links.ts"],
        rules: { "typescript/no-unsafe-argument": "off" },
      },
    ],
  },
});
