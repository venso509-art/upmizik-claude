import { defineConfig, globalIgnores } from "eslint/config";
import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

export default defineConfig([
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    // Nouvo règ React Compiler (eslint-plugin-react-hooks v7). Nou pa sèvi ak React Compiler;
    // kòd ki la deja mache. N ap netwaye yo piti piti pita.
    rules: {
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/static-components": "off",
      "react-hooks/purity": "off",
      "react-hooks/refs": "off",
      "react-hooks/immutability": "off",
      "@next/next/no-html-link-for-pages": "warn",
    },
  },
  globalIgnores([".next/**", "out/**", "node_modules/**", "UpMizik-daily-quotes/**", "next-env.d.ts"]),
]);
