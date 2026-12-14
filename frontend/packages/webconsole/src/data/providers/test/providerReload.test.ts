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

describe("startup provider access", () => {
	it.each([undefined, "live", "demo"] as const)(
		"viewers monitor live regardless of saved choice %s",
		(kind) => {
			expect(resolveStartupProvider("viewer", kind)).toEqual({
				role: "viewer",
				kind: "live",
			});
		},
	);

	it("operators see connection setup until they select a provider", () => {
		expect(resolveStartupProvider("operator", undefined)).toBeUndefined();
		expect(resolveStartupProvider("operator", "live")).toEqual({
			role: "operator",
			kind: "live",
		});
		expect(resolveStartupProvider("operator", "demo")).toEqual({
			role: "operator",
			kind: "demo",
		});
	});
});
