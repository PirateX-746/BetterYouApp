import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // React Compiler rule (eslint-plugin-react-hooks v6+). It flags
      // fetch-on-mount, reset-on-open and socket setup effects that work as
      // intended; each needs a case-by-case refactor (derived state, key
      // remounts), so it warns until those are migrated instead of blocking
      // CI. The other compiler rules (refs, purity, immutability…) stay errors.
      "react-hooks/set-state-in-effect": "warn",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
