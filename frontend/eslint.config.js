import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

export default tseslint.config(
    { ignores: ["dist", "dev-dist", "dist-gallery"] },
    {
        extends: [js.configs.recommended, ...tseslint.configs.recommended],
        files: ["**/*.{ts,tsx}"],
        languageOptions: {
            ecmaVersion: 2020,
            globals: globals.browser,
        },
        plugins: {
            "react-hooks": reactHooks,
            "react-refresh": reactRefresh,
        },
        rules: {
            ...reactHooks.configs.recommended.rules,
            "react-refresh/only-export-components": "off",
            "@typescript-eslint/no-unused-vars": "off",
            "@typescript-eslint/no-explicit-any": "off",
            "@typescript-eslint/ban-ts-comment": "off",
            "no-empty-pattern": "off",
            "react-hooks/exhaustive-deps": "off",
            "react-hooks/rules-of-hooks": "off",
            "react-hooks/preserve-manual-memoization": "off",
        },
    },
    {
        // The local library of the app answers there, see ADR-0018.
        files: ["src/**/*.{ts,tsx}"],
        // The page for visitors of a gallery is not part of the app.
        ignores: ["src/shared/api/**", "src/visitor/**", "**/__tests__/**", "**/*.test.*"],
        rules: {
            "no-restricted-globals": [
                "error",
                { name: "fetch", message: "Use src/shared/api: request() or loadFile()." },
            ],
        },
    },
);
