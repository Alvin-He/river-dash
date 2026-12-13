import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { matchesShiftShortcut } from "../ConsoleHeader/keyboardShortcuts";
import { ModuleWindowContext } from "./moduleWindowContext";
import styles from "./ModuleWindow.module.css";
import { MODULE_WINDOW_SOURCE, type ModuleWindowSource_t } from "./moduleWindowSource";

interface Props {
    label: string;
    source: ModuleWindowSource_t;
    canPopOut: boolean;
    onRemove?: () => void;
    showRemove: boolean;
    children: ReactNode;
}


/** Open a same-origin shell, not a second console or data connection. */
function prepareWindow(popup: Window, label: string, source: Props["source"]): HTMLElement {
    const target = popup.document;
    target.title = `${label} - ${source === MODULE_WINDOW_SOURCE.Live ? "Live monitoring" : "Demo mode"}`;
    target.documentElement.lang = document.documentElement.lang || "en";
    const base = target.createElement("base");
    base.href = document.baseURI;
    target.head.append(base);
    for (const sheet of document.querySelectorAll("style, link[rel='stylesheet']")) {
        target.head.append(target.importNode(sheet, true));
    }
    target.body.className = styles.popupBody;
    const content = target.createElement("div");
    content.className = styles.popupContent;
    target.body.append(content);
    return content;
}

/** Keep one mounted module and move its portal container between documents. */
export function ModuleWindow({ label, source, canPopOut, onRemove, showRemove, children }: Props) {
    const anchor = useRef<HTMLDivElement>(null);
    const activeWindow = useRef<Window | null>(null);
    const stopWatching = useRef<(() => void) | null>(null);
    const [container] = useState(() => {
        const element = document.createElement("div");
        element.className = styles.moduleContent;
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

    function popOut() {
        if (!canPopOut || activeWindow.current) return;
        setError("");
        const rect = anchor.current?.getBoundingClientRect();
        const width = Math.max(420, Math.round(rect?.width ?? 560));
        const height = Math.max(300, Math.round(rect?.height ?? 420));
        let popup: Window | null = null;
        try {
            popup = window.open("", "_blank", `popup,width=${width},height=${height}`);
            if (!popup) throw new Error("Popup blocked");
            const content = prepareWindow(popup, label, source);
            content.append(container);
            const openedWindow = popup;
            const target = openedWindow.document;
            activeWindow.current = openedWindow;
            const dockIfCurrent = () => {
                if (activeWindow.current === openedWindow) dock();
            };
            const handleKeyDown = (event: KeyboardEvent) => {
                if (!matchesShiftShortcut(event, "h")) return;
                event.preventDefault();
                setHeaderHidden(hidden => !hidden);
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
            setError("Could not open module window. Check your browser's popup permissions.");
        }
    }

    return (
        <div className={styles.host}>
            {poppedOut && (
                <div className={`${styles.placeholder} drag-handle`}>
                    <strong>{label}</strong>
                    <span>Open in a separate window</span>
                    <button type="button" onClick={() => activeWindow.current?.focus()}>Show {label} window</button>
                    <button type="button" onClick={dock}>Dock {label}</button>
                    {onRemove && <button type="button" onClick={onRemove}>Remove {label}</button>}
                </div>
            )}
            {error && <p className={styles.error} role="alert">{error}</p>}
            <div ref={anchor} className={styles.anchor} hidden={poppedOut} />
            {createPortal(
                <ModuleWindowContext.Provider value={{
                    poppedOut,
                    onToggleWindow: canPopOut ? (poppedOut ? dock : popOut) : undefined,
                    onRemove,
                    showRemove,
                    headerHidden,
                }}>
                    {children}
                </ModuleWindowContext.Provider>,
                container,
            )}
        </div>
    );
}
