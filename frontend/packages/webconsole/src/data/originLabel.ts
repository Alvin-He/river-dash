import type { DataOrigin } from "./types";

/** A neutral label: even a live-source adapter cannot prove sensor freshness. */
export function originLabel(origin: DataOrigin): string {
	switch (origin) {
		case "demo":
			return "Demo";
		case "live":
			return "Stream";
		case "replay":
			return "Replay";
	}
}
