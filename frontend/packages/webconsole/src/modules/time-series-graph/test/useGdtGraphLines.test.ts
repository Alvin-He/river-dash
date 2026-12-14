import assert from "node:assert/strict";
import { test } from "vitest";
import { appendPoint } from "../useGdtGraphLines";
import { splitGraphSegments } from "../graphMath";

test("reconnect leaves a gap rather than connecting historical data to new data", () => {
	const history = [
		{ timestamp: 10, value: 1 },
		{ timestamp: 20, value: 2 },
	];
	const next = appendPoint(history, { timestamp: 30, value: 3 }, true);
	assert.equal(next.length, 3);
	assert.equal(next.at(-1)?.breakBefore, true);
	assert.equal(splitGraphSegments(next).length, 2);
	assert.equal(
		appendPoint(next, { timestamp: 30, value: 4 }).at(-1)?.breakBefore,
		true,
	);
});

test("a restarted publisher does not mix old and new graph timelines", () => {
	const history = [{ timestamp: 100, value: 1 }];
	assert.deepEqual(appendPoint(history, { timestamp: 5, value: 2 }, true), [
		{ timestamp: 5, value: 2 },
	]);
	assert.deepEqual(appendPoint(history, { timestamp: 5, value: 2 }), history);
});
