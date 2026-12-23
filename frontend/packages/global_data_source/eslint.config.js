import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import eslintConfigPrettier from "eslint-config-prettier";
import { defineConfig, globalIgnores } from "eslint/config";
import { importX, createNodeResolver } from "eslint-plugin-import-x";
import { createTypeScriptImportResolver } from "eslint-import-resolver-typescript";

export default defineConfig([
	globalIgnores([
		"dist",
		"src/**/*.test.ts",
		"src/**/*.test.tsx",
		"src/**/*.spec.ts",
		"src/**/*.spec.tsx",
	]),
	{
		files: ["src/**/*.{ts,tsx}"],
		extends: [
			js.configs.recommended,
			tseslint.configs.recommendedTypeChecked,
			tseslint.configs.stylisticTypeChecked,
			eslintConfigPrettier,
			importX.flatConfigs.recommended,
			importX.flatConfigs.typescript,
		],
		settings: {
			"import-x/resolver-next": [
				createTypeScriptImportResolver(),
				createNodeResolver(),
			],
		},
		languageOptions: {
			globals: globals.browser,
			parserOptions: {
				project: ["./tsconfig.json"],
				tsconfigRootDir: import.meta.dirname,
			},
		},
		rules: {
			"@typescript-eslint/no-unused-vars": [
				"error",
				{ argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
			],
			"import-x/no-cycle": ["error", { ignoreExternal: true }],
		},
	},
]);
