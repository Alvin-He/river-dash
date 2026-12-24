import { describe, expect, it } from "vitest";
import {
	consumeProviderAfterReload,
	requestProviderAfterReload,
	resolveStartupProvider,
} from "../providerReload";

function memoryStorage(): Storage {
	const values = new Map<string, string>();
	return {
		getItem: (key) => values.get(key) ?? null,
		setItem: (key, value) => values.set(key, String(value)),
		removeItem: (key) => {
			values.delete(key);
		},
		clear: () => values.clear(),
		key: (index) => Array.from(values.keys())[index] ?? null,
		get length() {
			return values.size;
		},
	};
}

describe("provider reload selection", () => {
	it.each(["live", "demo"] as const)("consumes %s exactly once", (kind) => {
		const storage = memoryStorage();
		requestProviderAfterReload(kind, storage);
		expect(consumeProviderAfterReload(storage)).toBe(kind);
		expect(consumeProviderAfterReload(storage)).toBeUndefined();
	});

	it("discards invalid selections", () => {
		const storage = memoryStorage();
		storage.setItem("riverdash:provider-after-reload", "other");
		expect(consumeProviderAfterReload(storage)).toBeUndefined();
		expect(storage.getItem("riverdash:provider-after-reload")).toBeNull();
	});
});

describe("startup provider selection", () => {
	it("waits for a provider choice and accepts live or demo", () => {
		expect(resolveStartupProvider(undefined)).toBeUndefined();
		expect(resolveStartupProvider("live")).toEqual({ kind: "live" });
		expect(resolveStartupProvider("demo")).toEqual({ kind: "demo" });
	});
});
