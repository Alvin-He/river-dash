import { describe, expect, test } from "vitest";
import { formatReceiptAge } from "./formatReceiptAge";

describe("formatReceiptAge", () => {
	test("formats the elapsed local receipt time in whole seconds", () => {
		expect(formatReceiptAge(10_000, 12_999)).toBe("2s");
		expect(formatReceiptAge(13_000, 12_000)).toBe("0s");
	});

	test("shows an unavailable age when there is no finite receipt time", () => {
		expect(formatReceiptAge(undefined, 12_000)).toBe("—");
		expect(formatReceiptAge(Number.NaN, 12_000)).toBe("—");
	});
});
