import assert from "node:assert/strict";
import { test } from "vitest";
import type { Reading, TelemetrySource } from "@de-nile/pid-viewer";
import { withoutUnverifiedStaleTimeout } from "./withoutUnverifiedStaleTimeout";

test("preserves last-known data without inventing stale warnings", () => {
  let publish: ((reading: Reading) => void) | undefined;
  let removed = false;
  const input: TelemetrySource = {
    subscribe(topic, listener) {
      assert.equal(topic, "pressure");
      publish = listener;
      return () => { removed = true; };
    },
  };
  const received: Reading[] = [];
  const stop = withoutUnverifiedStaleTimeout(input).subscribe(
    "pressure", (reading) => received.push(reading),
  );
  publish?.({ status: "available", value: 0 });
  publish?.({ status: "stale", timeoutMs: 5000 });
  assert.deepEqual(received, [
    { status: "available", value: 0, freshness: "unconfirmed" },
  ]);
  publish?.({ status: "invalid", message: "Malformed frame" });
  publish?.({ status: "unavailable", message: "Topic removed" });
  assert.deepEqual(received.slice(1), [
    { status: "invalid", message: "Malformed frame" },
    { status: "unavailable", message: "Topic removed" },
  ]);
  stop();
  assert.equal(removed, true);
});
