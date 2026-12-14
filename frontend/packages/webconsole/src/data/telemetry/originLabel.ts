import { DATA_ORIGIN, type DataOrigin_t } from "./types";

/** A neutral label: even a live-source adapter cannot prove sensor freshness. */
export function originLabel(origin: DataOrigin_t): string {
	switch (origin) {
		case DATA_ORIGIN.Demo:
			return "Demo";
		case DATA_ORIGIN.Live:
			return "Stream";
		case DATA_ORIGIN.Replay:
			return "Replay";
	}
}
