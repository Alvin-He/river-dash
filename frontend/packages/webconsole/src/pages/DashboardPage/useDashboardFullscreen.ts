import { useEffect, useState, type RefObject } from "react";

/** Tracks fullscreen state and performs the dashboard's existing fullscreen actions. */
export function useDashboardFullscreen(
	consoleRef: RefObject<HTMLElement | null>,
) {
	const [isFullscreen, setIsFullscreen] = useState(false);
	const [fullscreenError, setFullscreenError] = useState("");
	const fullscreenSupported =
		typeof document.documentElement.requestFullscreen === "function" &&
		typeof document.exitFullscreen === "function";

	// Escape and browser controls can exit fullscreen without using the dashboard button.
	useEffect(() => {
		/** Synchronizes React state with the browser's fullscreen element. */
		const syncFullscreen = () => {
			setIsFullscreen(document.fullscreenElement === consoleRef.current);
			setFullscreenError("");
		};
		document.addEventListener("fullscreenchange", syncFullscreen);
		syncFullscreen();
		return () =>
			document.removeEventListener("fullscreenchange", syncFullscreen);
	}, [consoleRef]);

	/** Toggles fullscreen for the dashboard without taking another element over. */
	async function handleToggleFullscreen() {
		const element = consoleRef.current;
		if (!element || !fullscreenSupported) return;
		setFullscreenError("");
		try {
			if (document.fullscreenElement === element) {
				await document.exitFullscreen();
				return;
			}
			if (document.fullscreenElement) {
				setFullscreenError("Another element is already in fullscreen mode.");
				return;
			}
			await element.requestFullscreen();
		} catch {
			setFullscreenError(
				"Fullscreen is unavailable. Check your browser permissions.",
			);
		}
	}

	return {
		isFullscreen,
		fullscreenSupported,
		fullscreenError,
		handleToggleFullscreen,
	};
}
