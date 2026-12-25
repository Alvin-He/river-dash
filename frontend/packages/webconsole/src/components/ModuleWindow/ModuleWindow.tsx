import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { matchesShiftShortcut } from "../ConsoleHeader/keyboardShortcuts";
import { ModuleWindowContext } from "./moduleWindowContext";
import {
	MODULE_WINDOW_SOURCE,
	type ModuleWindowSource_t,
} from "./moduleWindowSource";

interface Props {
	label: string;
	source: ModuleWindowSource_t;
	canPopOut: boolean;
	onRemove?: () => void;
	showRemove: boolean;
	children: ReactNode;
}

/** Open a same-origin shell, not a second console or data connection. */
function prepareWindow(
	popup: Window,
	label: string,
	source: Props["source"],
): HTMLElement {
	const target = popup.document;
	target.title = `${label} - ${source === MODULE_WINDOW_SOURCE.Live ? "Live monitoring" : "Demo mode"}`;
	target.documentElement.lang = document.documentElement.lang || "en";
	const base = target.createElement("base");
	base.href = document.baseURI;
	target.head.append(base);
	for (const sheet of document.querySelectorAll(
		"style, link[rel='stylesheet']",
	)) {
		target.head.append(target.importNode(sheet, true));
	}
	target.body.className = "m-0 flex h-dvh flex-col overflow-hidden p-0";
	const content = target.createElement("div");
	content.className = "h-full w-full min-h-0 min-w-0 flex-1";
	target.body.append(content);
	return content;
}

/** Keep one mounted module and move its portal container between documents. */
export function ModuleWindow({
	label,
	source,
	canPopOut,
	onRemove,
	showRemove,
	children,
}: Props) {
	const anchor = useRef<HTMLDivElement>(null);
	const activeWindow = useRef<Window | null>(null);
	const stopWatching = useRef<(() => void) | null>(null);
	const [container] = useState(() => {
		const element = document.createElement("div");
		element.className = "h-full w-full min-h-0 min-w-0";
		return element;
	});
	const [poppedOut, setPoppedOut] = useState(false);
	const [error, setError] = useState("");
	const [headerHidden, setHeaderHidden] = useState(false);

	const releaseWindow = useCallback(() => {
		stopWatching.current?.();
		stopWatching.current = null;
		const popup = activeWindow.current;
		activeWindow.current = null;
		if (popup && !popup.closed) popup.close();
	}, []);

	const dock = useCallback(() => {
		anchor.current?.append(container);
		releaseWindow();
		setPoppedOut(false);
		setHeaderHidden(false);
		setError("");
	}, [container, releaseWindow]);

	useLayoutEffect(() => {
		anchor.current?.append(container);
		return () => {
			releaseWindow();
			container.remove();
		};
	}, [container, releaseWindow]);

	useEffect(() => {
		// Detached modules belong to this console session, including on navigation.
		window.addEventListener("pagehide", dock);
		return () => window.removeEventListener("pagehide", dock);
	}, [dock]);

	/** Pop out. */
	function popOut() {
		if (!canPopOut || activeWindow.current) return;
		setError("");
		const rect = anchor.current?.getBoundingClientRect();
		const width = Math.max(420, Math.round(rect?.width ?? 560));
		const height = Math.max(300, Math.round(rect?.height ?? 420));
		let popup: Window | null = null;
		try {
			popup = window.open(
				"",
				"_blank",
				`popup,width=${width},height=${height}`,
			);
			if (!popup) throw new Error("Popup blocked");
			const content = prepareWindow(popup, label, source);
			content.append(container);
			const openedWindow = popup;
			const target = openedWindow.document;
			activeWindow.current = openedWindow;
			/** Handles dock if current. */
			const dockIfCurrent = () => {
				if (activeWindow.current === openedWindow) dock();
			};
			/** handle key down. */
			/** Handles key down. */
			const handleKeyDown = (event: KeyboardEvent) => {
				if (!matchesShiftShortcut(event, "h")) return;
				event.preventDefault();
				setHeaderHidden((hidden) => !hidden);
			};
			openedWindow.addEventListener("pagehide", dockIfCurrent);
			target.addEventListener("keydown", handleKeyDown);
			// Poll closed as a fallback when the browser omits pagehide.
			const timer = window.setInterval(() => {
				if (openedWindow.closed) dockIfCurrent();
			}, 250);
			stopWatching.current = () => {
				window.clearInterval(timer);
				openedWindow.removeEventListener("pagehide", dockIfCurrent);
				target.removeEventListener("keydown", handleKeyDown);
			};
			setHeaderHidden(true);
			setPoppedOut(true);
		} catch {
			anchor.current?.append(container);
			releaseWindow();
			if (popup && !popup.closed) popup.close();
			setError(
				"Could not open module window. Check your browser's popup permissions.",
			);
		}
	}

	return (
		<div className="relative h-full w-full min-h-0 min-w-0">
			{poppedOut && (
				<div className="drag-handle flex h-full flex-col items-center justify-center gap-2 rounded-[5px] border border-dashed border-console-border bg-console-panel p-3 text-center text-xs text-console-text-secondary">
					<strong>{label}</strong>
					<span>Open in a separate window</span>
					<button
						type="button"
						className="rounded border border-console-border bg-console-raised px-2.5 py-[5px] text-console-text-primary cursor-pointer"
						onClick={() => activeWindow.current?.focus()}
					>
						Show {label} window
					</button>
					<button
						type="button"
						className="rounded border border-console-border bg-console-raised px-2.5 py-[5px] text-console-text-primary cursor-pointer"
						onClick={dock}
					>
						Dock {label}
					</button>
					{onRemove && (
						<button
							type="button"
							className="rounded border border-console-border bg-console-raised px-2.5 py-[5px] text-console-text-primary cursor-pointer"
							onClick={onRemove}
						>
							Remove {label}
						</button>
					)}
				</div>
			)}
			{error && (
				<p
					className="absolute right-2 bottom-2 left-2 z-[2] rounded border border-console-error bg-console-panel p-2 text-console-panel-copy text-console-error"
					role="alert"
				>
					{error}
				</p>
			)}
			<div
				ref={anchor}
				className="h-full w-full min-h-0 min-w-0"
				hidden={poppedOut}
			/>
			{createPortal(
				<ModuleWindowContext.Provider
					value={{
						poppedOut,
						onToggleWindow: canPopOut ? (poppedOut ? dock : popOut) : undefined,
						onRemove,
						showRemove,
						headerHidden,
					}}
				>
					{children}
				</ModuleWindowContext.Provider>,
				container,
			)}
		</div>
	);
}
