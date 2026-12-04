import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Next 16 enables the experimental React Compiler rules from
// eslint-plugin-react-hooks. `react-hooks/purity` (and its sibling compiler
// rules) exhaust the Node heap on src/app/page.tsx — the analysis grows without
// bound instead of finishing. Keep the two stable hooks rules and turn off the
// compiler-only set until upstream fixes their memory usage. Derived from the
// config so new compiler rules are covered after an eslint-config-next upgrade.
const keepHooksRules = new Set([
  "react-hooks/rules-of-hooks",
  "react-hooks/exhaustive-deps",
]);
const compilerHookRules = new Set();
for (const config of nextVitals) {
  for (const name of Object.keys(config.rules ?? {})) {
    if (name.startsWith("react-hooks/") && !keepHooksRules.has(name)) {
      compilerHookRules.add(name);
    }
  }
}

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  { rules: Object.fromEntries([...compilerHookRules].map((rule) => [rule, "off"])) },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Local browser profiles captured by the in-app browser tooling.
    ".shots/**",
  ]),
]);

export default eslintConfig;
