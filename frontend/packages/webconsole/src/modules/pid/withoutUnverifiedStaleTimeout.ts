import type { TelemetrySource } from "@de-nile/pid-viewer";

/**
 * The packaged viewer assumes that five seconds of silence means stale data.
 * GDT does not declare per-topic update rates, so that warning is unsupported.
 * Preserve received values as last-known, with freshness explicitly unconfirmed.
 * Missing and invalid readings must still be reported normally.
 */
export function withoutUnverifiedStaleTimeout(source: TelemetrySource): TelemetrySource {
  return {
    subscribe(topic, listener) {
      return source.subscribe(topic, (reading) => {
        if (reading.status === "stale") return;
        listener(
          reading.status === "available"
            ? { ...reading, freshness: "unconfirmed" }
            : reading,
        );
      });
    },
  };
}
